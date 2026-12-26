"""Official weather warnings: reading the entities and protecting awnings, roof windows and shutters."""

import asyncio
from datetime import datetime, timedelta
import json
from pathlib import Path
from types import SimpleNamespace as NS

import pytest

from test_close_delay import START, TZ, env as env, hub

storm = hub.storm
HOUR = timedelta(hours=1)


def entity(state, domain="sensor", name="Test", **attributes):
    return NS(state=state, domain=domain, name=name, attributes=attributes)


def dwd(*warnings):
    attributes = {"warning_count": len(warnings)}
    for n, (name, level, start, end, *text) in enumerate(warnings, 1):
        p = f"warning_{n}_"
        attributes |= {p + "name": name, p + "level": level, p + "start": start, p + "end": end,
                       p + "headline": "Amtliche WARNUNG vor " + name, p + "description": text[0] if text else ""}
    return entity(str(max((w[1] for w in warnings), default=0)), **attributes)


@pytest.mark.parametrize("name,kinds", [
    ("STURMBÖEN", ("wind",)),
    ("STARKES GEWITTER", ("thunderstorm",)),
    ("SCHWERES GEWITTER mit ORKANBÖEN, HEFTIGEM STARKREGEN und HAGEL", storm.KINDS),
    ("DAUERREGEN", ("rain",)),
    ("FROST", ()), ("HITZE", ()), ("NEBEL", ()), ("GLÄTTE", ()), ("LEICHTER SCHNEEFALL", ()),
])
def test_dwd_kinds(name, kinds):
    rows = storm.read(dwd((name, 2, START, START + HOUR)), TZ)
    assert (rows[0].kinds if rows else ()) == kinds


def test_dwd_details():
    rows = storm.read(dwd(
        ("STARKES GEWITTER", 2, START, START + HOUR, "Dabei gibt es kleinkörnigen Hagel."),
        ("STURMBÖEN", 2, START.isoformat(), START.isoformat(), "Achtung"),
    ), TZ)
    assert rows[0].kinds == ("thunderstorm", "hail") and rows[0].level == 2
    assert rows[0].end - rows[0].start == 3600 and rows[1].start == START.timestamp()
    assert storm.read(dwd()) == []
    assert storm.read(entity("unavailable")) is None and storm.read(None) is None
    assert storm.read(entity("2", warning_count="kaputt")) == []


def test_other_sources():
    alarm = entity("on", "binary_sensor", awareness_level="3; orange; Severe", awareness_type="1; Wind",
                   event="Vindvarsel", onset="2026-12-22T18:00:00+01:00", expires="2026-12-22T21:00:00+01:00")
    row = storm.read(alarm)[0]
    assert (row.kinds, row.level, row.end - row.start) == (("wind",), 3, 10800)
    assert storm.read(entity("off", "binary_sensor", awareness_level="3")) == []
    row = storm.read(entity("orange", type="thunderstorm", start="2026-12-22T18:00:00", end="2026-12-22T19:00:00"), TZ)[0]
    assert "thunderstorm" in row.kinds and row.level == 3 and row.start == START.timestamp()
    assert storm.read(entity("yellow", type="heat")) == [] and storm.read(entity("none")) == []
    assert storm.read(entity("on", "input_boolean"))[0].kinds == storm.KINDS
    assert storm.read(entity("off", "input_boolean")) == []


def test_unreadable_sources_never_warn():
    """NINA only tells that there is some warning, for example a flood or a bomb disposal."""
    nina = entity("on", "binary_sensor", id="mow.1")
    assert storm.read(nina) == [] and not storm.readable(nina)
    count = entity("3")
    assert storm.read(count) == [] and not storm.readable(count)
    assert storm.readable(entity("unavailable")) and storm.readable(dwd())


