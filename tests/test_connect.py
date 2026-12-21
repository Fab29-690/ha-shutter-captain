"""Protocol and lifecycle tests at the simulated Home Assistant boundary."""

import asyncio
from copy import deepcopy
from datetime import UTC, datetime, timedelta
import json
from pathlib import Path
from types import SimpleNamespace as NS
from unittest.mock import Mock, patch

import jsonschema
import pytest

from test_dispatch import hub as backend

cc = backend.connect
CONTRACT = Path(__file__).parents[1] / "contracts" / "3.0"
SCHEMA = json.loads((CONTRACT / "connect.schema.json").read_text())
FIXTURE = json.loads((CONTRACT / "fixtures/heating.json").read_text())
NOW = datetime.fromisoformat(FIXTURE["snapshot"]["generated_at"])


def validate(document):
    jsonschema.Draft202012Validator(SCHEMA).validate(document)


@pytest.fixture
def env():
    def entity(uid, device=None, area=None):
        return NS(id=uid, device_id=device, area_id=area)

    entities = {
        "cover.a": entity("shutter", "motor"),
        "sensor.a": entity("sensor", area="kitchen"),
        "climate.example": entity("thermostat", "heater", "kitchen"),
    }
    devices = {"motor": NS(area_id="kitchen")}
    areas = {"kitchen": NS(floor_id="ground"), "office": NS(floor_id=None)}
    regs = (
        NS(async_get=entities.get),
        NS(async_get=devices.get),
        NS(async_get_area=areas.get),
        NS(async_get_floor=lambda floor: floor == "ground"),
    )

    def state(eid, value, **attributes):
        return NS(
            entity_id=eid, domain=eid.split(".")[0], state=value, attributes=attributes, last_updated=NOW
        )

    states = {
        "cover.a": state("cover.a", "open", current_position=0),
        "sensor.a": state("sensor.a", "21.5", unit_of_measurement="°C"),
        "climate.example": state("climate.example", "heat"),
    }
    hass = Mock()
    hass.states.get.side_effect = states.get
    hass.config.components = set()
    hass.config_entries.async_entries.return_value = []
    hass.config_entries.async_loaded_entries.side_effect = lambda domain: [
        e
        for e in hass.config_entries.async_entries.return_value
        if e.domain == domain and e.state.value == "loaded"
    ]
    ctrl = NS(device_type="shutter", cover_entity="cover.a", cfg={"in_temp_entity": "sensor.a"})
    hub = NS(hass=hass, entry=NS(entry_id="local"), shutters={"a": ctrl}, async_save=Mock(), async_update=Mock())
    manager = hub.connect_manager = backend.ConnectManager(hub, None, regs)
    with (
        patch.object(cc, "now", return_value=NOW),
        patch.object(cc, "async_call_later", return_value=Mock()) as timer,
    ):
        yield NS(
            manager=manager,
            api=backend.CaptainConnect(manager),
            hub=hub,
            regs=regs,
            hass=hass,
            entities=entities,
            states=states,
            areas=areas,
            timer=timer,
        )


def grant(env, temp=False, override=None, share=True):
    b = next(env.manager.bindings())
    data = dict(
        sid="a",
        source=b["source"],
        override=override,
        share=share,
        temperature=b["temperature"] if temp else None,
    )
    asyncio.run(backend.ws._studio(env.hass, env.hub, "connect_share", data))


def test_contract_and_opt_in(env):
    jsonschema.Draft202012Validator.check_schema(SCHEMA)
    for payload in FIXTURE.values():
        validate(payload)
    assert env.api.get_manifest()["status"] == "permission_required"
    assert not env.api.get_snapshot()["rooms"]
    assert not hasattr(env.api, "configure")
    grant(env)
    assert env.api.get_manifest()["capabilities"] == ["shutter.state"]
    grant(env, temp=True)
    env.manager.publish()
    manifest = env.api.get_manifest()
    assert manifest["capabilities"] == ["room.temperature", "shutter.state"]
    snap = env.api.get_snapshot("kitchen")
    room = snap["rooms"][0]
    assert room["floor_id"] == "ground"
    assert room["capabilities"]["room.temperature"][0]["temperature"]["value"] == 21.5
    assert room["capabilities"]["shutter.state"][0]["position"]["value"] == 0
    assert env.api.get_snapshot("other")["rooms"] == []
    event, payload = env.hass.bus.async_fire.call_args.args
    assert event == "captain_connect_updated"
    for doc in (manifest, snap, payload):
        validate(doc)
    with pytest.raises(jsonschema.ValidationError):
        validate({**payload, "token": "not-permitted"})
    assert not env.hass.services.mock_calls


