"""Evaluate voluntary partner advice. All moves go through the local radio queue."""

from __future__ import annotations

from copy import copy
from datetime import datetime

from homeassistant.util import dt as dt_util

from . import connect31, facade, logic, operations, studio
from .const import STATE_DOWN, STATE_INTERMEDIATE, STATE_SUN, STATE_UP


def proposals(c, inputs, sky, previous, now):
    """The order is deliberate. Light can never overrule a thermal decision."""
    out = []
    heating = inputs.get("heating", {})
    light = inputs.get("lighting", {})
    high = c._open_level()
    low = int(c.cfg["sun_level"])
    night = int(c.cfg["close_level"])
    temp, target = heating.get("temperature"), heating.get("target")
    outdoor = heating.get("outdoor")
    cooling = heating.get("cooling", 0) > 0 or heating.get("mode") == "cool"
    warm = heating.get("demand", 0) > 0 or heating.get("mode") == "heat"
    if cooling and warm:
        return [("conflict", None)]
    # The residents are off work but at home: a partner that is still set to away must not close anything.
    if heating.get("vacation") and not c.hub.vacation_home and studio.settings(c.hub)["holiday"]:
        for mode, level in studio.options(c, now, False, True, sky["elevation"]):
            if mode.startswith("away_"):
                out.append((mode, level))
    if (
        sky["elevation"] < -6
        and (now.hour >= 16 or now.hour < 5)
        and studio.device(c)["night"]
        and not cooling
        and outdoor is not None
        and outdoor < 15
        and (warm or heating.get("action") == "night")
    ):
        out.append(("night", night))
    if sky["front"] and temp is not None and target is not None:
        delta = temp - target
        forecast = studio.outlook.window(c, now) if studio.settings(c.hub)["connect_weather"] else {}
        hot = delta >= (0.25 if previous == "shade" else 0.5 if heating.get("eco") else 1)
        if (
            cooling
            or hot
            or (delta >= 0 and forecast.get("high", -100) >= 28)
            or heating.get("action") == "shade"
        ):
            default = round(low + (high - low) * (1 - sky["sunlit"]))
            out.append(("shade", max(night, min(high, round(heating.get("level", default))))))
        elif delta <= (-0.2 if previous == "gain" else -0.6) and (
            warm
            or heating.get("action") == "gain"
            or (outdoor is not None and outdoor < 15)
            or forecast.get("low", 100) <= 5
        ):
            out.append(("gain", high))
    if heating.get("action") == "hold":
        out.append(("hold", None))
    if light.get("action") in ("open", "close", "shade", "hold"):
        action = light["action"]
        if action != "shade" or sky["front"]:
            level = {"open": high, "close": night, "shade": low, "hold": None}[action]
            if level is not None and "level" in light:
                level = round(light["level"])
            out.append(("light_" + action, level))
    return out


def safety_blocks(c):
    """Also check sensors directly in case HA is still processing their events."""
    blocks = []
    h = c.hub
    if studio.settings(h)["test"]:
        blocks.append("test")
    if (
        c.pending
        or getattr(h, "emergency_active", False)
        or h._entity_on("emergency_entity")
        or h.alarms_for(c)
    ):
        blocks.append("alarm")
    if h.frost_locked or getattr(h, "frost_by_temp", False):
        blocks.append("frost")
    if h.options.get("frost_temp_entity"):
        outside = h.frost_temperature()
        if outside is None or any(
            logic.below_limit(False, outside, float(h.options.get(k, -50)))
            for k in ("frost_lock_below", "frost_protect_below")
        ):
            blocks.append("frost")
    if (c.cfg.get("window_entity") or c.cfg.get("tilt_entity")) and facade.contact(c) != "closed":
        blocks.append("door")
    for eid in [
        c.cfg.get("lock_entity"),
        h.options.get("emergency_entity"),
        *(h.options.get(f"alarm_{k}_entity") for k in h.alarms_active if k != "hail"),
    ]:
        if eid:
            state = h.hass.states.get(eid)
            if not state or str(state.state).lower() not in (
                "off",
                "false",
                "0",
                "closed",
                "clear",
                "normal",
            ):
                blocks.append("lock")
    return blocks


