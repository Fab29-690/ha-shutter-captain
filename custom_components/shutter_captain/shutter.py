"""Controller for a single shutter: automation, window logic, sun protection, alarms."""

from __future__ import annotations

from collections.abc import Callable
from datetime import date, datetime, timedelta
import logging
from typing import TYPE_CHECKING, Any

from homeassistant.components.cover import CoverEntityFeature
from homeassistant.const import STATE_UNAVAILABLE, STATE_UNKNOWN
from homeassistant.core import Event, EventStateChangedData, State, callback
from homeassistant.helpers.event import (
    async_call_later,
    async_track_point_in_time,
    async_track_state_change_event,
)
from homeassistant.util import dt as dt_util

from . import by_hand, captains, coordination, logic, operations, studio
from .by_hand import HandMixin
from .day_runtime import DayMixin
from .solar_runtime import SolarMixin, SOLAR_STATES
from .evening import EveningMixin
from .const import (
    ALARM_PRIORITY,
    AREAS,
    DOMAIN,
    STATE_BLOCKED,
    STATE_EMERGENCY,
    STATE_FROST_LOCK,
    STATE_INSECT,
    STATE_MY,
    STATE_OPEN_PARTLY,
    STATE_PRIVACY,
    WINDOW_PROFILE_SETTINGS,
    STATE_DOWN,
    STATE_HEAT,
    STATE_INTERMEDIATE,
    STATE_LOCKED,
    STATE_MANUAL,
    STATE_NONE,
    STATE_PAUSED,
    STATE_SUN,
    STATE_TRIGGERED,
    STATE_UP,
)

if TYPE_CHECKING:
    from .hub import ShutterHub

_LOGGER = logging.getLogger(__name__)

ON_STATES = {"on", "open", "opened", "true", "1", "tilted", "tilt", "gekippt", "offen"}
TILT_STATES = {"tilted", "tilt", "gekippt"}
DAY_STATES = (STATE_UP, STATE_SUN, STATE_HEAT)
# Moves that still run while the lock entity is on: explicit commands, buttons and safety.
_LOCK_EXEMPT = {
    "emergency", "alarm_fire", "resumed", "vent_button", "privacy_button", "my_button",
    # awnings retract on wind, rain and frost in any case (damage)
    "awning_wind", "awning_rain", "awning_frost", "awning_warning",
}
# The My button of a drive is used when the target is at most this far from the My position.
MY_BUTTON_RANGE = 15
# Slats are sent at the latest this long after a height command ("slats after height").
TILT_FALLBACK_SECONDS = 180


def _lock_exempt(reason: str | None) -> bool:
    reason = reason or ""
    return reason in _LOCK_EXEMPT or reason.startswith("command_")


def _tilt_value(value: Any) -> int | None:
    """Slat angle from a field (-1 = do not change)."""
    try:
        tilt = int(value)
    except (TypeError, ValueError):
        return None
    return tilt if tilt >= 0 else None


def state_is_on(state: State | None) -> bool:
    """Generic truthiness of an entity state."""
    if state is None:
        return False
    return str(state.state).lower() in ON_STATES


def state_condition(state: State | None, op: str, value: Any = None) -> bool:
    """One user condition (on/off/gt/lt/eq/ne) on an entity state."""
    raw = None
    if state is not None:
        raw = state.state
        if state.domain == "climate":
            raw = state.attributes.get("current_temperature", raw)
        elif state.domain == "weather" and op in ("gt", "lt"):
            raw = state.attributes.get("temperature", raw)
    return logic.condition_met(raw, op, value)


def state_number(state: State | None) -> float | None:
    """Numeric value of a sensor, weather or climate entity."""
    if state is None or state.state in (STATE_UNAVAILABLE, STATE_UNKNOWN):
        return None
    if state.domain == "weather":
        value = state.attributes.get("temperature")
    elif state.domain == "climate":
        value = state.attributes.get("current_temperature")
    else:
        value = state.state
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


