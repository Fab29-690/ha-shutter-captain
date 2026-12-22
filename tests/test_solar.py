"""Solar 2.0 policy, controller, storage and radio queue with simulated HA states."""

import asyncio
from datetime import datetime, timedelta
import json
from pathlib import Path
from types import SimpleNamespace as NS
from unittest.mock import patch

import pytest

from test_close_delay import env as env, hub

solar = hub.solar


def test_documented_configuration():
    doc = (Path(__file__).parents[1] / "docs" / "SOLAR.md").read_text(encoding="utf-8")
    layer = json.loads(doc.split("```json")[1].split("```")[0])
    assert solar.valid(layer)
    rules = solar.resolve({}, {"solar_shutter": layer}, "living")
    assert not solar.in_window(rules["heat"], 95)
    assert solar.in_window(rules["heat"], 270)


def test_panel_schema():
    assert json.loads(Path(__file__).with_name("solar-schema.json").read_text()) == json.loads(
        json.dumps(solar.SCHEMA)
    )


@pytest.mark.parametrize(
    "facing,az,el,hit",
    [
        (90, 90, 10, True),
        (270, 90, 15, False),
        (270, 255, 25, True),
        (180, 180, 50, True),
        (0, 355, 10, True),
        (0, 45, 50, True),
        (0, 46, 10, False),
        (0, 0, 9.9, False),
        (0, 0, 50.1, False),
        (45, 60, 30, True),
        (135, 125, 30, True),
        (225, 225, 30, True),
        (315, 310, 30, True),
    ],
)
def test_solar_window(facing, az, el, hit):
    rule = dict(
        solar.DEFAULTS["heat"], enabled=True, facing=facing, width=90, low=10, high=50, outdoor="sensor.t"
    )
    result = solar.evaluate("heat", rule, (az, el), {"outdoor": 42}, {}, 0)
    assert result["active"] is hit


@pytest.mark.parametrize(
    "az,hit", [(314.9, False), (315, True), (360, True), (0, True), (45, True), (46, False)]
)
def test_north(az, hit):
    r = dict(direction="bounds", start=315, end=45)
    assert solar.in_window(r, az) is hit
    assert solar.in_window(dict(r, start=0, end=360), az)


@pytest.mark.parametrize(
    "invalid",
    [
        {"mode": "bad"},
        {"version": 4},
        {"heat": {"enabled": "true"}},
        {"heat": {"target": -1}},
        {"glare": {"target": 101}},
        {"glare": {"low": 60, "high": 40}},
        {"glare": {"outdoor": "sensor.out"}},
        {"heat": {"outdoor": "switch.lamp"}},
        {"heat": {"brightness": float("nan")}},
        {"glare": {"presence": "binary_sensor."}},
    ],
)
def test_invalid(invalid):
    assert not solar.valid(invalid)


def test_migration_and_layers():
    legacy = dict(
        cover_entity="cover.west", heat_protection=True, sun_mode="azimuth", light_entity="sensor.old"
    )
    new = solar.upgrade(legacy)
    assert solar.upgrade(new) is new and new == {**legacy, "solar_shutter": {"version": 2}}
    assert solar.resolve({}, new, "living") is None
    opts = dict(
        solar_global=dict(mode="v2", heat=dict(enabled=True, facing=0, outdoor="sensor.t")),
        solar_living=dict(heat=dict(target=40), glare=dict(enabled=True)),
    )
    cfg = dict(new, solar_shutter=dict(heat=dict(target=0), glare=dict(enabled=False)))
    r = solar.resolve(opts, cfg, "living")
    assert r["heat"]["enabled"] and r["heat"]["target"] == 0 and r["heat"]["facing"] == 0
    assert not r["glare"]["enabled"] and not r["heat"]["lux"]
    assert solar.resolve(opts, new, "living")["heat"]["target"] == 40
    assert solar.resolve(opts, dict(cfg, solar_shutter={"mode": "legacy"}), "living") is None
    assert solar.resolve(opts, dict(cfg, device_type="awning"), "living") is None