def guards(c, target, age):
    blocks = studio.guards(c, target) + safety_blocks(c)
    h = c.hub
    if c.position is not None and target > c.position and "recent" in operations.blockers(c, "up"):
        blocks.append("recent")
    state = h.hass.states.get(c.cover_entity)
    when = getattr(state, "last_reported", None) or getattr(state, "last_updated", None)
    if (
        not state
        or not when
        or not -60 <= age(when.isoformat()) <= 3600
        or state.state not in ("open", "closed")
        or c.cfg.get("no_position")
        or state.attributes.get("assumed_state")
        or not facade.number(state.attributes.get("current_position"), 0, 100)
    ):
        blocks.append("feedback")
    if not c.auto_sun or not c.solar_enabled:
        blocks.append("disabled")
    if c._command_until and dt_util.utcnow() < c._command_until:
        blocks.append("busy")
    kind = (
        STATE_UP
        if target == c._open_level()
        else STATE_DOWN
        if target == int(c.cfg["close_level"])
        else STATE_SUN
    )
    if (
        c._keep_height(kind)
        or getattr(c, "_vent_timer", None)
        or getattr(c, "_pending_tilt", None) is not None
    ):
        blocks.append("local")
    if c.day_pending or c.delay_owns_drive or getattr(c, "_studio_mode", "") or getattr(c, "_wake_start", None) or studio.movie(h, c):
        blocks.append("local")
    if not int(c.cfg["close_level"]) <= target <= c._open_level():
        blocks.append("range")
    return list(dict.fromkeys(blocks))


