"""Resident policy. Wall-clock windows, elapsed UTC seconds, no Home Assistant imports."""

from __future__ import annotations

from datetime import datetime, time, timedelta
import re

from . import close_delay

BINARY = ("binary_sensor", "switch", "input_boolean")
DOMAINS = (*BINARY, "input_select", "select", "sensor")
DIRECTIONS = ("up", "down")
DEFAULTS = {
    "up": {"start": "06:00", "end": "10:00"},
    "down": {"start": "18:00", "end": "23:30"},
}
BASE = {"mode": "off", "deadline": "skip", "delay": 0, "minimum": 0}


def rule(config, direction):
    return {**BASE, **DEFAULTS[direction], **config.get(direction, {})}


def valid(key, value):
    if value is None:
        return True
    if not isinstance(value, dict) or set(value) - {"source", "entities", "match", "unknown", *DIRECTIONS}:
        return False
    sources = {"own", "off"}
    if key != "day_global":
        sources.add("inherit")
    if key == "day_shutter":
        sources.add("global")
    if not isinstance(value.get("source"), str) or value["source"] not in sources:
        return False
    if value.get("match", "any") not in ("any", "all") or value.get("unknown", "wait") not in (
        "wait",
        "regular",
        "skip",
    ):
        return False
    entities = value.get("entities", {})
    if not isinstance(entities, dict):
        return False
    for eid, rows in entities.items():
        if not isinstance(eid, str) or not re.fullmatch(r"[a-z_]+\.[a-z0-9_]+", eid):
            return False
        domain = eid.split(".")[0]
        if domain not in DOMAINS or not isinstance(rows, dict):
            return False
        for state, role in rows.items():
            if not isinstance(state, str) or not state or state in close_delay.RESERVED:
                return False
            if domain in BINARY and state not in ("on", "off"):
                return False
            if role not in ("awake", "asleep", "ignore"):
                return False
    for direction in DIRECTIONS:
        if not isinstance(value.get(direction, {}), dict):
            return False
        r = rule(value, direction)
        if set(r) != set(BASE) | {"start", "end"} or r["mode"] not in ("off", "and", "or", "only"):
            return False
        if r["deadline"] not in ("force", "wait", "skip"):
            return False
        if any(type(r[k]) is not int or not 0 <= r[k] <= 240 for k in ("minimum", "delay")):
            return False
        for k in ("start", "end"):
            if not isinstance(r[k], str) or not re.fullmatch(r"(?:[01]\d|2[0-3]):[0-5]\d", r[k]):
                return False
        if value["source"] == "own" and r["mode"] != "off":
            target = "awake" if direction == "up" else "asleep"
            matches = [target in rows.values() for rows in entities.values()]
            if not any(matches) or (value.get("match") == "all" and not all(matches)):
                return False
    up, down = (rule(value, d) for d in DIRECTIONS)
    return up["start"] < up["end"] < down["start"] and (
        down["end"] > down["start"] or down["end"] < up["start"]
    )


def resolve(options, cfg, area):
    local = cfg.get("day_shutter") or {}
    mode = local.get("source", "inherit")
    if mode in ("own", "off"):
        return "shutter", local if mode == "own" else None
    if mode == "inherit" and area:
        group = options.get(f"day_{area}") or {}
        if group.get("source") in ("own", "off"):
            return area, group if group["source"] == "own" else None
    default = options.get("day_global") or {}
    return "global", default if default.get("source") == "own" else None


def interpret(eid, source, mapping):
    value = getattr(source, "state", None)
    if not value or value in close_delay.RESERVED:
        return None
    if eid.startswith(close_delay.SELECT_PREFIXES) and value not in close_delay.options(source):
        return None
    role = mapping.get(value)
    return role if role in ("awake", "asleep") else None


def permission(values, direction, match):
    target = "awake" if direction == "up" else "asleep"
    flags = [None if v is None else v == target for v in values]
    decisive = match == "any"
    if decisive in flags:
        return decisive
    return None if not flags or None in flags else not decisive


def at(day, clock, tz):
    """First occurrence on fall-back, first existing minute on spring-forward."""
    wall = datetime.combine(day, time.fromisoformat(clock))
    for _ in range(1440):
        ts = wall.replace(tzinfo=tz, fold=0).timestamp()
        if datetime.fromtimestamp(ts, tz).replace(tzinfo=None) == wall:
            return ts
        wall += timedelta(minutes=1)
    raise ValueError(clock)


def window(config, direction, now):
    """An evening belongs to the previous day until the morning window begins."""
    day = now.date()
    up, down = (rule(config, d) for d in DIRECTIONS)
    morning = direction == "up"
    if not morning and now.timestamp() < at(day, up["start"], now.tzinfo):
        day -= timedelta(days=1)
    r = up if morning else down
    end = day + timedelta(days=int(r["end"] < r["start"]))
    return (
        day.isoformat(),
        at(day, r["start"], now.tzinfo),
        at(end, r["end"], now.tzinfo),
        at(day if morning else day + timedelta(days=1), (down if morning else up)["start"], now.tzinfo),
    )


def evaluate(r, cycle, stamp, unknown):
    """Pure decision: status plus the next absolute wake-up time."""
    if cycle.get("done"):
        return cycle["done"], None
    start, end, stop = (cycle[k] for k in ("start", "end", "stop"))
    if stamp >= stop:
        return "expired", None
    if stamp < start:
        return "outside", start
    if stamp >= end and r["deadline"] != "wait":
        return ("force" if r["deadline"] == "force" else "skipped"), None
    limit = end if stamp < end else stop
    regular = cycle["regular"]
    permission_ok = cycle["permission"]
    if permission_ok is None and unknown == "skip" and (regular or r["mode"] != "and"):
        return "skipped", None
    independent = r["mode"] == "or" and regular
    fallback = permission_ok is None and unknown == "regular" and regular
    if not independent and not fallback:
        if r["mode"] == "and" and not regular:
            return "regular", limit
        if permission_ok is not True:
            return ("unknown" if permission_ok is None else "resident"), limit
        stable = cycle["since"] + r["minimum"] * 60
        if stamp < stable:
            return "minimum", min(stable, limit)
    if cycle.get("release") is None:
        return "grant", None
    due = cycle["release"] + r["delay"] * 60
    return ("delay", min(due, limit)) if stamp < due else ("ready", None)
