"""Local automation policies, daily counters and maintenance for Captain 4."""

from collections import Counter
from copy import deepcopy
from datetime import timedelta
import logging
import math
import re

from homeassistant.util import dt as dt_util

from . import captains, connect31, operations, outlook
from .const import STATE_DOWN, STATE_INTERMEDIATE, STATE_UP

_LOGGER = logging.getLogger(__name__)
DEFAULT = dict(
    learn=False,
    connect_weather=False,
    connect_match=False,
    threshold=4,
    holiday=False,
    reminder=False,
    notify="",
    backup=True,
    price=35,
    tariff=12,
    cinema="",
    player="",
    tv=False,
    replay=False,
    test=False,
)
DEVICE = dict(
    wake=0,
    request=False,
    angle=False,
    forecast=False,
    heat=30,
    night=False,
    watts=140,
    enabled=False,
    at=420,
    level=50,
    ignore="",
)
KEYS = ("sent", "retry", "failed", "runs", "seconds", "manual", "shade", "gain", "night")


def settings(hub):
    return {**DEFAULT, **getattr(hub, "studio", {}).get("settings", {})}


def device(c):
    return {**DEVICE, **getattr(c.hub, "studio", {}).get("devices", {}).get(c.subentry_id, {})}


def account(c, key, amount=1):
    hub = c.hub
    if not hasattr(hub, "daily") or c.device_type != "shutter":
        return
    today = dt_util.now().date()
    days = hub.daily.setdefault(c.subentry_id, {})
    row = days.setdefault(today.isoformat(), {})
    row[key] = round(row.get(key, 0) + amount, 2)
    if len(days) > 366:
        for day in sorted(days)[:-366]:
            del days[day]
    hub.async_save()


def manual(c, position):
    if not hasattr(c.hub, "studio") or c.device_type != "shutter":
        return
    account(c, "manual")
    if not settings(c.hub)["learn"] or c.alarm or c.fire_latched:
        return
    now = dt_util.now()
    day = now.date().isoformat()
    slot = (now.hour * 60 + now.minute) // 15 * 15
    samples = c.hub.learning.setdefault(c.subentry_id, {})
    samples.setdefault(day, {})[str(slot)] = round(position / 5) * 5
    for old in sorted(samples)[:-7]:
        del samples[old]


def suggestion(c):
    cfg = settings(c.hub)
    if not cfg["learn"]:
        return None
    d = device(c)
    since = (dt_util.now().date() - timedelta(days=6)).isoformat()
    counts = Counter(
        (int(t), p)
        for day, samples in c.hub.learning.get(c.subentry_id, {}).items()
        if day >= since
        for t, p in samples.items()
    )
    for (minute, pos), count in counts.most_common():
        if count >= cfg["threshold"] and d["ignore"] != f"{minute}/{pos}":
            return {"at": minute, "level": pos, "days": count}
    return None


def summary(c):
    now = dt_util.now().date()
    rows = c.hub.daily.get(c.subentry_id, {})
    return [
        {
            k: round(
                sum(
                    row.get(k, 0)
                    for day, row in rows.items()
                    if (now - timedelta(days=n - 1)).isoformat() <= day <= now.isoformat()
                ),
                2,
            )
            for k in KEYS
        }
        for n in (1, 7, 30, 365)
    ]


def issue(c):
    st = c.hass.states.get(c.cover_entity)
    if st is None:
        return "missing"
    if st.state in ("unavailable", "unknown"):
        return "offline"
    stats = c.hub.counters.get(c.subentry_id, {})
    if stats.get("fail_streak", 0) >= 2:
        return "failed"
    times = stats.get("full_runs", [])
    if len(times) >= 8 and sum(times[-3:]) / 3 > sum(times[:-3]) / (len(times) - 3) * 1.18:
        return "slow"
    return ""


def backup(hub):
    return deepcopy(
        {
            "schema": 4,
            "settings": settings(hub),
            "devices": hub.studio.get("devices", {}),
            "scenes": hub.scenes,
            "pairs": hub.pairs,
            "options": dict(hub.entry.options),
            "covers": {k: dict(v.data) for k, v in hub.entry.subentries.items()},
        }
    )


def remember(hub):
    if settings(hub)["backup"]:
        hub.previous = backup(hub)
        hub.async_save()


