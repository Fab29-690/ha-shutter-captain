"""Event-driven solar control using the existing controller and guarded radio queue."""

from __future__ import annotations

from collections import deque
from copy import deepcopy
import logging

from homeassistant.helpers.event import async_call_later, async_track_state_change_event
from homeassistant.util import dt as dt_util

from . import coordination, solar, studio
from .const import STATE_HEAT, STATE_SUN, STATE_UP

_LOGGER = logging.getLogger(__name__)
SOLAR_STATES = (STATE_SUN, STATE_HEAT)


class SolarMixin:
    def _init_solar(self):
        self.solar_rules = solar.resolve(self.hub.options, self.cfg, self.area())
        self.auto_heat = self.auto_glare = True
        self.solar_info = {}
        self.solar_log = deque(maxlen=32)
        self._solar_memory = {k: {} for k in solar.KINDS}
        self._solar_session = None
        self._solar_busy = self._solar_dirty = False
        self._solar_timer = self._solar_signature = None
        self._solar_fail_until = 0
        self._solar_sent = None

    @property
    def solar_enabled(self):
        if self.solar_rules is None:
            return self.cfg["sun_mode"] != "off" or self.cfg["heat_protection"]
        return any(r["enabled"] and getattr(self, "auto_" + k) for k, r in self.solar_rules.items())

    @property
    def solar_window(self):
        """Primary facade for consumers that represent one orientation only."""
        if not self.solar_rules:
            return self.cfg["azimuth"], self.cfg["azimuth_range"]
        kind = "heat" if self.solar_rules["heat"]["enabled"] else "glare"
        return solar.sector(self.solar_rules[kind])

    def _solar_store(self):
        return dict(
            cover=self.cover_entity,
            rules=self.solar_rules,
            session=self._solar_session,
            auto_heat=self.auto_heat,
            auto_glare=self.auto_glare,
            memory=self._solar_memory,
        )

    def _restore_solar(self, saved):
        if self.solar_rules is None:
            return
        if self.solar_rules and isinstance(saved, dict) and saved.get("cover") == self.cover_entity:
            self.auto_heat = saved.get("auto_heat", True) is True
            self.auto_glare = saved.get("auto_glare", True) is True
            session = saved.get("session")
            if (
                isinstance(session, dict)
                and session.get("owner") in solar.KINDS
                and type(session.get("previous")) is int
                and 0 <= session["previous"] <= 100
                and self.desired_state in SOLAR_STATES
            ):
                self._solar_session = session
                # A position changed while HA was down must not trigger a stale return.
                if (
                    self.position is not None
                    and self._expected is not None
                    and abs(self.position - self._expected) > self._tolerance()
                    and (self._stood is None or abs(self.position - self._stood) > self._tolerance())
                    and self.state in SOLAR_STATES
                    and not self.cfg.get("no_position")
                ):
                    # Undone if this height turns out to be a slip of the drive after the restart.
                    self._solar_held = (session, self.desired_state, self.desired_level, self.desired_tilt)
                    self._solar_session = None
                    self._note_manual("outage", self._stood, self.position)
                    self.manual = True
                    self.manual_until = None
            if saved.get("rules") == self.solar_rules:
                for k in solar.KINDS:
                    memory = saved.get("memory")
                    old = memory.get(k) if isinstance(memory, dict) else None
                    if isinstance(old, dict) and isinstance(old.get("flags"), dict):
                        # Reconfirm uninterrupted delays after downtime.
                        self._solar_memory[k] = dict(
                            active=old.get("active") is True,
                            flags={f: v is True for f, v in old["flags"].items()},
                        )
        if self.desired_state in SOLAR_STATES and not self._solar_session:
            self.desired_state, self.desired_level, self.desired_tilt = STATE_UP, self.position, None

    def _listen_solar(self):
        if not self.solar_rules:
            return
        ids = solar.sources(self.solar_rules) | {"sun.sun", self.cover_entity}
        for key in (
            "window_entity",
            "tilt_entity",
            "lock_entity",
            "privacy_entity",
            "privacy2_entity",
            "cond1_entity",
            "cond2_entity",
        ):
            if self.cfg.get(key):
                ids.add(self.cfg[key])
        self._unsubs.append(async_track_state_change_event(self.hass, sorted(ids), self._solar_event))
        self._schedule_solar(1)

    async def _solar_event(self, event):
        self._schedule_solar(0.5)

    def _schedule_solar(self, seconds):
        if self._delay_stopped:
            return
        if self._solar_timer:
            self._solar_timer()

        async def run(_):
            self._solar_timer = None
            await self.async_evaluate_sun()

        self._solar_timer = async_call_later(self.hass, seconds, run)

    def _solar_results(self, memory, simulation=None):
        now = dt_util.utcnow().timestamp()
        sun = self.hub.solar_position(now) if not simulation else self.hub.sun_position(simulation[0])
        results = {}
        for k, rule in self.solar_rules.items():
            values = {}
            if not getattr(self, "auto_" + k):
                rule = dict(rule, enabled=False)
            if rule["enabled"]:
                for key in solar.DOMAINS:
                    if not rule.get(key) or (key == "forecast_radiation" and not rule["forecast"]):
                        continue
                    state = self.hass.states.get(rule[key])
                    values[key] = (
                        solar.reading(key, state) if solar.fresh(state, now, rule["max_age"]) else None
                    )
                if rule["forecast"] and rule["forecast_temp"]:
                    values["forecast_temp"] = self.hub.solar_forecast(now, rule["max_age"])
                if simulation:
                    for field, v in zip(("outdoor", "indoor", "lux"), simulation[1:], strict=True):
                        if rule.get(field):
                            values[field] = v
                if self.cfg.get("cond_mode") == "sun":
                    values["condition"] = self.conditions_ok()
            results[k] = solar.evaluate(k, rule, sun, values, memory[k], now, preview=bool(simulation))
        return sun, results

    def _solar_probe(self, simulation=None):
        if not self.solar_rules:
            return False, False
        sun, results = self._solar_results(deepcopy(self._solar_memory), simulation)
        if simulation:
            self._solar_preview = dict(rules=results, azimuth=sun[0], elevation=sun[1])
            self._sun_checks = results["glare"]["checks"]
            self._adaptive_level = solar.decide(self.solar_rules, results, None, None)[1]
        return results["glare"]["active"], results["heat"]["active"]

    def _solar_block(self, target, results, now, *, opening=False):
        if self._delay_stopped or not self.hub.active:
            return "automation"
        if self._manual_active() or self.paused or self.manual_only:
            return "manual"
        if self.emergency or self.alarm or self.fire_latched:
            return "alarm"
        if self._frost_lock_active():
            return "frost"
        if self.window_state() != "closed":
            return "door"
        if self._locked():
            return "lock"
        if target is not None and self.position is not None:
            upward = target > self.position
            profile = self.cfg["up_mode" if upward else "down_mode"]
            if profile.endswith("_auto") and not self.hub.area_auto(profile[:-5]):
                return "automation"
            if self.cfg.get("cond_mode") == ("no_open" if upward else "no_close") and self.conditions_ok():
                return "condition"
        if blocks := coordination.safety_blocks(self):
            return blocks[0]
        if self._insect_back or self._vent_timer or self._window_timer:
            return "drive"
        if self.privacy_target() is not None or self._privacy_on is not None:
            return "privacy"
        if (self.delay_owns_drive or (self.day_pending and not opening)) and not results["heat"]["active"]:
            return "schedule"
        if not opening and self.desired_state not in (STATE_UP, *SOLAR_STATES):
            if self.cfg["up_mode"] != "off" or not self._open_for_independent_shading():
                return "night"
        if self.auto_down and self.plan_today.close and dt_util.now() >= self.plan_today.close:
            return "night"
        cover = self.hass.states.get(self.cover_entity)
        if not cover or cover.state not in ("open", "closed") or self.position is None:
            return "drive"
        if (
            self.cfg.get("no_position")
            or cover.attributes.get("assumed_state")
            or solar.number(cover.attributes.get("current_position"), 0, 100) is None
        ):
            return "feedback"
        # A previous position still reported while the motor starts is not return feedback.
        if self._solar_fail_until > now or (
            self._command_until and self._command_until.timestamp() > now and self.position != self._expected
        ):
            return "busy"
        if target is None or abs(self.position - target) <= self._tolerance():
            return None
        if self._solar_sent == (target, self.position):
            return "feedback"
        keys = {k for k, r in results.items() if r["active"]}
        if self._solar_session:
            keys.add(self._solar_session["owner"])
        if self.last_move and keys and not opening:
            interval = max(self.solar_rules[k]["interval"] for k in keys)
            if now < self.last_move.timestamp() + interval * 60:
                return "interval"
        return None

    def _solar_decision(self, memory, *, opening=False):
        sun, results = self._solar_results(memory)
        if not self.auto_sun:
            for k, r in results.items():
                r.update(active=False, status="disabled")
                memory[k].clear()
        owner, target, requests = solar.decide(
            self.solar_rules, results, self._solar_session, self._open_level()
        )
        now = dt_util.utcnow().timestamp()
        block = self._solar_block(target, results, now, opening=opening)
        if owner in results:
            if results[owner]["status"] == "unavailable":
                block = block or "unavailable"
            elif results[owner]["status"] == "off_delay" and not self._solar_session:
                # A guard may have prevented the initial move for the entire sunny period.
                block = block or "off_delay"
        return dict(
            azimuth=sun[0],
            elevation=sun[1],
            rules=results,
            requests=requests,
            owner=owner,
            target=target,
            block=block,
            priority=block or owner or "schedule",
        )

    def _solar_publish(self, decision, sent=None):
        changed = self.solar_info != decision
        self.solar_info = decision
        self._sun_checks = decision["rules"]["glare"]["checks"]
        signature = (
            decision["priority"],
            decision["owner"],
            decision["target"],
            decision["requests"],
            [(r["status"], r["checks"]) for r in decision["rules"].values()],
        )
        if signature != self._solar_signature or sent is not None:
            self._solar_signature = signature
            self.solar_log.appendleft(
                dict(
                    at=dt_util.utcnow().isoformat(),
                    position=self.position,
                    cause=decision["owner"] or "solar",
                    command=sent,
                    **decision,
                )
            )
            self._changed()
        elif changed:
            self.hub.async_update()

    async def _run_solar(self, *, opening=None, day_guard=None):
        """Serialise evaluations. Only commit the intent after the queue accepts it."""
        if self._delay_stopped:
            return True
        if not self.solar_rules:
            return False
        if self._solar_busy:
            self._solar_dirty = True
            return opening is None
        self._solar_busy = True
        try:
            if self.desired_state not in SOLAR_STATES:
                self._solar_session = None
            if self._solar_sent and self.position != self._solar_sent[1]:
                self._solar_sent = None
            d = self._solar_decision(self._solar_memory, opening=opening is not None)
            due = [r["due"] for r in d["rules"].values() if "due" in r]
            if due:
                self._schedule_solar(max(0.1, min(due) - dt_util.utcnow().timestamp()))
            owner, target = d["owner"], d["target"]
            # A scheduled night/away close also supersedes a pending solar return.
            if (
                owner
                and opening is None
                and d["block"] in (None, "interval", "unavailable")
                and not self.day_pending
                and not self.delay_owns_drive
                and await studio.apply_rules(self, closing_only=True)
            ):
                self._solar_session = None
                d.update(block="night", priority="night")
            if not owner or d["block"] or (day_guard and not day_guard()):
                self._solar_publish(d)
                return bool(owner) and opening is None
            current = self.position
            sent = None
            if target is not None and abs(current - target) > self._tolerance():
                original_state = self.desired_state

                def guard():
                    if original_state != self.desired_state or (day_guard and not day_guard()):
                        return False
                    latest = self._solar_decision(deepcopy(self._solar_memory), opening=opening is not None)
                    return (
                        not latest["block"]
                        and latest["owner"] == owner
                        and latest["target"] == target
                        and self.position == current
                    )

                reason = "sun_" + {"heat": STATE_HEAT, "glare": STATE_SUN, "return": STATE_UP}[owner]
                if opening is not None:
                    reason = "scheduled_open"
                try:
                    moved = await self._move(target, reason=reason, partner_guard=guard)
                except Exception:
                    _LOGGER.exception("Solar command failed for %s", self.cover_entity)
                    moved = False
                if not moved:
                    latest = self._solar_decision(self._solar_memory, opening=opening is not None)
                    if not latest["block"] and latest["target"] == target:
                        self._solar_fail_until = dt_util.utcnow().timestamp() + 30
                        latest.update(block="dispatch", priority="dispatch")
                    self._solar_publish(latest)
                    return opening is None
                sent = target
                self._solar_sent = (target, current)
            if owner == "return":
                self._solar_session = None
                state = STATE_UP
            else:
                previous = self._solar_session["previous"] if self._solar_session else current
                if opening is not None:
                    previous = opening
                self._solar_session = dict(previous=previous, owner=owner)
                state = STATE_HEAT if owner == "heat" else STATE_SUN
            self.desired_level = current if target is None else target
            self.desired_state = self.state = state
            self.desired_tilt = None
            self.reason = f"sun_{state}"
            self._solar_publish(d, sent)
            return True
        finally:
            self._solar_busy = False
            if self._solar_dirty:
                self._solar_dirty = False
                self._schedule_solar(0.5)
