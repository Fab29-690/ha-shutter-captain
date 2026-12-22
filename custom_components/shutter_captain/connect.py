"""Captain Connect 3.0. Read-only, synchronous, HA event-loop API."""

from __future__ import annotations

from copy import deepcopy
from datetime import UTC, datetime, timedelta
from math import isfinite
import re

from homeassistant.core import callback
from homeassistant.helpers.event import (
    async_call_later,
    async_track_state_change_event,
    async_track_time_interval,
)

from .const import DOMAIN, VERSION
from . import captain_contract, captain_exchange, captains, connect31, connect_compat, facade, studio
from .coordination import Coordinator

PROTOCOL = "3.0"
EVENT = "captain_connect_updated"
KNOWN = ("heating_captain", "captain_3d", "light_captain", "fab3d")
CAP = "shutter.state"
TEMP = "room.temperature"
MAX_AGE = 3600


def now():
    return datetime.now(UTC)


def timestamp(value):
    return value.astimezone(UTC).isoformat()


def age(value):
    if not isinstance(value, str):
        raise ValueError("invalid_time")
    when = datetime.fromisoformat(value)
    if when.tzinfo is None or when.utcoffset().total_seconds() != 0:
        raise ValueError("invalid_time")
    return (now() - when).total_seconds()


def reading(state, key, unit):
    """Use actual HA feedback. Never infer a position from an open/closed state."""
    value = stamp = None
    quality = "unavailable"
    if state is not None:
        when = getattr(state, "last_reported", None) or state.last_updated
        stamp = timestamp(when) if when else None
        if state.state not in ("unknown", "unavailable") and stamp:
            value = state.state if key == "state" else state.attributes.get(key)
            if key == "temperature":
                value = (
                    state.attributes.get("current_temperature")
                    if state.entity_id.startswith("climate.")
                    else state.state
                )
                try:
                    value = float(value)
                except (TypeError, ValueError, OverflowError):
                    value = None
                if unit not in ("°C", "°F", "K"):
                    value = None
            if key == "state":
                if value not in ("opening", "closing", "closed", "open"):
                    value = None
            elif type(value) not in (int, float) or (type(value) is float and not isfinite(value)):
                value = None
            elif key == "current_position" and not 0 <= value <= 100:
                value = None
            if value is not None:
                quality = "ok" if -60 <= age(stamp) <= MAX_AGE else "stale"
                if quality == "stale":
                    value = None
    kind = "estimated" if state is not None and state.attributes.get("assumed_state") else "measured"
    return dict(value=value, unit=unit, kind=kind, observed_at=stamp, quality=quality)


class CaptainConnect:
    """The public partner boundary exposes only synchronous reads."""

    def __init__(self, manager):
        self._manager = manager

    def get_manifest(self):
        return self._manager.get_manifest()

    def get_snapshot(self, area_id=None):
        return self._manager.get_snapshot(area_id)

    def get_snapshot_v31(self, area_id=None):
        return connect31.snapshot(self._manager, area_id)


