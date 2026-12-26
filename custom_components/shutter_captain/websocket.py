"""Websocket API used by the sidebar panel to read and edit all settings."""

from __future__ import annotations

from functools import lru_cache
import json
from pathlib import Path
from types import MappingProxyType
from typing import Any

import voluptuous as vol

from homeassistant.components import websocket_api
from homeassistant.config_entries import ConfigEntry, ConfigSubentry
from homeassistant.core import HomeAssistant, callback
from homeassistant.loader import async_get_custom_components

from . import close_delay, day_control, logic, operations, solar, studio
from .const import (
    DOMAIN,
    GLOBAL_DEFAULTS,
    GLOBAL_FIELDS,
    GLOBAL_SECTIONS,
    SHUTTER_DEFAULTS,
    SHUTTER_FIELDS,
    SHUTTER_SECTIONS,
    SUBENTRY_SHUTTER,
    VERSION,
    Field,
)

TRANSLATIONS = Path(__file__).parent / "translations"


@callback
def async_register_websocket(hass: HomeAssistant) -> None:
    """Register all commands."""
    websocket_api.async_register_command(hass, ws_get_config)
    websocket_api.async_register_command(hass, ws_operations)
    websocket_api.async_register_command(hass, ws_update_options)
    websocket_api.async_register_command(hass, ws_save_shutter)
    websocket_api.async_register_command(hass, ws_delete_shutter)


def _entry(hass: HomeAssistant, entry_id: str | None) -> ConfigEntry | None:
    entries = hass.config_entries.async_entries(DOMAIN)
    if entry_id:
        return next((e for e in entries if e.entry_id == entry_id), None)
    return entries[0] if entries else None


@lru_cache(maxsize=8)
def _load_labels(language: str) -> dict[str, Any]:
    for lang in (language, language.split("-")[0], "en"):
        path = TRANSLATIONS / f"{lang}.json"
        if path.exists():
            return json.loads(path.read_text(encoding="utf-8"))
    return {}


def coerce(field: Field, value: Any) -> Any:
    """Validate and convert one value coming from the panel."""
    if field.kind == "solar":
        if not solar.valid(value):
            raise vol.Invalid("invalid_solar")
        return value
    if field.kind == "day":
        if not day_control.valid(field.key, value):
            raise vol.Invalid("invalid_day")
        return value
    if field.kind == "presence":
        if not close_delay.valid_mapping(value):
            raise vol.Invalid("invalid_delay")
        return value
    if field.kind == "entities":
        values = value if isinstance(value, list) else [v.strip() for v in str(value or "").split(",")]
        return [v for v in values if isinstance(v, str) and "." in v]
    if value in (None, "") and field.kind in ("entity", "text"):
        if field.optional:
            return None
        raise vol.Invalid(f"{field.key} is required")
    if field.kind == "bool":
        if field.key in ("delay_enabled", "delay_reopen") and type(value) is not bool:
            raise vol.Invalid("invalid_delay")
        return bool(value)
    if field.kind in ("int", "float"):
        number = float(value)
        if field.min is not None and number < field.min:
            raise vol.Invalid(f"{field.key} < {field.min}")
        if field.max is not None and number > field.max:
            raise vol.Invalid(f"{field.key} > {field.max}")
        return int(round(number)) if field.kind == "int" else number
    if field.kind == "multiselect":
        values = value if isinstance(value, list) else []
        return [v for v in values if v in field.options]
    if field.kind == "select":
        if str(value) not in field.options:
            raise vol.Invalid(f"{field.key}: invalid option")
        return str(value)
    if field.kind == "time":
        parsed = logic.parse_time(value)
        if parsed is None:
            raise vol.Invalid(f"{field.key}: invalid time")
        return parsed.strftime("%H:%M:%S")
    if field.kind == "daymonth":
        if not logic.valid_day_month(value):
            raise vol.Invalid(f"{field.key}: use DD.MM.")
        return str(value)
    return str(value)


