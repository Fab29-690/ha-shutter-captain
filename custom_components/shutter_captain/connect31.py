"""Captain Connect 3.1 for Shutter Captain: what this plugin shares and what it reads.

The format itself lives in captain_contract.py. Grants stay exactly as in 3.0.
"""

from __future__ import annotations

from homeassistant.const import STATE_UNAVAILABLE, STATE_UNKNOWN

from . import captain_contract as contract, captain_exchange, facade
from .const import DOMAIN

ON = {"on", "open", "opened", "true", "1", "offen"}
TILTED = {"tilted", "tilt", "gekippt"}
AZIMUTH_MODES = ("azimuth", "out_temp_azimuth", "all")


def _source(identity, **extra):
    return {k: identity[k] for k in ("entity_id", "entity_registry_id", "device_id")} | extra


def _live(state):
    return state is not None and state.state not in (STATE_UNKNOWN, STATE_UNAVAILABLE)


def _reported(state):
    when = getattr(state, "last_reported", None) or getattr(state, "last_updated", None)
    return contract.utc(when) if when else None


def facing(c):
    """The stored orientation, or None while no sun rule of this shutter uses it."""
    if c.solar_rules:
        if not any(c.solar_rules[k]["enabled"] for k in ("heat", "glare")):
            return None
    elif c.cfg.get("sun_mode") not in AZIMUTH_MODES:
        return None
    direction, half_range = c.solar_window
    return None if half_range >= 180 else direction % 360


def contacts(manager, c):
    """One value per contact. A contact keeps its state until it reports, so it does not age."""
    for key in ("window_entity", "tilt_entity"):
        eid = c.cfg.get(key)
        if not eid:
            continue
        state = manager.hass.states.get(eid)
        value = None
        if _live(state):
            text = str(state.state).lower()
            if text in TILTED or (key == "tilt_entity" and text in ON):
                value = "tilted"
            else:
                value = "open" if text in ON else "closed"
        yield contract.make("window.contact", value, "measured", contract.utc(), **_source(manager.identity(eid)))


def _temperature(manager, identity):
    state = manager.hass.states.get(identity["entity_id"])
    value = None
    if _live(state):
        climate = identity["entity_id"].startswith("climate.")
        raw = state.attributes.get("current_temperature") if climate else state.state
        unit = manager.hass.config.units.temperature_unit if climate else state.attributes.get("unit_of_measurement")
        try:
            value = contract.celsius(float(raw), unit)
        except (TypeError, ValueError, OverflowError):
            value = None
    return contract.make("room.temperature", value, "measured", _reported(state), **_source(identity))


def _illuminance(manager, c, b):
    """Reuse the 3.0 sensor choice and its plausibility checks."""
    lux = facade.daylight(c, b, {"position": {"value": None}}, contract.utc(), contract.age)
    if eid := lux["lux_entity"]["value"]:
        return contract.make("room.illuminance", lux["lux"]["value"], "measured", lux["lux"]["observed_at"],
                             **_source(manager.identity(eid)))
    return None


REGULAR = ("home", "away", "guests", "homeoffice")


def _vacation(hub):
    return "vacation_away" if hub.vacation else "vacation_home" if hub.vacation_home else None


def house(manager, bindings):
    """Travelling, off work at home, or neither is all this plugin knows. It is released together with the details of a shutter."""
    if not any(b["active"] and b["policy"]["details"] for b in bindings):
        return None
    return contract.house(_vacation(manager.hub) or "regular", **manager.exchange.follower.report())


# --- Following the house mode: this plugin only switches its own two vacation modes

# "vacation:on" keeps its meaning from before 4.13: the residents are travelling.
ACTIONS = ("vacation:home", "vacation:on", "vacation:off")
ACTION = {"vacation_home": "vacation:home", "vacation_away": "vacation:on", None: "vacation:off"}
FLAG = {"vacation:home": "vacation_home", "vacation:on": "vacation"}