def test_revoke_and_lifecycle(env):
    grant(env)
    env.manager.publish()
    env.manager.publish()
    assert env.hass.bus.async_fire.call_count == 1
    grant(env, share=False)
    env.manager.publish()
    assert env.hass.bus.async_fire.call_count == 2
    assert env.hass.bus.async_fire.call_args.args[1]["area_ids"] == ["kitchen"]
    env.manager.start()
    env.manager.close()
    assert not env.manager.unsubs
    assert env.api.get_manifest()["status"] == "not_loaded"
    assert not env.api.get_snapshot()["rooms"]
    with pytest.raises(ValueError):
        grant(env)


def test_coalescing_and_no_echo(env):
    grant(env)
    env.manager.changed()
    env.timer.assert_called_once()
    env.manager.publish()
    event = env.hass.bus.async_fire.call_args.args[1]
    env.manager.received(NS(data=event))
    env.manager.received(NS(data={**event, "timestamp": "bad", "source": "invalid"}))
    assert not env.manager.last
    partner(env)
    env.manager.received(NS(data=FIXTURE["event"]))
    assert env.manager.last == {"heating_captain": NOW.isoformat()}
    assert env.manager.pending is None
    assert env.hass.bus.async_fire.call_count == 1


def test_identity_conflicts_and_storage(env):
    grant(env, override="office")
    assert next(env.manager.bindings())["conflict"]
    assert env.api.get_snapshot()["rooms"][0]["area_id"] == "office"
    saved = env.manager.store()
    restored = backend.ConnectManager(env.hub, saved, env.regs)
    assert restored.get_snapshot() == env.api.get_snapshot()
    for data in ({}, None, {"version": 2, "rules": saved["rules"]}):
        assert not backend.ConnectManager(env.hub, data, env.regs).get_snapshot()["rooms"]
    env.entities["cover.a"].area_id = "office"
    assert not env.api.get_snapshot()["rooms"]
    grant(env)
    assert not next(env.manager.bindings())["conflict"]
    env.entities["cover.a"].id = "replacement"
    assert not env.api.get_snapshot()["rooms"]
    grant(env)
    del env.areas["office"]
    assert not env.api.get_snapshot()["rooms"]
    del env.entities["cover.a"]
    assert not env.api.get_manifest()["capabilities"]


def test_invalid_grants(env):
    for opts in (
        dict(share=1),
        dict(override="unknown"),
        dict(share=False, temp=True),
        dict(temp=True, override="office"),
    ):
        with pytest.raises(ValueError):
            grant(env, **opts)
    env.hub.async_save.assert_not_called()


@pytest.mark.parametrize("change", ["unavailable", "stale", "missing", "invalid"])
def test_quality(env, change):
    grant(env, temp=True)
    if change == "missing":
        env.states.clear()
    elif change == "stale":
        for state in env.states.values():
            state.last_updated = NOW - timedelta(days=1)
    elif change == "invalid":
        env.states["sensor.a"].state = "nan"
        env.states["cover.a"].attributes["current_position"] = 101
    else:
        for state in env.states.values():
            state.state = "unavailable"
    snap = env.api.get_snapshot()
    validate(snap)
    caps = snap["rooms"][0]["capabilities"]
    for field in (caps["shutter.state"][0]["position"], caps["room.temperature"][0]["temperature"]):
        assert field["value"] is None
        assert field["quality"] == ("stale" if change == "stale" else "unavailable")


def partner(env):
    fixture = deepcopy(FIXTURE)
    adapter = Mock()
    adapter.get_snapshot.return_value = fixture["snapshot"]
    adapter.get_manifest.return_value = fixture["manifest"]
    entry = NS(
        entry_id="entry1",
        domain="heating_captain",
        state=NS(value="loaded"),
        runtime_data=NS(captain_connect=adapter),
    )
    env.hass.config_entries.async_entries.return_value = [entry]
    return entry, adapter


