"""Optional short-term outlook shared locally with Heating Captain."""

from datetime import datetime
import math

from . import logic


def hours(rows, unit, now):
    result = {}
    if unit not in ("°C", "°F"):
        return []
    for row in rows:
        try:
            stamp = datetime.fromisoformat(row["datetime"])
            if stamp.tzinfo is None:
                continue
            at = stamp.timestamp()
            temp = float(row["temperature"])
            if unit == "°F":
                temp = (temp - 32) / 1.8
            if now < at <= now + 4 * 3600 and math.isfinite(temp) and -80 <= temp <= 65:
                result[at] = (at, round(temp, 1), row.get("condition") == "sunny")
        except (KeyError, ValueError, TypeError, OverflowError):
            continue
    return sorted(result.values())


def window(c, now):
    stamp = now.timestamp()
    hub = c.hub
    if not 0 <= stamp - getattr(hub, "_hourly_at", 0) <= 3600:
        return {}
    values, sun = [], []
    for at, temp, sunny in getattr(hub, "_hourly", []):
        if not 0 < at - stamp <= 3 * 3600:
            continue
        values.append(temp)
        if sunny and at - stamp <= 7200:
            az, height = hub.sun_position(datetime.fromtimestamp(at, now.tzinfo))
            if height >= float(c._opt("sun_end_elevation")) and logic.azimuth_in_range(
                az, c.cfg["azimuth"], c.cfg["azimuth_range"]
            ):
                sun.append(math.ceil((at - stamp) / 60))
    if not values:
        return {}
    return {"high": max(values), "low": min(values), "sun_in": min(sun, default=None)}


def adjust(data, forecast, wanted, reason, heat, front, extra):
    """Anticipate heat or cold without weakening heat protection or a cooling request."""
    if not data or not forecast or heat or not front or not extra or reason or data["cool"]:
        return wanted, reason
    delta = data["temp"] - data["target"]
    if forecast["high"] >= 28 and delta >= 0:
        return True, "shade"
    if forecast["low"] <= 5 and delta < 0:
        return False, "gain"
    return wanted, reason
