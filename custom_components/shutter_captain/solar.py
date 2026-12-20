"""Independent solar rules. Pure policy, shared by live decisions and previews."""

from __future__ import annotations

from datetime import datetime
import re

from . import close_delay, logic
from .const import AREAS

KINDS = ("heat", "glare")
COMMON = dict(
    enabled=False,
    direction="window",
    facing=180,
    width=100,
    start=130,
    end=230,
    low=5,
    high=90,
    lux="",
    brightness=20000,
    lux_band=2000,
    radiation="",
    irradiance=250,
    clouds="",
    cloud_limit=60,
    weather="",
    conditions="sunny,partlycloudy",
    forecast=False,
    forecast_temp=False,
    forecast_min=28,
    forecast_radiation="",
    forecast_flux=250,
    on_delay=0,
    off_delay=5,
    interval=5,
    max_age=120,
    release="previous",
    custom=100,
)
DEFAULTS = {
    "heat": dict(COMMON, target=20, outdoor="", outside=30, indoor="", inside=24, temp_band=1),
    "glare": dict(COMMON, target=60, presence=""),
}
LIMITS = {
    "facing": (0, 360),
    "width": (1, 360),
    "start": (0, 360),
    "end": (0, 360),
    "low": (-90, 90),
    "high": (-90, 90),
    "brightness": (0, 500000),
    "lux_band": (0, 500000),
    "cloud_limit": (0, 100),
    "irradiance": (0, 3000),
    "forecast_flux": (0, 3000),
    "outside": (-80, 80),
    "inside": (-50, 80),
    "forecast_min": (-80, 80),
    "temp_band": (0, 30),
    "on_delay": (0, 1440),
    "off_delay": (0, 1440),
    "interval": (0, 1440),
    "max_age": (1, 10080),
    "custom": (0, 100),
    "target": (0, 100),
}
DOMAINS = {
    "outdoor": ["sensor", "weather", "input_number"],
    "indoor": ["sensor", "input_number", "climate"],
    "lux": ["sensor", "input_number"],
    "clouds": ["sensor", "weather"],
    "radiation": ["sensor"],
    "weather": ["weather"],
    "forecast_radiation": ["sensor"],
    "presence": ["person", "device_tracker", "binary_sensor", "input_boolean", "switch", "zone"],
}
SCHEMA = {"defaults": DEFAULTS, "limits": LIMITS, "domains": DOMAINS}


def sector(rule):
    """Clockwise arc as centre + half width, including 0..360 (the complete circle)."""
    if rule["direction"] == "bounds":
        start, end = rule["start"], rule["end"]
        half = 180 if end - start == 360 else (end - start) % 360 / 2
        return (start + half) % 360, half
    return rule["facing"] % 360, 180 if rule["direction"] == "all" else rule["width"] / 2


def in_window(rule, azimuth):
    return None if azimuth is None else logic.azimuth_in_range(azimuth, *sector(rule))


def _valid_field(key, value):
    if key in LIMITS:
        lo, hi = LIMITS[key]
        return (
            type(value) in (float, int)
            and lo <= value <= hi
            and (key not in ("target", "custom") or type(value) is int)
        )
    if key in DOMAINS:
        return isinstance(value, str) and (
            not value
            or (
                value.partition(".")[0] in DOMAINS[key]
                and bool(re.fullmatch(r"\w+\.[a-z0-9_]{1,200}", value))
            )
        )
    if key == "direction":
        return value in ("window", "bounds", "all")
    if key == "release":
        return value in ("previous", "open", "custom", "hold", "auto")
    if key == "conditions":
        return (
            isinstance(value, str)
            and len(value) <= 300
            and bool(re.fullmatch(r"[a-z_-]+(, *[a-z_-]+)*", value))
        )
    return type(value) is bool


def valid(layer):
    if layer is None:
        return True
    if not isinstance(layer, dict) or layer.keys() - {"version", "mode", *KINDS}:
        return False
    if layer.get("version", 2) != 2 or layer.get("mode", "inherit") not in ("legacy", "v2", "inherit"):
        return False
    for kind in KINDS:
        rule = layer.get(kind, {})
        if not isinstance(rule, dict) or rule.keys() - DEFAULTS[kind].keys():
            return False
        if not all(_valid_field(k, v) for k, v in rule.items()) or rule.get("low", -90) > rule.get(
            "high", 90
        ):
            return False
    return True


def upgrade(data):
    """Tag sparse settings once. The existing sun fields remain the legacy policy."""
    if data.get("device_type", "shutter") != "shutter":
        return data
    layer = data.get("solar_shutter")
    if not valid(layer) or (layer and "version" in layer):
        return data
    return {**data, "solar_shutter": {"version": 2, **(layer or {})}}


def resolve(options, cfg, area):
    if cfg.get("device_type", "shutter") != "shutter":
        return None
    rules = {k: dict(v) for k, v in DEFAULTS.items()}
    mode = "legacy"
    for layer in (options.get("solar_global"), options.get(f"solar_{area}"), cfg.get("solar_shutter")):
        if layer is None:
            continue
        if not valid(layer):
            return {}
        if layer.get("mode", "inherit") != "inherit":
            mode = layer["mode"]
        for k in KINDS:
            rules[k].update(layer.get(k, {}))
    if mode == "legacy":
        return None
    return rules if all(r["low"] <= r["high"] for r in rules.values()) else {}