def follower(manager, stored):
    hub = manager.hub

    async def apply(action, _confirmed):
        if flag := FLAG.get(action):
            if not hub.flags[flag]:
                await hub.async_set_flag(flag, True)
        elif action in ACTIONS:
            for flag in FLAG.values():
                if hub.flags[flag]:
                    await hub.async_set_flag(flag, False)

    return captain_exchange.Follower(
        manager.hass, stored, valid=ACTIONS.__contains__, apply=apply, save=lambda: hub.async_save(),
        matches=lambda action: ACTION[_vacation(hub)] == action,
        fits=lambda: (mode,) if (mode := _vacation(hub)) else REGULAR,
        defaults={"vacation_home": "vacation:home", "vacation_away": "vacation:on"} | dict.fromkeys(REGULAR, "vacation:off"))


def resting(c, direction):
    """This move is planned, but its own settings already say that it will not happen."""
    cfg, hub = getattr(c, "cfg", None) or {}, c.hub
    mode = cfg.get("up_mode" if direction == "up" else "down_mode") or ""
    if mode.endswith("_auto") and not hub.area_auto(mode.removesuffix("_auto")):
        return True
    if direction == "down" and cfg.get("summer_no_close") and hub.is_summer():
        return True
    return cfg.get("cond_mode") == ("no_open" if direction == "up" else "no_close") and c.conditions_ok()


def held(c, direction, when):
    """Manual mode outlasts this move, or daily control has already finished with it."""
    if c._manual_active() and not c.manual_ends_on_event and (c.manual_until is None or c.manual_until > when):
        return True
    cycle = c._day_cycles.get(direction)
    return bool(cycle and cycle.get("done") and when.timestamp() < cycle["stop"])


def next_move(c):
    """The nearer planned move as (field, UTC time). Nothing while the automation of this shutter rests."""
    if not c.hub.active or c.paused or c.manual_only:
        return None
    times = [(when, field) for direction, field in (("up", "shutter.next_open"), ("down", "shutter.next_close"))
             if getattr(c, "auto_" + direction) and not resting(c, direction) and (when := c.next_event(direction))
             and not held(c, direction, when)]
    if not times:
        return None
    when, field = min(times)
    return field, contract.utc(when)


def snapshot(manager, area_id=None):
    hub = manager.hub
    bindings = [] if manager.closed else list(manager.bindings())
    out = contract.Builder(DOMAIN, hub.entry.entry_id, manager.exchange.accepted, house(manager, bindings))
    once = set()
    for b in bindings:
        area, floor = b["area_id"], b["floor_id"]
        if not b["active"] or (area_id is not None and area != area_id):
            continue
        c = hub.shutters[b["sid"]]
        source = _source(b["source"])
        state = manager.hass.states.get(c.cover_entity)
        live = _live(state)
        attrs = state.attributes if live else {}
        position = None if c.cfg.get("no_position") else attrs.get("current_position")
        kind = "estimated" if attrs.get("assumed_state") else "measured"
        out.add(area, floor,
                contract.make("shutter.position", position, kind, contract.utc(), **source),
                contract.make("device.area", area, "configured", **source))
        if b["policy"]["details"]:
            out.add(area, floor,
                    contract.make("shutter.shading", c.state in ("heat_protect", "sun_protect"), "calculated", **source))
            if move := next_move(c):
                out.add(area, floor, contract.make(move[0], move[1], "calculated", **source))
            if "current_tilt_position" in attrs:
                out.add(area, floor, contract.make(
                    "shutter.tilt", attrs["current_tilt_position"], kind, contract.utc(), **source))
            if (direction := facing(c)) is not None:
                out.add(area, floor, contract.make(
                    "window.azimuth", direction, "configured", **source, object_id=b["policy"]["window_id"] or None))
            if thermostat := hub.pairs.get(b["sid"]):
                out.add(area, floor, contract.make("cover.thermostat", thermostat, "configured", **source))
            for contact in contacts(manager, c):
                if (area, contact["source"]["entity_id"]) not in once:
                    once.add((area, contact["source"]["entity_id"]))
                    out.add(area, floor, contact)
            if (area, "vacation") not in once:
                once.add((area, "vacation"))
                out.add(area, floor, contract.make("building.vacation", bool(hub.vacation), "calculated"))
        extra = []
        if b["policy"]["daylight"]:
            extra.append(_illuminance(manager, c, b))
        if b["share_temp"]:
            extra.append(_temperature(manager, b["temperature"]))
        for item in extra:
            key = item and (item["field"], area, item["source"]["entity_id"])
            if item and key not in once:
                once.add(key)
                out.add(area, floor, item)
    return out.result()


