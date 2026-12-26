"""Shared read-only planning and guarded scene operations for Shutter Captain."""

from __future__ import annotations

from copy import copy
from datetime import timedelta
import logging
import math

from homeassistant.util import dt as dt_util

from . import connect31, studio


def record(hub, ctrl, kind, target, reason):
    if not hasattr(hub, "journal"):
        return
    sid = ctrl.subentry_id
    now = dt_util.now().isoformat()
    if kind != "manual":
        studio.account(ctrl, kind)
        counter = hub.counters.setdefault(sid, {})
        if kind == "failed":
            counter["fail_streak"] = counter.get("fail_streak", 0) + 1
        counter[kind] = counter.get(kind, 0) + 1
        counter["last"] = now
    hub.journal.insert(
        0, {"at": now, "name": ctrl.name, "sid": sid, "kind": kind, "target": target, "reason": reason}
    )
    del hub.journal[250:]
    hub.async_save()


def observe_motion(c, old, new):
    """Count only travel reported by the cover, ignoring restarts and stale states."""
    if (
        old is None
        or new is None
        or old.state not in ("opening", "closing")
        or new.state not in ("open", "closed")
    ):
        return
    elapsed = (new.last_changed - old.last_changed).total_seconds()
    if not 0 < elapsed <= 600:
        return
    studio.account(c, "runs")
    studio.account(c, "seconds", elapsed)
    counts = c.hub.counters.setdefault(c.subentry_id, {})
    if getattr(c, "_full_trip", False):
        counts["full_runs"] = (counts.get("full_runs", []) + [round(elapsed, 2)])[-25:]
    counts["runs"] = counts.get("runs", 0) + 1
    counts["seconds"] = round(counts.get("seconds", 0) + elapsed, 1)
    c.hub.async_save()


def timetable(hub, now):
    result = []
    for day in (now.date(), now.date() + timedelta(days=1)):
        groups = {}
        events = hub.sun_events(day)
        for ctrl in hub.shutters.values():
            if ctrl.device_type in ("garage", "roof_window"):
                continue
            for direction in ("up", "down"):
                moment = ctrl._moment(direction, day, events)
                if moment is None:
                    continue
                mode = ctrl.cfg[direction + "_mode"]
                key = (direction, mode)
                index = groups.get(key, 0)
                groups[key] = index + 1
                when = moment + timedelta(
                    seconds=index * hub._stagger_for(mode), minutes=hub._random_minutes(ctrl, direction, day)
                )
                if now.timestamp() <= when.timestamp() < now.timestamp() + 86400:
                    result.append(
                        {
                            "time": when.isoformat(),
                            "name": ctrl.name,
                            "direction": direction,
                            "mode": mode,
                            "sid": ctrl.subentry_id,
                            "blocks": blockers(ctrl, direction),
                        }
                    )
    return sorted(result, key=lambda event: event["time"])


def blockers(c, direction=""):
    checks = [
        ("master", not c.hub.active),
        ("manual", c.paused or c._manual_active() or c.manual_only),
        ("alarm", c.emergency or c.alarm or c.fire_latched),
        ("lock", c._locked()),
        ("frost", c._frost_lock_active()),
        ("offline", c.position is None),
    ]
    if direction == "up":
        interval = int(c.hub.options.get("min_minutes_since_move", 0))
        if interval and c.last_move and dt_util.utcnow() - c.last_move < timedelta(minutes=interval):
            checks.append(("recent", True))
    if direction in ("up", "down"):
        mode = c.cfg[direction + "_mode"]
        checks.append(("area", mode.endswith("_auto") and not c.hub.area_auto(mode[:-5])))
        checks.append(("disabled", not getattr(c, "auto_" + direction)))
        if direction == "down":
            checks.append(("door", c.lockout_blocks(int(c.cfg["close_level"]))))
            checks.append(("summer", c.cfg["summer_no_close"] and c.hub.is_summer()))
        if c.cfg.get("cond_mode") == ("no_open" if direction == "up" else "no_close"):
            checks.append(("condition", c.conditions_ok()))
    return [k for k, active in checks if active]


def climate(c):
    entity = getattr(c.hub, "pairs", {}).get(c.subentry_id)
    if (
        not entity
        or c.device_type != "shutter"
        or not c.auto_sun
        or (c.cfg["sun_mode"] == "off" and not getattr(c, "solar_rules", None))
        or c.manual_only
        or connect31.paused(c)
    ):
        return None
    try:
        entries = c.hass.config_entries.async_loaded_entries("heating_captain")
    except (RuntimeError, KeyError, AttributeError):
        return None
    for entry in entries:
        read = getattr(getattr(entry, "runtime_data", None), "captain_climate", None)
        if read:
            try:
                data = read(entity)
            except Exception:
                logging.getLogger(__name__).exception("Captain Connect unavailable")
                return None
            if (isinstance(data, dict) and type(data.get("cool")) is bool
                    and type(data.get("eco", False)) is bool
                    and all(type(data.get(k)) in (int, float) and -100 <= data[k] <= 150
                            for k in ("temp", "target"))):
                return {k: data[k] for k in ("temp", "target", "cool", "eco") if k in data}
    return None


