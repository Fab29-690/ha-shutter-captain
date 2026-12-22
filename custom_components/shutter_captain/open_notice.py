"""Reminder at night: which shutters are still open, why, and one action to close them."""

from __future__ import annotations

from datetime import datetime, timedelta
import logging

from homeassistant.util import dt as dt_util

from . import logic
from .const import DOMAIN

_LOGGER = logging.getLogger(__name__)

EVENT_ACTION = "mobile_app_notification_action"
# Wording: (German, English)
REASONS = {
    "door": ("Tür oder Fenster ist offen", "door or window is open"),
    "unknown": ("Kontakt meldet keinen Zustand", "contact reports no state"),
    "master": ("Automatik ist ausgeschaltet", "automation is switched off"),
    "paused": ("pausiert", "paused"),
    "manual": ("Handbetrieb", "manual mode"),
    "lock": ("gesperrt", "locked"),
    "frost": ("Frostsperre", "frost lock"),
    "never": ("schließt nicht automatisch", "does not close automatically"),
    "stayed": ("blieb nach dem Schließen der Tür offen", "stayed open after the door was closed"),
    "contact": ("Rollladen ist zu, aber Tür oder Fenster ist offen", "shutter is closed, but the door or window is open"),
    "": ("", ""),
}


def in_window(now: datetime, start, end) -> bool:
    """Local time inside start–end. The window may span midnight."""
    clock = now.time().replace(tzinfo=None)
    return start <= clock < end if start < end else clock >= start or clock < end


def closed_level(c) -> int:
    """Height that counts as closed tonight, for example the Christmas position."""
    return max(int(c.cfg["close_level"]), c._close_target()[0])


def suspended(c) -> bool:
    """Open on purpose or for safety. Neither reminded of nor closed by the notification."""
    return bool(
        c.device_type != "shutter"
        or c.emergency or c.alarm or c.fire_latched
        or c.delay_pending
        or c.day_waiting("down")
        or c.privacy_target() is not None
        or (c.cfg["summer_no_close"] and c.hub.is_summer())
    )


def finding(c, contacts: bool = False) -> str | None:
    """Why this shutter is open. None: nothing to report."""
    if c.cfg.get("open_notice_skip") or suspended(c) or c.position is None:
        return None
    window = c.window_state()
    if c.position <= closed_level(c) + c._tolerance():
        return "contact" if contacts and window == "open" else None
    if window == "tilted" and c.position <= int(c.cfg["window_tilt_level"]) + c._tolerance():
        return None
    if c.shown_reason == "vent_button" and c.position <= int(c.cfg["vent_level"]) + c._tolerance():
        return None
    if c.lockout_blocks(int(c.cfg["close_level"])):
        return "unknown" if window == "unknown" else "door"
    if not c.hub.active:
        return "master"
    if c._manual_active():
        return "paused" if c.paused else "manual"
    if c._locked():
        return "lock"
    if c._frost_lock_active():
        return "frost"
    if c.cfg["down_mode"] in ("off", "manual") or not c.auto_down:
        return "never"
    return "stayed" if c.shown_reason == "window_closed_stay" else ""


def closable(c) -> bool:
    """The action respects lockout, locks and frost like every other close command."""
    return finding(c) is not None and not (
        c.lockout_blocks(int(c.cfg["close_level"])) or c._locked() or c._frost_lock_active()
    )