class ConnectManager:
    """One adapter per config entry. No access to partner internals or command paths."""

    def __init__(self, hub, stored, registries):
        self.hub = hub
        self.hass = hub.hass
        self.entities, self.devices, self.areas, self.floors = registries
        self.rules = {}
        if isinstance(stored, dict) and stored.get("version") == 1 and isinstance(stored.get("rules"), dict):
            for sid, rule in stored["rules"].items():
                if (
                    sid in hub.shutters
                    and isinstance(rule, dict)
                    and (rule.get("override") is None or isinstance(rule["override"], str))
                ):
                    try:
                        facade.policy(rule.get("policy", {}))
                    except ValueError:
                        continue
                    self.rules[sid] = deepcopy(rule)
        self.coordinator = Coordinator(self, stored.get("history", {}) if isinstance(stored, dict) else {})
        self.pending = None
        self.correlation_ids = set()
        self.previous = {}
        self.last = {}
        self.closed = False
        self.unsubs = []
        self.exchange = captain_exchange.Exchange(
            hub.hass, DOMAIN, hub.entry.entry_id, lambda: connect31.snapshot(self), registries,
            "homeassistant://shutter-captain", changed=lambda: hub.async_update(),
            accepted=stored.get("accepted") or () if isinstance(stored, dict) else (),
        )
        self.exchange.follower = connect31.follower(self, stored.get("follow") if isinstance(stored, dict) else None)

    def store(self):
        return {"version": 1, "rules": self.rules, "history": self.coordinator.history,
                "accepted": self.exchange.accepted, "follow": self.exchange.follower.stored}

    def identity(self, eid):
        entry = self.entities.async_get(eid)
        device_id = entry.device_id if entry else None
        device = self.devices.async_get(device_id) if device_id else None
        area = (entry.area_id if entry else None) or (device.area_id if device else None)
        return dict(
            entity_id=eid, entity_registry_id=entry.id if entry else None, device_id=device_id, area_id=area
        )

    def bindings(self):
        for sid, ctrl in self.hub.shutters.items():
            if ctrl.device_type != "shutter":
                continue
            src = self.identity(ctrl.cover_entity)
            rule = self.rules.get(sid, {})
            local = rule.get("override")
            aid = local or src["area_id"]
            area = self.areas.async_get_area(aid) if isinstance(aid, str) and aid else None
            floor = area.floor_id if area and area.floor_id else None
            if floor and not self.floors.async_get_floor(floor):
                floor = None
            granted = rule.get("share") is True
            active = bool(granted and area and src["entity_registry_id"] and rule.get("source") == src)
            sensor = ctrl.cfg.get("in_temp_entity")
            if rules := getattr(ctrl, "solar_rules", None):
                sensor = rules["heat"]["indoor"] or sensor
            temp = self.identity(sensor) if sensor and sensor.startswith(("sensor.", "climate.")) else None
            if not temp or not temp["entity_registry_id"] or temp["area_id"] != aid:
                temp = None
            yield dict(
                sid=sid,
                source=src,
                area_id=aid,
                floor_id=floor,
                override=local,
                conflict=bool(local and local != src["area_id"]),
                known=bool(area),
                share=granted,
                active=active,
                confirmed=bool(rule and rule.get("source") == src),
                policy=facade.policy(rule.get("policy", {})),
                group=ctrl.cfg.get("area", "auto"),
                up_profile=ctrl.cfg.get("up_mode"),
                down_profile=ctrl.cfg.get("down_mode"),
                temperature=temp,
                share_temp=bool(active and temp and rule.get("temperature") == temp),
            )

    def configure(self, data):
        options = facade.policy(data.get("policy", {}))
        if self.closed or set(data) - {"policy"} != {"sid", "source", "override", "share", "temperature"}:
            raise ValueError("Invalid grant")
        row = next((r for r in self.bindings() if r["sid"] == data["sid"]), None)
        local, share = data["override"], data["share"]
        if not row or type(share) is not bool or row["source"] != data["source"]:
            raise ValueError("Refresh device assignment")
        if local is not None and (not isinstance(local, str) or not self.areas.async_get_area(local)):
            raise ValueError("Unknown room")
        aid = local or row["source"]["area_id"]
        if share and (
            not row["source"]["entity_registry_id"] or not aid or not self.areas.async_get_area(aid)
        ):
            raise ValueError("Registered shutter and room required")
        if data["temperature"] is not None and (
            not share or aid != row["area_id"] or data["temperature"] != row["temperature"]
        ):
            raise ValueError("Refresh sensor assignment")
        if not share:
            for key, default in facade.OPTIONS.items():
                if type(default) is bool:
                    options[key] = False
        self.rules[row["sid"]] = deepcopy(dict(data, policy=options))
        self.coordinator.since.pop(row["sid"], None)
        self.hub.async_save()
        self.changed()

    def get_manifest(self):
        caps = set()
        if not self.closed:
            for row in self.bindings():
                if row["active"]:
                    caps.add(CAP)
                    if row["policy"]["details"]:
                        caps.add(facade.DETAIL)
                    if row["policy"]["daylight"]:
                        caps.add(facade.DAYLIGHT)
                if row["share_temp"]:
                    caps.add(TEMP)
        return dict(
            plugin_id=DOMAIN,
            config_entry_id=self.hub.entry.entry_id,
            plugin_version=VERSION,
            connect_version=PROTOCOL,
            capabilities=sorted(caps),
            status="not_loaded" if self.closed else "connected" if caps else "permission_required",
        )

    def get_snapshot(self, area_id=None):
        rooms = {}
        for row in () if self.closed else self.bindings():
            aid = row["area_id"]
            if not row["active"] or (area_id is not None and aid != area_id):
                continue
            caps = rooms.setdefault(aid, dict(area_id=aid, floor_id=row["floor_id"], capabilities={}))[
                "capabilities"
            ]
            src = row["source"]
            state = self.hass.states.get(src["entity_id"])
            caps.setdefault(CAP, []).append(
                dict(
                    source=src,
                    state=reading(state, "state", None),
                    position=reading(state, "current_position", "%"),
                )
            )
            c = self.hub.shutters[row["sid"]]
            reported = caps[CAP][-1]
            stamp = timestamp(now())
            if c.cfg.get("no_position"):
                reported["position"] = facade.value(None, None, "%", "measured")
            if row["policy"]["details"]:
                caps.setdefault(facade.DETAIL, []).append(facade.context(c, row, reported, stamp))
            if row["policy"]["daylight"]:
                caps.setdefault(facade.DAYLIGHT, []).append(facade.daylight(c, row, reported, stamp, age))
            if row["share_temp"]:
                temp = row["temperature"]
                items = caps.setdefault(TEMP, [])
                if any(item["source"] == temp for item in items):
                    continue
                sensor = self.hass.states.get(temp["entity_id"])
                unit = sensor.attributes.get("unit_of_measurement") if sensor else None
                if temp["entity_id"].startswith("climate."):
                    unit = self.hass.config.units.temperature_unit
                if unit not in ("°C", "°F", "K"):
                    unit = None
                items.append(dict(source=temp, temperature=reading(sensor, "temperature", unit)))
        return dict(
            schema_version=PROTOCOL,
            plugin_id=DOMAIN,
            config_entry_id=self.hub.entry.entry_id,
            generated_at=timestamp(now()),
            rooms=list(rooms.values()),
        )

    def start(self):
        ids = {
            eid
            for c in self.hub.shutters.values()
            for eid in (
                c.cover_entity,
                c.cfg.get("in_temp_entity"),
                c.cfg.get("light_entity"),
                c.cfg.get("window_entity"),
                c.cfg.get("tilt_entity"),
            )
            if eid
        }
        if ids:
            self.unsubs.append(async_track_state_change_event(self.hass, list(ids), self.changed))
        for registry in ("entity", "device", "area", "floor"):
            self.unsubs.append(self.hass.bus.async_listen(registry + "_registry_updated", self.changed))
        self.unsubs.append(self.hass.bus.async_listen(EVENT, self.received))
        self.unsubs.append(self.hass.bus.async_listen(captains.REQUEST, self.daylight))
        self.unsubs.append(self.hass.bus.async_listen(captains.FUNCTION, self.function))
        self.unsubs.append(async_track_time_interval(self.hass, self.changed, timedelta(minutes=5)))
        self.exchange.start()
        self.changed()

    @callback
    def changed(self, event=None):
        if self.closed or not (self.rules or self.previous):
            return
        correlation = getattr(event, "data", {}).get("correlation_id")
        if isinstance(correlation, str) and re.fullmatch(r"[a-zA-Z0-9_-]{1,64}", correlation):
            self.correlation_ids.add(correlation)
        if self.pending is None:
            self.pending = async_call_later(self.hass, 1, self.publish)

    @callback
    def publish(self, _time=None):
        self.pending = None
        ids, self.correlation_ids = self.correlation_ids, set()
        current = {}
        for room in self.get_snapshot()["rooms"]:
            for cap, values in room["capabilities"].items():
                # Ignore identical reports with a newer observation time.
                current[room["area_id"], cap] = (
                    room["floor_id"],
                    [
                        {
                            k: v if k == "source" else (v["value"], v["quality"], v["unit"], v["kind"])
                            for k, v in item.items()
                        }
                        for item in values
                    ],
                )
        delta = {k for k in current.keys() | self.previous.keys() if current.get(k) != self.previous.get(k)}
        self.previous = current
        if delta:
            self.hass.bus.async_fire(
                EVENT,
                dict(
                    schema_version=PROTOCOL,
                    source=DOMAIN,
                    timestamp=timestamp(now()),
                    area_ids=sorted({k[0] for k in delta}),
                    changed_capabilities=sorted({k[1] for k in delta}),
                    **({"correlation_id": next(iter(ids))} if len(ids) == 1 else {}),
                ),
            )

    @callback
    def received(self, event):
        data = event.data
        plugin = data.get("source")
        if not isinstance(plugin, str) or plugin == DOMAIN or data.get("schema_version") != PROTOCOL:
            return
        try:
            if not -60 <= age(data.get("timestamp")) <= 300:
                return
        except (ValueError, OverflowError):
            return
        if any(
            not isinstance(data.get(k), list) or not all(isinstance(s, str) for s in data[k])
            for k in ("area_ids", "changed_capabilities")
        ):
            return
        if self.hass.config_entries.async_loaded_entries(plugin):
            self.last[plugin] = timestamp(now())
            self.exchange.refresh()

    @callback
    def daylight(self, event):
        """Light Captain needs daylight. Only shutters released for it react."""
        if not self.closed:
            self.hass.async_create_task(captains.daylight(self.hub, event.data))

    @callback
    def function(self, event):
        """A TV function of Light Captain started or ended: do not wait for the next minute."""
        if self.closed or event.data.get("kind") != "tv" or not studio.settings(self.hub)["tv"]:
            return

        async def check():
            for ctrl in list(self.hub.shutters.values()):
                if ctrl.device_type == "shutter":
                    await ctrl.async_evaluate_sun()

        self.hass.async_create_task(check())

    def close(self):
        self.closed = True
        if self.pending:
            self.pending()
        for unsub in self.unsubs:
            unsub()
        self.unsubs.clear()
        self.exchange.close()
        self.publish()

    def accept(self, data):
        """Confirm a difference as intended, or report it again."""
        if set(data) != {"signature", "accepted"}:
            raise ValueError("Invalid confirmation")
        self.exchange.accept(data["signature"], data["accepted"])
        self.hub.async_save()
        return {"ok": True}

    def follow(self, data):
        """Adopt the house mode of 3D Captain by itself, or stop doing so."""
        if self.closed or set(data) != {"on", "map"}:
            raise ValueError("Invalid house mode settings")
        self.exchange.follower.configure(data["on"], data["map"])
        return self.exchange.follower.state()

    def diagnostics(self, installed=None):
        installed = installed or {}
        versions = {
            key: str(item.version) if item.version else None
            for key, item in installed.items()
            if key.endswith("_captain") or key.startswith("captain_")
        }
        entries = self.hass.config_entries.async_entries(include_ignore=False)
        found = set()
        partners = []
        for entry in entries:
            plugin = entry.domain
            if plugin == DOMAIN or not (
                plugin in KNOWN or plugin.endswith("_captain") or plugin.startswith("captain_")
            ):
                continue
            ready = entry.state.value == "loaded"
            info = dict(
                plugin_id=plugin,
                plugin_version=versions.get(plugin),
                config_entry_id=entry.entry_id,
                status="not_loaded",
                last=self.last.get(plugin),
                capabilities=[],
                rooms=[],
            )
            try:
                runtime = getattr(entry, "runtime_data", None) if ready else None
                adapter = getattr(runtime, "captain_connect", None)
                if ready and adapter is None:
                    info["status"] = (
                        "limited" if callable(getattr(runtime, "captain_climate", None)) else "incompatible"
                    )
                elif ready:
                    self.inspect_partner(adapter, info)
            except Exception:
                info.update(status="error", error="invalid_response", rooms=[])
            found.add(plugin)
            partners.append(info)
        if "fab3d" in found:
            found.add("captain_3d")
        elif "captain_3d" in found:
            found.add("fab3d")
        for plugin in dict.fromkeys((*KNOWN, *versions)):
            if plugin not in found and plugin != DOMAIN:
                status = (
                    "not_loaded"
                    if plugin in versions or plugin in self.hass.config.components
                    else "not_installed"
                )
                partners.append(
                    dict(
                        plugin_id=plugin,
                        plugin_version=versions.get(plugin),
                        status=status,
                        capabilities=[],
                        rooms=[],
                    )
                )
        bindings = list(self.bindings())
        for binding in bindings:
            state = self.hass.states.get(binding["source"]["entity_id"])
            binding["quality"] = reading(state, "state", None)["quality"]
            if binding["active"] and any(binding["policy"][k] for k in facade.PARTNERS):
                try:
                    binding["preview"] = self.coordinator.plan(binding, age)
                except Exception:
                    binding["preview"] = {"errors": {"local": "invalid"}}
        self.exchange.refresh()
        return dict(
            manifest=self.get_manifest(), bindings=bindings, partners=partners, decisions=self.coordinator.log,
            deviations=self.exchange.deviations,
            follow=self.exchange.follower.state(),
        )

    async def control(self, data):
        if (
            set(data) != {"sid", "entity_id", "area_id", "level"}
            or type(data["level"]) is not int
            or not 0 <= data["level"] <= 100
        ):
            raise ValueError("Invalid position")
        row = self.coordinator.row(data["sid"])
        if not row or row["source"]["entity_id"] != data["entity_id"] or data["area_id"] != row["area_id"]:
            raise ValueError("Refresh assignment")
        if not await self.coordinator.execute(row["sid"], age, data["level"]):
            raise ValueError("Blocked or disabled")
        return {"ok": True}

    async def evaluate(self, sid):
        if self.rules.get(sid, {}).get("policy", {}).get("automatic"):
            return await self.coordinator.execute(sid, age)
        return False

    def simulate(self, data):
        row = self.coordinator.row(data["sid"])
        if (
            not row
            or set(data) != {"sid", "time", "inside", "outside", "lux"}
            or any(type(data[k]) not in (int, float) for k in ("inside", "outside", "lux"))
        ):
            raise ValueError("Invalid simulation")
        return self.coordinator.plan(row, age, simulation=data)

    def inspect_v31(self, adapter, info):
        """Unreadable single values are named, all others stay available."""
        values, issues, _ = captain_contract.read(
            adapter.get_snapshot_v31(), info["plugin_id"], info["config_entry_id"])
        info.update(status="connected" if values else "permission_required",
                    connect_version=captain_contract.VERSION,
                    capabilities=sorted({v["field"] for v in values}))
        rooms = {}
        for item in values:
            eid = item["source"]["entity_id"]
            if not self.areas.async_get_area(item["area_id"]):
                info.update(status="limited", error="unknown_area")
                continue
            ids = rooms.setdefault(item["area_id"], set())
            if eid:
                ids.add(eid)
        info["rooms"] = [dict(area_id=a, entities=sorted(ids)) for a, ids in rooms.items()]
        if any(kind != "unknown_field" for kind, _ in issues):
            info.update(status="limited", error="invalid_response")
        self.last[info["plugin_id"]] = info["last"] = timestamp(now())

    def inspect_partner(self, adapter, info):
        plugin = info["plugin_id"]
        manifest = adapter.get_manifest()
        if (
            manifest["plugin_id"] != plugin
            or manifest.get("config_entry_id", info["config_entry_id"]) != info["config_entry_id"]
        ):
            raise ValueError("identity")
        version = manifest["connect_version"]
        for field in ("plugin_version", "connect_version"):
            if not re.fullmatch(r"[a-zA-Z0-9.+_-]{1,48}", manifest[field]):
                raise ValueError("version")
            info[field] = manifest[field]
        if not re.fullmatch(r"[0-9]+[.][0-9]+", version):
            raise ValueError("protocol")
        if version != PROTOCOL:
            info["status"] = "limited" if version.startswith(("2.", "3.")) else "incompatible"
            return
        if captain_exchange.supported(adapter):
            # The 3.0 manifest describes other grants and names, so it must not decide here.
            self.inspect_v31(adapter, info)
            return
        caps = manifest["capabilities"]
        if not isinstance(caps, list) or not all(
            re.fullmatch(r"[a-z0-9_]+(?:\.[a-z0-9_]+)+", c) for c in caps
        ):
            raise ValueError("capabilities")
        info["capabilities"] = sorted(set(caps))
        if manifest["status"] not in ("connected", "ready"):
            if manifest["status"] not in (
                "permission_required",
                "limited",
                "not_loaded",
                "incompatible",
                "error",
            ):
                raise ValueError("status")
            self.last[plugin] = info["last"] = timestamp(now())
            info["status"] = manifest["status"]
            return
        snapshot = adapter.get_snapshot()
        if plugin in ("light_captain", "heating_captain", "fab3d"):
            snapshot = connect_compat.named(snapshot, plugin, info["config_entry_id"])
        if (
            snapshot["schema_version"] != PROTOCOL
            or snapshot["plugin_id"] != plugin
            or (snapshot.get("config_entry_id", info["config_entry_id"]) != info["config_entry_id"])
            or not isinstance(snapshot["rooms"], list)
        ):
            raise ValueError("snapshot")
        if not -60 <= age(snapshot["generated_at"]) <= 300:
            info.update(status="error", error="stale")
            return
        info["status"] = "connected"
        seen = set()
        for room in snapshot["rooms"]:
            aid = room["area_id"]
            if not isinstance(aid, str) or not self.areas.async_get_area(aid):
                info.update(status="limited", error="unknown_area")
                continue
            if aid in seen:
                raise ValueError("duplicate room")
            seen.add(aid)
            if room["floor_id"] != self.areas.async_get_area(aid).floor_id:
                info.update(status="limited", error="conflict")
            ids = set()
            for cap, items in room["capabilities"].items():
                if cap not in caps or not isinstance(items, list):
                    raise ValueError("undeclared capability")
                for item in items:
                    if not isinstance(item, dict) or len(item) < 2:
                        raise ValueError("empty sample")
                    for field, reading_data in item.items():
                        if field == "source":
                            continue
                        if set(reading_data) != {"kind", "value", "quality", "observed_at", "unit"}:
                            raise ValueError("reading")
                        if reading_data["unit"] is not None and not isinstance(reading_data["unit"], str):
                            raise ValueError("unit")
                        value = reading_data["value"]
                        if (isinstance(value, float) and not isfinite(value)) or (
                            reading_data["quality"] != "ok" and value is not None
                        ):
                            raise ValueError("value")
                        if reading_data["kind"] not in ("measured", "calculated", "estimated", "requested"):
                            raise ValueError("kind")
                        if reading_data["quality"] not in ("ok", "unavailable", "stale"):
                            raise ValueError("quality")
                        if reading_data["quality"] != "ok":
                            info.update(
                                status="limited",
                                error="stale" if reading_data["quality"] == "stale" else "partial",
                            )
                        elif (
                            reading_data["value"] is None
                            or not -60 <= age(reading_data["observed_at"]) <= MAX_AGE
                        ):
                            info.update(status="limited", error="stale")
                    if not {"area_id", "device_id", "entity_id"} <= item["source"].keys():
                        raise ValueError("source")
                    eid = item["source"]["entity_id"]
                    if eid is None:
                        continue
                    if not re.fullmatch(r"[a-z0-9_]+\.[a-z0-9_]+", eid):
                        raise ValueError("entity")
                    src = self.identity(eid)
                    if (
                        item["source"].get("entity_registry_id", src["entity_registry_id"])
                        != src["entity_registry_id"]
                    ):
                        info.update(status="limited", error="offline")
                    # A house mode belongs to no room, so a missing area is not a mismatch.
                    house = cap.startswith("building.") and src["area_id"] is None
                    if (src["area_id"] != aid and not house) or item["source"]["area_id"] != aid:
                        info.update(status="limited", error="conflict")
                    state = self.hass.states.get(eid)
                    if not state or state.state in ("unknown", "unavailable"):
                        info.update(status="limited", error="offline")
                    ids.add(eid)
            info["rooms"].append(dict(area_id=aid, entities=sorted(ids)))
        self.last[plugin] = info["last"] = timestamp(now())
