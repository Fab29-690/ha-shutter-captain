"""The hub: global settings, calendar logic, schedules, alarms and group commands."""

from __future__ import annotations

import asyncio
from collections.abc import Callable
from datetime import date, datetime, timedelta
import logging
import time
from typing import TYPE_CHECKING, Any

from astral import Observer, SunDirection, sun as astral_sun

from homeassistant.const import EVENT_CALL_SERVICE
from homeassistant.core import (
    Event,
    EventStateChangedData,
    HomeAssistant,
    ServiceCall,
    callback,
)
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.event import (
    async_call_later,
    async_track_point_in_time,
    async_track_state_change_event,
    async_track_time_change,
    async_track_time_interval,
)
from homeassistant.helpers.start import async_at_started
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from . import by_hand, close_delay, logic, operations, outlook, solar, storm, studio
from .connect import CaptainConnect, ConnectManager
from .const import (
    ALARMS,
    AREAS,
    DOMAIN,
    GLOBAL_DEFAULTS,
    HUB_FLAG_DEFAULTS,
    SHUTTER_DEFAULTS,
    SIGNAL_UPDATE,
    STORAGE_VERSION,
    SUBENTRY_SHUTTER,
)
from .open_notice import EVENT_ACTION, OpenNotice
from .shutter import ShutterController, state_is_on, state_number

if TYPE_CHECKING:
    from homeassistant.config_entries import ConfigEntry

_LOGGER = logging.getLogger(__name__)

GOLDEN_ELEVATION = 6.0


