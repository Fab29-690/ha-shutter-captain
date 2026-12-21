"""Captain Connect 3.1 on the Home Assistant event loop: read partners, compare, hint, pause.

This file is identical in all plugins. Change it in all of them or in none.
It never calls a Home Assistant service and never moves or switches a device.
"""

from __future__ import annotations

from datetime import timedelta
from inspect import getattr_static
import logging
from time import monotonic

from homeassistant.core import callback
from homeassistant.helpers import issue_registry as ir
from homeassistant.helpers.event import async_track_time_interval

from . import captain_contract as contract

_LOGGER = logging.getLogger(__name__)
CACHE = 5
MAX_ACCEPTED = 500
NAMES = {"shutter_captain": "Shutter Captain", "heating_captain": "Heating Captain",
         "light_captain": "Light Captain", "fab3d": "3D Captain", contract.HOME_ASSISTANT: "Home Assistant"}


def supported(adapter):
    """True when a partner offers the 3.1 format."""
    return adapter is not None and getattr_static(adapter, "get_snapshot_v31", None) is not None


def adapter_of(entry):
    """The partner's 3.1 adapter, or None for an older or unloaded plugin."""
    if getattr(entry.state, "value", entry.state) != "loaded":
        return None
    adapter = getattr(getattr(entry, "runtime_data", None), "captain_connect", None)
    return adapter if supported(adapter) else None


def read_partner(entry, area_id=None):
    """Read one partner. Returns (values, issues, accepted) or raises ValueError."""
    adapter = adapter_of(entry)
    if adapter is None:
        raise ValueError("no_adapter")
    return contract.read(adapter.get_snapshot_v31(area_id), entry.domain, entry.entry_id)


