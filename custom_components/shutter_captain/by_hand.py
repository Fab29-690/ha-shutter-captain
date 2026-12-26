"""Moves by hand: who caused them, and heights a drive only reports by mistake after an outage."""

from __future__ import annotations

from datetime import timedelta

from homeassistant.const import STATE_UNAVAILABLE, STATE_UNKNOWN
from homeassistant.core import callback
from homeassistant.helpers.event import async_call_later
from homeassistant.util import dt as dt_util

from . import operations

GONE = (STATE_UNAVAILABLE, STATE_UNKNOWN)
MOVING = ("opening", "closing")
# After an outage or a restart a drive may report a wrong height for a moment. An unexpected height
# counts as a move by hand only if it is still there after this time.
SETTLE_SECONDS = 90
SETTLE_MOVING = 15
# A command from Home Assistant explains the height until the travel time is over, plus this reserve.
ORIGIN_RESERVE = 30

# Why a shutter is in manual mode. Everything outside MOVES was asked for in Shutter Captain itself.
MOVES = ("user", "automation", "script", "group", "device", "outage", "travel")
KINDS = (*MOVES, "pause", "vent", "privacy", "my", "scene", "dashboard")


def gone(state):
    return state is None or state.state in GONE


def load(data):
    """Stored cause of manual mode, or None if it is damaged."""
    if not isinstance(data, dict) or data.get("kind") not in KINDS:
        return None
    try:
        since = dt_util.parse_datetime(data["since"])
    except (KeyError, TypeError, ValueError):
        return None
    if since is None:
        return None
    name = data.get("name")
    return {
        "kind": data["kind"],
        "since": data["since"],
        "from": data.get("from") if type(data.get("from")) is int else None,
        "to": data.get("to") if type(data.get("to")) is int else None,
        "name": name if isinstance(name, str) and name else None,
    }


def origin(hass, context):
    """Who sent a command: a named automation or script, a user, or something else in Home Assistant."""
    for domain in ("automation", "script"):
        for state in hass.states.async_all(domain):
            if state.context.id == context.id:
                return domain, state.name
    return ("user" if context.user_id else "automation"), None


class HandMixin:
    def _init_hand(self):
        self._manual_info = None
        self._origin = None
        self._settle_unsub = None
        self._settle_base = None
        self._settle_moved = False
        self._solar_held = None

    # ------------------------------------------------------------ the cause

    @property
    def manual_info(self):
        """Why this shutter is in manual mode, as long as it is."""
        return self._manual_info if self._manual_active() else None

    def _note_manual(self, kind, old, new, name=None):
        """Call before manual mode starts. Further moves by hand keep the first cause."""
        if kind in MOVES:
            if self._manual_active() and not self.paused and self._manual_info:
                return
            operations.record(self.hub, self, "manual", new, "manual_" + kind)
        self._manual_info = {
            "kind": kind, "since": dt_util.now().isoformat(), "from": old, "to": new, "name": name,
        }

    @callback
    def note_origin(self, kind, name=None):
        """Somebody else in Home Assistant commands this cover."""
        until = dt_util.utcnow() + timedelta(seconds=int(self._opt("wait_time")) + ORIGIN_RESERVE)
        self._origin = (kind, name, until)

    def _fresh_origin(self):
        return self._origin[:2] if self._origin and dt_util.utcnow() < self._origin[2] else None

    def _read_origin(self, state):
        """The context of a state names the user or automation, even if the command used an area."""
        context = getattr(state, "context", None)
        if self._fresh_origin() is None and isinstance(getattr(context, "user_id", None), str):
            self.note_origin("user")
        elif self._fresh_origin() is None and isinstance(getattr(context, "parent_id", None), str):
            self.note_origin("automation")

    def _hand_cause(self, pos, stood, kind):
        if origin := self._fresh_origin():
            return origin
        if kind:
            return kind, None
        # Our own command took longer than the configured travel time and stopped on the way.
        if (
            self.last_move and self._expected is not None and stood is not None
            and dt_util.utcnow() - self.last_move < timedelta(seconds=3 * int(self._opt("wait_time")))
            and min(stood, self._expected) <= pos <= max(stood, self._expected)
        ):
            return "travel", None
        return "device", None

    # ------------------------------------------------ after an outage or restart

    @property
    def settling(self):
        return self._settle_unsub is not None

    def _start_settle(self, base=None, seconds=SETTLE_SECONDS):
        self._stop_settle()
        self._settle_base = base
        self._settle_moved = False
        self._settle_unsub = async_call_later(self.hass, seconds, self._end_settle)

    def _stop_settle(self):
        if self._settle_unsub:
            self._settle_unsub()
        self._settle_unsub = None

    def _watch_outage(self, old, new):
        """True while the reported height is not trusted yet."""
        if gone(new):
            return False
        if gone(old) and not self.cfg.get("no_position"):
            self._start_settle()
        if self.settling and new.state in MOVING:
            self._settle_moved = True
        return self.settling

    def _as_known(self, pos):
        """Where our last command went, or where it stood before."""
        tol = self._tolerance()
        return any(h is not None and abs(pos - h) <= tol for h in (self._expected, self._stood))

    @callback
    def _end_settle(self, _now=None):
        """What the drive still reports now is where it really stands."""
        self._stop_settle()
        base, moved = self._settle_base, self._settle_moved
        state = self.hass.states.get(self.cover_entity)
        if self._delay_stopped or gone(state):
            return
        if state.state in MOVING:
            self._start_settle(base, SETTLE_MOVING)
            self._settle_moved = True
            return
        pos = self.position
        if pos is None:
            return
        held, self._solar_held = self._solar_held, None
        if held and self._as_known(pos):
            # The other height was only a slip: the shading goes on as before the restart.
            self._solar_session, self.desired_state, self.desired_level, self.desired_tilt = held
            self.manual = self.paused = False
            self._stood = pos
            self._changed()
            return
        if base is not None and not moved and abs(pos - base) <= self._tolerance():
            # Moved while Home Assistant was down: take it as it is, as always.
            self._stood = pos
            self._changed()
            return
        self._height_reported(None, None, cause="device" if moved else "outage")