def _coerce_all(fields: dict[str, Field], data: dict[str, Any]) -> dict[str, Any]:
    return {key: coerce(fields[key], value) for key, value in data.items() if key in fields}


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/get_config",
        vol.Optional("entry_id"): str,
        vol.Optional("language", default="en"): str,
    }
)
@websocket_api.async_response
async def ws_get_config(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Schema, labels, global options and every shutter's settings."""
    entry = _entry(hass, msg.get("entry_id"))
    if entry is None:
        connection.send_error(msg["id"], "not_found", "Shutter Captain is not set up")
        return
    shutters = [
        {
            "subentry_id": sub.subentry_id,
            "title": sub.title,
            "data": close_delay.upgrade({**SHUTTER_DEFAULTS, **sub.data}, hass.states.get),
        }
        for sub in entry.subentries.values()
        if sub.subentry_type == SUBENTRY_SHUTTER
    ]
    connection.send_result(
        msg["id"],
        {
            "entry_id": entry.entry_id,
            "version": VERSION,
            "is_admin": connection.user.is_admin,
            "options": {**GLOBAL_DEFAULTS, **entry.options},
            "global_schema": {s: [f.as_dict() for f in fs] for s, fs in GLOBAL_SECTIONS.items()},
            "shutter_schema": {s: [f.as_dict() for f in fs] for s, fs in SHUTTER_SECTIONS.items()},
            "solar_schema": solar.SCHEMA,
            "shutter_defaults": SHUTTER_DEFAULTS,
            "shutters": shutters,
            "labels": await hass.async_add_executor_job(_load_labels, msg["language"]),
        },
    )


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/update_options",
        vol.Required("entry_id"): str,
        vol.Required("options"): dict,
    }
)
@websocket_api.require_admin
@callback
def ws_update_options(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict) -> None:
    """Save global settings (reloads the integration)."""
    entry = _entry(hass, msg["entry_id"])
    if entry is None:
        connection.send_error(msg["id"], "not_found", "Entry not found")
        return
    try:
        changes = _coerce_all(GLOBAL_FIELDS, msg["options"])
        if any(not solar.valid_config({**entry.options, **changes}, s.data) for s in entry.subentries.values()):
            raise ValueError("invalid_solar")
    except (vol.Invalid, ValueError, TypeError) as err:
        connection.send_error(msg["id"], "invalid", str(err))
        return
    _snapshot_before(entry)
    hass.config_entries.async_update_entry(entry, options={**entry.options, **changes})
    connection.send_result(msg["id"], {"ok": True})


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/save_shutter",
        vol.Required("entry_id"): str,
        vol.Optional("subentry_id"): vol.Any(str, None),
        vol.Required("data"): dict,
    }
)
@websocket_api.require_admin
@callback
def ws_save_shutter(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict) -> None:
    """Create or update one shutter (a config subentry)."""
    entry = _entry(hass, msg["entry_id"])
    if entry is None:
        connection.send_error(msg["id"], "not_found", "Entry not found")
        return
    subentry_id = msg.get("subentry_id")
    existing = entry.subentries.get(subentry_id) if subentry_id else None
    base = {**SHUTTER_DEFAULTS, **(existing.data if existing else {})}
    try:
        data = {**base, **_coerce_all(SHUTTER_FIELDS, msg["data"])}
        if not solar.valid_config(entry.options, data):
            raise ValueError("invalid_solar")
        if not close_delay.valid(data):
            raise ValueError("invalid_delay")
    except (vol.Invalid, ValueError, TypeError) as err:
        connection.send_error(msg["id"], "invalid", str(err))
        return
    cover = data.get("cover_entity")
    if not cover:
        connection.send_error(msg["id"], "invalid", "cover_entity is required")
        return
    for sub in entry.subentries.values():
        if sub.subentry_id != subentry_id and sub.data.get("cover_entity") == cover:
            connection.send_error(msg["id"], "duplicate", f"{cover} is already configured")
            return
    title = data.get("name") or _friendly(hass, cover)

    _snapshot_before(entry)
    if existing:
        hass.config_entries.async_update_subentry(
            entry, existing, data=data, title=title, unique_id=cover
        )
        connection.send_result(msg["id"], {"subentry_id": existing.subentry_id})
        return
    subentry = ConfigSubentry(
        data=MappingProxyType(data),
        subentry_type=SUBENTRY_SHUTTER,
        title=title,
        unique_id=cover,
    )
    hass.config_entries.async_add_subentry(entry, subentry)
    connection.send_result(msg["id"], {"subentry_id": subentry.subentry_id})


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/delete_shutter",
        vol.Required("entry_id"): str,
        vol.Required("subentry_id"): str,
    }
)
@websocket_api.require_admin
@callback
def ws_delete_shutter(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict) -> None:
    """Remove a shutter (its entities and device go with it)."""
    entry = _entry(hass, msg["entry_id"])
    if entry is None or msg["subentry_id"] not in entry.subentries:
        connection.send_error(msg["id"], "not_found", "Shutter not found")
        return
    _snapshot_before(entry)
    hass.config_entries.async_remove_subentry(entry, msg["subentry_id"])
    connection.send_result(msg["id"], {"ok": True})