class Exchange:
    """One per plugin. registries: entity, device, area and floor registry.

    snapshot() returns this plugin's own 3.1 snapshot, or None while Captain Connect is off.
    """

    def __init__(self, hass, plugin, entry_id, snapshot, registries, url, *, accepted=(), changed=None):
        self.hass = hass
        self.plugin = plugin
        self.entry_id = entry_id
        self.snapshot = snapshot
        self.entities, self.devices, self.areas, self.floors = registries
        self.url = url
        self.changed = changed
        self.accepted = [s for s in accepted if isinstance(s, str) and len(s) == 16][-MAX_ACCEPTED:]
        self.tracker = contract.Tracker()
        self.deviations = []
        self.partners = {}
        self.reported = set()
        self.updated = None
        self.unsub = None
        self.closed = False

    # --- Lifecycle

    def start(self):
        if self.unsub is None:
            self.unsub = async_track_time_interval(self.hass, self._tick, timedelta(minutes=1))
        self.refresh()

    def close(self):
        self.closed = True
        if self.unsub:
            self.unsub()
            self.unsub = None
        for issue in self.reported:
            ir.async_delete_issue(self.hass, self.plugin, issue)
        self.reported = set()
        self.deviations = []

    @callback
    def _tick(self, _now=None):
        self.refresh()

    # --- Reading and comparing

    def _entries(self):
        return [e for e in self.hass.config_entries.async_entries() if e.domain in contract.PLUGINS]

    def _registry_areas(self, values):
        result = {}
        for item in values:
            source = item["source"]
            entry = self.entities.async_get(source["entity_id"]) if source["entity_id"] else None
            if item["field"] != "device.area" or not entry or entry.id != source["entity_registry_id"]:
                continue
            device = self.devices.async_get(entry.device_id) if entry.device_id else None
            if area := entry.area_id or (device.area_id if device else None):
                result[entry.id] = area
        return result

    def _registry_floors(self, values):
        result = {}
        for area_id in {item["area_id"] for item in values}:
            if area := self.areas.async_get_area(area_id):
                known = area.floor_id and self.floors.async_get_floor(area.floor_id)
                result[area_id] = area.floor_id if known else None
        return result

    @callback
    def refresh(self):
        """Read every released value once and update the hints. Never raises: control paths call it."""
        if self.closed:
            return
        self.updated = monotonic()
        try:
            self._refresh()
        except Exception:
            _LOGGER.exception("Captain Connect comparison failed")

    def _refresh(self):
        own = self.snapshot()
        if own is None:
            self._report([])
            self.tracker = contract.Tracker()
            self.deviations, self.partners = [], {}
            return
        values, _, _ = contract.read(own, self.plugin, self.entry_id)
        confirmed = {signature: self.plugin for signature in self.accepted}
        partners, leader = {}, self.plugin
        for entry in self._entries():
            if entry.domain == self.plugin or adapter_of(entry) is None:
                continue
            if contract.PLUGINS.index(entry.domain) < contract.PLUGINS.index(leader):
                leader = entry.domain
            try:
                more, issues, accepted = read_partner(entry)
            except Exception:  # A broken partner must never stop this plugin.
                _LOGGER.debug("Captain Connect partner %s is unreadable", entry.domain, exc_info=True)
                partners[entry.domain] = dict(status="error", issues=[["invalid", None]])
                continue
            values.extend(more)
            for signature in accepted:
                confirmed.setdefault(signature, entry.domain)
            partners[entry.domain] = dict(
                status="connected" if more else "permission_required", issues=[list(i) for i in issues[:50]])
        found = contract.compare(values, self._registry_areas(values), self._registry_floors(values))
        deviations = [
            dict(item, accepted_by=confirmed.get(item["signature"]))
            for item in self.tracker.update(found, monotonic(), confirmed)
        ]
        self._report(deviations if leader == self.plugin else [])
        if (deviations, partners) != (self.deviations, self.partners):
            self.deviations, self.partners = deviations, partners
            if self.changed:
                self.changed()

    # --- Pause: only joint automation, only the affected device

    def paused(self, *entity_ids):
        """Rules that currently forbid joint automation for these entities."""
        if self.closed:
            return []
        if self.updated is None or monotonic() - self.updated > CACHE:
            self.refresh()
        ids = {e for e in entity_ids if e}
        return sorted({d["rule"] for d in self.deviations
                       if d["pause"] and not d["accepted"] and d["entity_id"] in ids})

    # --- "Intended": the same confirmation counts in every plugin

    def accept(self, signature, accepted=True):
        """Store or withdraw a confirmation. The caller saves self.accepted."""
        known = {d["signature"] for d in self.deviations}
        if type(accepted) is not bool or signature not in known:
            raise ValueError("Unknown deviation")
        self.accepted = [s for s in self.accepted if s != signature]
        if accepted:
            self.accepted = [*self.accepted, signature][-MAX_ACCEPTED:]
        self.refresh()

    # --- Home Assistant Repairs, written by one plugin only

    def _name(self, rule, value):
        if value is None:
            return "–"
        if rule == "device.area":
            area = self.areas.async_get_area(value)
            return area.name if area else value
        if rule == "room.floor":
            floor = self.floors.async_get_floor(value)
            return floor.name if floor else value
        if rule == "cover.thermostat":
            return self._entity(value)
        return f"{value:g}°"

    def _entity(self, entity_id):
        state = self.hass.states.get(entity_id)
        return (state.attributes.get("friendly_name") if state else None) or entity_id

    def _report(self, deviations):
        current = set()
        for item in deviations:
            if item["accepted"] or not item["repair"]:
                continue
            issue = "connect_" + item["signature"]
            current.add(issue)
            if issue in self.reported:
                continue
            rule = item["rule"]
            subject = self._entity(item["entity_id"]) if item["entity_id"] else self._name("device.area", item["area_id"])
            ir.async_create_issue(
                self.hass, self.plugin, issue,
                is_fixable=False, severity=ir.IssueSeverity.WARNING, learn_more_url=self.url,
                translation_key="connect_" + rule.replace(".", "_"),
                translation_placeholders=dict(
                    subject=subject,
                    values="\n".join(
                        f"- {NAMES[s['plugin_id']]}: {self._name(rule, s['value'])}" for s in item["sides"]),
                ),
            )
        for issue in self.reported - current:
            ir.async_delete_issue(self.hass, self.plugin, issue)
        self.reported = current