def test_partner_reload_and_compatibility(env):
    entry, adapter = partner(env)

    def report():
        return asyncio.run(backend.ws._studio(env.hass, env.hub, "connect_status", {}))["partners"][0]

    reading = adapter.get_snapshot.return_value["rooms"][0]["capabilities"]["heating.demand"][0]["demand"]
    assert report()["status"] == "limited"
    reading.update(value=50, quality="ok", observed_at=NOW.isoformat())
    assert report()["status"] == "connected"
    adapter.get_manifest.return_value["connect_version"] = "2.0"
    assert report()["status"] == "limited"
    adapter.get_manifest.return_value["connect_version"] = "4.0"
    assert report()["status"] == "incompatible"
    adapter.get_manifest.return_value["connect_version"] = "3.0"
    adapter.get_manifest.return_value["status"] = "permission_required"
    assert report()["status"] == "permission_required"
    assert adapter.get_snapshot.call_count == 2
    entry.state.value = "not_loaded"
    assert report()["status"] == "not_loaded"
    entry.state.value = "loaded"
    entry.runtime_data = NS(captain_climate=lambda _: None)
    assert report()["status"] == "limited"
    env.hass.config_entries.async_entries.return_value = []
    assert report()["status"] == "not_installed"
    assert not env.hass.services.mock_calls


def test_partner_fault_isolation(env):
    _, adapter = partner(env)
    adapter.get_snapshot.return_value["generated_at"] = datetime(2020, 1, 1, tzinfo=UTC).isoformat()
    assert env.manager.diagnostics()["partners"][0]["error"] == "stale"
    adapter.get_snapshot.side_effect = PermissionError("private message")
    result = env.manager.diagnostics()
    assert result["partners"][0]["status"] == "error"
    assert "private message" not in json.dumps(result)
    assert not env.hass.services.mock_calls


def test_shutter_fixture_and_refresh(env):
    grant(env)
    expected = json.loads((CONTRACT / "fixtures/shutter.json").read_text())
    assert env.api.get_snapshot() == expected
    validate(expected)
    env.manager.publish()
    env.manager.changed(NS(data={"correlation_id": "test-1"}))
    env.states["cover.a"].attributes.update(current_position=10, assumed_state=True)
    env.manager.publish()
    assert env.hass.bus.async_fire.call_args.args[1]["correlation_id"] == "test-1"
    assert (
        env.api.get_snapshot()["rooms"][0]["capabilities"]["shutter.state"][0]["position"]["kind"]
        == "estimated"
    )
    env.manager.close()
    assert env.hass.bus.async_fire.call_args.args[1]["area_ids"] == ["kitchen"]


def test_discovery_without_loaded_entries(env):
    installed = {
        "future_captain": NS(version="7.5.0"),
        "other": NS(version="5.0"),
        "heating_captain": NS(version="1.4"),
    }
    rows = {p["plugin_id"]: p for p in env.manager.diagnostics(installed)["partners"]}
    assert rows["future_captain"]["status"] == "not_loaded"
    assert rows["heating_captain"]["plugin_version"] == "1.4"
    assert "other" not in rows


def test_permission_and_temperature_boundaries(env):
    row = next(env.manager.bindings())
    env.entities["cover.a"].id = "new"
    with pytest.raises(ValueError):
        env.manager.configure(
            dict(sid="a", source=row["source"], share=True, temperature=None, override=None)
        )
    grant(env, temp=True)
    env.entities["sensor.a"].area_id = "office"
    assert env.api.get_manifest()["capabilities"] == ["shutter.state"]
    assert "sensor.a" not in json.dumps(env.api.get_snapshot())


def test_legacy_invalid_climate_cannot_move_device(env):
    env.hub.pairs = {"a": "climate.example"}
    ctrl = env.hub.shutters["a"]
    ctrl.hass, ctrl.hub, ctrl.subentry_id = env.hass, env.hub, "a"
    ctrl.cfg["sun_mode"] = "azimuth"
    ctrl.manual_only = False
    ctrl.auto_sun = True
    entry, adapter = partner(env)
    for result in (
        {"temp": True, "target": 19, "cool": False},
        {"temp": float("nan"), "target": 20, "cool": False},
        {"cool": True},
    ):
        entry.runtime_data.captain_climate = Mock(return_value=result)
        assert backend.operations.climate(ctrl) is None
    adapter.get_snapshot.assert_not_called()
    assert not env.hass.services.mock_calls


