"""Connect 3.0 facade telemetry and bounded partner data. No writes or HA services."""

from __future__ import annotations

import math
import re
from datetime import UTC

from . import captain_exchange, connect_compat, connect31, logic

DETAIL = "shutter.context"
DAYLIGHT = "light.daylight"
OPTIONS = dict(
    details=False,
    daylight=False,
    heating=False,
    geometry=False,
    lighting=False,
    automatic=False,
    control=False,
    hold=10,
    transmission=None,
    tilt_span=None,
    window_id="",
    zone="",
)
PARTNERS = {"heating": "heating_captain", "geometry": "captain_3d", "lighting": "light_captain"}


def number(x, low, high):
    return type(x) in (float, int) and low <= x <= high


def policy(values):
    if not isinstance(values, dict) or values.keys() - OPTIONS.keys():
        raise ValueError("Invalid Connect settings")
    result = OPTIONS | values
    for k, default in OPTIONS.items():
        value = result[k]
        if type(default) is bool and type(value) is not bool:
            raise ValueError("Expected switch")
        if isinstance(default, str) and (
            not isinstance(value, str) or not re.fullmatch(r"[a-zA-Z0-9._-]{0,80}", value)
        ):
            raise ValueError("Invalid identifier")
    if type(result["hold"]) is not int or not 1 <= result["hold"] <= 120:
        raise ValueError("Invalid hold")
    for k, low, high in (("transmission", 0, 100), ("tilt_span", 1, 180)):
        if result[k] is not None and not number(result[k], low, high):
            raise ValueError("Invalid calibration")
    if result["geometry"] and not result["window_id"]:
        raise ValueError("Window ID required")
    return result


def value(x, at, unit=None, kind="calculated"):
    return dict(
        value=x, observed_at=at, unit=unit, kind=kind, quality="ok" if x is not None else "unavailable"
    )


def contact(c):
    ids = [c.cfg.get(k) for k in ("window_entity", "tilt_entity") if c.cfg.get(k)]
    if not ids or any(
        (s := c.hass.states.get(e)) is None or s.state in ("unknown", "unavailable") for e in ids
    ):
        return None
    status = c.window_state()
    if status == "closed" and any(
        str(c.hass.states.get(e).state).lower() not in ("off", "closed", "false", "0") for e in ids
    ):
        return None
    return status