def _friendly(hass: HomeAssistant, entity_id: str) -> str:
    state = hass.states.get(entity_id)
    if state and state.attributes.get("friendly_name"):
        return str(state.attributes["friendly_name"])
    return entity_id


@websocket_api.websocket_command({
    vol.Required("type"): f"{DOMAIN}/operations",
    vol.Required("entry_id"): str,
    vol.Required("action"): vol.In(["connect_accept", "connect_follow", "connect_position", "connect_simulate", "connect_status", "connect_share", "read", "simulate", "pair", "run", "save", "delete", "dashboard", "preview", "configure", "export", "save_backup", "restore", "vacation", "position", "room"]),
    vol.Optional("data", default={}): dict,
})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_operations(hass, connection, msg):
    """Only administrators can change pairings or move a collection of covers."""
    entry = _entry(hass, msg["entry_id"])
    if not entry or entry not in hass.config_entries.async_loaded_entries(DOMAIN):
        connection.send_error(msg["id"], "not_loaded", "Shutter Captain unavailable")
        return
    try:
        result = await _studio(hass, entry.runtime_data, msg["action"], msg["data"])
    except (ValueError, KeyError, TypeError, AttributeError, OverflowError, vol.Invalid) as err:
        connection.send_error(msg["id"], "invalid", str(err))
        return
    connection.send_result(msg["id"], result)

def _snapshot_before(entry):
    runtime = getattr(entry, "runtime_data", None)
    if runtime and hasattr(runtime, "studio"):
        studio.remember(runtime)


def _restore(hass, hub, b):
    entry = hub.entry
    prefs = studio.validate_backup(hub, b)
    # Validate the entire document before changing the first device.
    def checked(src, old, fields):
        if not isinstance(src, dict) or set(src) - fields.keys() - old.keys():
            raise ValueError("Unknown configuration field")
        changed = {k: v for k, v in src.items() if k in fields and v != old.get(k)}
        return {**{k: v for k, v in old.items() if k not in fields},
                **{k: v for k, v in old.items() if k in src and k not in changed},
                **_coerce_all(fields, changed)}
    options = checked(b["options"], entry.options, GLOBAL_FIELDS)
    devices = {k: checked(b["covers"][k], sub.data, SHUTTER_FIELDS) for k, sub in entry.subentries.items()}
    for k, value in devices.items():
        if not solar.valid_config(options, value):
            raise ValueError("invalid_solar")
        if not close_delay.valid({**SHUTTER_DEFAULTS, **value}):
            raise ValueError("invalid_delay")
        if not value.get("cover_entity") or value.get("device_type") != entry.subentries[k].data.get("device_type"):
            raise ValueError("Invalid device")
    hub.previous = studio.backup(hub)
    hub.studio, hub.pairs, hub.scenes = prefs, b["pairs"], b["scenes"]
    for k, value in devices.items():
        sub = entry.subentries[k]
        if value != sub.data:
            hass.config_entries.async_update_subentry(entry, sub, data=value, title=value.get("name") or sub.title)
    if options != entry.options:
        hass.config_entries.async_update_entry(entry, options=options)
    hub.async_save()
    hub.async_update()