@pytest.fixture
def drive(env):
    from test_dispatch import DispatchTests

    case = DispatchTests()
    case.setUp()
    h = case.setup_studio()
    h.entry.entry_id = "local"
    h.hass = env.hass
    h.hass.services.async_call = case.send
    h.emergency_active = h.frost_by_temp = False
    h.connect_manager = env.manager
    env.hub = env.manager.hub = h
    h.pairs = {"a": "climate.example"}
    env.c = case.c
    env.c.hass = h.hass
    env.c.desired_state = "up"
    env.c.cfg.update(
        sun_start_delay=0, sun_end_delay=0, light_entity="sensor.lux", light_setpoint=100, sun_level=50
    )
    env.c._changed = lambda: None
    env.states["cover.a"].attributes.update(
        current_position=90, current_tilt_position=60, supported_features=4
    )
    env.states["sensor.lux"] = NS(
        domain="sensor", state="1000", attributes={"unit_of_measurement": "lx"}, last_updated=NOW
    )
    env.states["binary_sensor.door"] = case.door
    env.send = case.send
    env.door = case.door
    env.source = env.manager.identity("cover.a")
    env.req = dict(sid="a", entity_id="cover.a", area_id="kitchen", level=45)
    return env


def permissions(d, **options):
    d.manager.configure(
        dict(sid="a", share=True, temperature=None, source=d.source, override=None, policy=options)
    )


def provider(d, domain, values, stale=False):
    data = deepcopy(FIXTURE)
    manifest, snapshot = data["manifest"], data["snapshot"]
    manifest.update(plugin_id=domain, capabilities=list(values))
    snapshot["plugin_id"] = domain
    room = snapshot["rooms"][0]
    src = room["capabilities"]["room.temperature"][0]["source"]
    if domain != "heating_captain":
        src = dict(entity_id=None, device_id=None, area_id="kitchen")
    room["capabilities"] = {}
    for cap, attrs in values.items():
        item = {"source": src}
        for key, (x, unit) in attrs.items():
            item[key] = cc.facade.value(x, (NOW - timedelta(days=int(stale))).isoformat(), unit)
        room["capabilities"][cap] = [item]
    validate(snapshot)
    adapter = NS(get_manifest=lambda: manifest, get_snapshot=lambda area_id=None: snapshot)
    d.hass.config_entries.async_entries.return_value.append(
        NS(
            entry_id="entry1",
            domain=domain,
            state=NS(value="loaded"),
            runtime_data=NS(captain_connect=adapter),
        )
    )
    return snapshot


def plan(d):
    return d.manager.coordinator.plan(next(d.manager.bindings()), cc.age)


def test_solar_context_respects_grants(drive):
    d = drive
    d.c.solar_rules = backend.solar.resolve({"solar_global": {"mode": "v2"}}, d.c.cfg, "living")
    r = dict(active=True, orientation=270, half_range=45, checks=dict(azimuth=True, elevation=True),
             values=dict(indoor=25, presence=True))
    d.c.solar_info = dict(rules=dict(heat=r, glare=r), priority="heat", azimuth=285, elevation=18,
                          requests=dict(heat=20, glare=60))
    permissions(d)
    assert "shutter.context" not in d.api.get_snapshot()["rooms"][0]["capabilities"]
    permissions(d, details=True)
    snap = d.api.get_snapshot()
    validate(snap)
    ctx = snap["rooms"][0]["capabilities"]["shutter.context"][0]
    assert ctx["heat"]["value"] and ctx["sun"]["value"] and ctx["solar_exposure"]["value"]
    assert ctx["heat_request"]["value"] == 20 and ctx["glare_request"]["value"] == 60
    assert "presence" not in ctx and "room_temperature" not in ctx


def test_detailed_feedback_and_light(drive):
    d = drive
    permissions(d, details=True, daylight=True, transmission=80, tilt_span=90, zone="east")
    d.c.desired_level = 30
    snap = d.api.get_snapshot()
    validate(snap)
    caps = snap["rooms"][0]["capabilities"]
    context = caps["shutter.context"][0]
    assert context["tilt_angle"]["value"] == 54
    assert context["actual"]["value"] == 90
    assert context["requested"]["value"] == 30
    assert caps["light.daylight"][0]["daylight"]["value"] == 720
    assert context["zone"]["value"] == "east"
    d.c.cfg["no_position"] = True
    d.c._assumed = 75
    caps = d.api.get_snapshot()["rooms"][0]["capabilities"]
    assert caps["shutter.state"][0]["position"]["value"] is None
    assert caps["shutter.context"][0]["estimate"]["value"] == 75
    assert caps["light.daylight"][0]["daylight"]["value"] is None