def valid_config(options, cfg):
    """Check cross-field constraints after inheriting individual values."""
    return resolve(options, cfg, logic.control_area(cfg, AREAS)) != {}


def sources(rules):
    return {
        r[k]
        for r in rules.values()
        if r["enabled"]
        for k in DOMAINS
        if r.get(k) and (k != "forecast_radiation" or r["forecast"])
    }


def number(raw, lo, hi):
    if isinstance(raw, bool):
        return None
    try:
        v = float(raw)
    except (ValueError, TypeError, OverflowError):
        return None
    return v if lo <= v <= hi else None


def fresh(state, now, age):
    stamp = getattr(state, "last_reported", None) or getattr(state, "last_updated", None)
    return bool(
        state
        and state.state not in ("unknown", "unavailable", "", None)
        and isinstance(stamp, datetime)
        and 0 <= now - stamp.timestamp() <= age * 60
    )


def temperature(v, unit):
    if (v := number(v, -150, 200)) is None or unit not in (None, "°C", "°F", "C", "F"):
        return None
    return number((v - 32) * 5 / 9 if unit in ("°F", "F") else v, -90, 80)


def reading(key, state):
    attrs = state.attributes
    raw = state.state
    unit = attrs.get("unit_of_measurement")
    if key == "weather":
        return raw
    if key == "presence":
        return close_delay.present(state.entity_id, raw)
    if key in ("indoor", "outdoor"):
        if state.entity_id.startswith(("weather.", "climate.")):
            return temperature(
                attrs.get("current_temperature" if key == "indoor" else "temperature"),
                attrs.get("temperature_unit"),
            )
        return temperature(raw, unit)
    if key == "clouds":
        if state.entity_id.startswith("weather."):
            return number(attrs.get("cloud_coverage"), 0, 100)
        return number(raw, 0, 100) if unit in (None, "%") else None
    if key == "lux":
        return number(raw, 0, 500000) if unit in (None, "lx", "lux") else None
    return number(raw, 0, 3000) if unit in (None, "W/m²", "W/m2") else None


def evaluate(kind, rule, sun, values, memory, now, *, preview=False):
    """Advance one independent Schmitt trigger and its continuous on/off delay."""
    az, el = sun
    centre, half = sector(rule)
    result = dict(
        orientation=centre,
        half_range=half,
        active=False,
        target=rule["target"],
        status="disabled",
        checks={},
        values=values,
    )
    if not rule["enabled"]:
        memory.clear()
        return result
    checks = result["checks"]
    checks["azimuth"] = in_window(rule, az)
    checks["elevation"] = None if el is None else rule["low"] <= el <= rule["high"]
    flags = memory.setdefault("flags", {})
    for field, threshold, band in (
        ("outdoor", "outside", "temp_band"),
        ("indoor", "inside", "temp_band"),
        ("lux", "brightness", "lux_band"),
        ("radiation", "irradiance", None),
        ("forecast_temp", "forecast_min", None),
        ("forecast_radiation", "forecast_flux", None),
    ):
        if not rule.get(field) or (field.startswith("forecast") and not rule["forecast"]):
            continue
        v = values.get(field)
        if v is None:
            checks[field] = None
        else:
            margin = rule[band] if band and flags.get(field) else 0
            limit = rule[threshold] - margin
            # A wide lux band must still permit release in total darkness.
            flags[field] = checks[field] = v >= limit and not (field == "lux" and v == 0 < rule[threshold])
    if kind == "heat" and not rule["outdoor"] and not rule["indoor"]:
        checks["temperature"] = None
    if rule["clouds"]:
        cover = values.get("clouds")
        checks["clouds"] = None if cover is None else cover <= rule["cloud_limit"]
    if rule["weather"]:
        condition = values.get("weather")
        checks["weather"] = (
            None if condition is None else condition in rule["conditions"].replace(" ", "").split(",")
        )
    if rule.get("presence"):
        checks["presence"] = values.get("presence")
    if "condition" in values:
        checks["condition"] = values["condition"]

    active = memory.get("active", False)
    failed = next((k for k, ok in checks.items() if ok is False), None)
    missing = next((k for k, ok in checks.items() if ok is None), None)
    wanted = not failed and not missing
    status = failed or ("unavailable" if missing else "active")
    if not failed and missing:
        # Never start or release solely because a required input disappeared.
        memory.pop("since", None)
    elif wanted == active:
        memory.pop("since", None)
    else:
        delay = "on_delay" if wanted else "off_delay"
        due = memory.setdefault("since", now) + rule[delay] * 60
        if preview or now >= due:
            memory.pop("since", None)
            active = wanted
        else:
            status = delay
            result["due"] = due
    memory["active"] = active
    result.update(active=active, status=status, missing=missing, failed=failed)
    return result


def decide(rules, results, session, regular):
    """One position and one owner. Heat breaks ties and simultaneous releases."""
    requests = {k: r["target"] for k, r in results.items() if r["active"]}
    if requests:
        owner = min(requests, key=requests.get)
        return owner, requests[owner], requests
    if not session:
        return None, None, requests
    r = rules[session["owner"]]
    return (
        "return",
        {"open": 100, "custom": r["custom"], "hold": None, "previous": session["previous"], "auto": regular}[
            r["release"]
        ],
        requests,
    )
