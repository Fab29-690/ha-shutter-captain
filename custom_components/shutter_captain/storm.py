"""Official weather warnings: protect awnings, roof windows and shutters before the weather arrives.

Off until the user switches it on. The house's own sensors keep working independently of this.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
import logging

from homeassistant.core import callback
from homeassistant.helpers.event import async_track_state_change_event
from homeassistant.util import dt as dt_util

_LOGGER = logging.getLogger(__name__)

KINDS = ("wind", "thunderstorm", "hail", "rain")
WORDS = {
    "wind": ("böen", "sturm", "orkan", "tornado", "wind", "storm", "gust", "vent", "tempest", "tempête"),
    "thunderstorm": ("gewitter", "thunder", "lightning", "orage", "temporal"),
    "hail": ("hagel", "hail", "grêle", "grandin"),
    "rain": ("starkregen", "dauerregen", "regen", "rain", "pluie", "pioggia"),
}
# MeteoAlarm "awareness_type", see https://meteoalarm.org
AWARENESS = {"1": "wind", "3": "thunderstorm", "10": "rain", "13": "rain"}
COLOURS = {"none": 0, "green": 0, "yellow": 2, "orange": 3, "red": 4}
SEVERITY = {"minor": 1, "moderate": 2, "severe": 3, "extreme": 4}
ON = ("on", "true", "open")
GONE = ("unavailable", "unknown")
# A source that no longer answers keeps a warning without an end for this long.
KEEP_SECONDS = 2 * 3600


@dataclass(frozen=True)
class Warning:
    """One warning that matters for shutters, awnings or roof windows."""

    kinds: tuple[str, ...]
    level: int
    start: float | None = None
    end: float | None = None
    text: str = ""

    def active(self, now: float, lead: float, level: int) -> bool:
        return self.relevant(now, level) and (self.start is None or self.start - lead <= now)

    def relevant(self, now: float, level: int) -> bool:
        return self.level >= level and (self.end is None or now < self.end)

    def as_list(self) -> list:
        return [list(self.kinds), self.level, self.start, self.end, self.text]


def _load(row) -> Warning | None:
    try:
        kinds, level, start, end, text = row
        if type(level) is not int or not all(v is None or type(v) in (int, float) for v in (start, end)):
            return None
        kinds = tuple(k for k in KINDS if k in kinds)
        return Warning(kinds, level, start, end, str(text)) if kinds else None
    except (TypeError, ValueError):
        return None


def classify(*texts) -> tuple[str, ...]:
    """Kinds of weather in the text of a warning. Heat, frost, fog and snow are of no interest here."""
    text = " ".join(t for t in texts if isinstance(t, str)).lower()
    return tuple(k for k in KINDS if any(word in text for word in WORDS[k]))


def _time(value, tz) -> float | None:
    if isinstance(value, str) and value:
        try:
            value = datetime.fromisoformat(value)
        except ValueError:
            return None
    if not isinstance(value, datetime):
        return None
    return (value if value.tzinfo else value.replace(tzinfo=tz)).timestamp()


def _number(value) -> int | None:
    try:
        return int(str(value).split(";")[0])
    except ValueError:
        return None


def readable(state) -> bool:
    """Does this entity say enough about a warning? False: chosen, but of no use."""
    if state is None or state.state in GONE:
        return True
    a = state.attributes
    if "warning_count" in a or state.state in COLOURS or any(k in a for k in ("awareness_level", "headline", "severity")):
        return True
    # NINA reports floods, bomb disposal and more with one and the same switch and gives no text.
    return state.domain != "sensor" and "id" not in a


def read(state, tz=None) -> list[Warning] | None:
    """Warnings of one entity, None while it gives no answer."""
    if state is None or state.state in GONE:
        return None
    a = state.attributes
    if "warning_count" in a:
        # Deutscher Wetterdienst: several numbered warnings, levels 1 to 4.
        rows = []
        for n in range(1, min(_number(a["warning_count"]) or 0, 50) + 1):
            p = f"warning_{n}_"
            name, headline = a.get(p + "name"), a.get(p + "headline")
            kinds = classify(name, headline)
            if "hail" not in kinds and "hail" in classify(a.get(p + "description")):
                kinds = (*kinds, "hail")
            rows.append(Warning(
                kinds, _number(a.get(p + "level")) or 0, _time(a.get(p + "start"), tz), _time(a.get(p + "end"), tz),
                str(headline or name or ""),
            ))
        return [w for w in rows if w.kinds]
    if state.state in COLOURS and "awareness_level" not in a:
        # GeoSphere Austria: the most important warning as a colour.
        kinds = classify(str(a.get("type") or ""))
        level = COLOURS[state.state]
        return [Warning(kinds, level, _time(a.get("start"), tz), _time(a.get("end"), tz), str(a["type"]))] if kinds and level else []
    if str(state.state).lower() not in ON or not readable(state):
        return []
    if any(k in a for k in ("awareness_level", "headline", "severity")):
        # MeteoAlarm and others with the fields of the Common Alerting Protocol.
        event, headline = a.get("event"), a.get("headline")
        kinds = set(classify(event, headline, a.get("description")))
        if kind := AWARENESS.get(str(a.get("awareness_type") or "").split(";")[0].strip()):
            kinds.add(kind)
        level = _number(a.get("awareness_level")) or SEVERITY.get(str(a.get("severity")).lower(), 2)
        if not kinds:
            return []
        return [Warning(
            tuple(k for k in KINDS if k in kinds), level,
            _time(a.get("onset") or a.get("effective") or a.get("start"), tz), _time(a.get("expires"), tz),
            str(headline or event or ""),
        )]
    # A helper or a hail sensor of the user: on means take cover from everything.
    return [Warning(KINDS, 4, text=str(state.name))]


class StormWatch:
    """Reads the chosen entities and tells the covers when a warning begins and ends."""

    def __init__(self, hub, stored=None) -> None:
        self.hub = hub
        stored = stored if isinstance(stored, dict) else {}
        self.active: list[Warning] = []
        self.coming: list[Warning] = []
        self.since: float | None = stored.get("since") if type(stored.get("since")) is float else None
        self.kinds: set[str] = {k for k in KINDS if k in (stored.get("kinds") or ())}
        self.level: int = stored.get("level") if type(stored.get("level")) is int else 0
        self.hail_since: float | None = stored.get("hail") if type(stored.get("hail")) is float else None
        self._cache: dict[str, tuple[float, list[Warning]]] = {}
        cache = stored.get("sources")
        for eid, row in (cache.items() if isinstance(cache, dict) else ()):
            if isinstance(row, list) and len(row) == 2 and type(row[0]) is float and isinstance(row[1], list):
                self._cache[eid] = (row[0], [w for w in map(_load, row[1]) if w])

    def store(self) -> dict:
        return {
            "since": self.since, "kinds": sorted(self.kinds), "level": self.level, "hail": self.hail_since,
            "sources": {eid: [at, [w.as_list() for w in rows]] for eid, (at, rows) in self._cache.items()},
        }

    @property
    def sources(self) -> list[str]:
        options = self.hub.options
        return list(options.get("warning_entities") or ()) if options.get("warning_enabled") else []

    def start(self) -> None:
        if self.sources:
            self.hub._unsubs.append(
                async_track_state_change_event(self.hub.hass, self.sources, self._on_change)
            )

    @callback
    def _on_change(self, _event) -> None:
        self.update()

    def protects(self, c) -> bool:
        """This awning or roof window follows the warnings."""
        key = {"awning": "warning_awnings", "roof_window": "warning_roofs"}.get(c.device_type)
        return bool(key and self.sources and self.hub.options.get(key, True))

    def guards(self, c) -> float | None:
        """Start of the current warning, as far as this awning or roof window follows it."""
        return self.since if self.protects(c) else None

    def _read(self, now: datetime) -> tuple[list[Warning], list[Warning]]:
        stamp = now.timestamp()
        lead = float(self.hub.options.get("warning_lead", 30)) * 60
        level = int(self.hub.options.get("warning_level", 2))
        self._cache = {eid: row for eid, row in self._cache.items() if eid in self.sources}
        found = []
        for eid in self.sources:
            rows = read(self.hub.hass.states.get(eid), now.tzinfo)
            if rows is not None:
                self._cache[eid] = (stamp, rows)
                found += rows
            elif eid in self._cache:
                # The source is silent: what it said last holds until the end of the warning.
                at, rows = self._cache[eid]
                found += [w for w in rows if w.end is not None or stamp - at < KEEP_SECONDS]
        # The same warning from two sensors counts once.
        found = sorted(dict.fromkeys(found), key=lambda w: (-w.level, w.start or 0))
        relevant = [w for w in found if w.relevant(stamp, level)]
        active = [w for w in relevant if w.active(stamp, lead, level)]
        return active, [w for w in relevant if w not in active]

    @callback
    def update(self) -> None:
        """On every change of a source and once a minute."""
        hub = self.hub
        now = dt_util.now()
        before = (self.active, self.coming, self.since)
        self.active, self.coming = self._read(now) if self.sources else ([], [])
        kinds = {k for w in self.active for k in w.kinds}
        level = max((w.level for w in self.active), default=0)
        if not self.active:
            if self.since is not None:
                _LOGGER.info("Weather warning over")
            self.since = None
        elif self.since is None or level > self.level or kinds - self.kinds:
            # New, stronger or of another kind: take cover again, even if somebody opened meanwhile.
            self.since = now.timestamp()
            _LOGGER.info("Weather warning: %s", self.active[0].text)
        self.kinds, self.level = kinds, level

        hail = "hail" in kinds and any(c.hail_action != "off" for c in hub.shutters.values())
        if hail != hub.alarms_active.get("hail", False):
            hub.alarms_active["hail"] = hail
            self.hail_since = now.timestamp() if hail else None
            for ctrl in hub.shutters.values():
                hub.hass.async_create_task(ctrl.async_alarm_changed("hail", hail))
        for ctrl in hub.shutters.values():
            if ctrl.device_type in ("awning", "roof_window"):
                hub.hass.async_create_task(ctrl.async_warning())
        if before != (self.active, self.coming, self.since):
            hub.async_save()
            hub.async_update()

    def info(self) -> dict | None:
        """For panel, status sensor and diagnostics."""
        if not self.hub.options.get("warning_enabled"):
            return None

        def rows(warnings):
            return [
                {"text": w.text, "level": w.level, "kinds": list(w.kinds), "start": _iso(w.start), "end": _iso(w.end)}
                for w in warnings[:5]
            ]

        states = {eid: self.hub.hass.states.get(eid) for eid in self.sources}
        return {
            "active": rows(self.active),
            "coming": rows(self.coming),
            "silent": [eid for eid, s in states.items() if s is None or s.state in GONE],
            "unreadable": [eid for eid, s in states.items() if not readable(s)],
        }


def _iso(stamp: float | None) -> str | None:
    return datetime.fromtimestamp(stamp, dt_util.now().tzinfo).isoformat() if stamp is not None else None