@pytest.mark.parametrize(
    "block",
    [
        "manual",
        "door",
        "alarm",
        "frost",
        "pause",
        "offline",
        "revoked",
        "storm",
        "position",
        "stale",
        "emergency",
        "unknown",
        "assumed",
    ],
)
def test_queued_partner_command_rechecks(drive, block):
    d = drive
    permissions(d, control=True)

    async def run():
        async with d.hub._cmd_lock:
            task = asyncio.create_task(d.manager.control(d.req))
            await asyncio.sleep(0)
            assert not task.done(), task.exception()
            if block == "stale":
                d.states["cover.a"].last_updated = NOW - timedelta(hours=2)
            if block == "unknown":
                d.door.state = "unknown"
            if block == "emergency":
                d.hub.emergency_active = True
            if block == "assumed":
                d.states["cover.a"].attributes.update(assumed_state=True)
            if block == "manual":
                d.c.manual = True
            if block == "pause":
                d.c.paused = True
            if block == "alarm":
                d.c.alarm = "fire"
            if block == "door":
                d.door.state = "on"
            if block == "frost":
                d.hub.frost_locked = True
            if block == "storm":
                d.hub.alarms_active["wind2"] = True
            if block == "revoked":
                permissions(d)
            if block == "offline":
                d.states["cover.a"].state = "unavailable"
            if block == "position":
                del d.states["cover.a"].attributes["current_position"]
        with pytest.raises(ValueError):
            await task

    asyncio.run(run())
    d.send.assert_not_awaited()
    assert d.c._expected is None


def test_control_and_hold_restart(drive):
    d = drive
    permissions(d)
    with pytest.raises(ValueError):
        asyncio.run(d.manager.control(d.req))
    permissions(d, control=True)
    asyncio.run(backend.ws._studio(d.hass, d.hub, "connect_position", d.req))
    assert d.send.await_args.args[2]["position"] == 45
    assert d.c._verify_left == 0
    restored = backend.ConnectManager(d.hub, d.manager.store(), d.regs)
    assert restored.coordinator.history["a"]["reason"] == "control"
    d.c._command_until = None
    with pytest.raises(ValueError):
        asyncio.run(restored.control({**d.req, "level": 70}))
    d.send.assert_awaited_once()


@pytest.mark.parametrize("stale", [False, True])
def test_geometry_and_simulation(drive, stale):
    d = drive
    permissions(d, geometry=True, window_id="w1", automatic=True)
    provider(
        d,
        "captain_3d",
        {
            "window.geometry": {
                "window_id": ("w1", None),
                "azimuth": (90, "°"),
                "building_azimuth": (90, "°"),
                "height": (2, "m"),
                "overhang": (1, "m"),
                "width": (1, "m"),
            }
        },
        stale,
    )
    result = d.manager.simulate(dict(sid="a", time="12:00", inside=24, outside=25, lux=80000))
    if stale:
        assert not result["inputs"] and result["level"] is None
    else:
        assert result["solar"]["direction"] == 180 and 0 < result["solar"]["lit_area"] < 2
    assert d.c.desired_state == "up"
    d.send.assert_not_awaited()


def test_v3_thermal_conflict_and_unknown(drive):
    d = drive
    permissions(d, heating=True, lighting=True, automatic=True)
    snap = provider(
        d,
        "heating_captain",
        {
            "room.temperature": {"temperature": (24, "°C"), "target": (21, "°C")},
            "heating.demand": {"cooling": (10, "%")},
        },
    )
    assert plan(d)["reason"] == "shade"
    provider(d, "light_captain", {"shutter.recommendation": {"action": ("open", None)}})
    assert "conflict" in plan(d)["blocks"]
    assert not asyncio.run(d.manager.evaluate("a"))
    d.send.assert_not_awaited()
    snap["rooms"][0]["capabilities"]["room.temperature"][0]["temperature"]["value"] = "unknown"
    assert "heating" in plan(d)["errors"]