def watch(d, device="awning", state=None, **options):
    c = d.c
    c.cfg.update(device_type=device, window_entity=None, close_level=0, hail_action="off")
    c._init_delay()
    d.h.options.update({"warning_enabled": True, "warning_entities": ["sensor.w"], "warning_level": "2",
                        "warning_lead": 30, "warning_awnings": True, "warning_roofs": True, **options})
    d.states["sensor.w"] = state or dwd()
    d.h.shutters = {"a": c}
    d.h.async_update = d.h.async_save = lambda: None
    tasks = []
    d.h.hass.async_create_task = lambda job: tasks.append(asyncio.ensure_future(job))
    d.h.storm = storm.StormWatch(d.h)

    async def update():
        d.h.storm.update()
        while tasks:
            await tasks.pop(0)

    d.update = update
    return c


def sent(d):
    return [x.args[2]["position"] for x in d.send.await_args_list]


def warn(level=2, after=0, hours=2, name="STURMBÖEN"):
    return dwd((name, level, START + timedelta(minutes=after), START + timedelta(hours=hours)))


@pytest.mark.parametrize("device,reason", [("awning", "awning_warning"), ("roof_window", "roof_warning")])
@pytest.mark.parametrize("mode", ["auto", "manual", "paused", "off"])
def test_protects_before_the_storm(env, device, reason, mode):
    async def run(d):
        c = watch(d, device, warn(after=45))
        c.manual, c.paused = mode in ("manual", "paused"), mode == "paused"
        d.h.flags["master"] = mode != "off"
        await d.update()
        assert sent(d) == [] and d.h.storm.info()["coming"]
        d.now += timedelta(minutes=15)
        await d.update()
        assert sent(d) == [0] and c.reason == reason
        await d.update()
        assert sent(d) == [0], "once per warning"
        d.feedback(60)
        await d.update()
        assert sent(d) == [0], "opened by hand meanwhile"
        d.now += timedelta(minutes=1)
        d.states["sensor.w"] = warn(3)
        await d.update()
        assert sent(d) == [0, 0], "a stronger warning counts again"

    asyncio.run(run(env))


@pytest.mark.parametrize("state,options", [
    (warn(1), {}), (warn(2), {"warning_level": "3"}), (warn(), {"warning_enabled": False}),
    (warn(), {"warning_awnings": False}), (warn(hours=0), {}), (warn(name="FROST"), {}), (entity("unavailable"), {}),
])
def test_nothing_happens(env, state, options):
    async def run(d):
        watch(d, "awning", state, **options)
        await d.update()
        assert sent(d) == []

    asyncio.run(run(env))


def test_awning_stays_in_and_comes_back(env):
    async def run(d):
        c = watch(d, "awning", warn())
        await d.update()
        d.feedback(0)
        c._sun_wanted = lambda: (True, False)
        c.auto_sun = True
        d.h.awning_guard = lambda: None
        await c._evaluate_awning()
        assert sent(d) == [0] and c.reason == "awning_warning"
        d.now += 3 * HOUR
        await d.update()
        assert c._warned is None and d.h.storm.info()["active"] == []
        c.cfg["sun_start_delay"] = 0
        d.h.awning_retracted_on = None
        await c._evaluate_awning()
        assert len(sent(d)) == 2

    asyncio.run(run(env))


def test_silent_source_keeps_the_warning(env):
    async def run(d):
        watch(d, "awning", warn())
        await d.update()
        d.states["sensor.w"] = entity("unavailable")
        d.now += HOUR
        await d.update()
        assert d.h.storm.active and d.h.storm.info()["silent"] == ["sensor.w"]
        saved = json.loads(json.dumps(d.h.storm.store()))
        d.h.storm = storm.StormWatch(d.h, saved)
        await d.update()
        assert d.h.storm.active and d.h.storm.since == saved["since"], "a restart is no new warning"
        d.now += HOUR
        await d.update()
        assert not d.h.storm.active

    asyncio.run(run(env))


@pytest.mark.parametrize("bad", [None, [], "x", {"since": "x", "kinds": 3, "sources": {"a": [1.0, [[1, 2]]], "b": 1}}])
def test_damaged_storage(env, bad):
    if isinstance(bad, dict):
        bad = dict(bad, kinds="wind")
    assert storm.StormWatch(env.h, bad).active == []


def test_offline_cover_is_retried(env):
    async def run(d):
        c = watch(d, "awning", warn())
        online, d.states["cover.a"] = d.states["cover.a"], NS(state="unavailable", attributes={})
        await d.update()
        assert sent(d) == [] and c._warned is None
        d.states["cover.a"] = online
        await d.update()
        assert sent(d) == [0]

    asyncio.run(run(env))