def coordinated(data, wanted, heat, front, extra, outdoor, previous):
    # Never override dedicated heat protection or shade a facade without sun.
    if not data or heat or not front or not extra:
        return wanted, ""
    delta = data["temp"] - data["target"]
    eco = data.get("eco", False)
    shade_at = 0.5 if eco else 1.0
    gain_at = -0.5 if eco else -0.6
    if data["cool"] or delta >= (0.25 if previous == "shade" else shade_at):
        return True, "shade"
    if outdoor is not None and outdoor < 15 and delta <= (-0.2 if previous == "gain" else gain_at):
        return False, "gain"
    return wanted, ""


def snapshot(hub):
    now = dt_util.now()
    rows = []
    for c in hub.shutters.values():
        if c.device_type != "shutter":
            continue
        rows.append(
            {
                "sid": c.subentry_id,
                "name": c.name,
                "cover": c.cover_entity,
                "position": c.position,
                **({"day_control": c.day_info()} if c._day_rules else {}),
                **({"close_delay": c.delay_info()} if c.delay_enabled else {}),
                "physical_area": hub.connect_manager.identity(c.cover_entity)["area_id"] if hasattr(hub,"connect_manager") else None,
                "group": c.area(),
                "reason": c.reason,
                "manual_info": c.manual_info,
                "window": c.window_state(),
                "up": blockers(c, "up"),
                "down": blockers(c, "down"),
                "sun": c._sun_checks,
                "auto_sun": c.auto_sun and c.solar_enabled,
                "solar": c.solar_info if c.solar_rules is not None else None,
                "stats": hub.counters.get(c.subentry_id, {}),
                "climate": climate(c),
                "decision": getattr(c, "_connect_reason", ""),
                "pair": hub.pairs.get(c.subentry_id, ""),
            }
        )
    return {
        "rows": rows,
        "plan": timetable(hub, now),
        "events": hub.journal,
        "scenes": hub.scenes,
        "now": now.isoformat(),
    }


def simulate(c, data):
    # A separate controller copy protects the live hysteresis and timer state.
    probe = copy(c)
    probe._sun_flags = c._sun_flags.copy()
    hour, minute = map(int, str(data["time"]).split(":"))
    moment = dt_util.now().replace(hour=hour, minute=minute, second=0, microsecond=0)
    vals = [float(data[key]) for key in ("outside", "inside", "lux")]
    if not all(map(math.isfinite, vals)) or not (
        -80 <= vals[0] <= 65 and -20 <= vals[1] <= 70 and 0 <= vals[2] <= 200000
    ):
        raise ValueError("Invalid simulation data")
    wanted, heat = probe._sun_wanted((moment, *vals))
    az, elev = c.hub.sun_position(moment)
    return {
        "level": getattr(probe, "_adaptive_level", None)
        if getattr(probe, "_adaptive_level", None) is not None
        else int(c.cfg["sun_level"]),
        "shade": wanted,
        "heat": heat,
        "checks": probe._sun_checks,
        "solar": getattr(probe, "_solar_preview", None),
        "az": round(az),
        "elevation": round(elev),
        "auto": c.auto_sun and c.solar_enabled,
        "blocks": blockers(c)
        + (
            ["door"]
            if c.lockout_blocks(probe._adaptive_level if c.solar_rules and (heat or wanted) else int(c.cfg["close_level"] if heat else c.cfg["sun_level"]))
            and (heat or wanted)
            else []
        ),
        "at": moment.isoformat(),
    }


async def operate(hub, action, data):
    if action == "read":
        return snapshot(hub)
    controllers = {k: v for k, v in hub.shutters.items() if v.device_type == "shutter"}
    if action == "simulate":
        return simulate(controllers[data["sid"]], data)
    if action == "pair":
        sid, eid = data["sid"], data["entity"]
        if sid not in controllers or not isinstance(eid, str):
            raise ValueError("Invalid shutter")
        if eid:
            if not eid.startswith("climate.") or not hub.hass.states.get(eid):
                raise ValueError("Invalid thermostat")
            hub.pairs[sid] = eid
        else:
            hub.pairs.pop(sid, None)
        controllers[sid]._connect_reason = ""
    else:
        name = data["name"].strip()
        if not name or len(name) > 60:
            raise ValueError("Invalid scene name")
        if action == "save":
            targets = data["targets"]
            if (
                not isinstance(targets, dict)
                or not targets
                or any(
                    k not in controllers or type(v) is not int or not 0 <= v <= 100
                    for k, v in targets.items()
                )
            ):
                raise ValueError("Invalid targets")
            if name not in hub.scenes and len(hub.scenes) >= 30:
                raise ValueError("Maximum 30 scenes")
            hub.scenes[name] = dict(targets)
        elif action == "delete":
            hub.scenes.pop(name)
        elif action == "run":
            result = []
            for sid, target in list(hub.scenes[name].items()):
                c = controllers.get(sid)
                if not c or blockers(c) or c.lockout_blocks(target) or c.privacy_target() is not None:
                    result.append({"name": c.name if c else sid, "sent": False})
                    continue
                stood = c.position
                ok = await c._move(target, reason="scene")
                if ok:
                    c._note_manual("scene", stood, target, name)
                    c.manual, c.paused, c.manual_until = True, False, None
                    c._set_reason("scene")
                result.append({"name": c.name, "sent": ok})
            hub.async_save()
            hub.async_update()
            return {"result": result}
        else:
            raise ValueError("Unknown action")
    hub.async_save()
    hub.async_update()
    return {"ok": True}