def configure(d, heat=None, glare=None):
    c = d.c
    d.now = d.now.replace(hour=12)
    d.h.options.update(sun_end_elevation=5, position_tolerance=2, wait_time=30)
    opts = dict(enabled=True, off_delay=0, interval=0)
    c.cfg.update(
        delay_enabled=False,
        solar_shutter=dict(
            mode="v2",
            heat={**opts, "outdoor": "sensor.temp", **(heat or {})},
            glare={**opts, **(glare or {})},
        ),
    )
    c._init_solar()
    assert c.solar_rules
    for key, raw, attrs in [
        ("sun.sun", "above_horizon", dict(azimuth=180, elevation=40)),
        ("sensor.temp", "35", {}),
        ("sensor.lux", "25000", {}),
        ("sensor.clouds", "20", {}),
        ("sensor.flux", "500", {}),
        ("weather.home", "sunny", {"temperature_unit": "°C"}),
        ("binary_sensor.motion", "on", {}),
    ]:
        d.states[key] = NS(entity_id=key, state=raw, last_updated=d.now, attributes=attrs)
    return c


def commands(d):
    return [call.args[2].get("position") for call in d.send.await_args_list]


def test_conflict_and_release(env):
    async def run(d):
        c = configure(d, glare=dict(presence="binary_sensor.motion"))
        await asyncio.gather(c.async_evaluate_sun(), c.async_evaluate_sun())
        assert c.solar_info["requests"] == {"heat": 20, "glare": 60}
        assert commands(d) == [20]
        d.feedback(20)
        d.states["sensor.temp"].state = "5"
        await c.async_evaluate_sun()
        assert c.solar_info["owner"] == "glare"
        d.feedback(60)
        d.states["binary_sensor.motion"].state = "off"
        await c.async_evaluate_sun()
        assert commands(d) == [20, 60, 80]
        assert c._solar_session is None
        assert c.solar_log[0]["command"] == 80

    asyncio.run(run(env))


@pytest.mark.parametrize(
    "heat,glare,target", [(True, False, 70), (False, True, 10), (True, True, 10), (False, False, None)]
)
def test_separate(env, heat, glare, target):
    c = configure(env, dict(enabled=heat, target=70), dict(enabled=glare, target=10))
    asyncio.run(c.async_evaluate_sun())
    assert commands(env) == ([] if target is None else [target])


def test_hysteresis_cloud_and_delay(env):
    async def run(d):
        c = configure(
            d,
            dict(
                lux="sensor.lux",
                clouds="sensor.clouds",
                off_delay=2,
                on_delay=1,
                radiation="sensor.flux",
                weather="weather.home",
            ),
            dict(enabled=False),
        )
        await c.async_evaluate_sun()
        assert c.solar_info["rules"]["heat"]["status"] == "on_delay"
        d.now += timedelta(minutes=1)
        await c.async_evaluate_sun()
        d.feedback(20)
        d.states["sensor.temp"].state = "29.5"
        d.states["sensor.lux"].state = "18000"
        await c.async_evaluate_sun()
        assert c.solar_info["rules"]["heat"]["status"] == "active"
        for cloud in ("80", "10", "90", "10"):
            d.now += timedelta(minutes=1)
            d.states["sensor.clouds"].state = cloud
            await c.async_evaluate_sun()
        assert commands(d) == [20]
        d.states["sensor.lux"].state = "17999"
        await c.async_evaluate_sun()
        d.now += timedelta(minutes=2)
        await c.async_evaluate_sun()
        assert commands(d) == [20, 80]

    asyncio.run(run(env))


@pytest.mark.parametrize(
    "release,target", [("previous", 80), ("open", 100), ("custom", 44), ("hold", None), ("auto", 92)]
)
def test_restart_return(env, release, target):
    async def run(d):
        c = configure(d, dict(release=release, custom=44), dict(enabled=False))
        c.cfg["open_level"] = 92
        await c.async_evaluate_sun()
        d.feedback(20)
        data = json.loads(json.dumps(c.as_store()))
        new = hub.ShutterController(d.h, "a", "Test", c.cfg)
        with patch.object(hub.dt_util, "parse_datetime", side_effect=datetime.fromisoformat):
            new.restore(data)
        d.states["sensor.temp"].state = "28"
        await new.async_evaluate_sun()
        assert commands(d) == ([20] if target is None else [20, target])
        assert new._solar_session is None

    asyncio.run(run(env))