def validate(values, defaults):
    if not isinstance(values, dict) or set(values) - defaults.keys():
        raise ValueError("Invalid preferences")
    result = {**defaults, **values}
    for k, v in result.items():
        if type(v) is not type(defaults[k]) or isinstance(v, str) and len(v) > 255:
            raise ValueError(k)
    for k, lo, hi in (
        ("threshold", 2, 7),
        ("at", 0, 1439),
        ("level", 0, 100),
        ("heat", 15, 50),
        ("watts", 1, 3000),
        ("wake", 0, 90),
        ("price", 0, 999),
        ("tariff", 0, 999),
    ):
        if k in result and not lo <= result[k] <= hi:
            raise ValueError(k)
    for k, pattern in (
        ("player", r"(media_player|binary_sensor|input_boolean|switch)\.[a-z0-9_]+"),
        ("notify", r"notify\.[a-z0-9_]+"),
    ):
        if result.get(k) and not re.fullmatch(pattern, result[k]):
            raise ValueError(k)
    return result


def validate_backup(hub, b):
    if not isinstance(b, dict) or not all(
        isinstance(b.get(key), dict)
        for key in ("settings", "devices", "scenes", "pairs", "options", "covers")
    ):
        raise ValueError("Invalid backup")
    if b["schema"] != 4 or set(b["covers"]) != set(hub.entry.subentries):
        raise ValueError("Configuration belongs to a different installation")
    ids = {k for k, c in hub.shutters.items() if c.device_type == "shutter"}
    cfg = validate(b["settings"], DEFAULT)
    devs = {k: validate(v, DEVICE) for k, v in b["devices"].items()}
    if not ids.issuperset(devs) or not ids.issuperset(b["pairs"]):
        raise ValueError("Unknown device")
    if not all(re.fullmatch(r"climate\.[a-z0-9_]+", v) for v in b["pairs"].values()):
        raise ValueError("Invalid thermostat")
    if len(b["scenes"]) > 30 or (cfg["cinema"] and cfg["cinema"] not in b["scenes"]):
        raise ValueError("Invalid backup")
    for name, targets in b["scenes"].items():
        if not name.strip() or len(name) > 60 or not targets or not ids.issuperset(targets):
            raise ValueError("Invalid scene")
        if any(type(p) is not int or not 0 <= p <= 100 for p in targets.values()):
            raise ValueError("Invalid height")
    for k, sub in hub.entry.subentries.items():
        if not isinstance(b["covers"][k], dict) or b["covers"][k].get("cover_entity") != sub.data.get(
            "cover_entity"
        ):
            raise ValueError("Cover identity changed")
    return {"settings": cfg, "devices": devs}


def manual_allowed(c, target):
    return not (
        c.paused
        or c.alarm
        or c.emergency
        or c.fire_latched
        or c._locked()
        or c._frost_lock_active()
        or c.position is None
        or c.lockout_blocks(target)
        or c.privacy_target() is not None
        or c._insect_back is not None
        or settings(c.hub)["test"]
    )


async def position(hub, sid, level):
    c = hub.shutters[sid]
    if c.device_type != "shutter" or type(level) is not int or not 0 <= level <= 100:
        raise ValueError("Invalid target")
    stood = c.position
    if not manual_allowed(c, level) or not await c._move(level, reason="dashboard_manual"):
        raise ValueError("Blocked or unsupported position")
    c._note_manual("dashboard", stood, level)
    c.manual, c.paused, c.manual_until = True, False, None
    c._studio_mode = ""
    c._wake_start = None
    manual(c, level)
    c._set_reason("dashboard_manual")
    return {"ok": True}


def heating(hub):
    try:
        entries = hub.hass.config_entries.async_loaded_entries("heating_captain")
    except (AttributeError, KeyError, RuntimeError):
        return []
    return [e.runtime_data for e in entries if hasattr(getattr(e, "runtime_data", None), "captain_energy")]


def linked(c):
    eid = c.hub.pairs.get(c.subentry_id)
    if eid:
        for h in heating(c.hub):
            try:
                data = h.captain_energy(eid)
            except Exception:
                _LOGGER.warning("Optional energy partner unavailable", exc_info=True)
                continue
            if isinstance(data, dict) and type(data.get("cool")) is bool:
                result = {"cool": data["cool"]}
                for key in ("outdoor", "temp", "target", "load"):
                    value = data.get(key)
                    result[key] = value if type(value) in (float, int) and -100 <= value <= (1e9 if key == "load" else 150) else None
                return result
    return None


def joint(c):
    """Partner data for automation. Paused while both plugins store this shutter differently."""
    return None if connect31.paused(c) else linked(c)


def movie(hub, c=None):
    """The chosen player runs, or Light Captain reports TV in the room of this shutter."""
    cfg = settings(hub)
    state = hub.hass.states.get(cfg["player"]) if cfg["player"] else None
    return bool(state and state.state in ("playing", "on")) or bool(c and cfg["tv"] and captains.watching(c))