class ShutterHub:
    """Owns all shutter controllers of one config entry."""

    def __init__(self, hass: HomeAssistant, entry: ConfigEntry) -> None:
        self.hass = hass
        self.entry = entry
        self.options: dict[str, Any] = {**GLOBAL_DEFAULTS, **entry.options}
        self.flags: dict[str, bool] = dict(HUB_FLAG_DEFAULTS)
        self.shutters: dict[str, ShutterController] = {}
        self.alarms_active: dict[str, bool] = dict.fromkeys(ALARMS, False)
        self.area_schedule: dict[str, logic.AreaTimes] = {}
        self._store: Store[dict[str, Any]] = Store(
            hass, STORAGE_VERSION, f"{DOMAIN}.{entry.entry_id}"
        )
        self._unsubs: list[Callable[[], None]] = []
        self._day_unsubs: list[Callable[[], None]] = []
        self._brightness_since: dict[str, datetime | None] = {"low": None, "high": None}
        self.started = False
        # One queue for every cover command: keeps a minimum gap between radio commands.
        self._cmd_lock = asyncio.Lock()
        self._last_cmd = 0.0
        self._own_call = False
        self.forecast: dict[str, Any] = {"max": None, "condition": None}
        self.emergency_active = False
        self.awning_retracted_on: date | None = None
        # Frost by temperature (with 1 °C hysteresis): frost alarm and frost lock.
        self.frost_by_temp = False
        self.frost_locked = False

    # ------------------------------------------------------------------ setup

    @property
    def signal(self) -> str:
        """Dispatcher signal for entity refreshes."""
        return SIGNAL_UPDATE.format(self.entry.entry_id)

    async def async_setup(self) -> None:
        """Create controllers, restore runtime state and start listeners."""
        stored = await self._store.async_load() or {}
        from homeassistant.helpers import area_registry, device_registry, entity_registry, floor_registry

        self.studio = stored.get("studio", {})
        self.previous = stored.get("previous")
        self.alerts = stored.get("alerts", {})
        self.daily = stored.get("daily", {})
        self.learning = stored.get("learning", {})
        self.trips = stored.get("trips", {})
        self.journal = stored.get("journal", [])[:250]
        self.counters = stored.get("counters", {})
        self.scenes = stored.get("scenes", {})
        self.pairs = stored.get("pairs", {})
        self.flags.update(
            {k: v for k, v in stored.get("flags", {}).items() if k in self.flags}
        )
        saved_shutters: dict[str, Any] = stored.get("shutters", {})

        for subentry_id, subentry in list(self.entry.subentries.items()):
            if subentry.subentry_type != SUBENTRY_SHUTTER:
                continue
            # Freeze only the preview's known options, before the entry reload listener is attached.
            previous = subentry.data
            upgraded = solar.upgrade(close_delay.upgrade(previous, self.hass.states.get))
            if upgraded is not previous:
                self.hass.config_entries.async_update_subentry(self.entry, subentry, data=upgraded)
            cfg = {**SHUTTER_DEFAULTS, **upgraded}
            ctrl = ShutterController(self, subentry_id, subentry.title, cfg)
            ctrl.restore(saved_shutters.get(subentry_id, {}))
            self.shutters[subentry_id] = ctrl

        valid = {sid for sid, c in self.shutters.items() if c.device_type == "shutter"}
        for collection in (self.pairs, self.learning, self.trips, self.daily, self.studio.get("devices", {})):
            for stale in set(collection) - valid:
                collection.pop(stale)
        self.scenes = {name: {k: v for k, v in targets.items() if k in valid}
                       for name, targets in self.scenes.items() if valid.intersection(targets)}
        if self.studio.get("settings", {}).get("cinema") not in self.scenes:
            self.studio.setdefault("settings", {})["cinema"] = ""

        registries = tuple(reg.async_get(self.hass) for reg in (
            entity_registry, device_registry, area_registry, floor_registry
        ))
        self.connect_manager = ConnectManager(self, stored.get("connect_v3"), registries)
        self.captain_connect = CaptainConnect(self.connect_manager)
        self.open_notice = OpenNotice(self, stored.get("open_notice"))
        self.storm = storm.StormWatch(self, stored.get("storm"))

        async def _started(_hass: HomeAssistant) -> None:
            await self._async_start()

        # Runs now if HA is already up, otherwise once it has started; the returned
        # unsubscribe is safe to call even after it fired (unload/reload).
        self._unsubs.append(async_at_started(self.hass, _started))

    async def _async_start(self) -> None:
        self.started = True
        self.connect_manager.start()
        self._update_frost_temp()
        self._read_alarms()
        # As before the restart; what changed meanwhile follows at the end of the start.
        self.alarms_active["hail"] = self.storm.hail_since is not None
        for ctrl in self.shutters.values():
            ctrl.async_start()
        self._unsubs.append(self.hass.bus.async_listen(EVENT_CALL_SERVICE, self._on_service_call))
        self._schedule_day()
        awning_entities = [
            e for e in (
                self.options.get("awning_wind_entity"),
                self.options.get("awning_rain_entity"),
                self.options.get("awning_temp_entity"),
            ) if e
        ]
        if awning_entities:
            self._unsubs.append(
                async_track_state_change_event(self.hass, awning_entities, self._on_awning_weather)
            )
        if (t := logic.parse_time(self.options.get("awning_retract_time"))) and (t.hour or t.minute):
            self._unsubs.append(
                async_track_time_change(self.hass, self._on_awning_retract_time, hour=t.hour, minute=t.minute, second=0)
            )
        if (t := logic.parse_time(self.options.get("garage_close_time"))) and (t.hour or t.minute):
            self._unsubs.append(
                async_track_time_change(self.hass, self._on_garage_close_time, hour=t.hour, minute=t.minute, second=0)
            )
        if presence := self.options.get("garage_presence_entity"):
            self._unsubs.append(
                async_track_state_change_event(self.hass, [presence], self._on_garage_presence)
            )
        if arrivals := list(self.options.get("garage_arrival_entities") or []):
            self._unsubs.append(
                async_track_state_change_event(self.hass, arrivals, self._on_garage_arrival)
            )
        garage_conditions = {
            e for which in ("open", "close")
            if self.options.get(f"garage_{which}_mode", "off") == "trigger"
            and (e := self.options.get(f"garage_{which}_entity"))
        }
        if garage_conditions:
            self._unsubs.append(
                async_track_state_change_event(self.hass, list(garage_conditions), self._on_garage_condition)
            )
        if awning_emergency := list(self.options.get("awning_emergency_entities") or []):
            self._unsubs.append(
                async_track_state_change_event(self.hass, awning_emergency, self._on_awning_emergency)
            )
        if garage_emergency := list(self.options.get("garage_emergency_entities") or []):
            self._unsubs.append(
                async_track_state_change_event(self.hass, garage_emergency, self._on_garage_emergency)
            )
        if emergency := self.options.get("emergency_entity"):
            self._unsubs.append(
                async_track_state_change_event(self.hass, [emergency], self._on_emergency_change)
            )
            if self._entity_on("emergency_entity"):
                self._set_emergency(True)
        if self.garage_emergency_wanted():
            self._on_garage_emergency()
        if self.awning_emergency_wanted():
            self._on_awning_emergency()

        self._unsubs.append(
            async_track_time_change(self.hass, self._on_midnight, hour=0, minute=0, second=10)
        )
        self._unsubs.append(
            async_track_time_interval(self.hass, self._on_tick, timedelta(minutes=1))
        )
        if self.options.get("forecast_entity") or self.options.get("weather_entity"):
            self._unsubs.append(
                async_track_time_interval(self.hass, self._refresh_forecast, timedelta(minutes=30))
            )
            self.hass.async_create_task(self._refresh_forecast())
            # The weather integration may not be ready right after a restart – try again shortly.
            self._unsubs.append(async_call_later(self.hass, 90, self._refresh_forecast))
        alarm_entities = [e for a in ALARMS if (e := self.options.get(f"alarm_{a}_entity"))]
        if frost_temp := self.options.get("frost_temp_entity"):
            alarm_entities.append(frost_temp)
        roof_entities = [
            e for e in (self.options.get("roof_window_rain_entity"), self.options.get("roof_window_wind_entity")) if e
        ]
        if roof_entities:
            self._unsubs.append(
                async_track_state_change_event(self.hass, roof_entities, self._on_roof_weather)
            )
        if (t := logic.parse_time(self.options.get("roof_window_close_time"))) and (t.hour or t.minute):
            self._unsubs.append(
                async_track_time_change(self.hass, self._on_roof_close_time, hour=t.hour, minute=t.minute, second=0)
            )
        if alarm_entities:
            self._unsubs.append(
                async_track_state_change_event(self.hass, alarm_entities, self._on_alarm_change)
            )
        watched = [
            e
            for e in (
                self.options.get("vacation_home_entity"),
                self.options.get("vacation_entity"),
                self.options.get("school_holiday_entity"),
                self.options.get("workday_entity"),
                self.options.get("workday_tomorrow_entity"),
            )
            if e
        ]
        if watched:
            self._unsubs.append(
                async_track_state_change_event(self.hass, watched, self._on_calendar_change)
            )
        if weather := self.options.get("weather_entity"):
            # Panel and card show rain/snow/clouds in the window – refresh on weather changes.
            self._unsubs.append(
                async_track_state_change_event(self.hass, [weather], self._on_weather_change)
            )
        self._unsubs.append(self.hass.bus.async_listen(EVENT_ACTION, self.open_notice.on_action))

        async def close_open(_call: ServiceCall) -> None:
            await self.open_notice.close()

        self.hass.services.async_register(DOMAIN, "close_open", close_open)
        self._unsubs.append(lambda: self.hass.services.async_remove(DOMAIN, "close_open"))
        # Recover only a persisted evening, after all alarm and emergency listeners are live.
        for ctrl in self.shutters.values():
            await ctrl.async_day_check()
            if ctrl.delay_pending:
                await ctrl.async_check_delay()
        self.storm.start()
        self.storm.update()
        self.async_update()

    async def async_unload(self) -> None:
        """Stop everything and persist runtime state."""
        self.connect_manager.close()
        for unsub in (*self._unsubs, *self._day_unsubs):
            unsub()
        self._unsubs.clear()
        self._day_unsubs.clear()
        for ctrl in self.shutters.values():
            ctrl.async_stop()
        await self._store.async_save(self._data_to_store())

    def captain_connections(self):
        """Read-only pairing and availability information, including paused links."""
        return studio.connections(self)

    def captain_outlook(self, entity):
        """Read only the windows explicitly paired with this thermostat."""
        return studio.room_outlook(self, entity)

    def captain_vacation(self, thermostat_ids):
        """Optional read-only Captain Connect capability. No partner imports."""
        cfg = studio.settings(self)
        return bool(cfg["holiday"] and not cfg["test"] and self.active and self.vacation
                    and any(sid in self.shutters and entity in thermostat_ids
                            for sid, entity in self.pairs.items()))

    def _data_to_store(self) -> dict[str, Any]:
        return {
            "connect_v3": self.connect_manager.store(),
            "studio": self.studio, "previous": self.previous, "daily": self.daily,
            "learning": self.learning, "trips": self.trips, "alerts": self.alerts,
            "journal": self.journal, "counters": self.counters,
            "scenes": self.scenes, "pairs": self.pairs,
            "flags": self.flags,
            "open_notice": self.open_notice.sent,
            "storm": self.storm.store(),
            "shutters": {sid: c.as_store() for sid, c in self.shutters.items()},
        }

    @callback
    def async_save(self) -> None:
        """Debounced persistence of runtime state."""
        self._store.async_delay_save(self._data_to_store, 5)

    @callback
    def async_update(self) -> None:
        """Notify entities and the panel."""
        async_dispatcher_send(self.hass, self.signal)
        if hasattr(self, "connect_manager"):
            self.connect_manager.changed()

    # ------------------------------------------------------------- calendar

    def _entity_on(self, key: str) -> bool:
        entity_id = self.options.get(key)
        if not entity_id:
            return False
        return state_is_on(self.hass.states.get(entity_id))

    def _entity_off(self, key: str) -> bool | None:
        """True when the entity is off, None when not configured/unavailable."""
        entity_id = self.options.get(key)
        if not entity_id:
            return None
        state = self.hass.states.get(entity_id)
        if state is None or state.state in ("unknown", "unavailable"):
            return None
        return not state_is_on(state)

    @property
    def vacation(self) -> bool:
        """The residents are travelling, so nobody is home (switch or entity)."""
        return self.flags["vacation"] or self._entity_on("vacation_entity")

    @property
    def vacation_home(self) -> bool:
        """Time off spent at home (switch or entity). It only makes every day a free day. Travelling wins."""
        return not self.vacation and (self.flags["vacation_home"] or self._entity_on("vacation_home_entity"))

    @property
    def vacation_until(self) -> datetime | None:
        """When the residents are back, as entered in 3D Captain, while its vacation counts here."""
        follower = getattr(getattr(getattr(self, "connect_manager", None), "exchange", None), "follower", None)
        until = follower.until if follower and self.vacation else None
        return dt_util.as_local(datetime.fromisoformat(until)) if until else None

    @property
    def school_holiday(self) -> bool:
        """School holidays active (switch or entity)."""
        return self.flags["school_holiday"] or self._entity_on("school_holiday_entity")

    def is_free_day(self, day: date) -> bool:
        """Weekend, public holiday or vacation, at home or away. After the day of the return the usual times count again."""
        if self.vacation_home or self.vacation and not ((back := self.vacation_until) and day > back.date()):
            return True
        today = dt_util.now().date()
        if day == today and (off := self._entity_off("workday_entity")) is not None:
            return off
        if day == today + timedelta(days=1):
            if (off := self._entity_off("workday_tomorrow_entity")) is not None:
                return off
        return logic.is_weekend(day, self.options.get("saturday_is_workday", False))

    def is_summer(self, day: date | None = None) -> bool:
        """Inside the configured summer period."""
        day = day or dt_util.now().date()
        return logic.in_period(day, self.options["summer_start"], self.options["summer_end"])

    def is_xmas(self, day: date | None = None) -> bool:
        """Inside the configured Christmas period."""
        day = day or dt_util.now().date()
        return logic.in_period(day, self.options["xmas_start"], self.options["xmas_end"])

    def area_auto(self, area: str) -> bool:
        """Area automatic switch."""
        return self.flags.get(f"auto_{area}", True)

    # ----------------------------------------------------------------- astro

    def _observer(self) -> Observer:
        cfg = self.hass.config
        return Observer(latitude=cfg.latitude, longitude=cfg.longitude, elevation=cfg.elevation or 0)

    def solar_position(self, now):
        """Share the same HA sun snapshot across all independent rules."""
        state = self.hass.states.get("sun.sun")
        if not solar.fresh(state, now, 15):
            return None, None
        if state is not getattr(self, "_solar_state", None):
            self._solar_state = state
            self._solar_angles = (solar.number(state.attributes.get("azimuth"), 0, 360),
                                  solar.number(state.attributes.get("elevation"), -90, 90))
        return self._solar_angles

    def solar_forecast(self, now, max_age):
        if (self.forecast.get("day") != dt_util.now().date().isoformat()
                or not 0 <= now - getattr(self, "_forecast_at", 0) <= max_age * 60):
            return None
        entity = self.options.get("forecast_entity") or self.options.get("weather_entity")
        state = self.hass.states.get(entity) if entity else None
        if state and state.state not in ("unknown", "unavailable"):
            return solar.temperature(self.forecast.get("max"), state.attributes.get("temperature_unit"))
        return None

    def sun_position(self, moment: datetime | None = None) -> tuple[float, float]:
        """(azimuth, elevation) in degrees."""
        observer = self._observer()
        moment = moment or dt_util.utcnow()
        return astral_sun.azimuth(observer, moment), astral_sun.elevation(observer, moment)

    def _astro(self, event: str, day: date) -> datetime | None:
        try:
            moment = getattr(astral_sun, event)(self._observer(), day, tzinfo=dt_util.UTC)
        except ValueError:
            return None
        return dt_util.as_local(moment)

    def time_at_elevation(self, elev: float, day: date, rising: bool) -> datetime | None:
        """Local time the sun passes `elev` degrees on `day`."""
        try:
            moment = astral_sun.time_at_elevation(
                self._observer(),
                elev,
                day,
                SunDirection.RISING if rising else SunDirection.SETTING,
                tzinfo=dt_util.UTC,
            )
        except ValueError:
            return None
        return dt_util.as_local(moment)

    def sun_events(self, day: date) -> dict[str, datetime | None]:
        """Sunrise/sunset/golden-hour moments with the global astro offsets."""
        up = self.options["astro_offset_up"]
        down = self.options["astro_offset_down"]
        return {
            "sunrise": logic.with_offset(self._astro("sunrise", day), up),
            "sunset": logic.with_offset(self._astro("sunset", day), down),
            "golden_morning": logic.with_offset(
                self.time_at_elevation(GOLDEN_ELEVATION, day, True), up
            ),
            "golden_evening": logic.with_offset(
                self.time_at_elevation(GOLDEN_ELEVATION, day, False), down
            ),
        }

    def compute_area_times(self, area: str, day: date) -> logic.AreaTimes:
        """Opening/closing of an area on `day`."""
        events = self.sun_events(day)
        free_open = self.is_free_day(day) or (
            self.school_holiday and self.options.get(f"{area}_school_holiday", False)
        )
        free_close = self.is_free_day(day + timedelta(days=1))
        return logic.area_times(
            area=area,
            cfg=self.options,
            day=day,
            tz=dt_util.get_default_time_zone(),
            free_open=free_open,
            free_close=free_close,
            **events,
        )

    # ------------------------------------------------------------ scheduling

    def _schedule_day(self) -> None:
        """(Re)compute today's plan and register timers."""
        for unsub in self._day_unsubs:
            unsub()
        self._day_unsubs.clear()

        today = dt_util.now().date()
        self.area_schedule = {a: self.compute_area_times(a, today) for a in AREAS}
        events = self.sun_events(today)

        # Assign stagger index per (direction, mode) group in configured order.
        groups: dict[tuple[str, str], int] = {}
        for ctrl in self.shutters.values():
            if ctrl.device_type in ("garage", "roof_window"):
                continue
            plan = ctrl.plan_day(today, events)
            ctrl._regular_close = None
            for direction, moment in (("up", plan.open), ("down", plan.close)):
                if moment is None:
                    continue
                mode = ctrl.cfg["up_mode" if direction == "up" else "down_mode"]
                index = groups.get((direction, mode), 0)
                groups[(direction, mode)] = index + 1
                delay = index * self._stagger_for(mode)
                fire_at = moment + timedelta(seconds=delay)
                fire_at += timedelta(minutes=self._random_minutes(ctrl, direction, today))
                if direction == "down":
                    ctrl._regular_close = fire_at
                if fire_at <= dt_util.now():
                    continue
                self._day_unsubs.append(
                    async_track_point_in_time(
                        self.hass,
                        _bind(ctrl.async_scheduled, direction),
                        fire_at,
                    )
                )

        for key, handler in (
            ("late_close_time", self._on_late_close),
            ("intermediate_close_time", self._on_intermediate_close),
        ):
            t = logic.parse_time(self.options.get(key))
            if t is None:
                continue
            moment = datetime.combine(today, t, tzinfo=dt_util.get_default_time_zone())
            if moment > dt_util.now():
                self._day_unsubs.append(async_track_point_in_time(self.hass, handler, moment))
        self.async_update()

    def _stagger_for(self, mode: str) -> int:
        area = mode.removesuffix("_auto")
        if area in AREAS:
            return int(self.options.get(f"{area}_stagger", 0))
        return int(self.options.get("stagger", 0))

    async def _on_midnight(self, _now: datetime) -> None:
        self._schedule_day()

    async def _on_late_close(self, _now: datetime) -> None:
        for index, ctrl in enumerate(c for c in self.shutters.values() if c.cfg["late_close"]):
            self._later(index * self.options["stagger"], ctrl.async_late_close)

    async def _on_intermediate_close(self, _now: datetime) -> None:
        targets = (c for c in self.shutters.values() if c.in_intermediate or c.delay_intermediate or c.day_intermediate)
        for index, ctrl in enumerate(targets):
            self._later(index * self.options["stagger"], ctrl.async_full_close)

    def _later(self, seconds: float, job: Callable[[], Any]) -> None:
        if seconds <= 0:
            self.hass.async_create_task(job())
            return

        async def _run(_now: datetime) -> None:
            await job()

        self._day_unsubs.append(
            async_track_point_in_time(
                self.hass, _run, dt_util.now() + timedelta(seconds=seconds)
            )
        )

    async def _on_tick(self, now: datetime) -> None:
        """Every minute: sun protection and brightness control."""
        try:
            await studio.tick(self)
        except Exception:
            _LOGGER.exception("Maintenance update failed")
        try:
            self.storm.update()
        except Exception:
            _LOGGER.exception("Weather warnings could not be read")
        self._check_brightness(now)
        for ctrl in self.shutters.values():
            if ctrl.device_type == "garage":
                await ctrl.async_check_garage()
                continue
            if ctrl.device_type == "roof_window":
                await ctrl.async_check_roof()
                continue
            await ctrl.async_check_privacy()
            await ctrl.async_day_check()
            await ctrl.async_check_delay()
            await ctrl.async_evaluate_sun()
            await ctrl.async_check_stages()
            await ctrl.async_check_insect()
        try:
            await self.open_notice.tick()
        except Exception:
            _LOGGER.exception("Open shutter reminder failed")

    @callback
    def _on_weather_change(self, _event: Event[EventStateChangedData]) -> None:
        self.async_update()

    @callback
    def _on_calendar_change(self, _event: Event[EventStateChangedData]) -> None:
        self._schedule_day()

    # ------------------------------------------------------------ brightness

    def brightness(self) -> float | None:
        """Current value of the global brightness sensor."""
        entity_id = self.options.get("brightness_entity")
        if not entity_id:
            return None
        return state_number(self.hass.states.get(entity_id))

    def _check_brightness(self, now: datetime) -> None:
        value = self.brightness()
        if value is None:
            return
        delay = timedelta(minutes=self.options["brightness_delay"])
        _, elevation = self.sun_position()
        now_t = dt_util.now().time()
        open_from = logic.parse_time(self.options.get("brightness_open_from")) or logic.parse_time("04:00")
        close_from = logic.parse_time(self.options.get("brightness_close_from")) or logic.parse_time("12:00")
        # Opening only between "open from" and "close from", closing only after "close from":
        # a passing storm cloud at noon does not close everything, a street lamp does not open at night.
        morning = open_from <= now_t < close_from

        for kind, condition in (
            ("low", value <= self.options["brightness_close"]),
            ("high", value >= self.options["brightness_open"]),
        ):
            if not condition:
                self._brightness_since[kind] = None
                continue
            since = self._brightness_since[kind] or now
            self._brightness_since[kind] = since
            if now - since < delay:
                continue
            # Darkness only closes in the evening, brightness only opens in the morning,
            # so a passing storm cloud at noon does not close everything.
            if kind == "low" and now_t >= close_from:
                self._run_brightness("down")
            elif kind == "high" and morning and elevation > -6:
                self._run_brightness("up")

    def _run_brightness(self, direction: str) -> None:
        mode_key = "up_mode" if direction == "up" else "down_mode"
        targets = [c for c in self.shutters.values() if c.cfg[mode_key] == "brightness"]
        for index, ctrl in enumerate(targets):
            if ctrl.brightness_done(direction):
                continue
            self._later(index * self.options["stagger"], _bind_async(ctrl.async_scheduled, direction))

    # ---------------------------------------------------------------- alarms

    # ------------------------------------------------------------- awnings

    def awning_guard(self) -> str | None:
        """Why awnings must stay retracted right now: wind, rain or frost (None = fine)."""
        wind = self.options.get("awning_wind_entity")
        if wind:
            state = self.hass.states.get(wind)
            value = state_number(state)
            if (value is not None and state.domain == "sensor" and value >= float(self.options["awning_wind_speed"])) or (
                state is not None and state.domain != "sensor" and state_is_on(state)
            ):
                return "wind"
        rain = self.options.get("awning_rain_entity")
        if rain:
            state = self.hass.states.get(rain)
            value = state_number(state)
            if (state is not None and state.domain == "sensor" and value is not None and value > 0) or (
                state is not None and state.domain != "sensor" and state_is_on(state)
            ):
                return "rain"
        frost = float(self.options.get("awning_frost_temp", -50))
        if frost > -50 and (temp := self.awning_temperature()) is not None and temp <= frost:
            return "frost"
        return None

    def awning_temperature(self) -> float | None:
        entity_id = self.options.get("awning_temp_entity")
        return state_number(self.hass.states.get(entity_id)) if entity_id else None

    @property
    def awnings_retracted_today(self) -> bool:
        """After the evening retract time awnings stay in until midnight."""
        return self.awning_retracted_on == dt_util.now().date()

    @callback
    def _on_awning_weather(self, _event: Event[EventStateChangedData]) -> None:
        for ctrl in self.shutters.values():
            if ctrl.device_type == "awning":
                self.hass.async_create_task(ctrl.async_evaluate_sun())

    async def _on_awning_retract_time(self, _now: datetime) -> None:
        self.awning_retracted_on = dt_util.now().date()
        for ctrl in self.shutters.values():
            if ctrl.device_type == "awning":
                await ctrl.async_evaluate_sun()

    # ------------------------------------------------------------- garage doors

    async def _on_garage_close_time(self, _now: datetime) -> None:
        for ctrl in self.shutters.values():
            if ctrl.device_type == "garage":
                await ctrl.async_garage_close("garage_close_time")

    @callback
    def _on_garage_presence(self, event: Event[EventStateChangedData]) -> None:
        new = event.data["new_state"]
        if new is None or new.state in ("unavailable", "unknown") or state_is_on(new) or new.state == "home":
            return
        # Everybody left: close the garage doors.
        for ctrl in self.garages():
            self.hass.async_create_task(ctrl.async_garage_close("garage_presence"))

    # ------------------------------------------------------------- roof windows

    def roof_guard(self) -> str | None:
        """Why roof windows must be closed right now: rain or wind (None = fine)."""
        rain = self.options.get("roof_window_rain_entity")
        if rain:
            state = self.hass.states.get(rain)
            value = state_number(state)
            if state is not None and (
                (state.domain == "sensor" and value is not None and value > 0)
                or (state.domain != "sensor" and state_is_on(state))
            ):
                return "rain"
        wind = self.options.get("roof_window_wind_entity")
        if wind:
            state = self.hass.states.get(wind)
            value = state_number(state)
            if state is not None and (
                (state.domain == "sensor" and value is not None and value >= float(self.options["roof_window_wind_speed"]))
                or (state.domain != "sensor" and state_is_on(state))
            ):
                return "wind"
        return None

    def roof_windows(self) -> list[ShutterController]:
        """All roof window controllers."""
        return [c for c in self.shutters.values() if c.device_type == "roof_window"]

    @callback
    def _on_roof_weather(self, _event: Event[EventStateChangedData]) -> None:
        for ctrl in self.roof_windows():
            self.hass.async_create_task(ctrl.async_check_roof())

    async def _on_roof_close_time(self, _now: datetime) -> None:
        for index, ctrl in enumerate(self.roof_windows()):
            self._later(index * float(self.options.get("command_gap", 0) or 0), _bind_async(ctrl.async_roof_close, "roof_close_time"))

    def garages(self) -> list[ShutterController]:
        """All garage door controllers."""
        return [c for c in self.shutters.values() if c.device_type == "garage"]

    @callback
    def _on_garage_arrival(self, event: Event[EventStateChangedData]) -> None:
        """A person comes home: open the garage doors."""
        old, new = event.data["old_state"], event.data["new_state"]
        if new is None or new.state != "home":
            return
        # Only a real arrival – not a restart or an entity becoming available again.
        if old is None or old.state in ("home", "unavailable", "unknown"):
            return
        for ctrl in self.garages():
            self.hass.async_create_task(ctrl.async_garage_open("garage_arrival"))

    @callback
    def _on_garage_condition(self, event: Event[EventStateChangedData]) -> None:
        """Open/close condition became true."""
        entity_id = event.data["entity_id"]
        old, new = event.data["old_state"], event.data["new_state"]
        if old is None or new is None:
            return
        for which in ("open", "close"):
            if self.options.get(f"garage_{which}_mode") != "trigger" or self.options.get(f"garage_{which}_entity") != entity_id:
                continue
            for ctrl in self.garages():
                if ctrl.garage_condition(which, new) and not ctrl.garage_condition(which, old):
                    if which == "open":
                        self.hass.async_create_task(ctrl.async_garage_open("garage_condition_open"))
                    else:
                        self.hass.async_create_task(ctrl.async_garage_close("garage_condition_close"))

    def garage_emergency_wanted(self) -> bool:
        """Emergency opener: any configured entity on, or (optionally) fire alarm / emergency input."""
        for entity_id in self.options.get("garage_emergency_entities") or []:
            if state_is_on(self.hass.states.get(entity_id)):
                return True
        return bool(self.options.get("garage_emergency_alarms")) and (
            self.emergency_active or bool(self.alarms_active.get("fire"))
        )

    @callback
    def _on_garage_emergency(self, _event: Event[EventStateChangedData] | None = None) -> None:
        wanted = self.garage_emergency_wanted()
        for ctrl in self.garages():
            if ctrl.garage_emergency != wanted:
                self.hass.async_create_task(ctrl.async_garage_emergency(wanted))
        self.async_update()

    # ------------------------------------------------------------- emergency

    @callback
    def _on_emergency_change(self, _event: Event[EventStateChangedData]) -> None:
        self._set_emergency(self._entity_on("emergency_entity"))

    @callback
    def _set_emergency(self, active: bool) -> None:
        """Emergency input (e.g. smoke detector): overrides everything for every shutter."""
        if active == self.emergency_active:
            return
        self.emergency_active = active
        _LOGGER.warning("Emergency input %s", "ACTIVE – all shutters to emergency position" if active else "cleared")
        for ctrl in self.shutters.values():
            # Awnings and garage doors have their own emergency settings (see below).
            if ctrl.device_type == "shutter":
                self.hass.async_create_task(ctrl.async_emergency(active))
        self._on_awning_emergency()
        self._on_garage_emergency()

    def awning_emergency_wanted(self) -> bool:
        """Awnings retract: own entities, or (optionally) the shutter emergency input / fire alarm."""
        for entity_id in self.options.get("awning_emergency_entities") or []:
            if state_is_on(self.hass.states.get(entity_id)):
                return True
        return bool(self.options.get("awning_emergency_alarms", True)) and (
            self.emergency_active or bool(self.alarms_active.get("fire"))
        )

    @callback
    def _on_awning_emergency(self, _event: Event[EventStateChangedData] | None = None) -> None:
        wanted = self.awning_emergency_wanted()
        for ctrl in self.shutters.values():
            if ctrl.device_type == "awning" and ctrl.emergency != wanted:
                self.hass.async_create_task(ctrl.async_emergency(wanted))
        self.async_update()

    def _alarm_state(self, alarm: str) -> bool:
        if alarm == "frost" and self.frost_by_temp:
            return True
        return self._entity_on(f"alarm_{alarm}_entity")

    def frost_temperature(self) -> float | None:
        """Outside temperature for frost protection / frost lock."""
        entity_id = self.options.get("frost_temp_entity")
        return state_number(self.hass.states.get(entity_id)) if entity_id else None

    def _update_frost_temp(self) -> bool:
        """Re-evaluate frost by temperature; True when the frost lock changed."""
        temp = self.frost_temperature()
        self.frost_by_temp = logic.below_limit(
            self.frost_by_temp, temp, float(self.options.get("frost_protect_below", -50))
        )
        locked = logic.below_limit(self.frost_locked, temp, float(self.options.get("frost_lock_below", -50)))
        changed = locked != self.frost_locked
        self.frost_locked = locked
        return changed

    def _read_alarms(self) -> None:
        for alarm in ALARMS:
            self.alarms_active[alarm] = self._alarm_state(alarm)

    @callback
    def _on_alarm_change(self, _event: Event[EventStateChangedData]) -> None:
        if self._update_frost_temp():
            _LOGGER.info("Frost lock %s", "active" if self.frost_locked else "cleared")
            for ctrl in self.shutters.values():
                self.hass.async_create_task(ctrl.async_frost_lock_changed(self.frost_locked))
        for alarm in ALARMS:
            new = self._alarm_state(alarm)
            if new == self.alarms_active[alarm]:
                continue
            self.alarms_active[alarm] = new
            _LOGGER.info("Alarm %s %s", alarm, "active" if new else "cleared")
            for ctrl in self.shutters.values():
                self.hass.async_create_task(ctrl.async_alarm_changed(alarm, new))
        self._on_awning_emergency()
        self._on_garage_emergency()

    def alarms_for(self, ctrl: ShutterController) -> list[str]:
        """Active alarms of the house. A hail warning only counts for covers that react to it."""
        return [a for a, on in self.alarms_active.items() if on and (a != "hail" or ctrl.alarm == "hail")]

    def alarm_level(self, alarm: str) -> int:
        """Configured target level for an alarm."""
        return int(self.options[f"alarm_{alarm}_level"])

    # -------------------------------------------------------- group commands

    def members(self, area: str) -> list[ShutterController]:
        """Shutters of an area ('all' for every shutter)."""
        shutters = [c for c in self.shutters.values() if c.device_type == "shutter"]
        if area == "all":
            return shutters
        return [c for c in shutters if c.belongs_to(area)]

    async def async_command(self, action: str, area: str = "all", device_type: str = "shutter") -> None:
        """open | close | sun_protect | auto | manual for an area (shutters) or all awnings / garage doors."""
        if device_type != "shutter":
            # Awnings and garage doors have no areas and no group devices: all of the type.
            devices = [c for c in self.shutters.values() if c.device_type == device_type]
            for index, ctrl in enumerate(devices):
                if action == "manual":
                    await ctrl.async_pause(None)
                elif action == "auto":
                    await ctrl.async_resume()
                elif action in ("open", "close"):
                    self._later(index * float(self.options.get("command_gap", 0) or 0), _bind_async(ctrl.async_command, action))
            self.async_update()
            return
        if action == "manual":
            for ctrl in self.members(area):
                await ctrl.async_pause(None)
            self.async_update()
            return
        targets = [c for c in self.members(area) if not c.manual_only or action == "auto"]
        stagger = self._stagger_for(area) if area in AREAS else self.options["stagger"]
        for index, ctrl in enumerate(targets):
            self._later(index * stagger, _bind_async(ctrl.async_command, action))

    def command_room(self, action: str, covers: list[str]) -> int:
        """Move the given shutters like a group command: staggered, checked, without manual-only ones."""
        targets = [c for c in self.members("all") if c.cover_entity in covers and not c.manual_only]
        for index, ctrl in enumerate(targets):
            self._later(index * float(self.options["stagger"]), _bind_async(ctrl.async_command, action))
        return len(targets)

    async def async_set_flag(self, flag: str, value: bool) -> None:
        """Hub switches."""
        self.flags[flag] = value
        if value and flag in ("vacation", "vacation_home"):
            self.flags["vacation_home" if flag == "vacation" else "vacation"] = False
        if flag == "master" and not value:
            for ctrl in self.shutters.values():
                ctrl._cancel_day()
                ctrl._cancel_evening()
        self.async_save()
        if flag in ("vacation", "vacation_home", "school_holiday"):
            self._schedule_day()
        self.async_update()

    # ----------------------------------------------------------------- info

    def next_area_event(self, area: str, direction: str) -> datetime | None:
        """Today's (or tomorrow's) open/close moment of an area."""
        now = dt_util.now()
        today = self.area_schedule.get(area)
        if today is None:
            return None
        moment = today.open if direction == "up" else today.close
        if moment and moment > now:
            return moment
        tomorrow = self.compute_area_times(area, now.date() + timedelta(days=1))
        return tomorrow.open if direction == "up" else tomorrow.close

    def summary(self) -> dict[str, Any]:
        """Hub info for the status sensor and the panel."""
        azimuth, elevation = self.sun_position()
        today = dt_util.now().date()
        return {
            "free_day": self.is_free_day(today),
            "free_tomorrow": self.is_free_day(today + timedelta(days=1)),
            "vacation": self.vacation,
            "vacation_home": self.vacation_home,
            "vacation_until": _iso(self.vacation_until),
            "school_holiday": self.school_holiday,
            "summer": self.is_summer(),
            "xmas": self.is_xmas(),
            "sun_azimuth": round(azimuth, 1),
            "sun_elevation": round(elevation, 1),
            "alarms": [a for a, on in self.alarms_active.items() if on],
            "areas": {
                area: {
                    "open": _iso(self.next_area_event(area, "up")),
                    "close": _iso(self.next_area_event(area, "down")),
                    "auto": self.area_auto(area),
                }
                for area in AREAS
            },
            "shutter_count": len(self.shutters),
            "accent": self.options.get("accent", "amber"),
            # Panel design (dark / light / auto) – the dashboard card follows it with design "auto".
            "panel_theme": self.options.get("panel_theme", "dark"),
            "weather": self._weather_state(),
            "forecast": self.forecast,
            "master": self.active,
            "emergency": self.emergency_active,
            "awning_guard": self.awning_guard(),
            "roof_guard": self.roof_guard(),
            "warning": self.storm.info(),
            "frost_locked": self.frost_locked,
            "frost_temp": self.frost_temperature(),
            "open_notice": self.open_notice.names(),
        }

    # ------------------------------------------------------- master switch

    @property
    def active(self) -> bool:
        """Main switch: automation as a whole on/off (alarms keep working)."""
        return self.flags.get("master", True)

    # ------------------------------------------------------- presence simulation

    def _random_minutes(self, ctrl: ShutterController, direction: str, day: date) -> float:
        """Daily random shift of scheduled moves (only on vacation if configured)."""
        max_minutes = int(self.options.get("random_offset", 0))
        if not max_minutes:
            return 0.0
        if self.options.get("random_only_vacation", True) and not self.vacation:
            return 0.0
        return logic.random_offset_minutes(f"{day.isoformat()}|{ctrl.cover_entity}|{direction}", max_minutes)

    # ------------------------------------------------------- command queue

    async def async_cover_call(
        self, service: str, data: dict[str, Any], *, checked: bool = False,
        domain: str = "cover", guard: Callable[[], bool] | None = None,
    ) -> bool:
        """Send one cover command, keeping the configured gap to the previous one.

        Commands that did not come from a shutter controller (group covers) are checked
        against the lockout protection of every managed shutter here. `domain` other than
        "cover" is used for the My button of a drive (button, script, scene) – same queue.
        """
        async with self._cmd_lock:
            gap = float(self.options.get("command_gap", 0) or 0)
            wait = self._last_cmd + gap - time.monotonic()
            if wait > 0:
                await asyncio.sleep(wait)
            # State can change while waiting for the queue or radio gap.
            if guard is not None and not guard():
                return False
            if not checked:
                ctrl = next((c for c in self.shutters.values() if c.cover_entity == data.get("entity_id")), None)
                target = {"open_cover": 100, "close_cover": 0, "set_cover_position": data.get("position")}.get(service)
                if ctrl is not None and target is not None and ctrl.lockout_blocks(int(target)):
                    _LOGGER.info("%s: lockout – group command %s skipped", ctrl.name, service)
                    ctrl.pending = True
                    ctrl.state = "window_locked"
                    ctrl.reason = "window_lockout"
                    self.async_update()
                    return False
                if ctrl is not None and target is not None:
                    # Drives without position feedback only know where they are from our commands.
                    ctrl.note_external_move(int(target))
                    ctrl.note_origin("group")
            self._own_call = True
            try:
                await self.hass.services.async_call(domain, service, data, blocking=False)
            finally:
                self._own_call = False
            self._last_cmd = time.monotonic()
            if not checked and ctrl is not None and target is not None:
                operations.record(self, ctrl, "sent", target, "group")
            return True

    @callback
    def _on_service_call(self, event: Event) -> None:
        """Remember who else commands a managed cover: explains manual mode later."""
        if self._own_call or event.data.get("domain") != "cover":
            return
        ids = (event.data.get("service_data") or {}).get("entity_id") or ()
        ids = {ids} if isinstance(ids, str) else set(ids)
        hit = [c for c in self.shutters.values() if c.cover_entity in ids]
        if hit:
            cause = by_hand.origin(self.hass, event.context)
            for ctrl in hit:
                ctrl.note_origin(*cause)

    # ------------------------------------------------------- weather forecast

    async def async_hourly(self):
        entity = self.options.get("forecast_entity") or self.options.get("weather_entity")
        self._hourly = []
        if not entity or not studio.settings(self)["connect_weather"]:
            return
        try:
            response = await self.hass.services.async_call(
                "weather", "get_forecasts", {"entity_id": entity, "type": "hourly"},
                blocking=True, return_response=True,
            )
            state = self.hass.states.get(entity)
            now = dt_util.now().timestamp()
            if state and studio.settings(self)["connect_weather"]:
                self._hourly = outlook.hours(response[entity]["forecast"], state.attributes.get("temperature_unit"), now)
                self._hourly_at = now
        except Exception as err:
            _LOGGER.debug("Optional hourly outlook unavailable: %s", err)

    async def _refresh_forecast(self, _now: datetime | None = None) -> None:
        """Today's maximum temperature and condition from the weather entity."""
        # Not every weather integration offers forecasts – a separate entity can be chosen.
        entity_id = self.options.get("forecast_entity") or self.options.get("weather_entity")
        if not entity_id:
            return
        if studio.settings(self)["connect_weather"]:
            await self.async_hourly()
        try:
            resp = await self.hass.services.async_call(
                "weather",
                "get_forecasts",
                {"entity_id": entity_id, "type": "daily"},
                blocking=True,
                return_response=True,
            )
            days = (resp or {}).get(entity_id, {}).get("forecast") or []
        except Exception as err:  # noqa: BLE001 - weather providers fail in many ways
            _LOGGER.debug("Forecast for %s not available: %s", entity_id, err)
            return
        today = days[0] if days and isinstance(days[0], dict) else {}
        self._forecast_at = dt_util.utcnow().timestamp() if today.get("datetime") else 0
        for ctrl in self.shutters.values():
            if ctrl.solar_rules and any(r["forecast"] and r["forecast_temp"] for r in ctrl.solar_rules.values()):
                ctrl._schedule_solar(0.5)
        self.forecast = {"day": str(today.get("datetime") or dt_util.now().date())[:10], "max": today.get("temperature"), "condition": today.get("condition")}
        self.async_update()

    def _weather_state(self) -> str | None:
        """Condition of the configured weather entity (rainy, snowy, cloudy …)."""
        entity_id = self.options.get("weather_entity")
        state = self.hass.states.get(entity_id) if entity_id else None
        if state is None or state.state in ("unknown", "unavailable"):
            return None
        return state.state


def _iso(moment: datetime | None) -> str | None:
    return moment.isoformat() if moment else None


def _bind(func: Callable[[str], Any], arg: str) -> Callable[[datetime], Any]:
    """Wrap an async `func(arg)` as a point-in-time callback."""

    async def _run(_now: datetime) -> None:
        await func(arg)

    return _run


def _bind_async(func: Callable[[str], Any], arg: str) -> Callable[[], Any]:
    def _job():
        return func(arg)

    return _job