class OpenNotice:
    """Checks once a minute. A shutter is reported once until it has been closed."""

    def __init__(self, hub, stored=None) -> None:
        self.hub = hub
        stored = stored if isinstance(stored, dict) else {}
        self.sent = {k: v for k, v in stored.items() if isinstance(k, str) and isinstance(v, str) and k in hub.shutters}
        self._since: dict[str, datetime] = {}

    @property
    def tag(self) -> str:
        return f"{DOMAIN}_open_{self.hub.entry.entry_id}"

    @property
    def action(self) -> str:
        return f"SHUTTER_CAPTAIN_CLOSE_{self.hub.entry.entry_id}"

    def _text(self, de: str, en: str) -> str:
        return de if str(self.hub.hass.config.language or "").startswith("de") else en

    def _due(self, now: datetime) -> bool:
        options = self.hub.options
        start, end = (logic.parse_time(options.get(f"open_notice_{k}")) for k in ("from", "to"))
        return bool(options.get("open_notice") and start and end and start != end and in_window(now, start, end))

    def findings(self) -> dict[str, str]:
        contacts = bool(self.hub.options.get("open_notice_contacts"))
        found = ((sid, finding(c, contacts)) for sid, c in self.hub.shutters.items())
        return {sid: why for sid, why in found if why is not None}

    def names(self) -> list[str]:
        """Reported shutters for the panel."""
        return [self.hub.shutters[sid].name for sid in self.sent if sid in self.hub.shutters]

    async def tick(self) -> None:
        now = dt_util.now()
        if not self._due(now):
            self._since.clear()
            if self.sent:
                await self._clear()
            return
        found = self.findings()
        # A cover that is briefly unavailable has not been closed.
        offline = {sid for sid, c in self.hub.shutters.items() if c.position is None}
        for sid in set(self._since) - set(found) - offline:
            del self._since[sid]
        wait = timedelta(minutes=int(self.hub.options.get("open_notice_delay", 10)))
        ripe = {sid for sid in found if now - self._since.setdefault(sid, now) >= wait}
        gone = set(self.sent) - set(found) - offline
        fresh = ripe - set(self.sent)
        if not fresh:
            if gone and not set(self.sent) - gone:
                await self._clear()
            elif gone:
                self.sent = {sid: why for sid, why in self.sent.items() if sid not in gone}
                self._changed()
            return
        # Commit first: a slow phone service must not lead to a second message.
        self.sent = {
            **{sid: why for sid, why in self.sent.items() if sid in offline},
            **{sid: found[sid] for sid in found if sid in ripe or sid in self.sent},
        }
        self._changed()
        await self._notify()

    def _changed(self) -> None:
        self.hub.async_save()
        self.hub.async_update()

    async def _clear(self) -> None:
        self.sent = {}
        self._changed()
        await self._send(None)

    async def _notify(self, failed: dict[str, str] | None = None) -> None:
        """failed: shutters that could not be closed with the button."""
        shutters = self.hub.shutters
        listed = failed or self.sent
        lines = []
        for sid, why in listed.items():
            text = self._text(*REASONS.get(why, REASONS[""]))
            lines.append(shutters[sid].name + (f": {text}" if text else ""))
        contacts = all(why == "contact" for why in listed.values())
        title = (
            self._text("Nicht alles geschlossen", "Not everything closed") if failed
            else self._text("Tür oder Fenster noch offen", "Door or window still open") if contacts
            else self._text("Rollladen noch offen", "Shutter still open") if len(lines) == 1
            else self._text(f"{len(lines)} Rollläden noch offen", f"{len(lines)} shutters still open")
        )
        await self._send(title, "\n".join(lines), any(closable(shutters[sid]) for sid in listed))

    async def _send(self, title: str | None, message: str = "", button: bool = False) -> None:
        """title None removes the message again. Without a chosen target it appears in Home Assistant."""
        services = self.hub.hass.services
        targets = [t for t in self.hub.options.get("open_notice_targets") or [] if t.startswith("notify.")]
        calls = []
        for target in targets:
            name = target.split(".", 1)[1]
            if services.has_service("notify", name):
                if title is None and not name.startswith("mobile_app_"):
                    continue
                data = {"message": message if title else "clear_notification", "data": {"tag": self.tag}}
                if title:
                    data["title"] = title
                if button:
                    data["data"]["actions"] = [{"action": self.action, "title": self._text("Jetzt schließen", "Close now")}]
                if not name.startswith("mobile_app_"):
                    data.pop("data")
                calls.append(("notify", name, data))
            elif title:
                calls.append(("notify", "send_message", {"entity_id": target, "message": message, "title": title}))
        if not targets:
            calls.append(
                ("persistent_notification", "create", {"notification_id": self.tag, "title": title, "message": message})
                if title else ("persistent_notification", "dismiss", {"notification_id": self.tag})
            )
        for domain, service, data in calls:
            try:
                await services.async_call(domain, service, data, blocking=False)
            except Exception:
                _LOGGER.exception("Notification %s.%s failed", domain, service)

    async def on_action(self, event) -> None:
        """Button in the phone notification."""
        if event.data.get("action") == self.action and self.sent:
            if left := await self.close():
                await self._notify(left)

    async def close(self) -> dict[str, str]:
        """Close every reported shutter that may close now. Returns those that stay open, with the reason."""
        left = {}
        for sid in list(self.sent):
            c = self.hub.shutters.get(sid)
            why = finding(c, bool(self.hub.options.get("open_notice_contacts"))) if c else None
            if why is None:
                continue
            if closable(c):
                await c.async_command("close")
            else:
                left[sid] = why
        self.sent = {sid: left.get(sid, why) for sid, why in self.sent.items() if sid in self.hub.shutters}
        self._changed()
        return left