def options(c, now, cinema, vacation, altitude, temp=None):
    """Pure target selection shared with the dry run. Order is the priority."""
    cfg, d = settings(c.hub), device(c)
    minute = now.hour * 60 + now.minute
    scene = c.hub.scenes.get(cfg["cinema"], {})
    result = []
    if cinema and c.subentry_id in scene:
        result.append(("cinema", scene[c.subentry_id]))
    moves = captains.replay(c, now.date()) if cfg["holiday"] and vacation and cfg["replay"] else None
    if moves is not None:
        for at, level in moves:
            level = min(c._open_level(), max(int(c.cfg["close_level"]), level))
            if at == minute and c.position is not None and abs(level - c.position) > c._tolerance():
                result.append(("away_open" if level > c.position else "away_close", level))
    elif cfg["holiday"] and vacation:
        # Seed is stable for a given device and day.
        seed = sum(map(ord, c.subentry_id)) + now.toordinal() * 17
        if minute == 420 + seed % 76 and c.position is not None and c.position < c._open_level():
            result.append(("away_open", c._open_level()))
        if minute == 1170 + seed % 91 and c.position is not None and c.position > int(c.cfg["close_level"]):
            result.append(("away_close", int(c.cfg["close_level"])))
    if d["enabled"] and d["at"] == minute:
        result.append(("learned", d["level"]))
    if d["wake"] and (start := getattr(c, "_wake_start", None)):
        elapsed = (now.timestamp() - start) / 60
        if 0 <= elapsed <= d["wake"] + 1:
            fraction = min(1, (int(elapsed * 3 / d["wake"]) + 1) / 4)
            result.append(("wake", round(c._open_level() * fraction)))
    if d["night"] and altitude < -6 and (minute >= 960 or minute < 300):
        data = joint(c)
        if data and not data["cool"] and (temp if temp is not None else data["outdoor"]) is not None:
            if (temp if temp is not None else data["outdoor"]) < 15:
                result.append(("night", int(c.cfg["close_level"])))
    return result


def guards(c, target):
    blocks = operations.blockers(c)
    if c.window_state() != "closed" or c.lockout_blocks(target):
        blocks.append("door")
    if c.privacy_target() is not None or c._insect_back is not None:
        blocks.append("privacy")
    if c.position is not None:
        upward = target > c.position
        mode = c.cfg["up_mode" if upward else "down_mode"]
        if mode.endswith("_auto") and not c.hub.area_auto(mode[:-5]):
            blocks.append("area")
        if (upward and not c.auto_up) or (not upward and not c.auto_down):
            blocks.append("disabled")
        if c.cfg.get("cond_mode") == ("no_open" if upward else "no_close") and c.conditions_ok():
            blocks.append("condition")
        if not upward and c.cfg["summer_no_close"] and c.hub.is_summer():
            blocks.append("summer")
        if upward and c.desired_state == "heat_protect":
            blocks.append("heat")
    return blocks


def solar(c, wanted, heat, elevation, front, extra):
    d = device(c)
    forecast = c.hub.forecast
    peak = forecast.get("max")
    if (
        d["forecast"]
        and front
        and extra
        and peak is not None
        and forecast.get("condition") not in ("cloudy", "rainy", "pouring", "snowy", "fog", "lightning-rainy")
        and forecast.get("day") == dt_util.now().date().isoformat()
        and isinstance(peak, (int, float))
        and peak >= d["heat"]
    ):
        wanted = True
    c._adaptive_level = None
    if d["angle"] and wanted and front and not heat:
        # Approximate the sunlit fraction for an overhang of half a window height.
        high = c._open_level()
        low = int(c.cfg["sun_level"])
        ratio = min(1, max(0, math.tan(math.radians(min(85, elevation))) * 0.5))
        c._adaptive_level = min(high, max(low, round(high * ratio / 5) * 5))
    return wanted


