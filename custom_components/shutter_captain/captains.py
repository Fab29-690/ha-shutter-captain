"""What Light Captain may trigger here, and moves recorded for the vacation.

Everything in this file is off until the user switches it on. Every move passes the same guards as the
other optional rules, once when it is chosen and once more in the radio queue.
"""

from __future__ import annotations

from datetime import date, timedelta
import logging

from homeassistant.util import dt as dt_util

from . import captain_contract as contract, captain_exchange, connect31, studio
from .const import STATE_DOWN, STATE_HEAT, STATE_INTERMEDIATE, STATE_SUN, STATE_UP

_LOGGER = logging.getLogger(__name__)
LIGHT = "light_captain"
REQUEST = "light_captain_daylight_request"
FUNCTION = "light_captain_function"
DAYS = 21
MOVES = 20


# --- Light Captain: room activity and daylight request


def activities(hub):
    """Room to kind of activity, as far as Light Captain shares it."""
    found = {}
    for entry in hub.hass.config_entries.async_entries():
        if entry.domain != LIGHT:
            continue
        try:
            values, _, _ = captain_exchange.read_partner(entry)
        except ValueError:
            continue
        except Exception:
            _LOGGER.debug("Light Captain is unreadable", exc_info=True)
            continue
        for item in values:
            if item["field"] == "room.activity" and contract.usable(item, contract.CONTROL_AGE):
                found[item["area_id"]] = item["value"]
    return found


def room(c):
    """The room of a shutter: the one chosen for Captain Connect, else the one of Home Assistant."""
    manager = c.hub.connect_manager
    return manager.rules.get(c.subentry_id, {}).get("override") or manager.identity(c.cover_entity)["area_id"]


def watching(c):
    """True while Light Captain reports TV in the room of this shutter."""
    if not studio.settings(c.hub)["tv"] or getattr(c.hub, "connect_manager", None) is None:
        return False
    found = [area for area, kind in activities(c.hub).items() if kind == "tv"]
    return bool(found) and room(c) in found and not connect31.paused(c)


def daylight_blocks(c, wake=False):
    """Why this shutter stays where it is. An empty list means it may open for daylight."""
    now, level = dt_util.now(), c._open_level()
    blocks = studio.guards(c, level)
    if studio.settings(c.hub)["test"]:
        blocks.append("test")
    if c.position is None or level - c.position <= c._tolerance() or c.state not in (STATE_DOWN, STATE_INTERMEDIATE):
        blocks.append("position")
    elevation = c.hub.sun_position()[1]
    if elevation is None or elevation <= 0:
        blocks.append("dark")
    # A lamp that is on never overrules the schedule: not before the morning, not after the evening.
    opens, closes = c.plan_today.open, c.plan_today.close
    if closes and now >= closes or opens and now < opens and not wake:
        blocks.append("schedule")
    if c.delay_owns_drive or c.day_pending or studio.movie(c.hub, c) or getattr(c, "_wake_start", None):
        blocks.append("local")
    if c.auto_sun and any(c._sun_wanted()):
        blocks.append("sun")
    if connect31.paused(c):
        blocks.append("deviation")
    return blocks


async def daylight(hub, data):
    """Open the shutters that Light Captain asks for, if their owner allowed exactly that."""
    cover, area, wake = data.get("cover"), data.get("area_id"), data.get("reason") == "wake"
    moved = []
    for c in list(hub.shutters.values()):
        if c.device_type != "shutter" or not studio.device(c)["request"]:
            continue
        if not (c.cover_entity == cover if cover else area and room(c) == area) or daylight_blocks(c, wake):
            continue
        level = c._open_level()
        if wake and studio.device(c)["wake"]:
            c._wake_start = dt_util.now().timestamp()
            sent = await studio.apply_rules(c)
            if not sent:
                c._wake_start = None
        else:
            sent = await c._move(level, reason="studio_light")
            if sent:
                c.state = STATE_UP
                c._set_reason("studio_light")
        if sent:
            c.desired_level, c.desired_state, c.desired_tilt = level, STATE_UP, None
            moved.append(c.subentry_id)
    return moved


# --- Moves of the last weeks, replayed on vacation


def observe(c, old, new):
    """Remember where a shutter came to rest on an ordinary day. Only while the replay is switched on."""
    hub = c.hub
    if not hasattr(hub, "trips") or not studio.settings(hub)["replay"] or hub.vacation or hub.vacation_home:
        return
    if not old or not new or new.state not in ("open", "closed") or old.state not in ("open", "closed", "opening", "closing"):
        return
    position = new.attributes.get("current_position")
    if type(position) not in (int, float) or not 0 <= position <= 100:
        return
    if old.state in ("open", "closed") and old.attributes.get("current_position") in (None, position):
        return
    # Protection and shading depend on the weather of that day.
    if c.alarm or c.emergency or c.fire_latched or c.state in (STATE_SUN, STATE_HEAT):
        return
    now = dt_util.now()
    days = hub.trips.setdefault(c.subentry_id, {})
    row = days.setdefault(now.date().isoformat(), [])
    minute = now.hour * 60 + now.minute
    if row and minute - row[-1][0] < 5:
        row[-1][1] = round(position)
    elif len(row) < MOVES:
        row.append([minute, round(position)])
    for day in sorted(days)[:-DAYS]:
        del days[day]
    hub.async_save()


def replay(c, today):
    """[[minute, level]] for a vacation day, or None without a record.

    The latest day with the same weekday counts, else the latest day at all. Every move shifts by up
    to seven minutes, always the same way for one day.
    """
    days = getattr(c.hub, "trips", {}).get(c.subentry_id) or {}
    known = sorted(d for d, moves in days.items() if moves and d < today.isoformat())
    if not known:
        return None
    day = next((d for d in reversed(known) if date.fromisoformat(d).weekday() == today.weekday()), known[-1])
    seed = sum(map(ord, c.subentry_id)) + today.toordinal() * 17
    return [[min(1439, max(0, minute + (seed + i * 5) % 15 - 7)), level] for i, (minute, level) in enumerate(days[day])]


def recorded(hub):
    """Number of recorded days, for the panel."""
    since = (dt_util.now().date() - timedelta(days=366)).isoformat()
    return len({day for days in getattr(hub, "trips", {}).values() for day in days if day >= since})