# --- Reading: 3.1 field to the names used by coordination.py

HEATING = {"room.temperature": "temperature", "heating.target": "target", "heating.demand": "demand",
           "cooling.demand": "cooling", "heating.eco": "eco", "shutter.recommendation": "action"}
HOUSE = {"outdoor.temperature": "outdoor", "building.vacation": "vacation"}
LIGHTING = {"shutter.recommendation": "action", "room.illuminance": "lux"}
WINDOW = {"window.azimuth": "azimuth", "window.area": "area"}


def partner(manager, b, kind, entry):
    """Return (inputs, error) for one shutter. Only values young enough for control count."""
    try:
        values, issues, _ = captain_exchange.read_partner(entry, b["area_id"])
    except ValueError as err:
        return {}, "stale" if str(err) == "stale" else "invalid"
    cover = b["source"]
    thermostat = manager.hub.pairs.get(b["sid"])
    out, stale = {}, False
    for item in values:
        if item["area_id"] != b["area_id"]:
            continue
        field, source = item["field"], item["source"]
        eid = source["entity_id"]
        name = None
        if kind == "heating":
            if field in HOUSE:
                name = HOUSE[field]
            elif thermostat and eid == thermostat:
                name = HEATING.get(field)
        elif kind == "lighting":
            if eid in (None, cover["entity_id"]) or field == "room.illuminance":
                name = LIGHTING.get(field)
        elif field == "room.floor_area":
            name = "floor_area"
        elif (source["entity_registry_id"] == cover["entity_registry_id"]
              or source["object_id"] and source["object_id"] == b["policy"]["window_id"]):
            name = WINDOW.get(field)
        if name is None:
            continue
        if not contract.usable(item, contract.CONTROL_AGE):
            stale = stale or item["quality"] != "unavailable"
            continue
        if eid and eid != cover["entity_id"]:
            actual = manager.identity(eid)
            if source["entity_registry_id"] and source["entity_registry_id"] != actual["entity_registry_id"]:
                return {}, "room"
            if not _live(manager.hass.states.get(eid)):
                return {}, "offline"
        if name in out and out[name] != item["value"]:
            if name in ("lux", "outdoor"):
                continue
            return {}, "conflict"
        out[name] = item["value"]
        if kind == "geometry" and name in WINDOW.values():
            out["window_id"] = source["object_id"] or b["policy"]["window_id"]
    if not values and not issues:
        return {}, "permission"
    if kind == "heating" and out.get("action") == "hold":
        # Window open, manual mode, absence or test mode: its setpoint says nothing about comfort.
        house = {k: out[k] for k in HOUSE.values() if k in out}
        return (house, None) if house.get("vacation") else ({}, "paused")
    if kind == "heating" and not {"temperature", "target"} <= out.keys():
        return {}, "stale" if stale else "missing"
    if kind == "geometry" and "window_id" not in out:
        return {}, "window"
    return out, None if out else "stale" if stale else "missing"


def paused(c):
    """Rules that stop joint automation for this shutter. Its own automation keeps running."""
    exchange = getattr(getattr(c.hub, "connect_manager", None), "exchange", None)
    if exchange is None:
        return []
    return exchange.paused(c.cover_entity, c.hub.pairs.get(c.subentry_id))