async def apply_rules(c, *, day_guard=None, closing_only=False):
    """One dispatch per target, with another guard at the service queue."""
    now = dt_util.now()
    hub = c.hub
    if not hasattr(hub, "studio") or c.device_type != "shutter" or c.delay_owns_drive:
        return False
    cfg = settings(hub)
    d = device(c)
    if not (
        cfg["holiday"]
        or cfg["cinema"]
        or d["enabled"]
        or d["night"]
        or getattr(c, "_wake_start", None)
        or getattr(c, "_studio_mode", "")
    ):
        return False
    if getattr(c, "_wake_start", None) and (now.timestamp() - c._wake_start) / 60 > device(c)["wake"] + 1:
        c._wake_start = None
    choices = options(c, now, movie(hub, c), hub.vacation, hub.sun_position()[1])
    if closing_only:
        choices = [(mode, level) for mode, level in choices if mode in ("night", "away_close")]
        if not choices:
            return False
    old = getattr(c, "_studio_mode", "")
    if not choices:
        c._studio_mode = ""
        if old == "cinema" and getattr(c, "_cinema_back", None) is not None:
            target = c._cinema_back
            c._cinema_back = None
            if not guards(c, target) and not settings(hub)["test"]:
                await c._move(target, reason="studio_return")
        return False
    mode, level = choices[0]
    if not closing_only and c.auto_sun and (c.solar_rules or c.cfg.get("heat_protection")) and c._sun_wanted()[1]:
        return False
    if mode == "wake" and c.position is not None and level < c.position:
        c._wake_start = None
        return False
    if guards(c, level) or settings(hub)["test"]:
        return False
    token = (mode, level, now.date())
    if getattr(c, "_studio_token", None) == token and old == mode:
        return True
    if mode == "cinema" and old != mode:
        c._cinema_back = c.position
    if day_guard and mode != "wake":
        return False
    if await c._move(level, reason="studio_" + mode, partner_guard=day_guard):
        if mode in ("away_open", "away_close", "night", "learned"):
            state = (
                STATE_UP
                if level == c._open_level()
                else STATE_DOWN
                if level == int(c.cfg["close_level"])
                else STATE_INTERMEDIATE
            )
            c.desired_level, c.desired_state, c.desired_tilt = level, state, None
            c.state = state
        c._studio_token = token
        c._studio_mode = mode
        c._set_reason("studio_" + mode)
        return True
    return False


async def tick(hub):
    cfg = settings(hub)
    now = dt_util.now()
    alerts = []
    notify_enabled = cfg["reminder"] or cfg["notify"]
    for c in hub.shutters.values():
        if c.device_type != "shutter":
            continue
        if c.state == "sun_protect":
            account(c, "shade")
        if (
            getattr(c, "_connect_reason", "") == "gain"
            and hub.active
            and not c.manual
            and c.position is not None
            and c.position >= c._open_level()
            and linked(c)
        ):
            account(c, "gain")
        if (
            getattr(c, "_studio_mode", "") == "night"
            and c.position == int(c.cfg["close_level"])
            and hub.active
            and not c.manual
            and linked(c)
        ):
            account(c, "night")
        if not notify_enabled:
            continue
        problem = issue(c)
        if problem and problem != hub.alerts.get(c.subentry_id):
            alerts.append(f"{c.name} · {problem}")
        hub.alerts[c.subentry_id] = problem
    month = now.strftime("%Y-%m")
    if cfg["reminder"] and hub.alerts.get("month") != month:
        alerts.append("Monatliche Wartung · Antriebe und Kontakte prüfen")
        hub.alerts["month"] = month
    if alerts:
        hub.async_save()
        for service in ["persistent_notification.create", cfg["notify"]]:
            if service and (service != "persistent_notification.create" or cfg["reminder"]):
                try:
                    await hub.hass.services.async_call(
                        *service.split("."),
                        {"message": " · ".join(alerts), "title": "Shutter Captain"},
                        blocking=False,
                    )
                except Exception:
                    _LOGGER.exception("Notification service failed")


def partner_rooms(hub):
    rooms = {}
    for partner in heating(hub):
        try:
            if hasattr(partner, "captain_rooms"):
                rooms.update({eid: aid for eid, aid in partner.captain_rooms().items()
                              if isinstance(eid, str) and eid.startswith("climate.") and isinstance(aid, str)})
        except Exception:
            _LOGGER.debug("Optional room directory unavailable", exc_info=True)
    return rooms


def connections(hub):
    cfg = settings(hub)
    weather = hub.options.get("forecast_entity") or hub.options.get("weather_entity")
    now = dt_util.now().timestamp()
    stamp = getattr(hub, "_hourly_at", 0) or 0
    age = int((now - stamp) / 60) if stamp else None

    def available(entity):
        state = hub.hass.states.get(entity) if entity else None
        return bool(state and state.state not in ("unknown", "unavailable"))

    if not cfg["connect_weather"]:
        forecast = "off"
    elif not available(weather):
        forecast = "missing"
    elif stamp and not 0 <= now - stamp <= 3600:
        forecast = "stale"
    elif not stamp or not any(now < at <= now + 10800 for at, *_ in getattr(hub, "_hourly", [])):
        forecast = "empty"
    else:
        forecast = "ok"
    links = []
    for sid, entity in hub.pairs.items():
        c = hub.shutters.get(sid)
        if c and c.device_type == "shutter":
            links.append({"thermostat": entity, "cover": c.cover_entity, "name": c.name,
                          "online": available(c.cover_entity) and available(entity)})
    return {"active": hub.active, "test": cfg["test"], "forecast": forecast,
            "age": age, "links": links}