def context(c, b, reported, stamp):
    """Controller targets are intentions. Only cover attributes constitute position feedback."""
    p = b["policy"]
    info = c.info()
    state = c.hass.states.get(c.cover_entity)
    az, el = c.hub.sun_position()
    raw = (
        state.attributes.get("current_tilt_position")
        if state and state.state not in ("unknown", "unavailable")
        else None
    )
    tilt = raw if number(raw, 0, 100) else None
    span = p["tilt_span"]
    next_moves = [(t.astimezone(UTC).isoformat(), d) for d in ("up", "down") if (t := c.next_event(d))]
    move = min(next_moves, default=(None, None))
    feedback = reported["position"]
    estimated = feedback["value"] if feedback["kind"] == "estimated" else None
    if c.cfg.get("no_position") and state and state.state not in ("unknown", "unavailable"):
        estimated = c._assumed
    flags = {
        k: info.get(k)
        for k in (
            "device_type",
            "manual",
            "paused",
            "auto_up",
            "auto_down",
            "auto_sun",
            "alarm",
            "emergency",
            "locked",
            "frost_lock",
            "closing_locked",
            "pending",
            "privacy_active",
            "reason",
            "sun_mode",
        )
    }
    flags.update(
        sid=b["sid"],
        group=info["area"],
        up_profile=c.cfg["up_mode"],
        down_profile=c.cfg["down_mode"],
        zone=p["zone"] or None,
        window_id=p["window_id"] or c.cfg.get("window_entity"),
        window_entity=c.cfg.get("window_entity"),
        tilt_entity=c.cfg.get("tilt_entity"),
        movement=reported["state"]["value"],
        automatic=c.hub.active
        and not info["manual"]
        and not c.manual_only
        and not c.paused
        and (c.auto_up or c.auto_down or c.auto_sun),
        shading=c.state in ("heat_protect", "sun_protect"),
        heat=c.state == "heat_protect",
        sun=c.state == "sun_protect",
        contact=contact(c),
        lockout=c.cfg.get("lockout"),
        alarms=[k for k, on in c.hub.alarms_active.items() if on],
        next_at=move[0],
        next_direction=move[1],
        vacation=c.hub.vacation,
        color="alarm"
        if info["alarm"] or info["emergency"] or any(c.hub.alarms_active.values())
        else "blocked"
        if info["closing_locked"] or info["locked"] or info["frost_lock"]
        else "manual"
        if info["manual"]
        else "shade"
        if c.state in ("heat_protect", "sun_protect")
        else "normal",
    )
    result = {k: value(v, stamp) for k, v in flags.items()}
    when = reported["state"]["observed_at"]
    sent, sent_at = getattr(c, "_last_dispatched", (None, None))
    if reported["state"]["quality"] != "ok":
        tilt = None
    result.update(
        source=b["source"],
        actual=feedback if feedback["kind"] == "measured" else value(None, None, "%", "measured"),
        requested=value(c.desired_level, stamp, "%", "requested"),
        dispatched=value(sent, sent_at, "%", "requested"),
        estimate=value(estimated, when or stamp, "%", "estimated"),
        tilt=value(tilt, when, "%", reported["state"]["kind"]),
        tilt_angle=value(tilt * span / 100 if tilt is not None and span else None, stamp, "°", "estimated"),
        solar_azimuth=value(round(az, 1), stamp, "°"),
        solar_elevation=value(round(el, 1), stamp, "°"),
        orientation=value(info["window_azimuth"], stamp, "°"),
        half_range=value(info["azimuth_range"], stamp, "°"),
    )
    # Optional extension of the existing details grant. No presence or raw entity list.
    if (decision := info.get("solar")) and decision.get("rules"):
        heat, glare = (decision["rules"][k] for k in ("heat", "glare"))
        checks = heat["checks"]
        exposure = None
        if checks.get("azimuth") is not None and checks.get("elevation") is not None:
            exposure = checks["azimuth"] and checks["elevation"]
        result.update(
            solar_version=value(2, stamp),
            solar_azimuth=value(decision["azimuth"], stamp, "°"),
            solar_elevation=value(decision["elevation"], stamp, "°"),
            heat=value(heat["active"], stamp), sun=value(glare["active"], stamp),
            heat_orientation=value(heat["orientation"], stamp, "°"),
            glare_orientation=value(glare["orientation"], stamp, "°"),
            heat_request=value(decision["requests"].get("heat"), stamp, "%", "requested"),
            glare_request=value(decision["requests"].get("glare"), stamp, "%", "requested"),
            solar_priority=value(decision["priority"], stamp),
            solar_exposure=value(exposure, stamp, kind="estimated"),
            heat_half_range=value(heat["half_range"], stamp, "°"),
            glare_half_range=value(glare["half_range"], stamp, "°"),
        )
    return result


def daylight(c, b, reported, stamp, age):
    sensor = c.cfg.get("light_entity")
    if rules := getattr(c, "solar_rules", None):
        sensor = rules["glare"]["lux"] or rules["heat"]["lux"] or None
    state = c.hass.states.get(sensor) if sensor else None
    lux = value(None, None, "lx", "measured")
    if state and state.attributes.get("unit_of_measurement") in ("lx", "lux"):
        when = getattr(state, "last_reported", None) or state.last_updated
        try:
            n = float(state.state)
            if number(n, 0, 1e6) and when:
                at = when.astimezone(UTC).isoformat()
                lux = value(n, at, "lx", "measured")
                if not -60 <= age(at) <= 3600:
                    lux.update(value=None, quality="stale")
        except (ValueError, TypeError, OverflowError):
            pass
    tr = b["policy"]["transmission"]
    pos = reported["position"]["value"]
    estimate = None if None in (tr, pos, lux["value"]) else round(lux["value"] * tr * pos / 10000, 1)
    return dict(
        source=b["source"],
        lux_entity=value(sensor, stamp),
        lux=lux,
        transmission=value(tr, stamp, "%"),
        daylight=value(estimate, stamp, "lx", "estimated"),
    )


