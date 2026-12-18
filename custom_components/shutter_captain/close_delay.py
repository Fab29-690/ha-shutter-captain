"""Close delay policy. Local wall clocks for schedules, UTC seconds for elapsed time."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, time, timedelta
from math import isfinite
import re

CATCH_UP_SECONDS = 90 * 60
PRESENCE_DOMAINS = ("person", "device_tracker", "binary_sensor", "input_boolean", "group", "zone")


def valid(cfg):
    """Shared cross-field validation for subentries, panel edits and imports."""
    if not cfg.get("delay_enabled") or cfg.get("device_type", "shutter") != "shutter":
        return True
    mode = cfg.get("delay_mode")
    ids = cfg.get("delay_people") or []
    if mode not in ("entity", "presence", "and", "or"):
        return False
    trigger = cfg.get("delay_entity")
    if mode != "presence" and (
        not isinstance(trigger, str) or not re.fullmatch(r"[a-z0-9_]+\.[a-z0-9_]+", trigger)
    ):
        return False
    if mode != "entity" and (
        not ids
        or not isinstance(ids, (tuple, list))
        or not all(
            isinstance(e, str)
            and e.partition(".")[0] in PRESENCE_DOMAINS
            and re.fullmatch(r"\w+\.[a-z0-9_]+", e)
            for e in ids
        )
    ):
        return False
    return True


def evening(now):
    """One local noon through the following morning, including both DST folds."""
    return now.date() - timedelta(days=int(now.hour < 12))


def deadline(now, clock):
    """First occurrence of ambiguous times. Advance through a gap to its first valid minute."""
    at = time.fromisoformat(clock)
    day = evening(now) + timedelta(days=int(at.hour < 12))
    wall = datetime.combine(day, at)
    for _ in range(24 * 60):
        local = wall.replace(tzinfo=now.tzinfo, fold=0)
        if datetime.fromtimestamp(local.timestamp(), now.tzinfo).replace(tzinfo=None) == wall:
            return local
        wall = wall.replace(second=0, microsecond=0) + timedelta(minutes=1)
    raise ValueError("Invalid local deadline")


def present(entity, state):
    if not state or state in ("unknown", "unavailable"):
        return None
    if entity.startswith("zone."):
        try:
            n = float(state)
            return n > 0 if isfinite(n) and n >= 0 else None
        except ValueError:
            return None
    if state in ("home", "on", "true", "1", "occupied"):
        return True
    if state in ("off", "not_home", "away", "false", "0", "clear") or entity.startswith(
        ("person.", "device_tracker.")
    ):
        return False
    return None


@dataclass(frozen=True)
class Signals:
    entity: bool | None
    presence: bool | None
    hold: bool
    reason: str


def signals(cfg, states):
    mode = cfg["delay_mode"]
    raw = states.get(cfg.get("delay_entity"))
    on = (
        None
        if raw in (None, "unknown", "unavailable")
        else raw in ("on", "home", "true", "1", "open", "opened", "playing")
    )
    people = [present(e, states.get(e)) for e in cfg.get("delay_people") or []]
    every = cfg["delay_match"] == "all"
    if not people:
        home = None
    elif (False if every else True) in people:
        home = not every
    else:
        home = None if None in people else every
    if mode == "entity":
        home = None
    elif mode == "presence":
        on = None
    hold = bool(on and home) if mode == "and" else bool(on or home)
    missing = (mode != "presence" and on is None) or (mode != "entity" and home is None)
    reason = (
        ("both" if on and home else "entity" if on else "presence")
        if hold
        else ("unknown" if missing else "clear")
    )
    return Signals(on, home, hold, reason)


@dataclass
class Cycle:
    start: float
    latest: float
    phase: str = "waiting"
    release: float | None = None
    full: bool = False
    target: int | None = None
    stage: float | None = None
    stage_done: bool = False
    confirmed: bool = False

    @classmethod
    def load(cls, data):
        if not isinstance(data, dict):
            return None
        try:
            c = cls(**data)
        except TypeError:
            return None
        if (
            c.phase not in ("waiting", "closed", "cancelled")
            or type(c.full) is not bool
            or type(c.stage_done) is not bool
            or type(c.confirmed) is not bool
        ):
            return None
        if any(
            type(n) not in (int, float) or not 0 < n < 1e11
            for n in [c.start, c.latest] + [v for v in (c.release, c.stage) if v is not None]
        ):
            return None
        if c.target is not None and (type(c.target) is not int or not 0 <= c.target <= 100):
            return None
        return c

    def expired(self, now):
        # A safety block can outlast the deadline. Never send a stale close the next day.
        return (
            evening(datetime.fromtimestamp(self.start, now.tzinfo)) != evening(now)
            or now.timestamp() >= max(self.latest, self.start) + CATCH_UP_SECONDS
        )


def decide(c, inputs, now, minutes, *, arrival=False, dark=False):
    """Return action and absolute release time, without mutating controller state."""
    ts = now.timestamp()
    if c.expired(now) or c.phase == "cancelled":
        return "finished", None
    if c.phase == "closed":
        if arrival and dark and inputs.hold and inputs.presence and ts < c.latest and c.target is not None:
            return "reopen", None
        return "closed", None
    if ts >= c.latest:
        return "deadline", None
    if inputs.hold:
        return "hold", None
    # Grace applies only when a previously active hold ends, never to an initially clear evening.
    due = min(c.latest, c.release if c.release is not None else ts + minutes * 60)
    return ("close" if ts >= due else "grace"), due