def test_thermal_dispatch_and_opt_out(drive):
    d = drive
    permissions(d, heating=True)
    provider(
        d,
        "heating_captain",
        {
            "room.temperature": {"temperature": (24, "°C"), "target": (21, "°C")},
            "shutter.recommendation": {"action": ("shade", None), "level": (40, "%")},
        },
    )
    assert not asyncio.run(d.manager.evaluate("a"))
    d.send.assert_not_awaited()
    permissions(d, heating=True, automatic=True)
    assert asyncio.run(d.manager.evaluate("a"))
    assert d.send.await_args.args[2]["position"] == 40
    assert d.c.reason == "cc3_shade"


def test_no_light_fallback_if_heating_unknown(drive):
    d = drive
    permissions(d, heating=True, lighting=True, automatic=True)
    provider(d, "light_captain", {"shutter.recommendation": {"action": ("close", None)}})
    snap = provider(
        d, "heating_captain", {"room.temperature": {"temperature": (23, "°C"), "target": (21, "°C")}}, True
    )
    assert plan(d)["errors"] == {"heating": "stale"}
    assert "missing" in plan(d)["blocks"]
    assert not asyncio.run(d.manager.evaluate("a"))
    d.send.assert_not_awaited()
    temp = snap["rooms"][0]["capabilities"]["room.temperature"][0]
    for key in ("temperature", "target"):
        temp[key]["observed_at"] = NOW.isoformat()
    temp["temperature"]["kind"] = "requested"
    assert plan(d)["errors"] == {"heating": "invalid"}


def test_gain_hysteresis_night_and_cooling(drive):
    d = drive
    permissions(d, heating=True, automatic=True)
    snap = provider(
        d,
        "heating_captain",
        {
            "room.temperature": {"temperature": (19, "°C"), "target": (21, "°C")},
            "heating.demand": {"demand": (10, "%"), "outdoor": (5, "°C")},
        },
    )
    caps = snap["rooms"][0]["capabilities"]
    assert plan(d)["reason"] == "gain"
    caps["room.temperature"][0]["temperature"]["value"] = 20.6
    assert plan(d)["reason"] == "idle"
    d.manager.coordinator.history["a"] = {"reason": "gain", "at": 0}
    assert plan(d)["reason"] == "gain"
    d.hub.studio["devices"] = {"a": {"night": True}}
    d.hub.sun_position = lambda *_: (180, -10)
    with patch.object(backend.studio.dt_util, "now", return_value=NOW.replace(hour=22)):
        assert plan(d)["reason"] == "night"
    d.hub.sun_position = lambda *_: (180, 40)
    caps["heating.demand"][0]["cooling"] = caps["heating.demand"][0].pop("demand")
    assert plan(d)["reason"] == "shade"


def test_revalidate_changed_thermal_target(drive):
    d = drive
    permissions(d, heating=True, automatic=True)
    snap = provider(
        d, "heating_captain", {"room.temperature": {"temperature": (26, "°C"), "target": (20, "°C")}}
    )

    async def run():
        async with d.hub._cmd_lock:
            task = asyncio.create_task(d.manager.evaluate("a"))
            await asyncio.sleep(0)
            assert not task.done()
            snap["rooms"][0]["capabilities"]["room.temperature"][0]["temperature"]["value"] = 20
        await task

    asyncio.run(run())
    d.send.assert_not_awaited()
    assert d.manager.coordinator.log[0]["outcome"] == "cancelled"
    assert d.c._expected is None


@pytest.mark.parametrize("kind", ["heating", "lighting", "geometry"])
def test_profile_contracts(drive, kind):
    d = drive
    domain = cc.facade.PARTNERS[kind]
    doc = json.loads((CONTRACT / "fixtures" / (domain + ".json")).read_text("utf8"))
    for value in doc.values():
        validate(value)
    adapter = NS(get_manifest=lambda: doc["manifest"], get_snapshot=lambda area_id=None: doc["snapshot"])
    d.hass.config_entries.async_entries.return_value.append(
        NS(
            entry_id="entry1",
            domain=domain,
            state=NS(value="loaded"),
            runtime_data=NS(captain_connect=adapter),
        )
    )
    permissions(d, **{kind: True}, window_id="w1")
    info = d.manager.diagnostics()
    assert info["partners"][0]["status"] == "connected"
    result = info["bindings"][0]["preview"]
    assert result["inputs"][kind] and not result["errors"]
    if kind == "geometry":
        assert result["solar"]["direction"] == 180
        assert result["inputs"]["geometry"]["polygon"][0] == [0, 10]
    else:
        assert result["reason"] == ("shade" if kind == "heating" else "light_close")
        assert "permission" in result["blocks"]
    d.send.assert_not_awaited()


