"""Diagnostics download (Settings → Devices & services → Shutter Captain → ⋮)."""

from __future__ import annotations

from typing import Any

from homeassistant.core import HomeAssistant

from . import ShutterCaptainConfigEntry, studio


async def async_get_config_entry_diagnostics(
    hass: HomeAssistant, entry: ShutterCaptainConfigEntry
) -> dict[str, Any]:
    """Settings and live state of every shutter (no personal location data)."""
    hub = entry.runtime_data
    local = hub.captain_connections()
    partners = studio.heating(hub)
    rooms = studio.partner_rooms(hub)
    linked = {link["thermostat"] for link in local["links"]}
    reports = []
    for partner in partners:
        if read := getattr(partner, "captain_connections_status", None):
            try:
                reports.extend(r for r in read() if isinstance(r, dict))
            except Exception:
                continue
    return {
        "captain_connect": {
            "protocol": hub.captain_connect.get_manifest(),
            "shared_room_count": len(hub.captain_connect.get_snapshot()["rooms"]),
            "heating_loaded": bool(partners),
            "sharing": bool(rooms or reports),
            "shared_thermostats": len(rooms),
            "pairings": len(local["links"]),
            "online_pairs": sum(link["online"] for link in local["links"]),
            "matched_thermostats": len(linked.intersection(rooms)),
            "energy_readings": sum(studio.linked(c) is not None for c in hub.shutters.values()),
            "heating_received_status": any(r.get("links") == local["links"] for r in reports),
            "forecast": local["forecast"],
            "active": local["active"],
            "test": local["test"],
        },
        "options": dict(entry.options),
        "flags": hub.flags,
        "summary": hub.summary(),
        "shutters": {
            sid: {
                "config": ctrl.cfg,
                "runtime": ctrl.as_store(),
                "info": ctrl.info(),
                "solar_decisions": list(ctrl.solar_log),
                "presence": ctrl.presence_diagnostics(),
            }
            for sid, ctrl in hub.shutters.items()
        },
    }