class ShutterController(HandMixin, EveningMixin, DayMixin, SolarMixin):
    """Everything one shutter does on its own."""

    def __init__(self, hub: ShutterHub, subentry_id: str, title: str, cfg: dict[str, Any]) -> None:
        self.hub = hub
        self.hass = hub.hass
        self.subentry_id = subentry_id
        # A window profile fixes the window fields, so contradicting combinations cannot happen.
        profile = WINDOW_PROFILE_SETTINGS.get(cfg.get("window_profile", "custom"))
        self.cfg = {**cfg, **profile} if profile else cfg
        self.cover_entity: str = cfg["cover_entity"]
        self.name: str = cfg.get("name") or title

        self._init_hand()
        self._init_delay()
        self._init_day()
        self._init_solar()

        # automation switches
        self.auto_up = True
        self.auto_down = True
        self.auto_sun = True

        # runtime state
        self.state = STATE_NONE
        self.reason = "start"
        self._reason_before = None
        self.desired_state: str | None = None
        self.desired_level: int | None = None
        self.desired_tilt: int | None = None
        self.manual = False
        self.manual_until: datetime | None = None
        self.paused = False
        self.fire_latched = False
        self.alarm: str | None = None
        self.pending = False
        self.last_move: datetime | None = None
        self.plan_today = logic.AreaTimes(None, None)
        self.plan_tomorrow = logic.AreaTimes(None, None)

        self._expected: int | None = None
        self._stood: int | None = None  # last height reported at rest, kept through an outage
        self._command_until: datetime | None = None
        self._pending_tilt: int | None = None
        self._sun_flags: dict[str, bool] = {"out_temp": False, "in_temp": False, "light": False}
        self._sun_end_since: datetime | None = None
        self._sun_start_since: datetime | None = None
        self.emergency = False
        # closing stages
        self._stage1_at: datetime | None = None
        self._stage2_for: datetime | None = None
        self._dark_since: datetime | None = None
        self._open_since: datetime | None = None
        # second opening stage
        self._open1_at: datetime | None = None
        self._bright_since: datetime | None = None
        # insect protection: once a day fully up and back (stored, so no second run after a restart)
        self._insect_day: date | None = None
        self._top_day: date | None = None
        self._insect_back: tuple[int, int | None, str] | None = None
        self._insect_unsub: Callable[[], None] | None = None
        # garage doors: emergency opener (escape route) and the light timer
        self.garage_emergency = False
        self.garage_venting = False
        self._light_off: Callable[[], None] | None = None
        self._sun_checks: dict[str, Any] = {}
        self._last_window = "closed"
        # weather warning this awning or roof window has taken cover from, and hail the user overruled
        self._warned: float | None = None
        self._hail_ignored: float | None = None
        self._brightness_day: dict[str, date] = {}
        self._unsubs: list[Callable[[], None]] = []
        self._window_timer: Callable[[], None] | None = None
        self._vent_timer: Callable[[], None] | None = None
        # privacy by entity: active stage (level or None = height unchanged, tilt) and where a
        # manually moved shutter goes back to afterwards
        self._privacy_on: tuple[int | None, int | None] | None = None
        self._privacy1 = False
        self._privacy_back: tuple[int, int | None] | None = None
        # lock entity: an automatic move was held back and is caught up afterwards
        self._lock_pending = False
        self._lock_timer: Callable[[], None] | None = None
        # move check: target, retries left
        self._verify_generation = 0
        self._verify_target: int | None = None
        self._verify_left = 0
        self._verify_unsub: Callable[[], None] | None = None
        # drives without position feedback: the position we sent last
        self._assumed: int | None = None
        self._tilt_timer: Callable[[], None] | None = None

    # ---------------------------------------------------------- persistence

    def restore(self, data: dict[str, Any]) -> None:
        """Restore runtime state saved before a restart/reload."""
        if not data:
            return
        self._restore_delay(data.get("evening"))
        self._restore_day(data.get("day_control"))
        self.auto_up = data.get("auto_up", True)
        self.auto_down = data.get("auto_down", True)
        self.auto_sun = data.get("auto_sun", True)
        self.manual = data.get("manual", False)
        self.paused = data.get("paused", False)
        self.manual_until = _parse_dt(data.get("manual_until"))
        self.fire_latched = data.get("fire_latched", False)
        self.desired_state = data.get("desired_state")
        self.desired_level = data.get("desired_level")
        self.desired_tilt = data.get("desired_tilt")
        self.state = data.get("state", STATE_NONE)
        self.last_move = _parse_dt(data.get("last_move"))
        self._expected = data.get("expected")
        self._open1_at = _parse_dt(data.get("open1_at"))
        self._insect_day = _parse_date(data.get("insect_day"))
        self._top_day = _parse_date(data.get("top_day"))
        back = data.get("insect_back")
        if isinstance(back, list) and len(back) == 3 and back[0] is not None:
            self._insect_back = (int(back[0]), back[1], str(back[2]))
        privacy_back = data.get("privacy_back")
        if isinstance(privacy_back, list) and len(privacy_back) == 2 and privacy_back[0] is not None:
            self._privacy_back = (int(privacy_back[0]), privacy_back[1])
        self._lock_pending = bool(data.get("lock_pending", False))
        assumed = data.get("assumed")
        self._assumed = int(assumed) if isinstance(assumed, (int, float)) else None
        stood = data.get("stood")
        self._stood = stood if type(stood) is int else None
        self._manual_info = by_hand.load(data.get("manual_info"))
        self._warned = _stamp(data.get("warned"))
        self._hail_ignored = _stamp(data.get("hail_ignored"))
        self._restore_solar(data.get("solar"))
        before = data.get("reason")
        self._reason_before = before if isinstance(before, str) and before else None

    @property
    def shown_reason(self) -> str:
        """Last known reason for display and partners.

        Decisions use `reason`, which stays "start" after a restart until something happens.
        """
        return self._reason_before if self.reason == "start" and self._reason_before else self.reason

    def as_store(self) -> dict[str, Any]:
        """Data for the hub's Store."""
        return {
            **({"solar": self._solar_store()} if self.solar_rules else {}),
            **({"day_control": self._day_store()} if self._day_rules else {}),
            **({"evening": self._delay_store()} if self.delay_enabled else {}),
            "auto_up": self.auto_up,
            "auto_down": self.auto_down,
            "auto_sun": self.auto_sun,
            "manual": self.manual,
            "paused": self.paused,
            "manual_until": _iso(self.manual_until),
            "manual_info": self.manual_info,
            "fire_latched": self.fire_latched,
            "desired_state": self.desired_state,
            "desired_level": self.desired_level,
            "desired_tilt": self.desired_tilt,
            "state": self.state,
            "last_move": _iso(self.last_move),
            "expected": self._expected,
            "warned": self._warned,
            "hail_ignored": self._hail_ignored,
            "stood": self._stood,
            "open1_at": _iso(self._open1_at),
            "insect_day": self._insect_day.isoformat() if self._insect_day else None,
            "top_day": self._top_day.isoformat() if self._top_day else None,
            "insect_back": list(self._insect_back) if self._insect_back else None,
            "privacy_back": list(self._privacy_back) if self._privacy_back else None,
            "lock_pending": self._lock_pending,
            "assumed": self._assumed,
            "reason": self.shown_reason,
        }

    def _changed(self) -> None:
        self.hub.async_save()
        self.hub.async_update()

    # ---------------------------------------------------------------- start

    @callback
    def async_start(self) -> None:
        """Begin listening once Home Assistant runs."""
        self._unsubs.append(
            async_track_state_change_event(self.hass, [self.cover_entity], self._on_cover_change)
        )
        if self.device_type == "garage":
            cover = self.hass.states.get(self.cover_entity)
            if cover is not None and not self._garage_is_closed(cover):
                self._open_since = dt_util.utcnow()
            self.state = STATE_DOWN if cover is None or self._garage_is_closed(cover) else STATE_UP
            return
        if self.device_type == "roof_window":
            position = self.position
            closed = position is None or position <= int(self.cfg["close_level"]) + self._tolerance()
            self._open_since = None if closed else dt_util.utcnow()
            self.state = STATE_DOWN if closed else STATE_UP
            return
        if self._insect_back is not None:
            # Restarted during the insect run: go back to where the shutter was.
            self._insect_unsub = async_call_later(self.hass, 30, self._insect_return)
        window_entities = [e for e in (self.cfg.get("window_entity"), self.cfg.get("tilt_entity")) if e]
        if window_entities:
            self._unsubs.append(
                async_track_state_change_event(self.hass, window_entities, self._on_window_change)
            )
        self._listen_delay()
        self._listen_day()
        self._listen_solar()
        self._last_window = self.window_state()
        if lock := self.cfg.get("lock_entity"):
            self._unsubs.append(async_track_state_change_event(self.hass, [lock], self._on_lock_change))
        privacy_entities = [e for e in (self.cfg.get("privacy_entity"), self.cfg.get("privacy2_entity")) if e]
        if privacy_entities and self.device_type == "shutter":
            self._unsubs.append(
                async_track_state_change_event(self.hass, privacy_entities, self._on_privacy_change)
            )
        # Privacy that is already on at start: remembered, but nothing moves at start-up.
        self._privacy_on = self.privacy_target()
        if self._lock_pending and not self._locked():
            # The lock ended while Home Assistant was down: catch up a little after the start.
            self._lock_timer = async_call_later(self.hass, 30, self._lock_release_cb)

        active = {a for a in ALARM_PRIORITY if self.hub.alarms_active.get(a) and self._alarm_enabled(a)}
        self.alarm = next((a for a in ALARM_PRIORITY if a in active), None)

        if self.desired_state is None:
            self._infer_desired()
        position = self.position
        if self._expected is None:
            self._expected = position
        if not self.cfg.get("no_position"):
            # The first heights after a restart may be wrong: remember where it stood until they last.
            self._start_settle(position)
        if position is not None and (self._stood is None or self._as_known(position)):
            self._stood = position
        # Window open and shutter not where the automation wants it: show why.
        if (
            self._last_window != "closed"
            and position is not None
            and self.desired_level is not None
            and abs(position - int(self.desired_level)) > self._tolerance()
            and not logic.move_allowed(self.cfg["lockout"], position, int(self.desired_level), True)
        ):
            self.pending = True
            self.state = STATE_LOCKED
            self.reason = "window_lockout"

    def _infer_desired(self) -> None:
        """Guess where the automation would be right now (no movement)."""
        today = dt_util.now().date()
        events = self.hub.sun_events(today)
        self.plan_day(today, events)
        now = dt_util.now()
        opened, closed = self.plan_today.open, self.plan_today.close
        if opened and closed and opened <= now < closed:
            self.desired_state, self.desired_level = STATE_UP, self.cfg["open_level"]
        else:
            self.desired_level, self.desired_state = self._close_target()
        self.state = self.desired_state

    @callback
    def async_stop(self) -> None:
        """Cancel listeners and timers."""
        self._delay_stopped = True
        self._stop_day_timer()
        if self._solar_timer:
            self._solar_timer()
            self._solar_timer = None
        self._stop_delay_timer()
        self._stop_settle()
        for unsub in self._unsubs:
            unsub()
        self._unsubs.clear()
        self._cancel_window_timer()
        self._cancel_vent_timer()
        self._cancel_verify()
        self._cancel_tilt_timer()
        if self._lock_timer:
            self._lock_timer()
            self._lock_timer = None
        if self._insect_unsub:
            self._insect_unsub()
            self._insect_unsub = None
        if self._light_off:
            self._light_off()
            self._light_off = None

    # ---------------------------------------------------------------- facts

    @property
    def position(self) -> int | None:
        """Current cover position (0 = closed, 100 = open)."""
        state = self.hass.states.get(self.cover_entity)
        if self.cfg.get("no_position"):
            # Drive without position feedback (e.g. Somfy RTS): the position we sent last.
            if state is None or state.state == STATE_UNAVAILABLE:
                return None
            if self._assumed is not None:
                return self._assumed
            if state.state in ("open", "closed"):
                return 100 if state.state == "open" else 0
            return int(self.cfg["open_level"])
        if state is None or state.state in (STATE_UNAVAILABLE, STATE_UNKNOWN):
            return None
        pos = state.attributes.get("current_position")
        if pos is not None:
            try:
                return int(pos)
            except (TypeError, ValueError, OverflowError):
                return None
        if state.state == "open":
            return 100
        if state.state == "closed":
            return 0
        return None

    @property
    def tilt(self) -> int | None:
        """Current slat tilt, if the cover has one."""
        state = self.hass.states.get(self.cover_entity)
        if state is None:
            return None
        return state.attributes.get("current_tilt_position")

    def window_state(self) -> str:
        """closed | open | tilted."""
        tilt_entity = self.cfg.get("tilt_entity")
        if tilt_entity and state_is_on(self.hass.states.get(tilt_entity)):
            return "tilted"
        window_entity = self.cfg.get("window_entity")
        if window_entity:
            state = self.hass.states.get(window_entity)
            # Unknown (e.g. right after a restart) is NOT "closed": the lockout must hold.
            if state is None or state.state in (STATE_UNAVAILABLE, STATE_UNKNOWN):
                return "unknown"
            if str(state.state).lower() in TILT_STATES:
                return "tilted"
            if state_is_on(state):
                return "open"
        return "closed"

    def lockout_blocks(self, target: int, current: int | None = None) -> bool:
        """Lockout protection: would a move to `target` go down while the window/door is not closed?"""
        if not self.cfg.get("window_entity") and not self.cfg.get("tilt_entity"):
            return False
        current = self.position if current is None else current
        # Unknown height: assume fully open so only a full opening is certainly safe.
        # Position tolerance must never authorize an actual downward command.
        if current is None:
            current = 100
        if target >= current:
            return False
        if self.window_state() == "closed":
            return False
        return not logic.move_allowed(self.cfg["lockout"], current, target, True)

    @property
    def device_type(self) -> str:
        """shutter | awning | garage | roof_window."""
        return self.cfg.get("device_type", "shutter")

    @property
    def manual_only(self) -> bool:
        """'manual' mode: group commands never move it."""
        return "manual" in (self.cfg["up_mode"], self.cfg["down_mode"])

    @property
    def in_intermediate(self) -> bool:
        """Currently parked in the intermediate position."""
        return self.desired_state == STATE_INTERMEDIATE

    def belongs_to(self, area: str) -> bool:
        """Member of an area group (group devices, area buttons, panel filter).

        An explicitly chosen area wins; "auto" falls back to the time profiles used
        for opening/closing, so a shutter with opening switched off stays in its room.
        """
        chosen = self.cfg.get("area", "auto")
        if chosen != "auto":
            return chosen == area
        return any(
            self.cfg[k].removesuffix("_auto") == area for k in ("up_mode", "down_mode")
        )

    def area(self) -> str | None:
        """Main area (for grouping in the panel)."""
        return logic.control_area(self.cfg, AREAS)

    def _opt(self, key: str) -> Any:
        """Global setting – awnings and garage doors have their own copy of the shared ones."""
        own = f"{self.device_type}_{key}"
        if self.device_type in ("awning", "garage", "roof_window") and own in self.hub.options:
            return self.hub.options[own]
        return self.hub.options[key]

    def _alarm_enabled(self, alarm: str) -> bool:
        # Awnings have their own wind/rain/frost sensors and emergency settings,
        # garage doors their emergency opener – the shutter alarms do not apply to them.
        if self.device_type in ("awning", "garage", "roof_window"):
            return False
        if alarm == "hail":
            ignored = self._hail_ignored is not None and self._hail_ignored == self.hub.storm.hail_since
            return self.hail_action != "off" and not ignored
        return bool(self.cfg.get(f"alarm_{alarm}"))

    @property
    def hail_action(self) -> str:
        """What a hail warning does with this shutter: off, up or down."""
        return self.cfg.get("hail_action", "off") if self.device_type == "shutter" else "off"

    def _alarm_level(self, alarm: str) -> int:
        if alarm == "hail":
            return self._open_level() if self.hail_action == "up" else int(self.cfg["close_level"])
        return self.hub.alarm_level(alarm)

    def _frost_lock_active(self) -> bool:
        """Frost lock: below the lock temperature this shutter is not moved automatically (frozen)."""
        return self.device_type == "shutter" and bool(self.cfg.get("frost_lock")) and self.hub.frost_locked

    def _locked(self) -> bool:
        """Lock entity on (e.g. window cleaning, actuator lock): no automatic command."""
        entity = self.cfg.get("lock_entity")
        if not entity or self.device_type not in ("shutter", "awning"):
            return False
        # An unavailable lock entity never locks.
        return state_is_on(self.hass.states.get(entity))

    def _has_tilt(self) -> bool:
        state = self.hass.states.get(self.cover_entity)
        features = int(state.attributes.get("supported_features", 0)) if state is not None else 0
        return bool(features & CoverEntityFeature.SET_TILT_POSITION)

    def _keep_height(self, state: str) -> bool:
        """'Height unchanged' for this state: only the slats move (venetian blinds that stay down)."""
        key = {
            STATE_UP: "open_keep_height",
            STATE_DOWN: "close_keep_height",
            STATE_INTERMEDIATE: "close_keep_height",
            STATE_SUN: "sun_keep_height",
        }.get(state)
        return bool(key and self.device_type == "shutter" and self.cfg.get(key) and self._has_tilt())

    # ------------------------------------------------------------ privacy

    def _sun_in_front(self) -> bool:
        """Sun in front of this window (elevation and direction of the sun protection)."""
        if self.solar_rules:
            azimuth, elevation = self.hub.solar_position(dt_util.utcnow().timestamp())
            return (azimuth is not None and elevation is not None
                    and elevation >= float(self._opt("sun_end_elevation"))
                    and logic.azimuth_in_range(azimuth, *self.solar_window))
        azimuth, elevation = self.hub.sun_position()
        return elevation >= float(self._opt("sun_end_elevation")) and logic.azimuth_in_range(
            azimuth, self.cfg["azimuth"], self.cfg["azimuth_range"]
        )

    def privacy_target(self) -> tuple[int | None, int | None] | None:
        """Active privacy stage: (level, tilt); level None = height unchanged. None = off."""
        if self.device_type != "shutter":
            return None
        cfg = self.cfg
        # Stage 2 has priority over stage 1 and also works without it.
        if (entity2 := cfg.get("privacy2_entity")) and state_is_on(self.hass.states.get(entity2)):
            return int(cfg.get("privacy2_level", 0)), _tilt_value(cfg.get("privacy2_tilt"))
        entity = cfg.get("privacy_entity")
        if not entity:
            self._privacy1 = False
            return None
        state = self.hass.states.get(entity)
        if state is not None and state.state not in (STATE_UNAVAILABLE, STATE_UNKNOWN):
            # An unavailable entity keeps the last known state (no move on a short dropout).
            self._privacy1 = state_is_on(state) != bool(cfg.get("privacy_invert"))
        if not self._privacy1:
            return None
        if cfg.get("privacy_sun") and self._sun_in_front():
            return int(cfg.get("privacy_sun_level", 0)), _tilt_value(cfg.get("privacy_sun_tilt"))
        level = None if cfg.get("privacy_keep_height") else int(cfg.get("privacy_level", 30))
        return level, _tilt_value(cfg.get("privacy_tilt"))

    def _with_privacy(self, level: int, tilt: int | None, current: int | None) -> tuple[int, int | None, bool]:
        """Privacy on top of an automation target: the more closed height wins, privacy slats win."""
        return logic.privacy_overlay(level, tilt, self._privacy_on, current)

    def _privacy_blocked(self) -> bool:
        return (
            self.emergency or self.alarm is not None or self.fire_latched or self._frost_lock_active()
            or not self.hub.active or self._insect_back is not None
        )

    @callback
    def _on_privacy_change(self, _event: Event[EventStateChangedData]) -> None:
        self.hass.async_create_task(self.async_check_privacy())

    async def async_check_privacy(self) -> None:
        """Privacy entity (or the sun in front of the window) changed – runs on change and every minute."""
        if self.device_type != "shutter":
            return
        target = self.privacy_target()
        if target == self._privacy_on:
            return
        before, self._privacy_on = self._privacy_on, target
        if self._privacy_blocked():
            # Applied with the next automation move (alarm over, frost lock over …).
            self.hub.async_update()
            return
        if self._locked():
            self._lock_pending = True
            self.state = STATE_BLOCKED
            self._set_reason("blocked_lock")
            return
        if target is not None:
            await self._privacy_enter(first=before is None)
        else:
            await self._privacy_leave()

    async def _privacy_enter(self, *, first: bool) -> None:
        """Move to the privacy position – also after the evening close or a manual move."""
        current = self.position
        if current is None:
            return
        manual = self._manual_active()
        if first and manual:
            self._privacy_back = (current, self.tilt)
        if manual or self.desired_level is None:
            base_level, base_tilt = current, None
        else:
            base_level, base_tilt = int(self.desired_level), self.desired_tilt
        level, tilt, _ = self._with_privacy(base_level, base_tilt, current)
        if await self._move(level, tilt, reason="privacy_on"):
            self.state = STATE_PRIVACY
            self._set_reason("privacy_on")

    async def _privacy_leave(self) -> None:
        """Privacy over: back to what the automation wants now (or where a manually moved shutter was)."""
        back, self._privacy_back = self._privacy_back, None
        if self._manual_active():
            if back is not None and await self._move(back[0], back[1], force=True, reason="privacy_off"):
                self.state = STATE_MANUAL
            self._set_reason("privacy_off")
            return
        if self.desired_state is None:
            self._infer_desired()
        await self._apply(
            int(self.desired_level if self.desired_level is not None else self.cfg["open_level"]),
            self.desired_state or STATE_UP,
            tilt=self.desired_tilt,
            reason="privacy_off",
        )
        await self.async_evaluate_sun()

    # ------------------------------------------------------------ lock entity

    @callback
    def _on_lock_change(self, event: Event[EventStateChangedData]) -> None:
        new = event.data["new_state"]
        if new is None or new.state in (STATE_UNAVAILABLE, STATE_UNKNOWN):
            return
        if self._lock_timer:
            self._lock_timer()
            self._lock_timer = None
        if self._locked():
            if not (self.emergency or self.alarm or self.fire_latched):
                self.state = STATE_BLOCKED
            self._set_reason("lock_on")
            return
        # Short debounce, so a flickering lock does not move the shutter twice.
        self._lock_timer = async_call_later(self.hass, 3, self._lock_release_cb)

    @callback
    def _lock_release_cb(self, _now: datetime | None = None) -> None:
        self._lock_timer = None
        self.hass.async_create_task(self._lock_released())

    async def _lock_released(self) -> None:
        """Lock over: catch up the automatic move that was held back (once)."""
        if self._locked():
            return
        pending, self._lock_pending = self._lock_pending, False
        if self.emergency or self.fire_latched:
            self._changed()
            return
        if self.alarm:
            # An alarm that started during the lock: move to its position now.
            level = int(self.cfg["close_level"]) if self.device_type == "awning" else self._alarm_level(self.alarm)
            if not pending or await self._move(level, force=True, reason=f"alarm_{self.alarm}"):
                self.state = self.alarm
                self._set_reason(f"alarm_{self.alarm}")
            return
        if not pending or not self.cfg.get("lock_catch_up", True):
            if self.state == STATE_BLOCKED:
                # Without catch-up the shutter stays where it is.
                self.state = STATE_NONE if pending else (self.desired_state or STATE_NONE)
            self._set_reason("lock_cleared_stay" if pending else "lock_cleared")
            return
        if self.window_state() != "closed":
            # The window logic catches up when it closes.
            self.pending = True
            self._set_reason("lock_cleared")
            return
        if self.desired_state is None:
            self._infer_desired()
        await self._apply(
            int(self.desired_level if self.desired_level is not None else self.cfg["open_level"]),
            self.desired_state or STATE_UP,
            tilt=self.desired_tilt,
            reason="lock_cleared",
        )
        await self.async_evaluate_sun()

    def _open_level(self) -> int:
        """Open position – limited to the frost position while frost is active."""
        level = int(self.cfg["open_level"])
        frost = int(self.cfg.get("frost_open_level", -1))
        if self.device_type == "shutter" and frost >= 0 and self.hub.alarms_active.get("frost"):
            return min(level, frost)
        return level

    def _tolerance(self) -> int:
        return int(self._opt("position_tolerance"))

    def _close_target(self) -> tuple[int, str]:
        """Level and state for an automatic close, honouring season and frost."""
        if self.cfg["intermediate"]:
            level, state = int(self.cfg["intermediate_level"]), STATE_INTERMEDIATE
        elif self.cfg["xmas"] and self.hub.is_xmas():
            level, state = int(self.cfg["xmas_level"]), STATE_DOWN
        else:
            level, state = int(self.cfg["close_level"]), STATE_DOWN
        if self._alarm_enabled("frost") and self.hub.alarms_active["frost"]:
            level = self.hub.alarm_level("frost")
        return level, state

    # ------------------------------------------------------------- planning

    def _moment(self, direction: str, day: date, events: dict[str, datetime | None]) -> datetime | None:
        mode = self.cfg["up_mode" if direction == "up" else "down_mode"]
        area = mode.removesuffix("_auto")
        up = direction == "up"
        if area in AREAS:
            today = dt_util.now().date()
            times = self.hub.area_schedule.get(area) if day == today else None
            if times is None:
                times = self.hub.compute_area_times(area, day)
            return times.open if up else times.close
        if mode == "sun":
            return events["sunrise" if up else "sunset"]
        if mode == "golden_hour":
            return events["golden_morning" if up else "golden_evening"]
        if mode == "elevation":
            return self.hub.time_at_elevation(float(self.cfg["elevation"]), day, up)
        return None

    def plan_day(self, day: date, events: dict[str, datetime | None]) -> logic.AreaTimes:
        """Today's open/close moment (also caches tomorrow for display)."""
        self.plan_today = logic.AreaTimes(
            self._moment("up", day, events), self._moment("down", day, events)
        )
        tomorrow = day + timedelta(days=1)
        tomorrow_events = self.hub.sun_events(tomorrow)
        self.plan_tomorrow = logic.AreaTimes(
            self._moment("up", tomorrow, tomorrow_events),
            self._moment("down", tomorrow, tomorrow_events),
        )
        return self.plan_today

    def next_event(self, direction: str) -> datetime | None:
        """Next scheduled open/close."""
        now = dt_util.now()
        today = self.plan_today.open if direction == "up" else self.plan_today.close
        if today and today > now:
            return today
        return self.plan_tomorrow.open if direction == "up" else self.plan_tomorrow.close

    def brightness_done(self, direction: str) -> bool:
        """Brightness already triggered this direction today."""
        return self._brightness_day.get(direction) == dt_util.now().date()

    # ----------------------------------------------------- scheduled events

    async def async_scheduled(self, direction: str) -> None:
        """Called by the hub at the planned time."""
        if not self.hub.active:
            self._set_reason("master_off")
            return
        mode = self.cfg["up_mode" if direction == "up" else "down_mode"]
        if mode == "brightness":
            self._brightness_day[direction] = dt_util.now().date()
        if mode.endswith("_auto") and not self.hub.area_auto(mode.removesuffix("_auto")):
            self._set_reason(f"area_auto_off_{direction}")
            return
        if direction == "up":
            await self.async_auto_open()
        else:
            await self.async_auto_close()

    async def async_auto_open(self, *, day_guard=None):
        """Automatic opening in the morning."""
        if day_guard is None and "up" in self._day_rules:
            return await self.async_day_check("up")
        if not self.auto_up:
            self._set_reason("auto_up_off")
            return
        min_minutes = int(self.hub.options["min_minutes_since_move"])
        if (
            min_minutes
            and self.last_move
            and dt_util.utcnow() - self.last_move < timedelta(minutes=min_minutes)
        ):
            self._set_reason("recently_moved")
            return
        if self.cfg.get("cond_mode") == "no_open" and self.conditions_ok():
            self._set_reason("condition_no_open")
            return
        self._cancel_evening()
        if day_guard is None:
            self._event_releases_manual()
        if self.cfg.get("open2_enabled") and self._stage_results("open2", dt_util.now(), False):
            # Opening stage 1: first only partly open; stage 2 opens fully later (lux, time, entity).
            level = min(int(self.cfg.get("open1_level", 30)), self._open_level())
            moved = await self._apply(level, STATE_OPEN_PARTLY, reason="open_stage1", day_guard=day_guard)
            if day_guard and not moved:
                return False
            self._open1_at = dt_util.now()
            self._bright_since = None
            self._lamp(False)
            await self.async_check_stages()
            return True
        if (self.device_type == "shutter" and studio.device(self)["wake"]
                and not studio.settings(self.hub)["test"] and not studio.guards(self, self._open_level())
                and self.position < self._open_level() / 4):
            self._wake_start = dt_util.now().timestamp()
            if not day_guard:
                self.desired_level, self.desired_state = self._open_level(), STATE_UP
            if await studio.apply_rules(self, day_guard=day_guard):
                if day_guard:
                    self.desired_level, self.desired_state = self._open_level(), STATE_UP
                self._lamp(False)
                return True
            if day_guard:
                self._wake_start = None
        moved = await self._apply(self._open_level(), STATE_UP, reason="scheduled_open", day_guard=day_guard)
        if day_guard and not moved:
            return False
        self._lamp(False)
        await self.async_evaluate_sun()

        return True

    async def async_auto_close(self, *, day_guard=None):
        """Automatic closing in the evening."""
        if day_guard is None and "down" in self._day_rules:
            return await self.async_day_check("down")
        if not self.auto_down:
            self._set_reason("auto_down_off")
            return
        if self.cfg["summer_no_close"] and self.hub.is_summer():
            self._set_reason("summer_no_close")
            return
        cond_mode = self.cfg.get("cond_mode")
        if cond_mode == "no_close" and self.conditions_ok():
            self._set_reason("condition_no_close")
            return
        if await self._delay_trigger():
            return True
        if not day_guard:
            self._event_releases_manual()
        self._wake_start = None
        self._studio_mode = ""
        level, state = self._close_target()
        reason = "scheduled_close"
        if cond_mode == "half_close" and self.conditions_ok():
            # e.g. hot evening and someone at home: only partly closed for airing
            level, state, reason = int(self.cfg["cond_level"]), STATE_INTERMEDIATE, "condition_half_close"
        moved = await self._apply(level, state, vent=self.cfg["vent_on_close"], reason=reason, day_guard=day_guard)
        if day_guard and not moved:
            return False
        self._stage1_at = dt_util.now()
        self._lamp(True)
        await self.async_check_stages()

        return True

    async def async_late_close(self, *, day_guard=None):
        """Late close also respects the normal lockout and any active evening hold."""
        if not self.auto_down or not self.hub.active:
            return
        if not day_guard and "down" in self._day_rules:
            if not self._day_released("down"):
                return await self.async_day_check("down", full=True)
            if self._day_cycles["down"]["full"] or self._day_block("down"):
                return

            def day_guard():
                return self._day_released("down") and not self._day_block("down")
        if await self._delay_trigger(full=True):
            return True
        if not day_guard and "down" not in self._day_rules:
            self._event_releases_manual()
        return await self._apply(
            int(self.cfg["close_level"]), STATE_DOWN, reason="late_close", day_guard=day_guard
        )

    async def async_full_close(self) -> None:
        """Intermediate position -> fully closed."""
        if "down" in self._day_rules and not self._day_released("down"):
            if self.day_intermediate:
                await self.async_day_check(full=True)
            elif self.desired_state == STATE_INTERMEDIATE:
                await self.async_day_check("down", full=True)
            return
        if "down" in self._day_rules:
            if self.delay_intermediate or self.desired_state == STATE_INTERMEDIATE:
                await self.async_late_close()
            return
        if self.delay_intermediate:
            await self._delay_trigger(full=True)
            return
        if self.desired_state != STATE_INTERMEDIATE or not self.hub.active:
            return
        if await self._delay_trigger(full=True, ends_manual=False):
            return
        await self._apply(
            int(self.cfg["close_level"]),
            STATE_DOWN,
            vent=self.cfg["vent_on_close"],
            reason="intermediate_close",
        )

    # ----------------------------------------------------- user conditions

    def conditions_ok(self) -> bool:
        """User-defined entity conditions (up to two, AND/OR)."""
        results = []
        for n in (1, 2):
            entity_id = self.cfg.get(f"cond{n}_entity")
            if not entity_id:
                continue
            results.append(
                state_condition(
                    self.hass.states.get(entity_id), self.cfg.get(f"cond{n}_op", "on"), self.cfg.get(f"cond{n}_value")
                )
            )
        return logic.conditions_met(results, self.cfg.get("cond_logic", "and"))

    # ----------------------------------------------------- light action

    def _lamp(self, on: bool) -> None:
        """Switch the configured light on with automatic closing, off with opening."""
        entity_id = self.cfg.get("lamp_entity")
        if not entity_id:
            return
        domain = entity_id.split(".", 1)[0]
        data: dict[str, Any] = {"entity_id": entity_id}
        if on and domain == "light" and int(self.cfg.get("lamp_brightness", 0)) > 0:
            data["brightness_pct"] = int(self.cfg["lamp_brightness"])
        self.hass.async_create_task(
            self.hass.services.async_call(domain, "turn_on" if on else "turn_off", data, blocking=False)
        )

    # ----------------------------------------------------- vent button

    async def async_vent(self) -> None:
        """One-click airing: go to the vent position and hold it until the next event."""
        if self.device_type == "garage":
            await self.async_garage_vent()
            return
        if self.device_type == "roof_window":
            await self.async_roof_vent()
            return
        level = int(self.cfg.get("vent_level", 30))
        self._note_manual("vent", self.position, level)
        self.manual = True
        self.paused = False
        self.manual_until = None
        if not await self._move(level, force=True, reason="vent_button"):
            return
        self.state = STATE_MANUAL
        self._set_reason("vent_button")

    async def async_position(self, kind: str, *, override_lockout: bool = False) -> None:
        """Privacy / My position: go there and hold it (manual) until the next scheduled event."""
        if self.device_type not in ("shutter", "awning"):
            return
        level = int(self.cfg.get("privacy_level" if kind == "privacy" else "my_level", 30 if kind == "privacy" else 50))
        if not override_lockout and self.lockout_blocks(level):
            self.pending = True
            self.state = STATE_LOCKED
            self._set_reason("window_lockout")
            return
        self._note_manual(kind, self.position, level)
        self.manual = True
        self.paused = False
        self.manual_until = None
        tilt = _tilt_value(self.cfg.get("privacy_tilt")) if kind == "privacy" else None
        if not await self._move(
            level, tilt, force=True, reason=f"{kind}_button", override_lockout=override_lockout
        ):
            return
        self.state = STATE_PRIVACY if kind == "privacy" else STATE_MY
        self._set_reason(f"{kind}_button")

    @property
    def manual_ends_on_event(self) -> bool:
        """Manual mode (no pause) that the next scheduled move ends."""
        return self.manual and not self.paused and self._opt("manual_reset") == "next_event"

    def _event_releases_manual(self) -> None:
        if self.manual_ends_on_event:
            self.manual = False
            self.manual_until = None

    # -------------------------------------------------------------- commands

    async def async_command(self, action: str) -> None:
        """Group/panel command: open | close | sun_protect | auto."""
        if action == "auto":
            # Back to the automation: today's planned moves are still wanted.
            await self.async_resume()
            return
        self._cancel_day()
        self._cancel_evening()
        if self.alarm == "hail":
            # A warning can last for hours and is no measured danger: whoever moves it by command decides.
            self._hail_ignored = self.hub.storm.hail_since
            self.alarm = None
        if self.device_type == "garage":
            # Explicit command: ignores the open/close conditions, never overrides the emergency opener.
            if self.garage_emergency:
                return
            if action == "open":
                await self._garage_move("open", self._garage_level("open"), "command_open")
                self.garage_venting = False
            elif action == "close":
                await self._garage_move("close", self._garage_level("close"), "command_close")
            return
        if self.device_type == "roof_window":
            if action == "open":
                if guard := self.hub.roof_guard():
                    self._set_reason(f"roof_blocked_{guard}")
                    return
                await self._move(int(self.cfg["open_level"]), force=True, reason="command_open")
                self._set_reason("command_open")
            elif action == "close":
                await self.async_roof_close("command_close", always=True)
            return
        self.manual = False
        self.paused = False
        self.manual_until = None
        self.fire_latched = False
        if action == "open":
            await self._apply(self._open_level(), STATE_UP, reason="command_open")
        elif action == "close":
            level, state = self._close_target()
            await self._apply(level, state, reason="command_close")
        elif action == "sun_protect":
            await self._apply(
                int(self.cfg["sun_level"]), STATE_SUN, tilt=self._sun_tilt(), reason="command_sun"
            )

    async def async_resume(self) -> None:
        """Leave manual/pause mode and return to what the automation wants."""
        self.manual = False
        self.paused = False
        self.manual_until = None
        if self.device_type in ("garage", "roof_window"):
            # Garage doors / roof windows have no "automation position" – never move them on resume.
            self._set_reason("resumed")
            return
        if self.desired_state is None:
            self._infer_desired()
        await self._apply(
            int(self.desired_level if self.desired_level is not None else self.cfg["open_level"]),
            self.desired_state or STATE_UP,
            tilt=self.desired_tilt,
            reason="resumed",
        )
        await self.async_evaluate_sun()

    async def async_pause(self, minutes: int | None) -> None:
        """Hold the shutter where it is (minutes=None: until resumed)."""
        # Daily control and a waiting close keep running. They do not move a paused shutter, but
        # remember what they wanted, so resuming catches up on it.
        if not self.delay_pending:
            self._cancel_evening()
        self._note_manual("pause", None, self.position)
        self.manual = True
        self.paused = True
        self._cancel_verify()
        self.manual_until = (
            dt_util.utcnow() + timedelta(minutes=minutes) if minutes else None
        )
        self.state = STATE_PAUSED
        self._set_reason("paused")

    def set_auto(self, kind: str, value: bool) -> None:
        """Per-shutter automation switch."""
        if kind in ("up", "down") and not value:
            self._cancel_day(kind)
        if kind == "down" and not value:
            self._cancel_evening()
        setattr(self, f"auto_{kind}", value)
        self._changed()
        if kind in ("sun", "heat", "glare"):
            self.hass.async_create_task(self.async_evaluate_sun())

    # ------------------------------------------------------------- applying

    def _manual_active(self) -> bool:
        if self.manual and self.manual_until and dt_util.utcnow() >= self.manual_until:
            return False
        return self.manual

    async def _check_manual_expiry(self) -> None:
        if self.manual and self.manual_until and dt_util.utcnow() >= self.manual_until:
            await self.async_resume()

    def _set_reason(self, reason: str) -> None:
        self.reason = reason
        self._changed()

    async def _apply(
        self,
        level: int,
        state: str,
        *,
        tilt: int | None = None,
        ignore_lockout: bool = False,
        vent: bool = False,
        reason: str = "",
        delay_guard=None,
        day_guard=None,
    ) -> bool | None:
        """Remember the automation target and drive there if nothing blocks it."""
        if self._solar_session and reason.startswith("command_"):
            self._solar_session = None
        if self.solar_rules and not reason.startswith("command_"):
            if state in SOLAR_STATES and self._solar_session:
                self.pending = False
                await self._run_solar()
                return
            if state == STATE_UP and reason in ("scheduled_open", "open_stage2", "resumed"):
                decision = self._solar_decision(self._solar_memory, opening=True)
                if decision["requests"] and not decision["block"] and not self._keep_height(state):
                    # Dispatch only the winning position, including after a day permission.
                    return await self._run_solar(opening=level, day_guard=day_guard)
        if tilt is None:
            # Slat angle for open / closed (venetian blinds); sun protection passes its own.
            key = "open_tilt" if state == STATE_UP else "close_tilt" if state in (STATE_DOWN, STATE_INTERMEDIATE) else None
            value = int(self.cfg.get(key, -1)) if key else -1
            tilt = value if value >= 0 else None
        current = self.position
        if current is not None and reason != "stage2" and self._keep_height(state):
            # Height unchanged: only the slats move; returns (window, lock) keep this height too.
            level = current
        if day_guard is not None:
            if not day_guard():
                return False
            direction = "up" if state in (STATE_UP, STATE_OPEN_PARTLY) else "down"
            if current is None or abs(current - level) > self._tolerance():
                if not await self._move(
                    level, tilt, reason=reason, partner_guard=day_guard, day_direction=direction
                ):
                    return False
            elif tilt is not None and self._has_tilt() and self.tilt != tilt:
                # A slat-only rule must never enqueue an extra height command.
                self._pending_tilt = tilt
                if not await self._send_tilt(day_guard=day_guard):
                    return False
            self.desired_level, self.desired_state, self.desired_tilt = level, state, tilt
            self.state, self.reason = state, reason
            self._changed()
            return True
        if delay_guard is not None:
            # Commit intent only after the queue has revalidated the very same decision.
            if not delay_guard() or self._keep_height(state):
                return False
            if not await self._move(level, tilt, reason=reason, partner_guard=delay_guard):
                return False
            self.desired_level, self.desired_state, self.desired_tilt = level, state, tilt
            self.state, self.reason = state, reason
            return True
        if self.day_pending and reason in (
            "lock_cleared", "privacy_off", "frost_lock_cleared", "frost_cleared",
            "emergency_cleared", "alarm_cleared",
        ):
            await self.async_day_check()
            return
        if self.delay_pending and reason in (
            "window_closed", "lock_cleared", "privacy_off", "resumed", "frost_lock_cleared",
            "frost_cleared", "emergency_cleared", "alarm_cleared",
        ) and (current is None or level < current or reason == "frost_cleared"):
            await self.async_check_delay()
            return
        if reason.startswith(("scheduled_", "command_", "alarm_", "stage")):
            self._studio_mode = ""
            self._wake_start = None
        self.desired_level = level
        self.desired_state = state
        self.desired_tilt = tilt
        self.reason = reason or self.reason

        if self.emergency:
            self._set_reason("blocked_emergency")
            return
        if self.fire_latched or self.alarm:
            self._set_reason(f"blocked_alarm_{'fire' if self.fire_latched else self.alarm}")
            return
        if self._frost_lock_active() and not reason.startswith("command_") and reason != "resumed":
            self.state = STATE_FROST_LOCK
            self._set_reason("blocked_frost_lock")
            return
        if self._locked() and not _lock_exempt(self.reason):
            self._lock_pending = True
            self.state = STATE_BLOCKED
            self._set_reason("blocked_lock")
            return
        if self._manual_active():
            self._set_reason("blocked_manual")
            return
        if current is None:
            self._set_reason("cover_unavailable")
            return
        privacy = False
        if not self.reason.startswith("command_"):
            # Privacy has priority over opening, sun protection and stages; explicit commands move as asked.
            level, tilt, privacy = self._with_privacy(level, tilt, current)

        window = self.window_state()
        if window != "closed" and not ignore_lockout:
            if not logic.move_allowed(self.cfg["lockout"], current, level, True):
                self.pending = True
                self.state = STATE_LOCKED
                self._set_reason("window_lockout")
                return
            if vent and level < current:
                vent_level = int(
                    self.cfg["window_tilt_level"] if window == "tilted" else self.cfg["window_open_level"]
                )
                if level < vent_level:
                    self._cancel_insect()
                    if await self._move(level, tilt):
                        self.state = STATE_PRIVACY if privacy else state
                        self.pending = True
                        self._schedule_vent(vent_level)
                    self._changed()
                    return

        self.pending = False
        self._cancel_insect()
        if await self._move(level, tilt):
            self.state = STATE_PRIVACY if privacy else state
        self._changed()

    def _cancel_insect(self) -> None:
        """A real automation move replaces the pending return of the insect protection run."""
        if self._insect_unsub:
            self._insect_unsub()
            self._insect_unsub = None
        self._insect_back = None

    def _schedule_vent(self, vent_level: int) -> None:
        """After a full close with open window, go back up to the vent level."""
        self._cancel_vent_timer()

        async def _vent(_now: datetime) -> None:
            self._vent_timer = None
            if self.window_state() == "closed" or self.alarm or self.fire_latched or self._frost_lock_active():
                return
            if await self._move(vent_level, reason="vent_position"):
                self.state = STATE_TRIGGERED
                self._set_reason("vent_position")

        self._vent_timer = async_track_point_in_time(
            self.hass, _vent, dt_util.utcnow() + timedelta(seconds=self._opt("wait_time"))
        )

    async def _move(
        self,
        level: int,
        tilt: int | None = None,
        *,
        force: bool = False,
        reason: str | None = None,
        override_lockout: bool = False,
        partner_guard=None,
        day_direction=None,
    ) -> bool:
        """Send the actual cover command. False = nothing sent (lock, lockout, cover missing)."""
        state = self.hass.states.get(self.cover_entity)
        if state is None:
            return False
        why = reason or self.reason
        if why in ("scene", "dashboard_manual", "my_button", "vent_button", "privacy_button"):
            self._cancel_day()
            self._cancel_evening()
        elif self._cycle and self._cycle.target is not None and why != "delay_reopen":
            # Safety, contact and other movements supersede the original close.
            self._cycle.target = None
            self._changed()
        if self._locked() and not _lock_exempt(why):
            # Lock entity (window cleaning, actuator lock): no automatic command; caught up afterwards.
            _LOGGER.info("%s: locked – not moving to %s%% (%s)", self.name, level, why)
            self._lock_pending = True
            self.state = STATE_BLOCKED
            self._set_reason("blocked_lock")
            return False
        current = self.position
        if not override_lockout and self.lockout_blocks(level, current):
            # Last line of defence: no automatic move (schedule, alarm, group, late close …)
            # may close a shutter in front of an open door.
            _LOGGER.info("%s: lockout – not moving down to %s%% (window %s)", self.name, level, self.window_state())
            self.pending = True
            self.state = STATE_LOCKED
            self._set_reason("window_lockout")
            return False
        # A queued partner request must not change the expected position before acceptance.
        if partner_guard is not None:
            generation = self._verify_generation
            if not await self._send_position(level, source=why, partner_guard=partner_guard):
                return False
            if generation != self._verify_generation:
                return False
        self._expected = level
        self._command_until = dt_util.utcnow() + timedelta(seconds=self._opt("wait_time"))
        self._pending_tilt = tilt if tilt is not None and tilt >= 0 else None
        self._tilt_day_direction = day_direction
        self._tilt_from_delay = (why or "").startswith("delay_")
        self._tilt_from_connect = (why or "").startswith("connect_")
        self._cancel_tilt_timer()
        self._cancel_verify()

        if not force and current is not None and abs(current - level) <= self._tolerance():
            await self._send_tilt()
            return True
        generation = self._verify_generation
        if partner_guard is None and not await self._send_position(level, my=why == "my_button", override_lockout=override_lockout, source=why):
            return False
        if generation != self._verify_generation:
            return False
        self.last_move = dt_util.utcnow()
        if self._pending_tilt is not None and self.cfg.get("tilt_after_height"):
            # Slats only once the height is reached – at the latest after a few minutes.
            self._tilt_timer = async_call_later(self.hass, TILT_FALLBACK_SECONDS, self._tilt_timeout)
        self._verify_source = why or ""
        if partner_guard is not None:
            self._start_verify(level, 0)
        else:
            self._start_verify(level)
        # For own automations, notifications or a log book.
        self.hass.bus.async_fire(
            f"{DOMAIN}_cover_moved",
            {
                "entity_id": self.cover_entity,
                "name": self.name,
                "position": level,
                "previous_position": current,
                "reason": why,
                "area": self.area(),
            },
        )
        _LOGGER.debug("%s -> %s%%", self.name, level)
        return True

    def _use_my_button(self, level: int, features: int, explicit: bool) -> bool:
        """The drive's own My button instead of a position (Somfy RTS, Jarolift …)."""
        if not self.cfg.get("my_button_entity"):
            return False
        if explicit:
            return True
        if not self.cfg.get("no_position") and features & CoverEntityFeature.SET_POSITION:
            return False
        return logic.my_button_fits(
            level,
            int(self.cfg.get("my_level", 50)),
            int(self.cfg["open_level"]),
            int(self.cfg["close_level"]),
            self._tolerance(),
            MY_BUTTON_RANGE,
        )

    async def _send_position(
        self, level: int, *, my: bool = False, override_lockout: bool = False, retry: bool = False, source: str = "", partner_guard=None
    ) -> bool:
        """Position command: My button, set position or open/close – and remember it without feedback."""
        state = self.hass.states.get(self.cover_entity)
        features = int(state.attributes.get("supported_features", 0)) if state is not None else 0
        domain = "cover"
        data = {"entity_id": self.cover_entity}
        if not (self.solar_rules and (source or "").startswith("sun_")) and self._use_my_button(level, features, my):
            entity_id = self.cfg["my_button_entity"]
            domain = entity_id.split(".", 1)[0]
            service = "press" if domain in ("button", "input_button") else "turn_on"
            data = {"entity_id": entity_id}
            reached = int(self.cfg.get("my_level", 50))
        elif features & CoverEntityFeature.SET_POSITION:
            service = "set_cover_position"
            data["position"] = level
            reached = level
        else:
            service = "open_cover" if level >= 50 else "close_cover"
            reached = 100 if level >= 50 else 0

        generation = self._verify_generation

        def can_dispatch() -> bool:
            if generation != self._verify_generation or (retry and self.paused):
                return False
            if partner_guard is not None and (reached != level or domain != "cover" or not partner_guard()):
                return False
            if source in ("open_stage2", "stage2"):
                direction = "up" if source == "open_stage2" else "down"
                if direction in self._day_rules and (
                    not self._day_released(direction) or self._blocked_for_stages(direction)
                    or coordination.safety_blocks(self) or self.privacy_target() is not None
                ):
                    return False
            if source == "stage2" and self._cycle and (
                self._cycle.phase != "closed" or self._blocked_for_stages()
                or coordination.safety_blocks(self) or self.privacy_target() is not None
            ):
                return False
            if self.delay_pending and (source or "").startswith(("sun_", "connect_", "scheduled_close", "stage2")):
                if source != "sun_heat_protect":
                    return False
            if self.day_pending and (source or "").startswith(("sun_", "cc3_", "connect_", "studio_")):
                if source not in ("sun_heat_protect", "studio_wake"):
                    return False
            if source == "dashboard_manual" and (reached != level or not studio.manual_allowed(self, level)):
                return False
            if (source or "").startswith("studio_") and (
                self.delay_owns_drive or reached != level or studio.settings(self.hub)["test"] or studio.guards(self, level)
                or (source == "studio_cinema" and not studio.movie(self.hub, self))
            ):
                return False
            if source == "scene" and (
                reached != level or operations.blockers(self) or self.privacy_target() is not None
            ):
                return False
            if (source or "").startswith("connect_") and (
                operations.blockers(self) or not self.auto_sun or not operations.climate(self)
                or coordination.safety_blocks(self)
                or self.privacy_target() is not None or self._insect_back is not None
            ):
                return False
            if not override_lockout and self.lockout_blocks(reached):
                self._cancel_verify()
                self._expected = self.position
                self._command_until = None
                self._pending_tilt = None
                self.pending = True
                self.state = STATE_LOCKED
                self._set_reason("window_lockout")
                return False
            return True

        if not await self.hub.async_cover_call(service, data, checked=True, domain=domain, guard=can_dispatch):
            return False
        self._last_dispatched = (reached, dt_util.utcnow().isoformat())
        operations.record(self.hub, self, "retry" if retry else "sent", reached, source or self.reason)
        if self.cfg.get("no_position"):
            self._assumed = reached
            self._expected = reached
        return True

    def note_external_move(self, target: int) -> None:
        """A group cover moved this drive directly – a drive without feedback needs to know."""
        self._cancel_day()
        self._cancel_evening()
        self._last_dispatched = (target, dt_util.utcnow().isoformat())
        if self.cfg.get("no_position"):
            self._assumed = target
            self._expected = target

    # ------------------------------------------------------------ move check

    def _start_verify(self, level: int, retries: int | None = None) -> None:
        """Check after the travel time whether the position was reached; resend otherwise."""
        self._cancel_verify()
        if not self.cfg.get("verify_move") or self.cfg.get("no_position") or self.device_type not in ("shutter", "awning"):
            return
        self._verify_target = level
        self._verify_left = int(self.cfg.get("verify_retries", 2)) if retries is None else retries
        delay = max(int(self._opt("wait_time")), 10) + 5
        self._verify_unsub = async_call_later(self.hass, delay, self._verify_cb)

    def _cancel_verify(self) -> None:
        self._verify_generation += 1
        if self._verify_unsub:
            self._verify_unsub()
            self._verify_unsub = None
        self._verify_target = None

    @callback
    def _verify_cb(self, _now: datetime | None = None) -> None:
        self._verify_unsub = None
        self.hass.async_create_task(self._verify(self._verify_generation))

    async def _verify(self, generation: int) -> None:
        if generation != self._verify_generation:
            return
        if self.paused:
            self._cancel_verify()
            return
        target = self._verify_target
        if target is None or self._expected != target:
            # A newer command or a manual move replaced this one.
            self._verify_target = None
            return
        state = self.hass.states.get(self.cover_entity)
        if state is None or state.state in (STATE_UNAVAILABLE, STATE_UNKNOWN):
            self._verify_target = None
            return
        if state.state in ("opening", "closing"):
            # Still travelling: look again a little later.
            self._verify_unsub = async_call_later(self.hass, 15, self._verify_cb)
            return
        position = self.position
        if position is None or abs(position - target) <= self._tolerance():
            if position is not None and hasattr(self.hub, "counters"):
                self.hub.counters.setdefault(self.subentry_id, {})["fail_streak"] = 0
                self.hub.async_save()
            self._verify_target = None
            return
        if self._verify_left <= 0 or self.lockout_blocks(target, position) or (
            self._locked() and not _lock_exempt(self.reason)
        ):
            _LOGGER.warning("%s: position %s%% not reached (now %s%%)", self.name, target, position)
            self._verify_target = None
            # It stands where it stopped: that is the new reference, not a manual move.
            self._expected = position
            operations.record(self.hub, self, "failed", target, self.reason)
            self._set_reason("move_failed")
            return
        left = self._verify_left - 1
        _LOGGER.info("%s: position %s%% not reached (now %s%%) – sending again", self.name, target, position)
        self._command_until = dt_util.utcnow() + timedelta(seconds=self._opt("wait_time"))
        if not await self._send_position(target, retry=True, source=getattr(self, "_verify_source", "")) or generation != self._verify_generation:
            return
        self._start_verify(target, left)
        self._set_reason("move_retry")

    # ------------------------------------------------------------ slats

    def _tilt_ready(self) -> bool:
        """'Slats after height': only once the height is reached."""
        if not self.cfg.get("tilt_after_height"):
            return True
        position = self.position
        return position is not None and self._expected is not None and abs(position - self._expected) <= self._tolerance()

    def _cancel_tilt_timer(self) -> None:
        if self._tilt_timer:
            self._tilt_timer()
            self._tilt_timer = None

    @callback
    def _tilt_timeout(self, _now: datetime | None = None) -> None:
        self._tilt_timer = None
        self.hass.async_create_task(self._send_tilt())

    async def _send_tilt(self, *, day_guard=None):
        self._cancel_tilt_timer()
        tilt = self._pending_tilt
        if tilt is None:
            return
        state = self.hass.states.get(self.cover_entity)
        if state is None:
            return
        features = int(state.attributes.get("supported_features", 0))
        self._pending_tilt = None
        if features & CoverEntityFeature.SET_TILT_POSITION:
            generation = self._verify_generation

            direction = getattr(self, "_tilt_day_direction", None)

            def allowed():
                if day_guard:
                    return generation == self._verify_generation and day_guard()
                if direction:
                    return (
                        generation == self._verify_generation and not self._delay_stopped
                        and not self._day_unsafe(direction)
                        and self.privacy_target() is None
                    )
                if getattr(self, "_tilt_from_delay", False):
                    return (
                        generation == self._verify_generation and not self._delay_stopped
                        and self._cycle is not None and self._cycle.phase != "cancelled"
                        and not self._blocked_for_stages() and not coordination.safety_blocks(self)
                        and self.privacy_target() is None
                    )
                return (
                    generation == self._verify_generation and self.auto_sun
                    and not operations.blockers(self) and not coordination.safety_blocks(self)
                    and self.privacy_target() is None and self._insect_back is None
                    and bool(operations.climate(self))
                )

            guarded = day_guard or direction or getattr(self, "_tilt_from_connect", False) or getattr(
                self, "_tilt_from_delay", False
            )
            return await self.hub.async_cover_call(
                "set_cover_tilt_position", {"entity_id": self.cover_entity, "tilt_position": tilt},
                guard=allowed if guarded else None,
            )

    def _sun_tilt(self) -> int | None:
        tilt = int(self.cfg.get("sun_tilt", -1))
        return tilt if tilt >= 0 else None

    # ------------------------------------------------------- cover changes

    @callback
    def _on_cover_change(self, event: Event[EventStateChangedData]) -> None:
        new = event.data["new_state"]
        untrusted = self.device_type in ("shutter", "awning") and self._watch_outage(event.data.get("old_state"), new)
        if self.device_type == "shutter":
            old = event.data.get("old_state")
            self._observe_evening_motion(old, new)
            if new and new.state in ("opening", "closing") and old and old.state not in ("opening", "closing"):
                self._trip_origin = old.attributes.get("current_position")
            if new and new.state in ("open", "closed"):
                start = getattr(self, "_trip_origin", None)
                end = new.attributes.get("current_position")
                self._full_trip = (start, end) in ((0, 100), (100, 0))
            operations.observe_motion(self, old, new)
            if not untrusted:
                captains.observe(self, old, new)
        if new is not None and self.device_type == "garage":
            if new.state in (STATE_UNAVAILABLE, STATE_UNKNOWN):
                return
            old = event.data["old_state"]
            closed = self._garage_is_closed(new)
            if closed:
                self._open_since = None
                self.garage_venting = False
            elif self.garage_venting and new.state != "opening" and self._garage_reached(
                new, int(self.hub.options.get("garage_vent_level", 20)) + 2 * self._tolerance() + 1
            ):
                # Opened further than the vent height: a normal opening again, the timer starts now.
                self.garage_venting = False
                self._open_since = dt_util.utcnow()
            else:
                self._open_since = self._open_since or dt_util.utcnow()
            # Light on as soon as the door starts to open (also when opened by hand or remote).
            if new.state in ("opening", "open") and old is not None and old.state == "closed":
                self._garage_light()
            elif new.state == "closed" and old is not None and old.state != "closed":
                self._garage_light_closed()
            if self.garage_emergency and new.state == "closing":
                # Emergency opener has the highest priority: nobody closes the escape route.
                self.hass.async_create_task(self._garage_move("open", 100, "garage_emergency"))
            if self.garage_emergency:
                self.state = STATE_EMERGENCY
            else:
                self.state = STATE_DOWN if closed else STATE_UP
            self.hub.async_update()
            return
        if new is not None and self.device_type == "roof_window":
            if new.state in (STATE_UNAVAILABLE, STATE_UNKNOWN, "opening", "closing"):
                return
            position = self.position
            closed = new.state == "closed" or (position is not None and position <= int(self.cfg["close_level"]) + self._tolerance())
            self._open_since = None if closed else (self._open_since or dt_util.utcnow())
            self.state = STATE_DOWN if closed else STATE_UP
            if not closed and self.hub.roof_guard():
                # Opened while it rains / is windy: close again.
                self.hass.async_create_task(self.async_check_roof())
            self.hub.async_update()
            return
        if new is not None:
            self._read_origin(new)
        if new is None or new.state in ("opening", "closing"):
            return
        if self._pending_tilt is not None and self._tilt_ready():
            self.hass.async_create_task(self._send_tilt())
        pos = self.position
        if pos is None:
            return
        if self.cfg.get("no_position"):
            self._note_top(pos)
            # No position feedback: we cannot tell a manual move from our own one.
            self.hub.async_update()
            return
        old = event.data["old_state"]
        old_pos = old.attributes.get("current_position") if old else None
        if (
            (old is None or old.state in (STATE_UNAVAILABLE, STATE_UNKNOWN))
            and new.attributes.get("current_position") is None
            and int(new.attributes.get("supported_features", 0)) & CoverEntityFeature.SET_POSITION
        ):
            # Back again, but the height follows later: "open" alone does not mean 100 %.
            self.hub.async_update()
            return
        own_move = self._command_until and dt_util.utcnow() < self._command_until or self._verify_target is not None
        if self.settling and not own_move and not self._fresh_origin():
            # Just back after an outage or restart: a wrong height corrects itself, a real one stays.
            if not self._as_known(pos):
                self.hub.async_update()
                return
            old_pos = None
        self._height_reported(old, old_pos)

    def _note_top(self, pos: int) -> None:
        if pos >= 100 - self._tolerance():
            # Fully up today: the insect protection run is not needed any more.
            self._top_day = dt_util.now().date()

    def _height_reported(self, old: State | None, old_pos: Any, *, cause: str | None = None) -> None:
        """A height at rest that counts: reached by our own command or moved by hand."""
        pos = self.position
        self._note_top(pos)
        stood, self._stood = self._stood, pos
        if stood != pos:
            self.hub.async_save()
        if self.emergency:
            self.hub.async_update()
            return
        if self._solar_session and self._expected is not None and abs(pos - self._expected) <= self._tolerance():
            # Once the reported solar position is reached, a new motion may be manual.
            self._command_until = None
            self._solar_sent = None
            if self._verify_target == self._expected:
                self._cancel_verify()
        if self._command_until and dt_util.utcnow() < self._command_until:
            # Our own movement is still running.
            self.hub.async_update()
            return
        if self._verify_target is not None:
            # Our own move is being checked (and resent if needed) – not a manual move.
            self.hub.async_update()
            return
        tol = self._tolerance()
        if self._expected is not None and abs(pos - self._expected) <= tol:
            self.hub.async_update()
            return
        if old_pos is not None and int(old_pos) == pos:
            return
        if old_pos is None and stood is not None and abs(pos - stood) <= tol:
            # Back after an outage or restart, still where it stood: nobody moved it.
            self.hub.async_update()
            return

        kind, name = self._hand_cause(pos, stood, cause)
        self._cancel_day()
        self._cancel_evening()
        if old is not None and old.state not in (STATE_UNAVAILABLE, STATE_UNKNOWN) and not self.alarm:
            studio.manual(self, pos)
        self._studio_mode = ""
        self._wake_start = None
        self._expected = pos
        solar_override = self._solar_session is not None
        if solar_override:
            self._solar_session = None
            self.desired_level, self.desired_state, self.desired_tilt = pos, STATE_UP, None
        step = int(self._opt("manual_round"))
        known = {
            STATE_UP: int(self.cfg["open_level"]),
            STATE_DOWN: int(self.cfg["close_level"]),
            STATE_SUN: int(self.cfg["sun_level"]),
        }
        for state_name, level in (() if solar_override else known.items()):
            if logic.is_known_level(pos, [level], step, tol):
                # Moved by hand to a configured height: automation stays active.
                self.state = state_name
                if state_name in (STATE_UP, STATE_DOWN):
                    # Open/closed by hand becomes the automation target until the next
                    # scheduled event – a window closing later must not undo it.
                    # (Sun level is left out: shading decides that one itself.)
                    self.desired_state = state_name
                    self.desired_level = level
                    self.desired_tilt = None
                self._set_reason("moved_to_known_level")
                return

        self._note_manual(kind, stood, pos, name)
        self.manual = True
        self.paused = False
        reset = self._opt("manual_reset")
        self.manual_until = (
            dt_util.utcnow() + timedelta(minutes=int(self._opt("manual_timeout")))
            if reset == "timeout"
            else None
        )
        self.state = STATE_MANUAL
        self._set_reason("manual_move")

    # ------------------------------------------------------- window changes

    @callback
    def _on_window_change(self, _event: Event[EventStateChangedData]) -> None:
        window = self.window_state()
        if window == self._last_window:
            return
        previous = self._last_window
        self._last_window = window
        if "unknown" in (window, previous):
            # Sensor (re)appeared or vanished, e.g. after a restart – that is no real door event.
            self.hub.async_update()
            return
        self._cancel_window_timer()
        if window == "closed":
            self._cancel_vent_timer()
            delay = int(self.cfg["window_close_delay"])

            async def job() -> None:
                await self._window_closed()
        else:
            delay = int(self.cfg["window_open_delay"])

            async def job() -> None:
                await self._window_opened(window)

        if delay <= 0:
            self.hass.async_create_task(job())
            return

        async def _later(_now: datetime) -> None:
            self._window_timer = None
            await job()

        self._window_timer = async_track_point_in_time(
            self.hass, _later, dt_util.utcnow() + timedelta(seconds=delay)
        )
        self.hub.async_update()

    async def _window_opened(self, window: str) -> None:
        if (
            self.emergency or self.alarm or self.fire_latched or self._manual_active()
            or not self.hub.active or self._frost_lock_active() or self._locked()
        ):
            self.hub.async_update()
            return
        if self.cfg["window_action"] not in ("open", "open_close"):
            self.hub.async_update()
            return
        level = int(
            self.cfg["window_tilt_level"] if window == "tilted" else self.cfg["window_open_level"]
        )
        current = self.position
        if current is not None and current < level - self._tolerance():
            if await self._move(level, reason=f"window_{window}"):
                self.state = STATE_TRIGGERED
                self.pending = True
                self._set_reason(f"window_{window}")
        else:
            self.hub.async_update()

    async def _window_closed(self) -> None:
        if self.emergency or self.alarm or self.fire_latched or self._manual_active() or not self.hub.active:
            self.hub.async_update()
            return
        if self.day_pending and not self.delay_pending:
            self.pending = False
            await self.async_day_check()
            self._changed()
            return
        if self.delay_pending:
            self.pending = False
            await self.async_check_delay()
            self._changed()
            return
        # "Catch up" only returns when something was postponed (pending): a move held
        # back by the lockout or a move made because the window opened. "Open" alone
        # means: go up on open, stay up on close.
        restore = logic.restore_after_window_close(
            self.cfg["window_action"], self.cfg["drive_after_close"], self.cfg["lockout"],
            postponed=self.pending,
        )
        if restore and self.desired_level is not None and self.desired_state:
            await self._apply(
                int(self.desired_level),
                self.desired_state,
                tilt=self.desired_tilt,
                reason="window_closed",
            )
            return
        self.pending = False
        position = self.position
        if position is not None and abs(position - int(self.cfg["open_level"])) <= self._tolerance():
            self.state = STATE_UP
        elif self.state in (STATE_TRIGGERED, STATE_LOCKED):
            self.state = STATE_NONE
        self._set_reason("window_closed_stay")

    def _cancel_window_timer(self) -> None:
        if self._window_timer:
            self._window_timer()
            self._window_timer = None

    def _cancel_vent_timer(self) -> None:
        if self._vent_timer:
            self._vent_timer()
            self._vent_timer = None

    # ------------------------------------------------------- sun protection

    def _sun_wanted(self, simulation=None) -> tuple[bool, bool]:
        """(shading wanted, heat protection wanted)."""
        if self.solar_rules is not None:
            return self._solar_probe(simulation)
        azimuth, elevation = self.hub.sun_position()
        cfg = self.cfg
        out_value = _number(self.hass, cfg.get("out_temp_entity"))
        in_value = _number(self.hass, cfg.get("in_temp_entity"))
        light_value = _number(self.hass, cfg.get("light_entity"))
        if simulation:
            moment, out_value, in_value, light_value = simulation
            azimuth, elevation = self.hub.sun_position(moment)

        sun_up = elevation >= float(self._opt("sun_end_elevation"))
        checks: dict[str, bool | None] = {
            "azimuth": sun_up and logic.azimuth_in_range(azimuth, cfg["azimuth"], cfg["azimuth_range"]),
        }
        for key, value in (("out_temp", out_value), ("in_temp", in_value)):
            if value is None:
                checks[key] = None
                self._sun_flags[key] = False
                continue
            self._sun_flags[key] = logic.hysteresis(
                self._sun_flags[key], value, float(cfg[f"{key}_setpoint"]), float(cfg[f"{key}_hyst"])
            )
            checks[key] = self._sun_flags[key]

        light: bool | None = None
        # An unavailable light sensor must not block shading – it is optional.
        if cfg.get("light_entity") and light_value is not None:
            self._sun_flags["light"] = logic.hysteresis(
                self._sun_flags["light"], light_value, float(cfg["light_setpoint"]), float(cfg["light_hyst"])
            )
            light = self._sun_flags["light"]

        wanted = sun_up and logic.sun_protection_wanted(cfg["sun_mode"], checks, light)
        extra = self._sun_extra_checks()
        wanted = wanted and all(extra.values())
        heat_source = out_value if out_value is not None else in_value
        heat = bool(
            cfg["heat_protection"]
            and sun_up
            and heat_source is not None
            and heat_source >= float(cfg["heat_temp"])
        )
        self._sun_checks = {
            **extra,
            "sun_up": sun_up,
            "azimuth": checks["azimuth"],
            "out_temp": checks.get("out_temp"),
            "in_temp": checks.get("in_temp"),
            "light": light,
            "out_value": out_value,
            "in_value": in_value,
            "light_value": light_value,
        }
        if (self.device_type == "shutter" and cfg["sun_mode"] != "off"
                and (simulation or not studio.settings(self.hub)["test"])):
            wanted = studio.solar(self, wanted, heat, elevation, checks["azimuth"], all(extra.values()))
        else:
            self._adaptive_level = None
        data = operations.climate(self) if (cfg["sun_mode"] != "off" and self.auto_sun
            and not self.manual_only and (simulation or not studio.settings(self.hub)["test"])) else None
        if simulation and data:
            data = {**data, "temp": in_value}
        wanted, self._connect_reason = operations.coordinated(
            data, wanted, heat, checks["azimuth"], all(extra.values()), out_value,
            getattr(self, "_connect_reason", ""),
        )
        if data and studio.settings(self.hub)["connect_weather"]:
            wanted, self._connect_reason = studio.outlook.adjust(
                data, studio.outlook.window(self, dt_util.now()), wanted, self._connect_reason,
                heat, checks["azimuth"], all(extra.values()),
            )
        return wanted, heat

    def _sun_extra_checks(self) -> dict[str, bool]:
        """Months, weather forecast, weather condition and user conditions."""
        cfg = self.cfg
        out: dict[str, bool] = {
            "month": logic.month_in_range(dt_util.now().month, cfg.get("sun_month_from", 1), cfg.get("sun_month_to", 12)),
        }
        min_forecast = float(cfg.get("forecast_temp") or 0)
        if min_forecast > 0:
            forecast_max = self.hub.forecast.get("max")
            # Unknown forecast (provider without forecasts, not loaded yet) does not block shading.
            if forecast_max is not None:
                out["forecast"] = float(forecast_max) >= min_forecast
        conditions = cfg.get("weather_conditions") or []
        if conditions:
            current = self.hub._weather_state() or self.hub.forecast.get("condition")
            out["weather"] = current in conditions
        if cfg.get("cond_mode") == "sun":
            out["conditions"] = self.conditions_ok()
        return out

    def _open_for_independent_shading(self) -> bool:
        """Use reported opening instead of an inferred night target when opening is off."""
        if (
            not self.auto_sun or self.manual_only or self.paused or self.pending
            or self.cfg.get("no_position") or getattr(self, "_studio_mode", "")
            or getattr(self, "_wake_start", None)
            or self._locked() or self._frost_lock_active() or self.privacy_target() is not None
            or self.window_state() != "closed"
        ):
            return False
        if self._command_until and dt_util.utcnow() < self._command_until:
            return False
        if self.auto_down and self.plan_today.close and dt_util.now() >= self.plan_today.close:
            return False
        cover = self.hass.states.get(self.cover_entity)
        if not cover or cover.state != "open" or cover.attributes.get("current_position") is None:
            return False
        pos = self.position
        return (
            pos is not None and pos > int(self.cfg["close_level"]) + self._tolerance()
            and abs(pos - int(self.cfg["open_level"])) <= self._tolerance()
        )

    async def async_evaluate_sun(self) -> None:
        """Start/stop shading. Runs every minute and after every open."""
        if self.device_type in ("garage", "roof_window"):
            return
        if self.device_type == "awning":
            await self._evaluate_awning()
            return
        await self._check_manual_expiry()
        if self.solar_rules is not None:
            if await self._run_solar():
                return
            if self.delay_owns_drive or self.day_pending:
                return
        if self.emergency or self.alarm or self.fire_latched or self._manual_active() or not self.hub.active:
            return
        if self._insect_back is not None:
            return
        if (self.delay_owns_drive or self.day_pending) and not (self.auto_sun and self.cfg["heat_protection"] and self._sun_wanted()[1]):
            return
        try:
            if self.device_type == "shutter" and await studio.apply_rules(self):
                return
            manager = getattr(self.hub, "connect_manager", None)
            if manager and await manager.evaluate(self.subentry_id):
                return
        except Exception:
            _LOGGER.exception("Optional rules failed for %s", self.name)
        if self.solar_rules is not None:
            return
        if self.cfg["sun_mode"] == "off" and not self.cfg["heat_protection"]:
            if self.desired_state in (STATE_SUN, STATE_HEAT):
                await self._apply(self._open_level(), STATE_UP, reason="sun_disabled")
            return

        # A missing morning event makes _infer_desired assume night, even if
        # the shutter is already open. Do not change its target until shade starts.
        current = self.desired_state
        if self.cfg["up_mode"] == "off" and current not in (STATE_SUN, STATE_HEAT):
            if current not in (None, STATE_UP, STATE_DOWN) or not self._open_for_independent_shading():
                self._sun_start_since = None
                return
            current = STATE_UP
        if current not in DAY_STATES:
            return
        wanted, heat = self._sun_wanted()
        if not self.auto_sun:
            wanted = heat = False

        if heat:
            target_state, level, tilt = STATE_HEAT, int(self.cfg["close_level"]), None
        elif wanted:
            target_state, level, tilt = STATE_SUN, int(self.cfg["sun_level"]), self._sun_tilt()
        else:
            target_state, level, tilt = STATE_UP, self._open_level(), None

        if target_state == STATE_SUN and self._adaptive_level is not None:
            level = self._adaptive_level
        if target_state == current and not (
            target_state == STATE_SUN and self._adaptive_level is not None
            and abs(level - (self.desired_level or 0)) >= 5
        ):
            self._sun_end_since = None
            self._sun_start_since = None
            self.hub.async_update()
            return

        if target_state in (STATE_SUN, STATE_HEAT) and current == STATE_UP:
            start_delay = int(self.cfg.get("sun_start_delay", 0))
            if start_delay:
                now = dt_util.utcnow()
                self._sun_start_since = self._sun_start_since or now
                if now - self._sun_start_since < timedelta(minutes=start_delay):
                    self.hub.async_update()
                    return
        self._sun_start_since = None

        if target_state == STATE_UP and self.desired_state in (STATE_SUN, STATE_HEAT) and self.auto_sun:
            if self.cfg["keep_sun"]:
                return
            delay = int(self.cfg["sun_end_delay"])
            if delay:
                now = dt_util.utcnow()
                self._sun_end_since = self._sun_end_since or now
                if now - self._sun_end_since < timedelta(minutes=delay):
                    self.hub.async_update()
                    return
        self._sun_end_since = None
        reason = f"connect_{self._connect_reason}" if self._connect_reason else f"sun_{target_state}"
        await self._apply(level, target_state, tilt=tilt, reason=reason)

    # ------------------------------------------------------------- awnings

    async def _evaluate_awning(self) -> None:
        """Extend in sun protection, retract otherwise; wind/rain/frost/evening keep it in."""
        await self._check_manual_expiry()
        if self.emergency or self.fire_latched or self.alarm or self._manual_active() or not self.hub.active:
            return
        retracted = int(self.cfg["close_level"])
        guard = (
            self.hub.awning_guard()
            or ("warning" if self.hub.storm.guards(self) else None)
            or ("evening" if self.hub.awnings_retracted_today else None)
        )
        if guard:
            position = self.position
            if position is not None and abs(position - retracted) > self._tolerance():
                await self._move(retracted, force=True, reason=f"awning_{guard}")
            self.desired_state, self.desired_level = STATE_DOWN, retracted
            self.state = STATE_DOWN
            self._sun_start_since = None
            self._set_reason(f"awning_{guard}")
            return
        wanted, _heat = self._sun_wanted()
        if not self.auto_sun:
            wanted = False
        min_temp = float(self.hub.options.get("awning_min_temp", 0) or 0)
        if wanted and min_temp > 0:
            temp = self.hub.awning_temperature()
            wanted = temp is not None and temp >= min_temp
        target = STATE_SUN if wanted else STATE_DOWN
        if target == self.desired_state:
            self._sun_start_since = self._sun_end_since = None
            self.hub.async_update()
            return
        now = dt_util.utcnow()
        delay = int(self.cfg.get("sun_start_delay" if wanted else "sun_end_delay", 0))
        if delay:
            attr = "_sun_start_since" if wanted else "_sun_end_since"
            since = getattr(self, attr) or now
            setattr(self, attr, since)
            if now - since < timedelta(minutes=delay):
                self.hub.async_update()
                return
        self._sun_start_since = self._sun_end_since = None
        level = int(self.cfg["sun_level"]) if wanted else retracted
        await self._apply(level, target, reason="awning_extend" if wanted else "awning_retract")

    # ------------------------------------------------------------- garage doors

    async def async_check_garage(self) -> None:
        """Close a garage door that has been open longer than configured."""
        minutes = int(self.hub.options.get("garage_auto_close_minutes", 0) or 0)
        if minutes and not self.garage_venting and self._open_since and dt_util.utcnow() - self._open_since >= timedelta(minutes=minutes):
            await self.async_garage_close("garage_auto_close")

    def _garage_level(self, which: str) -> int:
        return int(self.hub.options.get(f"garage_{which}_level", 100 if which == "open" else 0))

    def _garage_is_closed(self, state: State | None) -> bool:
        """Closed or at (or below) the configured closing height."""
        if state is None:
            return False
        if state.state == "closed":
            return True
        if state.state == "opening":
            return False
        pos = state.attributes.get("current_position")
        if pos is None:
            return False
        try:
            return float(pos) <= self._garage_level("close") + self._tolerance()
        except (TypeError, ValueError):
            return False

    def _garage_reached(self, state: State | None, level: int) -> bool:
        """Already open at least to `level` (or opening)."""
        if state is None:
            return False
        if state.state == "opening":
            return True
        pos = state.attributes.get("current_position")
        if pos is not None:
            try:
                return float(pos) >= level - self._tolerance()
            except (TypeError, ValueError):
                return False
        return state.state == "open"

    def garage_condition(self, which: str, state: State | None = None) -> bool | None:
        """State of the open/close condition; None when not configured."""
        opts = self.hub.options
        entity_id = opts.get(f"garage_{which}_entity")
        if opts.get(f"garage_{which}_mode", "off") == "off" or not entity_id:
            return None
        if state is None:
            state = self.hass.states.get(entity_id)
        return state_condition(state, opts.get(f"garage_{which}_op", "on"), opts.get(f"garage_{which}_value"))

    def _garage_allowed(self, which: str) -> bool:
        """'Only allowed while' condition for automatic moves."""
        if self.hub.options.get(f"garage_{which}_mode") != "allow":
            return True
        return self.garage_condition(which) is not False

    def _garage_blocked(self, which: str) -> bool:
        return (
            not self.hub.active
            or self._manual_active()
            or self.paused
            or not self._garage_allowed(which)
        )

    async def _garage_move(self, which: str, level: int, reason: str) -> None:
        """Move the door: impulse switch, position or open/close service."""
        previous = self.position
        switch = self.cfg.get("garage_switch_entity")
        if switch:
            domain = switch.split(".", 1)[0]
            service = "press" if domain in ("button", "input_button") else "turn_on"
            await self.hass.services.async_call(domain, service, {"entity_id": switch}, blocking=False)
        else:
            state = self.hass.states.get(self.cover_entity)
            features = int(state.attributes.get("supported_features", 0)) if state is not None else 0
            if features & CoverEntityFeature.SET_POSITION:
                await self.hub.async_cover_call(
                    "set_cover_position", {"entity_id": self.cover_entity, "position": level}, checked=True
                )
            else:
                service = "open_cover" if which == "open" else "close_cover"
                await self.hub.async_cover_call(service, {"entity_id": self.cover_entity}, checked=True)
        self.last_move = dt_util.utcnow()
        self.hass.bus.async_fire(
            f"{DOMAIN}_cover_moved",
            {"entity_id": self.cover_entity, "name": self.name, "position": level, "previous_position": previous, "reason": reason, "area": self.area()},
        )
        self._set_reason(reason)

    async def async_garage_close(self, reason: str) -> None:
        """Close the garage door to the closing height (respects main switch, Automatic switch, conditions)."""
        if self.garage_emergency or self._garage_blocked("close"):
            return
        cover = self.hass.states.get(self.cover_entity)
        if cover is None or cover.state in ("closing", STATE_UNAVAILABLE, STATE_UNKNOWN) or self._garage_is_closed(cover):
            return
        await self._garage_move("close", self._garage_level("close"), reason)
        self._open_since = None

    async def async_garage_open(self, reason: str) -> None:
        """Open the garage door to the opening height (respects main switch, Automatic switch, conditions)."""
        if self.garage_emergency or self._garage_blocked("open"):
            return
        level = self._garage_level("open")
        cover = self.hass.states.get(self.cover_entity)
        if cover is None or cover.state in (STATE_UNAVAILABLE, STATE_UNKNOWN) or self._garage_reached(cover, level):
            return
        await self._garage_move("open", level, reason)
        self.garage_venting = False

    async def async_garage_vent(self) -> None:
        """Vent button: move the door to the vent height (needs a cover with position)."""
        if self.garage_emergency:
            return
        state = self.hass.states.get(self.cover_entity)
        if state is None or not int(state.attributes.get("supported_features", 0)) & CoverEntityFeature.SET_POSITION:
            _LOGGER.warning("%s: venting needs a garage door cover that supports positions", self.name)
            return
        level = int(self.hub.options.get("garage_vent_level", 20))
        previous = self.position
        await self.hub.async_cover_call(
            "set_cover_position", {"entity_id": self.cover_entity, "position": level}, checked=True
        )
        self.last_move = dt_util.utcnow()
        # Venting is not "open too long": the auto-close timer waits, evening/condition/presence closing still close.
        self.garage_venting = True
        self.hass.bus.async_fire(
            f"{DOMAIN}_cover_moved",
            {"entity_id": self.cover_entity, "name": self.name, "position": level, "previous_position": previous, "reason": "garage_vent", "area": self.area()},
        )
        self._set_reason("garage_vent")

    async def async_garage_emergency(self, active: bool) -> None:
        """Emergency opener (escape route): highest priority, opens fully, ignores every other setting."""
        if active == self.garage_emergency:
            return
        self.garage_emergency = active
        if active:
            _LOGGER.warning("%s: emergency opener – opening the garage door as escape route", self.name)
            cover = self.hass.states.get(self.cover_entity)
            # Not when already (fully) open or opening: an impulse would stop or close it again.
            if not self._garage_reached(cover, 100):
                await self._garage_move("open", 100, "garage_emergency")
            self.state = STATE_EMERGENCY
            self._set_reason("garage_emergency")
            return
        cover = self.hass.states.get(self.cover_entity)
        self.state = STATE_DOWN if cover is None or self._garage_is_closed(cover) else STATE_UP
        # The door stays open; automatic closing (timer, evening, conditions) works again.
        self._open_since = None if self.state == STATE_DOWN else dt_util.utcnow()
        self._set_reason("garage_emergency_cleared")

    @callback
    def _garage_light(self) -> None:
        """Switch the configured light on when the door opens; off again after X minutes."""
        light = self.hub.options.get("garage_light_entity")
        if not light:
            return
        self.hass.async_create_task(
            self.hass.services.async_call(light.split(".", 1)[0], "turn_on", {"entity_id": light}, blocking=False)
        )
        minutes = int(self.hub.options.get("garage_light_minutes", 0) or 0)
        self._garage_light_off_in(minutes * 60 if minutes else None)

    @callback
    def _garage_light_closed(self) -> None:
        """Door closed: light off after the configured delay (if enabled)."""
        if not self.hub.options.get("garage_light_entity") or not self.hub.options.get("garage_light_off_on_close"):
            return
        self._garage_light_off_in(int(self.hub.options.get("garage_light_close_delay", 0) or 0))

    @callback
    def _garage_light_off_in(self, seconds: int | None) -> None:
        """(Re)start the light-off timer; None = no timer, 0 = off now."""
        if self._light_off:
            self._light_off()
            self._light_off = None
        if seconds is None:
            return
        light = self.hub.options.get("garage_light_entity")

        @callback
        def _off(_now: datetime | None = None) -> None:
            self._light_off = None
            self.hass.async_create_task(
                self.hass.services.async_call(light.split(".", 1)[0], "turn_off", {"entity_id": light}, blocking=False)
            )

        if seconds <= 0:
            _off()
        else:
            self._light_off = async_call_later(self.hass, seconds, _off)

    # ------------------------------------------------------------- emergency

    async def async_emergency(self, active: bool) -> None:
        """Emergency input: highest priority, overrides alarms, manual mode and the main switch."""
        if self.device_type in ("garage", "roof_window"):
            return
        self.emergency = active
        if active:
            awning = self.cfg.get("device_type") == "awning"
            level = int(self.cfg["close_level"]) if awning else int(self.hub.options.get("emergency_level", 100))
            await self._move(level, force=True, reason="emergency", override_lockout=True)
            self.state = STATE_EMERGENCY
            self._set_reason("emergency")
            return
        # Cleared: re-apply still active alarms, otherwise back to the automation position.
        self.manual = False
        self.paused = False
        self.manual_until = None
        self._set_reason("emergency_cleared")
        for alarm in ("fire", *ALARM_PRIORITY, "frost"):
            if self.hub.alarms_active.get(alarm) and self._alarm_enabled(alarm):
                await self.async_alarm_changed(alarm, True)
        if self.fire_latched:
            await self._move(int(self.cfg["close_level"]) if self.cfg.get("device_type") == "awning" else self.hub.alarm_level("fire"), force=True, reason="alarm_fire")
            self.state = "fire"
            self._changed()
            return
        if self.alarm:
            return
        if self.desired_level is None:
            self._infer_desired()
        await self._apply(
            int(self.desired_level if self.desired_level is not None else self.cfg["open_level"]),
            self.desired_state or STATE_UP,
            tilt=self.desired_tilt,
            reason="emergency_cleared",
        )

    # ------------------------------------------------------------- closing stages

    def _blocked_for_stages(self, direction: str = "down", *, contact: bool = True) -> bool:
        return (
            self.emergency or self.alarm is not None or self.fire_latched or self._manual_active()
            or not self.hub.active or not (self.auto_up if direction == "up" else self.auto_down)
            or (contact and self.window_state() != "closed") or self._frost_lock_active()
            or self._insect_back is not None or self._locked()
        )

    def _lux_held(self, prefix: str, attr: str, below: bool) -> bool:
        """Brightness below (closing) / at least (opening) the stage limit for long enough."""
        cfg = self.cfg
        limit = float(cfg.get(f"{prefix}_lux") or 0)
        if not cfg.get(f"{prefix}_enabled") or limit <= 0:
            setattr(self, attr, None)
            return False
        lux_entity = cfg.get(f"{prefix}_lux_entity")
        lux = _number(self.hass, lux_entity) if lux_entity else self.hub.brightness()
        if lux is None or (lux >= limit if below else lux < limit):
            setattr(self, attr, None)
            return False
        now = dt_util.now()
        since = getattr(self, attr) or now
        setattr(self, attr, since)
        return now - since >= timedelta(minutes=int(cfg.get(f"{prefix}_lux_minutes", 5)))

    def _stage_results(self, prefix: str, since: datetime, lux_ok: bool) -> list[bool]:
        """One result per configured trigger of a stage (brightness, time, entity)."""
        cfg = self.cfg
        results: list[bool] = []
        if float(cfg.get(f"{prefix}_lux") or 0) > 0:
            results.append(lux_ok)
        at = logic.parse_time(cfg.get(f"{prefix}_from"))
        if at is not None and (at.hour or at.minute):
            results.append(logic.stage_time_reached(since, at, dt_util.now(), night=prefix == "close2"))
        if entity := cfg.get(f"{prefix}_entity"):
            results.append(state_is_on(self.hass.states.get(entity)))
        return results

    async def _check_open_stage(self, now: datetime, bright: bool) -> bool:
        """Opening stage 2: from the partial morning position to fully open."""
        cfg = self.cfg
        if "up" in self._day_rules and not self._day_released("up"):
            return False
        if not cfg.get("open2_enabled") or self.desired_state != STATE_OPEN_PARTLY:
            return False
        since = self._open1_at or now
        if now - since > timedelta(hours=16) or self._blocked_for_stages("up"):
            return False
        results = self._stage_results("open2", since, bright)
        if not logic.conditions_met(results, cfg.get("open2_logic", "or")):
            return False
        self._open1_at = None
        await self._apply(self._open_level(), STATE_UP, reason="open_stage2")
        await self.async_evaluate_sun()
        return True

    async def async_check_stages(self) -> None:
        """Opening stage 2, closing stage 1 by entity and closing stage 2 (night) – runs every minute."""
        if self.device_type != "shutter":
            return
        now = dt_util.now()
        cfg = self.cfg
        # Brightness is measured all the time, so a stage can follow immediately.
        dark_long_enough = self._lux_held("close2", "_dark_since", below=True)
        bright_long_enough = self._lux_held("open2", "_bright_since", below=False)
        if self.delay_pending:
            return
        if await self._check_open_stage(now, bright_long_enough):
            return

        # Stage 1: an entity turning on also closes (from a time on), while still open.
        trigger1 = cfg.get("close1_entity")
        from1 = logic.parse_time(cfg.get("close1_from"))
        if (
            trigger1
            and self.desired_state in (*DAY_STATES, STATE_OPEN_PARTLY)
            and (from1 is None or now.time() >= from1)
            and state_is_on(self.hass.states.get(trigger1))
            and not self._blocked_for_stages()
        ):
            await self.async_auto_close()
            return

        # Stage 2: only after a full close today, automation on, no lock, window closed.
        if "down" in self._day_rules and not self._day_released("down"):
            return
        if not cfg.get("close2_enabled") or self._stage1_at is None:
            return
        if self._stage2_for == self._stage1_at or now - self._stage1_at > timedelta(hours=16):
            return
        if self.delay_owns_drive:
            return
        if self.desired_state != STATE_DOWN or self._blocked_for_stages():
            return
        # AND: every configured trigger must apply · OR: one is enough. No trigger = never.
        results = self._stage_results("close2", self._stage1_at, dark_long_enough)
        if not logic.conditions_met(results, cfg.get("close2_logic", "and")):
            return
        self._stage2_for = self._stage1_at
        if self._cycle:
            self._cycle.stage_done = True
            self._cycle.target = None
        tilt = int(cfg.get("close2_tilt", -1))
        await self._apply(
            int(cfg.get("close2_level", 0)),
            STATE_DOWN,
            tilt=tilt if tilt >= 0 else None,
            reason="stage2",
        )

    # ------------------------------------------------------------- frost

    async def async_frost_lock_changed(self, locked: bool) -> None:
        """Frost lock started/ended (hub temperature)."""
        if self.device_type != "shutter" or not self.cfg.get("frost_lock"):
            return
        if locked:
            self.state = STATE_FROST_LOCK
            self._set_reason("frost_lock")
            return
        if self.desired_level is None or not self.desired_state:
            self._set_reason("frost_lock_cleared")
            return
        await self._apply(
            int(self.desired_level), self.desired_state, tilt=self.desired_tilt, reason="frost_lock_cleared"
        )

    async def _frost_open_cleared(self) -> None:
        """Frost over: a shutter opened only to the frost position now opens fully."""
        if (
            self.device_type != "shutter"
            or int(self.cfg.get("frost_open_level", -1)) < 0
            or self.desired_state != STATE_UP
            or self.desired_level is None
            or int(self.desired_level) >= int(self.cfg["open_level"])
        ):
            return
        await self._apply(int(self.cfg["open_level"]), STATE_UP, reason="frost_cleared_open")
        await self.async_evaluate_sun()

    # ------------------------------------------------------------- insect protection

    async def async_check_insect(self) -> None:
        """Once a day briefly fully up and back (insects in the shutter box) – runs every minute."""
        cfg = self.cfg
        if self.delay_owns_drive or self.device_type != "shutter" or not cfg.get("insect_enabled") or self._insect_back is not None:
            return
        now = dt_util.now()
        today = now.date()
        if self._insect_day == today:
            return
        if self._top_day == today:
            # Already fully up today – nothing to do.
            self._insect_day = today
            self._changed()
            return
        if not logic.in_time_window(now.time(), logic.parse_time(cfg.get("insect_from")), logic.parse_time(cfg.get("insect_to"))):
            return
        if temp_entity := cfg.get("insect_temp_entity"):
            temp = _number(self.hass, temp_entity)
            if temp is None or temp < float(cfg.get("insect_min_temp", 15)):
                return
        if (cond := cfg.get("insect_entity")) and not state_is_on(self.hass.states.get(cond)):
            return
        # Waits while the window is open, a lock/alarm/frost is active or the automation is off.
        if (
            self.emergency or self.alarm or self.fire_latched or self._manual_active() or self.paused
            or not self.hub.active or self.hub.alarms_active.get("frost") or self._frost_lock_active()
            or self.window_state() != "closed" or self.pending
            or self._locked() or self._privacy_on is not None
        ):
            return
        position = self.position
        if position is None:
            return
        self._insect_day = today
        if position >= 100 - self._tolerance():
            # Already at the top: nothing to drive.
            self._changed()
            return
        self._insect_back = (position, self.tilt, self.state)
        if not await self._move(100, force=True, reason="insect"):
            self._insect_back = None
            return
        self.state = STATE_INSECT
        self._set_reason("insect")
        self._insect_unsub = async_call_later(
            self.hass, max(int(self._opt("wait_time")), 20), self._insect_return
        )

    @callback
    def _insect_return(self, _now: datetime | None = None) -> None:
        self._insect_unsub = None
        self.hass.async_create_task(self._insect_restore())

    async def _insect_restore(self) -> None:
        """Back to the previous position and slat angle."""
        back, self._insect_back = self._insect_back, None
        if back is None:
            return
        level, tilt, state = back
        if self.emergency or self.alarm or self.fire_latched or self._manual_active():
            # Something more important took over meanwhile.
            self._changed()
            return
        if not await self._move(int(level), tilt, force=True, reason="insect_back"):
            return
        self.state = state if state not in (STATE_INSECT, STATE_LOCKED) else (self.desired_state or STATE_NONE)
        self._set_reason("insect_done")
        if self._privacy_on is not None:
            # Privacy started during the short run: apply it now.
            await self._privacy_enter(first=True)

    # ---------------------------------------------------------- weather warning

    async def async_warning(self) -> None:
        """Retract the awning / close the roof window once when a warning begins, also in manual mode."""
        since = self.hub.storm.guards(self)
        if since == self._warned:
            return
        if since is None:
            self._warned = None
            self._changed()
            return
        cover = self.hass.states.get(self.cover_entity)
        if self.emergency or self.position is None or cover is None:
            return
        closed = int(self.cfg["close_level"])
        if self.position > closed + self._tolerance() or cover.state == "opening":
            # Remembered before the queue, so the minute tick does not send it twice.
            before, self._warned = self._warned, since
            reason = "roof_warning" if self.device_type == "roof_window" else "awning_warning"
            if not await self._move(closed, force=True, reason=reason):
                self._warned = before
                return
            self.desired_state, self.desired_level = STATE_DOWN, closed
            self.state = STATE_DOWN
            if self.device_type == "roof_window":
                self._open_since = None
            self._set_reason(reason)
        self._warned = since
        self._changed()

    # ------------------------------------------------------------- roof windows

    async def async_check_roof(self) -> None:
        """Close on rain/wind (always) and after being open too long – runs every minute."""
        if self.device_type != "roof_window":
            return
        if guard := self.hub.roof_guard():
            await self.async_roof_close(f"roof_{guard}", always=True)
            return
        minutes = int(self.hub.options.get("roof_window_auto_close_minutes", 0) or 0)
        if minutes and self._open_since and dt_util.utcnow() - self._open_since >= timedelta(minutes=minutes):
            await self.async_roof_close("roof_auto_close")

    async def async_roof_close(self, reason: str, *, always: bool = False) -> None:
        """Close the roof window (rain/wind and explicit commands also in manual mode / main switch off)."""
        if not always and (not self.hub.active or self._manual_active()):
            return
        cover = self.hass.states.get(self.cover_entity)
        position = self.position
        if cover is None or cover.state == "closing" or position is None:
            return
        closed_level = int(self.cfg["close_level"])
        if position <= closed_level + self._tolerance() or cover.state == "closed":
            return
        await self._move(closed_level, force=True, reason=reason)
        self.desired_state, self.desired_level = STATE_DOWN, closed_level
        self.state = STATE_DOWN
        self._open_since = None
        self._set_reason(reason)

    async def async_roof_vent(self) -> None:
        """Vent button: open the roof window to the vent position (not while it rains / is windy)."""
        if guard := self.hub.roof_guard():
            self._set_reason(f"roof_blocked_{guard}")
            return
        await self._move(int(self.hub.options.get("roof_window_vent_level", 20)), force=True, reason="roof_vent")
        self.state = STATE_UP
        self._open_since = self._open_since or dt_util.utcnow()
        self._set_reason("roof_vent")

    async def async_alarm_changed(self, alarm: str, active: bool) -> None:
        """React to a global alarm."""
        if alarm == "frost" and not active and not self.emergency and not self._manual_active():
            await self._frost_open_cleared()
        if not self._alarm_enabled(alarm):
            return
        if self.emergency:
            # Emergency wins; alarms are re-applied when it ends.
            if alarm == "fire" and active:
                self.fire_latched = True
            return
        if alarm == "fire":
            if active:
                self.fire_latched = True
                fire_level = int(self.cfg["close_level"]) if self.cfg.get("device_type") == "awning" else self.hub.alarm_level("fire")
                await self._move(fire_level, force=True, reason="alarm_fire")
                self.state = "fire"
                self._set_reason("alarm_fire")
            else:
                # Stays latched until 'open all' / 'close all' (escape routes!).
                self._set_reason("fire_cleared_waiting")
            return

        if alarm == "frost":
            if self.alarm or self.fire_latched or self._manual_active():
                return
            if active and self.desired_state in (STATE_DOWN, STATE_INTERMEDIATE) and not self._frost_lock_active():
                if await self._move(self.hub.alarm_level("frost"), reason="alarm_frost"):
                    self.state = "frost"
                    self._set_reason("alarm_frost")
            elif not active and self.state == "frost":
                level, state = self._close_target()
                await self._apply(level, state, reason="frost_cleared")
            return

        if alarm == "hail" and active and self.alarm:
            # A sensor of the house already protects this shutter; hail follows when that ends.
            return
        active_set = {
            a for a in ALARM_PRIORITY if self.hub.alarms_active.get(a) and self._alarm_enabled(a)
        }
        new = logic.next_alarm(self.alarm, active_set, alarm, active, ALARM_PRIORITY)
        if new == self.alarm and not active:
            return
        self.alarm = new
        if self.fire_latched:
            self._changed()
            return
        if new and self._frost_lock_active():
            # Frozen: do not move, only remember the alarm.
            self.state = new
            self._set_reason(f"alarm_{new}_frost_lock")
        elif new:
            # Awnings retract (closed position) on wind and rain instead of the shutter level.
            level = int(self.cfg["close_level"]) if self.cfg.get("device_type") == "awning" else self._alarm_level(new)
            if await self._move(level, force=True, reason=f"alarm_{new}"):
                self.state = new
                self._set_reason(f"alarm_{new}")
        elif self.desired_level is not None and self.desired_state:
            await self._apply(
                int(self.desired_level), self.desired_state, tilt=self.desired_tilt, reason="alarm_cleared"
            )

    # ------------------------------------------------------------------ info

    def info(self) -> dict[str, Any]:
        """Attributes for the status sensor and the panel."""
        manual_until = self.manual_until if self._manual_active() else None
        orientation, half_range = self.solar_window
        return {
            "shutter_captain": "shutter",
            **({"solar": self.solar_info} if self.solar_rules is not None else {}),
            **({"day_control": self.day_info()} if self._day_rules else {}),
            **({"close_delay": self.delay_info()} if self.delay_enabled else {}),
            "entry_id": self.hub.entry.entry_id,
            "subentry_id": self.subentry_id,
            "name": self.name,
            "cover_entity": self.cover_entity,
            "position": self.position,
            "tilt": self.tilt,
            "area": self.area(),
            "up_mode": self.cfg["up_mode"],
            "down_mode": self.cfg["down_mode"],
            "sun_mode": self.cfg["sun_mode"],
            "desired_state": self.desired_state,
            "desired_level": self.desired_level,
            "reason": self.shown_reason,
            "manual": self._manual_active(),
            "paused": self.paused and self._manual_active(),
            "manual_until": _iso(manual_until),
            "manual_info": self.manual_info,
            "alarm": "fire" if self.fire_latched else self.alarm,
            "window": self.window_state(),
            "pending": self.pending,
            "auto_up": self.auto_up,
            "auto_down": self.auto_down,
            "auto_sun": self.auto_sun,
            "next_open": _iso(self.next_event("up")),
            "next_close": _iso(self.next_event("down")),
            "last_move": _iso(self.last_move),
            "window_azimuth": orientation,
            "azimuth_range": half_range,
            "open_level": self.cfg["open_level"],
            "close_level": self.cfg["close_level"],
            "sun_level": self.cfg["sun_level"],
            "sun_checks": self._sun_checks,
            "device_type": self.device_type,
            "open_since": _iso(self._open_since),
            "emergency": self.emergency or self.garage_emergency,
            "garage_venting": self.garage_venting,
            "lockout": self.cfg.get("lockout"),
            "closing_locked": self.lockout_blocks(int(self.cfg["close_level"])),
            "stage2_done": self._stage2_for is not None and self._stage2_for == self._stage1_at,
            "vent_level": self.cfg.get("vent_level", 30),
            "privacy_level": self.cfg.get("privacy_level", 30),
            "my_level": self.cfg.get("my_level", 50),
            "frost_lock": self._frost_lock_active(),
            "frost_open_level": self.cfg.get("frost_open_level", -1),
            "insect_enabled": bool(self.cfg.get("insect_enabled")),
            "insect_done": self._insect_day == dt_util.now().date(),
            "open_partly": self.desired_state == STATE_OPEN_PARTLY,
            "roof_guard": self.hub.roof_guard() if self.device_type == "roof_window" else None,
            "privacy_active": self._privacy_on is not None,
            "locked": self._locked(),
            "lock_pending": self._lock_pending,
            "no_position": bool(self.cfg.get("no_position")),
            "tilt_level": self.desired_tilt,
        }


def _number(hass, entity_id: str | None) -> float | None:
    if not entity_id:
        return None
    return state_number(hass.states.get(entity_id))


def _stamp(value: Any) -> float | None:
    return value if type(value) is float else None


def _iso(moment: datetime | None) -> str | None:
    return moment.isoformat() if moment else None


def _parse_date(value: Any) -> date | None:
    if not value:
        return None
    try:
        return date.fromisoformat(str(value))
    except ValueError:
        return None


def _parse_dt(value: Any) -> datetime | None:
    if not value:
        return None
    return dt_util.parse_datetime(value)