def room_outlook(hub, eid):
    cfg = settings(hub)
    if not hub.active or cfg["test"]:
        return None
    now = dt_util.now()
    result = {"shade": 0, "gain": 0, "night": 0, "windows": 0, "sunny": False, "sun_in": None}
    for sid, entity in hub.pairs.items():
        c = hub.shutters.get(sid)
        if eid != entity or not c or c.device_type != "shutter":
            continue
        result["windows"] += 1
        day = hub.daily.get(sid, {}).get(now.date().isoformat(), {})
        for key in ("shade", "gain", "night"):
            result[key] += day.get(key, 0)
        # Keep paired windows in the totals, but only use opted-in solar exposure.
        if not c.auto_sun or not c.solar_enabled:
            continue
        cover = hub.hass.states.get(c.cover_entity)
        if (not cover or cover.state != "open" or cover.attributes.get("current_position") is None
                or guards(c, c._open_level()) or c.cfg.get("no_position") or c.position is None
                or c.position < max(75, c._open_level() - c._tolerance())):
            continue
        if c._sun_in_front() and hub._weather_state() == "sunny":
            result["sunny"] = True
        if cfg["connect_weather"]:
            forecast = outlook.window(c, now)
            if forecast:
                result.update(low=forecast["low"], high=forecast["high"])
                eta = forecast["sun_in"]
                if eta is not None and (result["sun_in"] is None or eta < result["sun_in"]):
                    result["sun_in"] = eta
    return result if result["windows"] else None


def dashboard(hub):
    result = operations.snapshot(hub)
    for row in result["rows"]:
        c = hub.shutters[row["sid"]]
        row.update(
            policy=device(c),
            days=summary(c),
            suggestion=suggestion(c),
            issue=issue(c),
            energy=linked(c),
            outlook=outlook.window(c, dt_util.now()) if settings(hub)["connect_weather"] else {},
            missing=[
                v
                for k, v in c.cfg.items()
                if k.endswith("_entity") and isinstance(v, str) and v and not hub.hass.states.get(v)
            ],
        )
    rooms = partner_rooms(hub) if settings(hub)["connect_match"] else {}
    result.update(
        settings=settings(hub),
        saved=bool(hub.previous),
        vacation=hub.flags.get("vacation", False),
        home=hub.flags.get("vacation_home", False),
        recorded=captains.recorded(hub),
        away=hub.vacation,
        vacation_home=hub.vacation_home,
        forecast=hub.forecast,
        partner=bool(heating(hub)),
        sharing=bool(rooms) or any(row.get("energy") or row.get("climate") for row in result["rows"]),
        connections=connections(hub),
        rooms=rooms,
    )
    return result


def preview(hub, data):
    from copy import copy

    minute = data["time"]
    if type(minute) is not int or not 0 <= minute <= 1439:
        raise ValueError("Invalid clock")
    now = dt_util.now().replace(hour=minute // 60, minute=minute % 60, second=0, microsecond=0)
    rows = []
    for c in hub.shutters.values():
        if c.device_type != "shutter":
            continue
        sim = operations.simulate(c, {**data, "time": now.strftime("%H:%M")})
        probe = copy(c)
        choices = options(
            probe, now, data["movie"], data["vacation"], sim["elevation"], float(data["outside"])
        )
        for event in data.get("_plan", []):
            if event["sid"] == c.subentry_id and event["time"][11:16] == now.strftime("%H:%M"):
                if event["direction"] == "up":
                    choices.append(
                        ("wake", round(c._open_level() / 4))
                        if device(c)["wake"]
                        else ("scheduled_open", c._open_level())
                    )
                else:
                    choices.append(("scheduled_close", int(c.cfg["close_level"])))
        if sim["auto"] and sim["heat"]:
            choices.insert(0, ("heat", sim["level"] if c.solar_rules else int(c.cfg["close_level"])))
        elif sim["auto"] and sim["shade"]:
            choices.append(("sun", sim.get("level", int(c.cfg["sun_level"]))))
        rows.append(
            {
                "sid": c.subentry_id,
                "choices": choices,
                "blocked": guards(probe, choices[0][1]) if choices else sim["blocks"],
                "conflict": len({v for _, v in choices}) > 1,
            }
        )
    return rows