# Field names, units and allowed dimensions form the application profile on top of the envelope.
FIELDS = {
    "room.temperature": {"temperature": ("°C", -80, 80), "target": ("°C", -20, 60)},
    "heating.target": {"target": ("°C", -20, 60), "reported": ("°C", -20, 60)},
    "heating.demand": {
        "demand": ("%", 0, 100),
        "cooling": ("%", 0, 100),
        "eco": bool,
        "mode": ("heat", "cool", "auto", "off", "idle"),
        "outdoor": ("°C", -90, 80),
    },
    "building.mode": {"vacation": bool},
    "shutter.recommendation": {
        "action": ("shade", "gain", "night", "hold", "open", "close"),
        "level": ("%", 0, 100),
    },
    "room.illuminance": {"lux": ("lx", 0, 1e6)},
    "lighting.state": {
        "lux": ("lx", 0, 1e6),
        "scene": ("daylight", "cinema", "sleep", "privacy", "presence", "normal"),
    },
    "window.geometry": {
        "window_id": str,
        "azimuth": ("°", 0, 360),
        "building_azimuth": ("°", 0, 360),
        "width": ("m", 0.01, 100),
        "height": ("m", 0.01, 100),
        "area": ("m²", 0.001, 10000),
        "overhang": ("m", 0, 100),
        "obstruction": ("%", 0, 100),
        "x": ("%", 0, 100),
        "y": ("%", 0, 100),
        "z": ("m", -100, 1000),
    },
    "room.geometry": {"polygon": list, "floor_area": ("m²", 0.01, 1e6)},
}
ALLOWED = {
    "heating": ("room.temperature", "heating.target", "heating.demand", "building.mode", "shutter.recommendation"),
    "lighting": ("room.illuminance", "lighting.state", "shutter.recommendation"),
    "geometry": ("room.geometry", "window.geometry"),
}


def unpack(cap, item, age):
    out = {}
    for key, spec in FIELDS[cap].items():
        if key not in item:
            continue
        r = item[key]
        if not isinstance(r, dict) or set(r) != {"value", "quality", "observed_at", "kind", "unit"}:
            raise ValueError("reading")
        if r["quality"] == "stale":
            raise ValueError("stale")
        if r["quality"] == "unavailable" and r["value"] is None:
            continue
        if r["quality"] != "ok" or r["value"] is None:
            raise ValueError("reading")
        if not -60 <= age(r["observed_at"]) <= (3600 if cap.endswith(".geometry") else 300):
            raise ValueError("stale")
        x = r["value"]
        if r["kind"] not in ("measured", "calculated", "requested", "estimated"):
            raise ValueError("kind")
        if key in ("temperature", "outdoor", "lux") and r["kind"] == "requested":
            raise ValueError("requested measurement")
        if spec is list:
            valid = (
                isinstance(x, list)
                and 3 <= len(x) <= 128
                and r["unit"] == "%"
                and all(
                    isinstance(point, list) and len(point) == 2 and all(number(v, 0, 100) for v in point)
                    for point in x
                )
            )
        elif spec is str:
            valid = isinstance(x, str) and bool(re.fullmatch(r"[a-zA-Z0-9._-]{1,80}", x))
        elif spec is bool:
            valid = type(x) is bool
        elif len(spec) == 3 and type(spec[1]) is not str:
            valid = number(x, spec[1], spec[2]) and r["unit"] == spec[0]
        else:
            valid = x in spec
        if not valid:
            raise ValueError("value")
        out[key] = x
    return out