HAIL = "GEWITTER mit HAGEL"


@pytest.mark.parametrize("action,level", [("up", 100), ("down", 0)])
def test_hail(env, action, level):
    async def run(d):
        c = watch(d, "shutter", warn(name=HAIL))
        c.cfg["hail_action"] = action
        d.feedback(50)
        c.desired_level, c.desired_state = 50, "sun_protect"
        await d.update()
        assert sent(d) == [level] and c.state == "hail" and c.alarm == "hail"
        assert d.h.alarms_for(c) == ["hail"]
        d.feedback(level)
        d.now += 3 * HOUR
        await d.update()
        assert sent(d) == [level, 50] and c.alarm is None

    asyncio.run(run(env))


def test_hail_off_blocks_nothing(env):
    async def run(d):
        c = watch(d, "shutter", warn(name=HAIL))
        other = NS(hail_action="up", alarm="hail", device_type="shutter", async_alarm_changed=c.async_alarm_changed)
        d.h.shutters["b"] = other
        await d.update()
        assert d.h.alarms_active["hail"] and c.alarm is None and sent(d) == []
        assert d.h.alarms_for(c) == [] and "alarm" not in hub.ShutterController._day_unsafe.__globals__["coordination"].safety_blocks(c)

    asyncio.run(run(env))


def test_hail_never_closes_an_open_door(env):
    async def run(d):
        c = watch(d, "shutter", warn(name=HAIL))
        c.cfg.update(hail_action="down", window_entity="binary_sensor.door")
        d.door.state = "on"
        d.feedback(100)
        await d.update()
        assert sent(d) == []

    asyncio.run(run(env))


def test_command_overrules_hail_until_the_next_one(env):
    async def run(d):
        c = watch(d, "shutter", warn(name=HAIL))
        c.cfg["hail_action"] = "up"
        d.feedback(50)
        await d.update()
        await c.async_command("close")
        assert sent(d) == [100, 0] and c.alarm is None
        await d.update()
        fresh = hub.ShutterController(d.h, "a", "Door", c.cfg)
        fresh.restore(json.loads(json.dumps(c.as_store())))
        assert not fresh._alarm_enabled("hail")
        d.states["sensor.w"] = dwd()
        await d.update()
        d.now += HOUR
        d.feedback(0)
        d.states["sensor.w"] = warn(name=HAIL)
        await d.update()
        assert sent(d)[-1] == 100

    asyncio.run(run(env))


def test_wind_sensor_goes_before_hail(env):
    async def run(d):
        c = watch(d, "shutter", warn(name=HAIL))
        c.cfg.update(hail_action="down", alarm_wind1=True)
        c.alarm = "wind1"
        d.h.alarms_active["wind1"] = True
        d.feedback(100)
        await d.update()
        assert c.alarm == "wind1" and sent(d) == []
        d.h.alarms_active["wind1"] = False
        await c.async_alarm_changed("wind1", False)
        assert c.alarm == "hail" and sent(d) == [0]

    asyncio.run(run(env))


def test_off_by_default():
    assert hub.GLOBAL_DEFAULTS["warning_enabled"] is False
    assert hub.SHUTTER_DEFAULTS["hail_action"] == "off"
    assert datetime.fromtimestamp(START.timestamp(), TZ) == START


@pytest.mark.parametrize("language", ["de", "en"])
def test_every_choice_has_a_label(language):
    """Panel and dialogs would otherwise show the raw value, such as "2" or "up"."""
    base = Path(__file__).parents[1] / "custom_components" / "shutter_captain" / "translations"
    labels = json.loads((base / f"{language}.json").read_text("utf8"))["selector"]
    for sections in (hub.ws.GLOBAL_SECTIONS, hub.ws.SHUTTER_SECTIONS):
        for field in (f for fields in sections.values() for f in fields if f.kind == "select"):
            head, _, rest = field.key.partition("_")
            key = rest if head in ("living", "sleep", "children") else field.key
            assert set(labels.get(key, {}).get("options", ())) >= set(field.options), key