async def _studio(hass, hub, action, data):
    if action == "connect_position":
        return await hub.connect_manager.control(data)
    if action == "connect_accept":
        return hub.connect_manager.accept(data)
    if action == "connect_follow":
        return hub.connect_manager.follow(data)
    if action == "connect_simulate":
        return hub.connect_manager.simulate(data)
    if action == "connect_status":
        try:
            installed = await async_get_custom_components(hass)
        except Exception:
            installed = {}
        return hub.connect_manager.diagnostics(installed)
    if action == "connect_share":
        hub.connect_manager.configure(data)
        return {"ok": True}
    if action == "position":
        return await studio.position(hub, data["sid"], data["level"])
    if action == "room":
        covers = data["covers"]
        if data["action"] not in ("open", "close", "sun_protect") or not isinstance(covers, list):
            raise ValueError("Invalid room command")
        return {"count": hub.command_room(data["action"], covers)}
    if action == "dashboard":
        return studio.dashboard(hub)
    if action == "preview":
        return studio.preview(hub, {**data, "_plan": operations.timetable(hub, studio.dt_util.now().replace(hour=0, minute=0, second=0, microsecond=0))})
    if action == "export":
        return studio.backup(hub)
    if action == "restore":
        _restore(hass, hub, data.get("backup", hub.previous))
        return {"ok": True}
    if action == "save_backup":
        hub.previous = studio.backup(hub)
    elif action == "vacation":
        if type(data["value"]) is not bool:
            raise ValueError("Invalid vacation")
        await hub.async_set_flag("vacation_home" if data.get("home") is True else "vacation", data["value"])
    elif action == "configure":
        cfg = studio.validate(data["settings"], studio.DEFAULT)
        sid = data.get("sid")
        if sid and (sid not in hub.shutters or hub.shutters[sid].device_type != "shutter"):
            raise ValueError("Invalid shutter")
        policy = studio.validate(data["policy"], studio.DEVICE) if sid else None
        if cfg["cinema"] and cfg["cinema"] not in hub.scenes:
            raise ValueError("Unknown scene")
        studio.remember(hub)
        refresh_weather = cfg["connect_weather"] != studio.settings(hub)["connect_weather"]
        hub.studio["settings"] = cfg
        if refresh_weather:
            hub._hourly = []
            if cfg["connect_weather"]:
                hass.async_create_task(hub.async_hourly())
        if not cfg["learn"]:
            hub.learning.clear()
        if not cfg["replay"]:
            getattr(hub, "trips", {}).clear()
        if sid:
            hub.studio.setdefault("devices", {})[sid] = policy
    else:
        if action == "save" and data.get("name", "").strip() == studio.settings(hub)["cinema"] and data.get("name", "").strip():
            raise ValueError("Unlink the media scene before replacing it")
        if action == "pair" and data.get("suggested"):
            if (data["sid"] in hub.pairs or not studio.settings(hub)["connect_match"]
                    or not studio.partner_rooms(hub).get(data["entity"])):
                raise ValueError("Pairing changed. Refresh first.")
        if action in ("save", "delete", "pair"):
            studio.remember(hub)
        if action == "delete" and studio.settings(hub)["cinema"] == data["name"]:
            raise ValueError("Unlink the media scene first")
        if action == "run" and studio.settings(hub)["test"]:
            raise ValueError("Test mode")
        return await operations.operate(hub, action, data)
    hub.async_save()
    hub.async_update()
    return {"ok": True}
