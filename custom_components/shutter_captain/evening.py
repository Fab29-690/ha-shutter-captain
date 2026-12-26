"""Evening methods of ShutterController. The hub owns all regular schedule triggers."""

from __future__ import annotations

from dataclasses import asdict
from datetime import UTC, datetime
import logging

from homeassistant.helpers.event import async_track_point_in_time, async_track_state_change_event
from homeassistant.util import dt as dt_util

from . import close_delay as policy, coordination, operations, studio
from .const import STATE_DOWN, STATE_INTERMEDIATE, STATE_NONE, STATE_UP


_LOGGER = logging.getLogger(__name__)


class EveningMixin:
    def _init_delay(self):
        self._presence_events = {}
        self._cycle = None
        self._delay_timer = None
        self._delay_due = None
        self._delay_busy = self._delay_stopped = False
        self._delay_status = "idle"
        self._regular_close = None
        self._delay_changed_while_busy = False

    @property
    def delay_enabled(self):
        return self.device_type == "shutter" and self.cfg.get("delay_enabled", False)

    @property
    def delay_pending(self):
        return self.delay_enabled and self._cycle is not None and self._cycle.phase == "waiting"

    @property
    def delay_intermediate(self):
        return self.delay_pending and self._delay_target(self._cycle)[1] == STATE_INTERMEDIATE

    @property
    def delay_owns_drive(self):
        """Do not let a comfort rule race a pending close or its motor travel."""
        return (
            self.delay_pending
            or self._delay_busy
            or bool(
                self._cycle
                and self._cycle.phase == "closed"
                and self._cycle.stage
                and self._command_until
                and dt_util.utcnow() < self._command_until
            )
        )

    def _delay_period(self, now):
        day = policy.evening(now)
        period = self.cfg["delay_period"]
        return period == "always" or (self.hub.is_xmas(day) if period == "xmas" else self.hub.is_summer(day))

    def _delay_key(self):
        return {
            k: list(v) if isinstance(v, tuple) else v
            for k, v in self.cfg.items()
            if (k.startswith("delay_") or k in ("cover_entity", "down_mode", "close1_entity"))
            and not (k in ("delay_mapping", "delay_absent") and not v)  # Keep 4.4.0 evening snapshots compatible.
        }

    def _delay_store(self):
        if self.delay_enabled and self._cycle:
            return dict(settings=self._delay_key(), cycle=asdict(self._cycle))
        return None

    def _restore_delay(self, data):
        if self.delay_enabled and isinstance(data, dict) and data.get("settings") == self._delay_key():
            self._cycle = policy.Cycle.load(data.get("cycle"))
            # A user could have operated the motor while HA was offline. Preserve the
            # scheduled cycle and stages, but never infer continuous ownership of a close.
            if self._cycle:
                self._cycle.target = None
                self._cycle.confirmed = False
            if self._cycle and self._cycle.stage and self._cycle.phase == "closed":
                self._stage1_at = datetime.fromtimestamp(self._cycle.stage, dt_util.now().tzinfo)
                if self._cycle.stage_done:
                    self._stage2_for = self._stage1_at

    def _delay_ids(self):
        mode = self.cfg["delay_mode"]
        ids = set(self.cfg["delay_people"] or ()) if mode != "entity" else set()
        if mode != "presence" and self.cfg["delay_entity"]:
            ids.add(self.cfg["delay_entity"])
        return sorted(ids)

    def _delay_value(self, eid, source):
        value = getattr(source, "state", None)
        if eid.startswith(policy.SELECT_PREFIXES) and eid in (self.cfg["delay_people"] or ()):
            if value not in policy.options(source):
                return None
        return value

    def _signals(self, previous=None):
        states = {e: self._delay_value(e, self.hass.states.get(e)) for e in self._delay_ids()}
        if previous:
            states.update(previous)
        return policy.signals(self.cfg, states)

    def _listen_delay(self):
        if not self.delay_enabled:
            return
        self._delay_stopped = False
        if ids := self._delay_ids():
            self._unsubs.append(async_track_state_change_event(self.hass, ids, self._delay_input))

    async def _delay_input(self, event):
        if self._delay_stopped:
            return
        eid = event.data["entity_id"]
        old = self._delay_value(eid, event.data.get("old_state"))
        new = self._delay_value(eid, event.data.get("new_state"))
        if old == new:
            return
        mapping = self.cfg.get("delay_mapping")
        before = policy.present(eid, old, mapping)
        after = policy.present(eid, new, mapping)
        member = eid in (self.cfg["delay_people"] or ())
        arrival = (
            member and before is False and after is True
            and self._signals({eid: old}).presence is False and self._signals().presence is True
            and self._delay_value(eid, self.hass.states.get(eid)) == new
        )
        detail = None
        if member and eid.startswith(policy.SELECT_PREFIXES):
            transition = "arrival" if before is False and after is True else (
                "departure" if before is True and after is False else "none"
            )
            detail = dict(previous=before, transition=transition)
            self._presence_events[eid] = detail
            if transition == "arrival":
                detail["suppressed"] = self._arrival_block(arrival)
            if before is not after:
                _LOGGER.debug("Close delay %s source %s: %s -> %s (%s)", self.cover_entity, eid,
                              before, after, detail.get("suppressed") or transition)
            if before is after and eid != self.cfg.get("delay_entity"):
                self.hub.async_update()
                return
        if self._delay_busy:
            self._delay_changed_while_busy = True
            if self.delay_pending and self._signals().hold:
                self._cycle.release = None
                self._changed()
        await self.async_check_delay(arrival=arrival)
        if arrival and detail and not detail.get("suppressed") and self._delay_status != "reopened":
            detail["suppressed"] = "movement_guard"
        self.hub.async_update()

    def _arrival_block(self, arrival):
        """Explain the input event without granting movement authority."""
        cycle = self._cycle
        if not arrival:
            return "no_aggregate_arrival"
        if not self.cfg["delay_reopen"]:
            return "reopen_disabled"
        if not cycle or cycle.phase != "closed" or not cycle.confirmed:
            return "no_confirmed_close"
        if dt_util.now().timestamp() >= cycle.latest:
            return "deadline"
        if self._delay_busy:
            return "busy"
        if not self._signals().hold:
            return "hold_inactive"
        if self.hub.sun_position()[1] >= 0:
            return "daylight"
        if self._manual_active() or self.paused or not self.auto_up or not self.auto_down or not self.hub.active:
            return "automation_blocked"
        return None

    def _stop_delay_timer(self):
        self._delay_due = None
        if self._delay_timer:
            self._delay_timer()
            self._delay_timer = None

    def _arm_delay(self, when):
        if self._delay_timer and when == self._delay_due:
            return
        self._stop_delay_timer()
        if self._delay_stopped or when is None or when <= dt_util.now().timestamp():
            return

        async def wake(_now):
            self._delay_timer = None
            await self.async_check_delay()

        self._delay_due = when
        self._delay_timer = async_track_point_in_time(self.hass, wake, datetime.fromtimestamp(when, UTC))

    def _observe_evening_motion(self, old, new):
        """Revoke permission on interruption, even within the motor wait interval."""
        c = self._cycle
        if not c or c.phase != "closed" or c.target is None:
            return
        # A later manual close to a previously requested height is not a receipt.
        if (
            not c.confirmed
            and new
            and not getattr(getattr(new, "context", None), "user_id", None)
            and new.state in ("open", "closed")
            and new.attributes.get("current_position") == c.target
            and not new.attributes.get("assumed_state")
            and c.stage
            and 0 <= dt_util.now().timestamp() - c.stage <= self._opt("wait_time")
        ):
            c.confirmed = True
            self._changed()
            return
        if (
            not new
            or getattr(getattr(new, "context", None), "user_id", None)
            or new.state in ("unknown", "unavailable", "opening")
            or old
            and old.attributes.get("current_position") == c.target
            and (new.state == "closing" or new.attributes.get("current_position") != c.target)
        ):
            c.target = None
            self._changed()

    def _cancel_evening(self):
        if self._cycle and self._cycle.phase != "cancelled":
            self._cycle.phase = "cancelled"
            self._cycle.target = None
            self._delay_status = "cancelled"
            self._stop_delay_timer()
            self._stage1_at = None
            self._changed()

    def _delay_release_manual(self):
        """The evening close ends manual mode as without a delay: the hold runs, then the shutter closes."""
        if not self.manual_ends_on_event:
            return
        self._event_releases_manual()
        # Nothing moves yet, so say where the shutter stands instead of "manual".
        at_top = self.position is not None and abs(self.position - self._open_level()) <= self._tolerance()
        self.state = STATE_UP if at_top else STATE_NONE

    def _delay_remember(self, c):
        """A pause or lasting manual mode outlives this close: resuming later catches up on it."""
        self.desired_level, self.desired_state = self._delay_target(c)
        self.desired_tilt = None
        self._cancel_evening()
        self._set_reason("blocked_manual")

    async def _delay_trigger(self, full=False, *, ends_manual=True):
        """Consume the normal close, including duplicate brightness and stage-one events."""
        if not self.delay_enabled:
            return False
        now = dt_util.now()
        if self._delay_stopped:
            return True
        c = self._cycle
        if c and policy.evening(datetime.fromtimestamp(c.start, now.tzinfo)) == policy.evening(now):
            if full and c.phase == "closed":
                # A subsequent full close is separate from stage 1 and ends arrival eligibility.
                if c.full:
                    return True
                c.full = True
                c.target = None
                c.phase = "waiting"
                c.latest = now.timestamp()
                self._changed()
            elif c.phase != "waiting":
                return True
            elif full:
                if self._delay_busy:
                    self._delay_changed_while_busy = True
                c.full = True
                self._changed()
        else:
            if not self._delay_period(now):
                self._cycle = None
                self._stop_delay_timer()
                return False
            ts = now.timestamp()
            latest = policy.deadline(now, self.cfg["delay_latest"]).timestamp()
            self._cycle = policy.Cycle(ts, latest, release=None if self._signals().hold else ts, full=full)
            self._delay_status = "idle"
            self._stage1_at = self._stage2_for = None
            if ends_manual:
                self._delay_release_manual()
            self._changed()
        await self.async_check_delay()
        return True

    def _delay_target(self, c):
        if c.full:
            return int(self.cfg["close_level"]), STATE_DOWN
        if self.cfg.get("cond_mode") == "half_close" and self.conditions_ok():
            return int(self.cfg["cond_level"]), STATE_INTERMEDIATE
        return self._close_target()

    def _can_delay_move(self, level, opening):
        mode = self.cfg["down_mode"]
        if (
            self._delay_stopped
            or self._blocked_for_stages()
            or self.paused
            or self.manual_only
            or self.privacy_target() is not None
            or self._privacy_on is not None
            or self._vent_timer
            or coordination.safety_blocks(self)
            or (mode.endswith("_auto") and not self.hub.area_auto(mode[:-5]))
            or self.cfg["summer_no_close"]
            and self.hub.is_summer()
            or self.cfg.get("cond_mode") == "no_close"
            and self.conditions_ok()
            or self._command_until
            and dt_util.utcnow() < self._command_until
        ):
            return False
        state = self.hass.states.get(self.cover_entity)
        if not state or state.state not in ("open", "closed") or self.position is None:
            return False
        if not opening:
            return not self.lockout_blocks(level)
        return (
            self._cycle.target is not None
            and self._cycle.confirmed
            and not operations.blockers(self, "up")
            and not studio.movie(self.hub, self)
            and not self.cfg.get("no_position")
            and not state.attributes.get("assumed_state")
            and type(state.attributes.get("current_position")) in (int, float)
            and state.attributes["current_position"] == self._cycle.target
            and self._expected == self._cycle.target
            and self.desired_level == self._cycle.target
            and self.desired_state in (STATE_DOWN, STATE_INTERMEDIATE)
            and self.position + self._tolerance() < level <= self._open_level()
            and self.hub.sun_position()[1] < 0
        )

    async def async_check_delay(self, *, arrival=False):
        c = self._cycle
        if not self.delay_enabled or not c or self._delay_stopped or self._delay_busy:
            return
        now = dt_util.now()
        if c.expired(now):
            self._stop_delay_timer()
            if c.phase == "waiting":
                self._cancel_evening()
                self._set_reason("delay_expired")
            return
        held = self._manual_active() or self.paused
        if (
            (held and c.phase != "waiting")
            or not self.auto_down
            or not self.hub.active
            or not self._delay_period(now)
        ):
            self._cancel_evening()
            return
        arrival = arrival and self.cfg["delay_reopen"] and self.cfg["delay_mode"] != "entity"
        signals = self._signals()
        action, release = policy.decide(
            c,
            signals,
            now,
            self.cfg["delay_minutes"],
            arrival=arrival,
            dark=arrival and self.hub.sun_position()[1] < 0,
        )
        if action in ("closed", "finished"):
            return
        if c.release != release:
            c.release = release
            self._changed()
        if action in ("hold", "grace"):
            self._arm_delay(c.latest if release is None else release)
            if held:
                return
            status = signals.reason if action == "hold" else "grace"
            if self._delay_status != status:
                self._delay_status = status
                self._set_reason("delay_" + status)
            return
        if held:
            self._delay_remember(c)
            return
        opening = action == "reopen"
        level, state = (int(self.cfg["delay_level"]), STATE_UP) if opening else self._delay_target(c)
        if not self._can_delay_move(level, opening) or self._keep_height(state):
            if not opening and c.latest > now.timestamp():
                self._arm_delay(c.latest)
            if not opening and self._delay_status != "blocked":
                self._delay_status = "blocked"
                self._set_reason("delay_blocked")
            return

        def guard():
            if (
                self._cycle is not c
                or c.phase != ("closed" if opening else "waiting")
                or not self._can_delay_move(level, opening)
            ):
                return False
            decision, _ = policy.decide(
                c, self._signals(), dt_util.now(), self.cfg["delay_minutes"], arrival=arrival, dark=opening
            )
            return (
                decision == "reopen"
                if opening
                else (
                    decision in ("close", "deadline")
                    and self._delay_target(c) == (level, state)
                    and self.position > level + self._tolerance()
                )
            )

        self._delay_busy = True
        try:
            self._stop_delay_timer()
            if not opening and self.position <= level + self._tolerance():
                # Already closed, possibly by hand. This is never proof of an automatic close.
                c.phase = "closed"
                c.target = None
                self._delay_status = "closed"
                self._changed()
                return
            sent = await self._apply(level, state, reason="delay_" + action, delay_guard=guard)
            if not sent or self._cycle is not c or c.phase == "cancelled":
                if self.delay_pending and not self._delay_stopped:
                    self._delay_status = "blocked"
                    self._arm_delay(c.latest)
                    self._changed()
                return
            c.release = None
            c.phase = "waiting" if opening else "closed"
            c.target = None if opening or c.full else level
            c.confirmed = False
            self._delay_status = "reopened" if opening else "closed"
            self._wake_start = None
            self._studio_mode = ""
            self._stage1_at = None if opening else dt_util.now()
            c.stage = self._stage1_at.timestamp() if self._stage1_at else None
            c.stage_done = False
            if opening:
                self._arm_delay(c.latest)
            self._lamp(not opening)
            self._changed()
        finally:
            self._delay_busy = False
            if self._delay_changed_while_busy:
                self._delay_changed_while_busy = False
                # A fresh signal may have cancelled the queued command or reset the grace timer.
                if self.delay_pending and not self._delay_stopped:
                    self._arm_delay(dt_util.now().timestamp() + 0.1)

    def presence_diagnostics(self):
        result = {}
        mapping = self.cfg.get("delay_mapping") or {}
        for eid in policy.select_ids(self.cfg):
            source = self.hass.states.get(eid)
            values = policy.options(source)
            rows = mapping.get(eid, {})
            result[eid] = {
                "state": getattr(source, "state", None),
                "mapping": rows,
                "presence": policy.present(eid, self._delay_value(eid, source), mapping),
                "removed": sorted(set(rows) - set(values)) if values else [],
                "unmapped": [v for v in values if v not in rows],
                "automation_status": self._delay_status,
                "reason": self.shown_reason,
                **self._presence_events.get(eid, {}),
            }
        return result

    def delay_info(self):
        now = dt_util.now()
        c = self._cycle
        if c and c.expired(now):
            c = None
        signals = self._signals()
        regular = (
            datetime.fromtimestamp(c.start, now.tzinfo) if c else self._regular_close or self.plan_today.close
        )
        latest = (
            datetime.fromtimestamp(c.latest, now.tzinfo)
            if c
            else policy.deadline(regular or now, self.cfg["delay_latest"])
        )
        return dict(
            status=(self._delay_status if c.phase == "waiting" else c.phase) if c else "idle",
            hold=signals.reason,
            presence=signals.presence,
            entity=signals.entity,
            regular=regular.isoformat() if regular else None,
            latest=latest.isoformat(),
            release=datetime.fromtimestamp(c.release, now.tzinfo).isoformat()
            if c and c.phase == "waiting" and c.release
            else None,
        )