def partner(manager, b, kind, age):
    domain = PARTNERS[kind]
    entries = manager.hass.config_entries.async_loaded_entries(domain)
    if kind == "geometry" and not entries:
        domain = "fab3d"
        entries = manager.hass.config_entries.async_loaded_entries(domain)
    if len(entries) != 1:
        return {}, "conflict" if entries else "offline"
    entry = entries[0]
    adapter = getattr(entry.runtime_data, "captain_connect", None)
    if not adapter:
        return {}, "legacy"
    if captain_exchange.supported(adapter):
        return connect31.partner(manager, b, kind, entry)
    manifest = adapter.get_manifest()
    if (
        manifest["connect_version"] != "3.0"
        or manifest["plugin_id"] != domain
        or manifest.get("config_entry_id", entry.entry_id) != entry.entry_id
    ):
        return {}, "incompatible"
    if not isinstance(manifest["capabilities"], list) or not all(
        isinstance(cap, str) for cap in manifest["capabilities"]
    ):
        return {}, "invalid"
    if manifest["status"] not in ("connected", "ready"):
        return {}, "permission"
    aid = b["area_id"]
    snap = adapter.get_snapshot(area_id=aid)
    if domain in ("light_captain", "heating_captain", "fab3d"):
        snap = connect_compat.named(snap,domain,entry.entry_id)
    if (
        snap["schema_version"] != "3.0"
        or snap["plugin_id"] != domain
        or snap.get("config_entry_id", entry.entry_id) != entry.entry_id
    ):
        return {}, "invalid"
    if not -60 <= age(snap["generated_at"]) <= 300:
        return {}, "stale"
    if (
        len(snap["rooms"]) != 1
        or snap["rooms"][0]["area_id"] != aid
        or snap["rooms"][0]["floor_id"] != b["floor_id"]
    ):
        return {}, "room"
    out = {}
    for cap, items in snap["rooms"][0]["capabilities"].items():
        if cap not in ALLOWED[kind] or cap not in manifest["capabilities"]:
            continue
        if not isinstance(items, list) or len(items) > 512:
            return {}, "invalid"
        for item in items:
            source = item["source"]
            eid = source["entity_id"]
            if source["area_id"] != aid:
                continue
            if kind == "heating" and (not eid or eid != manager.hub.pairs.get(b["sid"])):
                continue
            if eid:
                actual = manager.identity(eid)
                if actual["area_id"] != aid or any(
                    source.get(k) and source[k] != actual[k] for k in ("entity_registry_id", "device_id")
                ):
                    return {}, "room"
                state = manager.hass.states.get(eid)
                if not state or state.state in ("unknown", "unavailable"):
                    return {}, "offline"
            if (
                cap == "window.geometry"
                and item.get("window_id", {}).get("value") != b["policy"]["window_id"]
            ):
                continue
            try:
                data = unpack(cap, item, age)
                if cap=="heating.target" and "reported" in data:
                    data["target"] = data.pop("reported")
            except ValueError as exc:
                return {}, "stale" if str(exc) == "stale" else "invalid"
            if cap == "window.geometry" and data.get("window_id") != b["policy"]["window_id"]:
                continue
            if any(k in out and out[k] != x for k, x in data.items()):
                return {}, "conflict"
            out.update(data)
    if kind == "heating" and not {"temperature", "target"} <= out.keys():
        return {}, "missing"
    if kind == "geometry" and "window_id" not in out:
        return {}, "window"
    return out, None if out else "missing"


def exposure(c, geometry, az, el):
    """World azimuth = facade normal relative to building north + building rotation."""
    facing, half_range = c.solar_window
    direction = (
        (geometry["azimuth"] + geometry.get("building_azimuth", 0)) % 360
        if "azimuth" in geometry
        else facing
    )
    front = el >= float(c._opt("sun_end_elevation")) and logic.azimuth_in_range(
        az, direction, half_range
    )
    cosine = math.cos(math.radians(az - direction))
    fraction = 0
    if front and cosine > 1e-6 and el > 0:
        shadow = geometry.get("overhang", 0) * math.tan(math.radians(min(el, 89.9))) / cosine
        fraction = max(0, 1 - shadow / geometry["height"]) if geometry.get("height") else 1
        fraction *= 1 - geometry.get("obstruction", 0) / 100
    area = geometry.get("area")
    if area is None and geometry.get("width") and geometry.get("height"):
        area = geometry["width"] * geometry["height"]
    return dict(
        direction=direction,
        front=bool(front and fraction > 0.01),
        sunlit=round(fraction, 3),
        lit_area=round(area * fraction, 3) if area is not None else None,
    )