class Coordinator:
    def __init__(self, manager, history):
        self.manager = manager
        self.busy = set()
        self.history = (
            {
                sid: v
                for sid, v in history.items()
                if sid in manager.rules
                and isinstance(v, dict)
                and facade.number(v.get("at"), 0, 1e11)
                and isinstance(v.get("reason"), str)
            }
            if isinstance(history, dict)
            else {}
        )
        self.log = []
        self.since = {}

    def row(self, sid):
        return next((b for b in self.manager.bindings() if b["sid"] == sid and b["active"]), None)

    def plan(self, b, age, *, explicit=None, simulation=None):
        sid = b["sid"]
        c = self.manager.hub.shutters[sid]
        p = b["policy"]
        now = dt_util.now()
        inputs, errors = {}, {}
        for kind in facade.PARTNERS:
            if not p[kind] or not b["active"]:
                continue
            try:
                data, error = facade.partner(self.manager, b, kind, age)
                if error:
                    errors[kind] = error
                else:
                    inputs[kind] = data
            except Exception:
                errors[kind] = "invalid"
        if c.solar_rules and not simulation:
            az, el = c.hub.solar_position(dt_util.utcnow().timestamp())
            if az is None or el is None:
                return dict(inputs=inputs, errors=errors, solar={}, requests=[], reason="idle",
                            level=None, blocks=["missing"])
        else:
            az, el = c.hub.sun_position()
        probe = copy(c)
        probe._sun_flags = c._sun_flags.copy()
        simulated = None
        if simulation:
            sim = operations.simulate(c, simulation)
            az, el = sim["az"], sim["elevation"]
            now = datetime.fromisoformat(sim["at"])
            simulated = (now, simulation["outside"], simulation["inside"], simulation["lux"])
            if "heating" in inputs:
                inputs["heating"].update(temperature=simulation["inside"], outdoor=simulation["outside"])
        geometry = inputs.get("geometry", {})
        sky = facade.exposure(c, geometry, az, el)
        sky.update(azimuth=az, elevation=el)
        prev = self.history.get(sid, {})
        actions = proposals(c, inputs, sky, prev.get("reason"), now)
        # Run the existing sun checks on a copy. Geometry must respect months, delays, light and temperature.
        local, heat = probe._sun_wanted(simulated)
        if geometry and c.solar_rules is None:
            probe.cfg = {**c.cfg, "azimuth": sky["direction"]}
            adjusted, _ = probe._sun_wanted(simulated)
            if not actions and c.cfg["sun_mode"] in ("azimuth", "out_temp_azimuth", "all"):
                if adjusted and sky["front"]:
                    low = int(c.cfg["sun_level"])
                    actions.append(("geometry", round(low + (c._open_level() - low) * (1 - sky["sunlit"]))))
                elif local and not sky["front"]:
                    actions.append(("shadow", c._open_level()))
        if explicit is not None:
            actions.append(("control", explicit))
        deviations = [] if explicit is not None else connect31.paused(c)
        if any(reason == "conflict" for reason in errors.values()):
            actions.append(("conflict", None))
        reason, level = actions[0] if actions else ("idle", None)
        blocks = []
        if len({v for _, v in actions}) > 1 or reason == "conflict":
            blocks.append("conflict")
        if explicit is not None:
            reason, level = "control", explicit
        if deviations and actions:
            blocks.append("deviation")
        if heat:
            blocks.append("heat")
        if c.solar_rules and (local or c._solar_session):
            blocks.append("local")
        if level is not None:
            blocks.extend(guards(c, level, age))
            if errors and (
                reason.startswith("light_") or "geometry" in errors and reason in ("gain", "shade")
            ):
                blocks.append("missing")
            if not b["active"] or not p["control" if explicit is not None else "automatic"]:
                blocks.append("permission")
            if (
                reason.startswith("light_")
                and c.position is not None
                and level > c.position
                and (c.state in (STATE_DOWN, STATE_INTERMEDIATE) or sky["elevation"] < 0)
            ):
                blocks.append("local")
            if reason not in ("night", "away_open", "away_close"):
                if c.solar_rules is None and not all(probe._sun_extra_checks().values()):
                    blocks.append("condition")
                own_target = reason == "control" and c.reason == "cc3_control"
                if (
                    c.desired_state not in (STATE_UP, STATE_SUN)
                    and not own_target
                    and not (c.cfg["up_mode"] == "off" and c._open_for_independent_shading())
                ):
                    blocks.append("local")
                if c.plan_today.close and now >= c.plan_today.close:
                    blocks.append("local")
            if reason in ("shade", "geometry", "light_shade") and probe._sun_checks.get("light") is False:
                blocks.append("condition")
            if level > int(c.cfg["sun_level"]) and (
                c.cfg.get("keep_sun")
                and c.desired_state == STATE_SUN
                or local
                and reason in ("control", "light_open", "light_close", "light_shade")
            ):
                blocks.append("local")
            if prev and dt_util.utcnow().timestamp() - prev["at"] < p["hold"] * 60:
                blocks.append("hold")
        return dict(
            inputs=inputs,
            errors=errors,
            solar=sky,
            requests=actions,
            reason=reason,
            level=level,
            blocks=list(dict.fromkeys(blocks)),
            deviations=deviations,
        )

    def record(self, sid, result, outcome):
        event = dict(
            sid=sid, reason=result["reason"], level=result["level"], blocks=result["blocks"], outcome=outcome
        )
        if self.log and all(self.log[0][k] == v for k, v in event.items()):
            return
        self.log.insert(0, dict(event, at=dt_util.utcnow().isoformat()))
        del self.log[100:]

    async def execute(self, sid, age, explicit=None):
        b = self.row(sid)
        is_auto = explicit is None
        if not b or self.manager.closed or not b["policy"]["automatic" if is_auto else "control"]:
            return False
        if sid in self.busy:
            return is_auto
        c = self.manager.hub.shutters[sid]
        plan = self.plan(b, age, explicit=explicit)
        reason, level = plan["reason"], plan["level"]
        if plan["blocks"] or level is None:
            if reason != "idle" or plan["blocks"]:
                self.record(sid, plan, "blocked")
            self.since.pop(sid, None)
            previous = self.history.get(sid, {})
            held = previous and dt_util.utcnow().timestamp() - previous["at"] < b["policy"]["hold"] * 60
            return bool(is_auto and held and c.reason.startswith("cc3_") and not {"heat", "deviation"}.intersection(plan["blocks"]))
        if abs(level - c.position) <= c._tolerance():
            self.since.pop(sid, None)
            self.record(sid, plan, "reached")
            return True
        if is_auto and reason not in ("night", "away_open", "away_close"):
            delay = c.cfg.get("sun_start_delay" if level < c.position else "sun_end_delay", 0)
            token = (reason, level)
            if self.since.get(sid, (None,))[0] != token:
                self.since[sid] = (token, dt_util.utcnow())
            if (dt_util.utcnow() - self.since[sid][1]).total_seconds() < 60 * int(delay):
                self.record(sid, plan, "delay")
                return True
        self.busy.add(sid)
        try:

            def check():
                current = self.row(sid)
                if self.manager.closed or current != b or self.manager.hub.shutters.get(sid) is not c:
                    return False
                again = self.plan(current, age, explicit=explicit)
                if again["blocks"] or (again["reason"], again["level"]) != (reason, level):
                    plan.update(again)
                    return False
                return abs(level - c.position) > c._tolerance()

            sent = await c._move(level, reason="cc3_" + reason, partner_guard=check)
            if not sent:
                self.record(sid, plan, "cancelled")
                return is_auto
            self.since.pop(sid, None)
            self.history[sid] = dict(at=dt_util.utcnow().timestamp(), reason=reason)
            c.desired_level = level
            c.desired_tilt = None
            c.state = c.desired_state = (
                STATE_UP
                if level == c._open_level()
                else STATE_DOWN
                if level == int(c.cfg["close_level"])
                else STATE_SUN
                if reason in ("shade", "geometry", "light_shade")
                else STATE_INTERMEDIATE
            )
            c._set_reason("cc3_" + reason)
            self.record(sid, plan, "sent")
            return True
        finally:
            self.busy.discard(sid)