def test_command_schema_and_strict_validation(drive):
    d = drive
    permissions(d, control=True, details=True)
    schema = json.loads((CONTRACT / "position.schema.json").read_text())
    jsonschema.validate(d.req, schema)
    for invalid in [
        {"level": False},
        {"level": 101},
        {"level": -1},
        {"area_id": ""},
        {"ignore_lockout": True},
    ]:
        request = {**d.req, **invalid}
        with pytest.raises(jsonschema.ValidationError):
            jsonschema.validate(request, schema)
        with pytest.raises(ValueError):
            asyncio.run(d.manager.control(request))
    d.send.assert_not_awaited()
    asyncio.run(d.manager.control(d.req))
    context = d.api.get_snapshot()["rooms"][0]["capabilities"]["shutter.context"][0]
    assert context["actual"]["value"] == 90
    assert context["dispatched"]["value"] == 45
    assert context["dispatched"]["kind"] == "requested"


def test_fab3d_scalar_readings(drive):
    """fab3d stands in for captain_3d and may report scalars without a measurement time."""
    d = drive
    snapshot = provider(d, "fab3d", {"room.geometry": {"floor_area": (12, "m²")}})
    entry = d.hass.config_entries.async_entries.return_value[-1]
    entry.runtime_data.captain_connect.get_manifest()["status"] = "ready"
    source = dict(plugin_id="fab3d", config_entry_id="entry1", area_id="kitchen")
    reading = dict(source=source, value=12, unit="m²", kind="calculated", quality="ok", measured_at=None)
    snapshot["rooms"][0]["capabilities"] = {"room.geometry": [reading]}
    named = cc.connect_compat.named(snapshot, "fab3d", "entry1")
    item = named["rooms"][0]["capabilities"]["room.geometry"][0]
    assert item["floor_area"]["value"] == 12
    assert item["floor_area"]["observed_at"] == snapshot["generated_at"]
    partners = {p["plugin_id"]: p for p in d.manager.diagnostics()["partners"]}
    assert partners["fab3d"]["status"] == "connected" and "captain_3d" not in partners
    source["area_id"] = "office"
    with pytest.raises(ValueError):
        cc.connect_compat.named(snapshot, "fab3d", "entry1")


def test_v30_partner_without_false_alarms(drive):
    d = drive
    snapshot = provider(d, "light_captain", {"room.illuminance": {"lux": (300, "lx")}, "building.mode": {"mode": ("home", None)}})
    entry = d.hass.config_entries.async_entries.return_value[-1]
    manifest = entry.runtime_data.captain_connect.get_manifest()
    d.entities["input_select.mode"] = NS(id="mode", device_id=None, area_id=None)
    d.states["input_select.mode"] = NS(entity_id="input_select.mode", state="home", attributes={}, last_updated=NOW)
    caps = snapshot["rooms"][0]["capabilities"]
    caps["building.mode"][0]["source"] = dict(entity_id="input_select.mode", device_id=None, area_id="kitchen")

    def light():
        return next(p for p in d.manager.diagnostics()["partners"] if p["plugin_id"] == "light_captain")

    assert light()["status"] == "connected"
    caps["building.mode"][0]["mode"].update(value=None, quality="unavailable")
    assert (light()["status"], light()["error"]) == ("limited", "partial")
    caps["building.mode"][0]["mode"].update(value="home", quality="ok")
    caps["room.illuminance"][0]["source"] = dict(entity_id="input_select.mode", device_id=None, area_id="kitchen")
    assert light()["error"] == "conflict"

    binding = next(d.manager.bindings())
    manifest["status"] = "limited"
    assert cc.facade.partner(d.manager, binding, "lighting", cc.age)[1] == "permission"
    manifest["status"] = "ready"
    assert cc.facade.partner(d.manager, binding, "lighting", cc.age)[1] != "permission"