@pytest.mark.parametrize(
    "block", ["manual", "door", "frost", "alarm", "lock", "privacy", "night", "automation"]
)
def test_block_in_queue(env, block):
    async def run(d):
        c = configure(d)
        async with d.h._cmd_lock:
            task = asyncio.create_task(c.async_evaluate_sun())
            await asyncio.sleep(0)
            assert c._solar_busy
            if block == "manual":
                c.manual = True
            if block == "frost":
                d.h.frost_locked = True
            if block == "door":
                d.door.state = "on"
            if block == "alarm":
                d.h.alarms_active["wind1"] = True
            if block == "lock":
                c.cfg["lock_entity"] = "binary_sensor.motion"
            if block == "privacy":
                c.cfg["privacy_entity"] = "binary_sensor.motion"
            if block == "night":
                c.desired_state = "down"
            if block == "automation":
                d.h.flags["master"] = False
        await task
        assert not commands(d) and not c._solar_session

    asyncio.run(run(env))


@pytest.mark.parametrize("value", ["unavailable", "unknown", "nan", "inf", "", "stale", "removed"])
def test_unknown_does_not_open_or_close(env, value):
    async def run(d):
        c = configure(d, glare={"enabled": False})
        old = d.states["sensor.temp"]
        if value == "removed":
            del d.states["sensor.temp"]
        elif value == "stale":
            old.last_updated -= timedelta(days=1)
        else:
            old.state = value
        await c.async_evaluate_sun()
        assert not commands(d)
        d.states["sensor.temp"] = NS(entity_id="sensor.temp", state="33", attributes={}, last_updated=d.now)
        await c.async_evaluate_sun()
        d.feedback(20)
        d.states["sensor.temp"] = old
        old.state = "unknown"
        await c.async_evaluate_sun()
        assert commands(d) == [20]

    asyncio.run(run(env))


def test_forecast_opt_in_and_age(env):
    c = configure(env, {"forecast_temp": True, "forecast_radiation": "sensor.flux"})
    with patch.object(env.h, "solar_forecast", wraps=env.h.solar_forecast) as read:
        assert c._solar_probe() == (True, True)
        read.assert_not_called()
        c.solar_rules["heat"]["forecast"] = True
        assert c._solar_probe() == (True, False)
        env.h.options["weather_entity"] = "weather.home"
        env.h.forecast = {"day": env.now.date().isoformat(), "max": 33}
        env.h._forecast_at = env.now.timestamp()
        assert c._solar_probe() == (True, True)
        env.h._forecast_at -= 8000
        assert c._solar_probe() == (True, False)


def test_scheduled_open_capped_and_night_wins(env):
    async def run(d):
        c = configure(d)
        c.desired_state = "down"
        d.feedback(0)
        await c.async_auto_open()
        assert commands(d) == [20]
        d.feedback(20)
        await c.async_auto_close()
        d.feedback(0)
        d.states["sensor.temp"].state = "5"
        await c.async_evaluate_sun()
        assert commands(d) == [20, 0]
        assert c.solar_info["block"] == "night"

    asyncio.run(run(env))


def test_changed_sun_while_queued(env):
    async def run(d):
        c = configure(d)
        async with d.h._cmd_lock:
            task = asyncio.create_task(c.async_evaluate_sun())
            await asyncio.sleep(0)
            d.states["sun.sun"] = NS(
                state="above_horizon", attributes=dict(azimuth=280, elevation=15), last_updated=d.now
            )
        await task
        assert commands(d) == []
        assert not c.solar_info["requests"]

    asyncio.run(run(env))


def test_known_manual_position_during_session(env):
    async def run(d):
        c = configure(d)
        await c.async_evaluate_sun()
        d.feedback(20)
        d.feedback(100)
        c._on_cover_change(
            NS(data=dict(old_state=NS(state="open", attributes={"current_position": 20}), new_state=d.cover))
        )
        assert c.manual and c._solar_session is None
        await c.async_evaluate_sun()
        assert commands(d) == [20]

    asyncio.run(run(env))


def test_unknown_sun_and_no_preview_side_effects(env):
    c = configure(env)
    env.h.sun_position = lambda *_: (180, 30)
    env.states["sun.sun"].state = "unavailable"
    assert c._solar_probe() == (False, False)
    sim = hub.operations.simulate(c, dict(time="13:00", outside=40, inside=23, lux=18000))
    assert sim["heat"] and sim["shade"] and sim["level"] == 20
    assert not c._solar_memory["heat"] and not c._solar_session
    assert not commands(env)


def test_fast_release_before_motor_feedback(env):
    async def run(d):
        c = configure(d, glare={"enabled": False})
        await c.async_evaluate_sun()
        d.states["sensor.temp"].state = "18"
        await c.async_evaluate_sun()
        assert c._solar_session and c.solar_info["block"] == "busy"
        d.feedback(20)
        await c.async_evaluate_sun()
        assert commands(d) == [20, 80]

    asyncio.run(run(env))


def test_no_delayed_start_after_sun_left(env):
    async def run(d):
        c = configure(d, {"off_delay": 10}, {"enabled": False})
        d.door.state = "on"
        await c.async_evaluate_sun()
        d.door.state = "off"
        d.states["sun.sun"] = NS(
            state="above_horizon", attributes=dict(azimuth=280, elevation=15), last_updated=d.now
        )
        await c.async_evaluate_sun()
        assert not commands(d)

    asyncio.run(run(env))


def test_no_repeat_on_missing_feedback(env):
    async def run(d):
        c = configure(d)
        await c.async_evaluate_sun()
        for _ in range(3):
            d.now += timedelta(minutes=1)
            await c.async_evaluate_sun()
        assert commands(d) == [20] and c.solar_info["block"] == "feedback"

    asyncio.run(run(env))


def test_daily_permission_opens_directly_to_solar_target(env):
    from test_day_control import change, setup

    async def run(d):
        c = configure(d)
        setup(d, "up")
        c.desired_state = "down"
        d.now += timedelta(hours=1)
        for key in ("sensor.temp", "sun.sun"):
            d.states[key].last_updated = d.now
        await c.async_scheduled("up")
        await c.async_evaluate_sun()
        assert c.day_pending and not commands(d)
        await change(d, "Auf")
        assert commands(d) == [20] and not c.day_pending

    asyncio.run(run(env))


def test_inherited_elevation_and_interior_sensor(env):
    options = dict(solar_global=dict(mode="v2", heat=dict(high=40)))
    assert not solar.valid_config(options, dict(solar_shutter=dict(heat=dict(low=45))))
    c = configure(env, {"indoor": "climate.room"})
    env.states["climate.room"] = NS(
        entity_id="climate.room", state="heat", last_updated=env.now, attributes=dict(current_temperature=22)
    )
    assert c._solar_probe() == (True, False)
    env.states["climate.room"].attributes.update(current_temperature=25)
    assert c._solar_probe() == (True, True)
    assert solar.temperature(86, "°F") == 30


def test_solar_master_and_interval(env):
    async def run(d):
        c = configure(d, {"interval": 5})
        await c.async_evaluate_sun()
        d.feedback(20)
        c.auto_heat = False
        await c.async_evaluate_sun()
        assert c.solar_info["block"] == "interval"
        d.now += timedelta(minutes=5)
        await c.async_evaluate_sun()
        d.feedback(60)
        c.auto_sun = False
        await c.async_evaluate_sun()
        assert commands(d) == [20, 60, 80]

    asyncio.run(run(env))


def test_own_condition_with_missing_entity_blocks_both(env):
    configure(env)
    env.c.cfg.update(cond_mode="sun", cond1_entity="binary_sensor.gone")
    _, results = env.c._solar_results({"heat": {}, "glare": {}})
    assert [r["failed"] for r in results.values()] == ["condition", "condition"]
    env.c.cfg.update(cond_mode="off")
    _, results = env.c._solar_results({"heat": {}, "glare": {}})
    assert all(r["active"] for r in results.values())


def test_setup_guide_layer_is_valid():
    """The layers the setup guide in the panel writes for a new shutter."""
    view = {"enabled": True, "direction": "window", "facing": 270, "width": 100}
    layer = {
        "version": 2,
        "mode": "v2",
        "heat": {**view, "target": 20, "outdoor": "weather.home", "outside": 30},
        "glare": {"enabled": False},
    }
    rules = solar.resolve({}, {"solar_shutter": layer}, "living")
    assert solar.valid_config({}, {"solar_shutter": layer})
    assert rules["heat"]["enabled"] and not rules["glare"]["enabled"]
    assert solar.sector(rules["heat"]) == (270, 50)
