"""Daily control policy and integration with the existing controller/queue."""

import asyncio
from datetime import datetime, timedelta
import json
from types import SimpleNamespace as NS
from unittest.mock import patch, Mock

import pytest

from test_close_delay import env as env, hub, TZ

day = hub.ws.day_control
ID = "input_select.house"
ROWS = {"Auf": "awake", "Gäste": "awake", "Bett": "asleep", "Ruhe": "asleep", "X": "ignore"}


def state(value, options=None):
    return NS(state=value, attributes={"options": list(ROWS) if options is None else options})


def config(**extra):
    return {"source": "own", "entities": {ID: ROWS}, "up": {"mode": "and"}, "down": {"mode": "and"}, **extra}


def setup(d, direction, mode="and", **kwargs):
    d.c.cfg.update(
        day_shutter=config(**{direction: dict(mode=mode, **kwargs)}),
        up_mode="brightness",
        down_mode="brightness",
        delay_enabled=False,
    )
    d.c._init_day()
    d.now = d.now.replace(hour=5 if direction == "up" else 17, minute=45)
    d.states[ID] = state("Bett" if direction == "up" else "Auf")
    d.feedback(0 if direction == "up" else 100)
    return d.c


async def change(d, value):
    old = d.states[ID]
    d.states[ID] = state(value)
    await d.c._day_event(NS(data={"entity_id": ID, "old_state": old, "new_state": d.states[ID]}))


@pytest.mark.parametrize("domain", day.DOMAINS)
@pytest.mark.parametrize(
    "value,role",
    [("on", "asleep"), ("off", "awake"), ("unknown", None), ("unavailable", None), ("other", None)],
)
def test_interpret(domain, value, role):
    rows = {"off": "awake", "on": "asleep"}
    assert day.interpret(domain + ".test", state(value, ["on", "off"]), rows) == role
    assert day.interpret(domain + ".test", None, rows) is None


def test_custom_states():
    for eid in (ID, "select.test", "sensor.test"):
        for value, role in ROWS.items():
            assert day.interpret(eid, state(value), ROWS) == (None if role == "ignore" else role)
    assert day.interpret(ID, state("Auf", ["Ruhe"]), ROWS) is None
    assert day.interpret("sensor.x", state("2.50"), {"2.50": "awake"}) == "awake"


@pytest.mark.parametrize("direction,yes,no", [("up", "awake", "asleep"), ("down", "asleep", "awake")])
def test_match(direction, yes, no):
    assert day.permission([yes, None], direction, "any") is True
    assert day.permission([yes, None], direction, "all") is None
    assert day.permission([no, None], direction, "all") is False
    assert day.permission([no, None], direction, "any") is None
    assert day.permission([yes, no], direction, "all") is False
    assert day.permission([yes, no], direction, "any") is True


def test_inherit():
    options = {"day_global": config(), "day_sleep": config(match="all")}
    assert day.resolve(options, {}, "sleep")[1]["match"] == "all"
    assert day.resolve(options, {}, "living")[0] == "global"
    options["day_sleep"] = {"source": "off"}
    assert day.resolve(options, {}, "sleep") == ("sleep", None)
    assert day.resolve(options, {"day_shutter": {"source": "global"}}, "sleep")[0] == "global"
    assert day.resolve(options, {"day_shutter": config()}, "sleep")[0] == "shutter"
    assert day.resolve(options, {"day_shutter": {"source": "off"}}, "living") == ("shutter", None)
    assert day.resolve({}, {}, None) == ("global", None)


@pytest.mark.parametrize(
    "bad",
    [
        {"source": "global"},
        {"entities": {}},
        {"match": "none"},
        {"up": {"start": "24:00"}},
        {"down": {"end": "07:00"}},
        {"down": {"start": "09:00"}},
        {"up": {"minimum": -1}},
        {"entities": {"cover.a": ROWS}},
        {"entities": {"switch.a": ROWS}},
        {"entities": {ID: {"on": ["asleep", "awake"]}}},
        {"entities": {ID: {"unavailable": "awake"}}},
        {"up": {"mode": "or", "deadline": "bypass"}},
        {"unknown": "awake"},
    ],
)
def test_validation(bad):
    assert not day.valid("day_global", config(**bad))
    assert hub.ws.coerce(hub.ws.GLOBAL_FIELDS["day_global"], config()) == config()


@pytest.mark.parametrize("direction", day.DIRECTIONS)
@pytest.mark.parametrize("mode", ["and", "only", "or"])
@pytest.mark.parametrize("before", [True, False])
def test_window_release_once(env, direction, mode, before):
    async def run(d):
        c = setup(d, direction, mode)
        desired = "Auf" if direction == "up" else "Bett"
        await c.async_day_check()
        if before:
            await change(d, desired)
        if mode != "only":
            await c.async_scheduled(direction)
        d.send.assert_not_awaited()
        d.now += timedelta(minutes=15)
        await c.async_day_check()
        if not before and mode != "or":
            d.send.assert_not_awaited()
            await change(d, desired)
        await c.async_scheduled(direction)
        await c.async_day_check()
        d.send.assert_awaited_once()
        assert c.day_info()[direction]["status"] == "released"

    asyncio.run(run(env))


@pytest.mark.parametrize("dname", day.DIRECTIONS)
@pytest.mark.parametrize("deadline", ["skip", "wait", "force"])
def test_deadline(env, dname, deadline):
    async def run(d):
        c = setup(d, dname, deadline=deadline, end="10:00" if dname == "up" else "01:00")
        await c.async_scheduled(dname)
        d.now += timedelta(hours=4, minutes=15) if dname == "up" else timedelta(hours=7, minutes=15)
        await c.async_day_check()
        assert d.send.await_count == int(deadline == "force")
        await change(d, "Auf" if dname == "up" else "Bett")
        assert d.send.await_count == int(deadline != "skip")

    asyncio.run(run(env))


@pytest.mark.parametrize("dname", day.DIRECTIONS)
def test_restart_and_flapping(env, dname):
    async def run(d):
        c = setup(d, dname, minimum=2, delay=5)
        await c.async_scheduled(dname)
        d.now += timedelta(hours=1)
        yes, no = ("Auf", "Bett") if dname == "up" else ("Bett", "Auf")
        await change(d, yes)
        assert c._day_cycles[dname]["status"] == "minimum"
        d.now += timedelta(minutes=2)
        await c.async_day_check()
        assert c._day_cycles[dname]["status"] == "delay"
        d.now += timedelta(minutes=4)
        await change(d, no)
        await change(d, yes)
        d.now += timedelta(minutes=2)
        await c.async_day_check()
        saved = json.loads(json.dumps(c.as_store()))
        fresh = hub.ShutterController(d.h, "a", "Door", c.cfg)
        fresh._opt = c._opt
        fresh.restore(saved)
        d.now += timedelta(minutes=4)
        await fresh.async_day_check()
        d.send.assert_not_awaited()
        d.now += timedelta(minutes=1)
        await fresh.async_day_check()
        await fresh.async_day_check()
        d.send.assert_awaited_once()
        changed = hub.ShutterController(d.h, "a", "Door", dict(c.cfg, day_shutter=config(match="all")))
        changed.restore(saved)
        assert not changed._day_cycles

    asyncio.run(run(env))


@pytest.mark.parametrize(
    "block",
    [
        "door",
        "alarm",
        "manual",
        "pause",
        "auto",
        "emergency",
        "privacy",
        "frost",
        "lock",
        "condition",
        "master",
        "heat",
    ],
)
def test_force_keeps_guards(env, block):
    async def run(d):
        c = setup(d, "up", deadline="force")
        await c.async_scheduled("up")
        if block == "door":
            d.door.state = "on"
        if block == "alarm":
            c.alarm = "wind1"
        if block == "manual":
            c.manual = True
        if block == "pause":
            await c.async_pause(None)
        if block == "auto":
            c.set_auto("up", False)
        if block == "emergency":
            d.h.emergency_active = True
        if block == "privacy":
            c.privacy_target = lambda: (10, None)
        if block == "frost":
            d.h.frost_by_temp = True
        if block == "lock":
            c._locked = lambda: True
        if block == "condition":
            c.cfg["cond_mode"] = "no_open"
            c.conditions_ok = lambda: True
        if block == "master":
            d.h.flags["master"] = False
        if block == "heat":
            c.cfg["heat_protection"] = True
            c._sun_wanted = lambda: (False, True)
        d.now = d.now.replace(hour=10)
        await c.async_day_check()
        d.send.assert_not_awaited()

    asyncio.run(run(env))


def test_handoff_to_evening_and_late_close(env):
    async def run(d):
        c = setup(d, "down")
        c.cfg.update(delay_enabled=True, delay_mode="and", delay_reopen=True, delay_level=75)
        d.states["person.a"].state = "home"
        await c.async_scheduled("down")
        await c.async_late_close()
        assert not c.delay_pending
        d.now += timedelta(hours=1)
        await change(d, "Bett")
        assert c.delay_pending and c._cycle.full
        d.send.assert_not_awaited()
        await d.change("light.tree", "off")
        d.send.assert_awaited_once()

    asyncio.run(run(env))


def test_open_stage(env):
    async def run(d):
        c = setup(d, "up")
        c.cfg.update(open2_enabled=True, open2_entity="binary_sensor.stage", open1_level=33)
        d.states["binary_sensor.stage"] = NS(state="off")
        d.now += timedelta(hours=1)
        await c.async_scheduled("up")
        await c.async_check_stages()
        d.send.assert_not_awaited()
        await change(d, "Auf")
        assert d.send.await_args.args[2]["position"] == 33
        d.feedback(33)
        d.states["binary_sensor.stage"].state = "on"
        await c.async_check_stages()
        assert d.send.await_args.args[2]["position"] == 100

    asyncio.run(run(env))


def test_initial_load_and_cleanup(env):
    async def run(d):
        c = setup(d, "up", "only")
        d.now += timedelta(hours=1)
        d.states[ID] = state("Auf")
        module = c._listen_day.__globals__
        cancel = Mock()
        with patch.dict(module, async_track_state_change_event=Mock(return_value=cancel)):
            c._listen_day()
            await c.async_day_check()
            await change(d, "Gäste")
            d.send.assert_not_awaited()
            c.async_stop()
            cancel.assert_called_once()

    asyncio.run(run(env))


@pytest.mark.parametrize("month,date,expected", [(3, 29, 3), (10, 25, 2)])
def test_dst(month, date, expected):
    now = datetime(2026, month, date, 1, 0, tzinfo=TZ)
    _, _, end, _ = day.window(config(down={"end": "02:30"}), "down", now)
    local = datetime.fromtimestamp(end, TZ)
    assert local.hour == expected and local.fold == 0
    assert local.minute == (0 if month == 3 else 30)


@pytest.mark.parametrize("event", ["door", "pause", "flap", "stop", "repeat", "late"])
def test_revalidate_queue(env, event):
    async def run(d):
        c = setup(d, "down", delay=2)
        await c.async_scheduled("down")
        d.now += timedelta(hours=1)
        await change(d, "Bett")
        d.now += timedelta(minutes=2)
        async with d.h._cmd_lock:
            task = asyncio.create_task(c.async_day_check())
            await asyncio.sleep(0)
            assert not task.done()
            if event == "door":
                d.door.state = "on"
            if event == "pause":
                await c.async_pause(None)
            if event == "flap":
                await change(d, "Auf")
                await change(d, "Bett")
            if event == "stop":
                c.async_stop()
            if event == "repeat":
                await c.async_scheduled("down")
            if event == "late":
                await c.async_late_close()
        await task
        assert d.send.await_count == int(event == "repeat")
        if event != "repeat":
            assert c.desired_level == 80
        await c.async_day_check()
        if event == "flap":
            d.send.assert_not_awaited()
            d.now += timedelta(minutes=2)
            await c.async_day_check()
        assert d.send.await_count == int(event in ("repeat", "flap", "late"))

    asyncio.run(run(env))


def test_arrival_after_day_release(env):
    async def run(d):
        c = setup(d, "down")
        c.cfg.update(delay_enabled=True, delay_mode="and", delay_reopen=True, delay_level=75)
        d.states["person.a"].state = "home"
        await c.async_scheduled("down")
        d.now += timedelta(hours=2)
        await change(d, "Bett")
        assert c.delay_pending
        await d.change("person.a", "not_home")
        d.feedback(0)
        await d.change("person.a", "home")
        await c.async_scheduled("down")
        assert [x.args[2]["position"] for x in d.send.await_args_list] == [0, 75]

    asyncio.run(run(env))


@pytest.mark.parametrize("mode", ["only", "and", "or"])
@pytest.mark.parametrize("unknown", ["skip", "regular", "wait"])
def test_unknown(env, mode, unknown):
    async def run(d):
        c = setup(d, "down", mode)
        c._day_config["unknown"] = unknown
        await c.async_scheduled("down")
        d.now += timedelta(hours=1)
        await change(d, "unavailable")
        assert d.send.await_count == int(unknown == "regular" or (mode == "or" and unknown == "wait"))
        await change(d, "Bett")
        assert d.send.await_count == int(unknown != "skip")

    asyncio.run(run(env))


@pytest.mark.parametrize("device", ["shutter", "awning", "garage", "roof_window"])
def test_legacy_or_special_device(env, device):
    c = env.c
    c.cfg.update(device_type=device, delay_enabled=False)
    if device != "shutter":
        c.cfg["day_shutter"] = config()
    c._init_day()
    assert not c._day_rules and "day_control" not in c.as_store()
    if device == "shutter":
        asyncio.run(c.async_scheduled("down"))
        env.send.assert_awaited_once()


def test_window_close_while_pending(env):
    async def run(d):
        c = setup(d, "down")
        d.now += timedelta(hours=1)
        c.pending = True
        c.desired_level = 0
        await c.async_scheduled("down")
        await c._window_closed()
        d.send.assert_not_awaited()
        await change(d, "Bett")
        d.feedback(0)
        await c.async_late_close()
        d.send.assert_awaited_once()

    asyncio.run(run(env))


def test_brightness_before_waking(env):
    async def run(d):
        c = setup(d, "up", delay=5)
        h = d.h
        h.options.update(brightness_delay=0, brightness_open=200, brightness_close=50, stagger=0)
        h.brightness = lambda: 245
        h.sun_position = lambda: (90, 2)
        h._brightness_since = dict.fromkeys(("high", "low"))
        h.shutters = {"a": c}
        h._later = Mock()
        h._check_brightness(d.now)
        await h._later.call_args.args[1]()
        assert c.brightness_done("up")
        d.now = d.now.replace(hour=7, minute=15)
        await change(d, "Auf")
        d.send.assert_not_awaited()
        d.now += timedelta(minutes=5)
        await c.async_day_check()
        d.send.assert_awaited_once()

    asyncio.run(run(env))


def test_tilt_only_keeps_height(env):
    async def run(d):
        c = setup(d, "up")
        c.cfg.update(open_keep_height=True, open_tilt=55)
        features = c._has_tilt.__globals__["CoverEntityFeature"]
        with patch.object(features, "SET_TILT_POSITION", 128):
            d.cover.attributes.update(supported_features=132, current_tilt_position=10)
            await c.async_scheduled("up")
            d.now += timedelta(hours=1)
            await change(d, "Auf")
            d.send.assert_awaited_once()
            assert d.send.await_args.args[1] == "set_cover_tilt_position"
            assert c.desired_level == 0

    asyncio.run(run(env))


def test_close_stage_entity(env):
    async def run(d):
        c = setup(d, "down")
        c.cfg.update(close1_entity="switch.trigger", close1_from="17:00", close_level=30,
                     close2_enabled=True, close2_entity="switch.stage", close2_level=0)
        d.states.update({"switch.trigger": state("on"), "switch.stage": state("off")})
        d.now += timedelta(hours=1)
        await c.async_check_stages()
        assert c.day_pending
        d.send.assert_not_awaited()
        await change(d, "Bett")
        d.feedback(30)
        d.states["switch.stage"] = state("on")
        await c.async_check_stages()
        await c.async_check_stages()
        assert [x.args[2]["position"] for x in d.send.await_args_list] == [30, 0]

    asyncio.run(run(env))


@pytest.mark.parametrize("mode", ["only", "and"])
def test_intermediate_timer_during_hold(env, mode):
    async def run(d):
        c = setup(d, "down", mode)
        c.cfg.update(intermediate=True, intermediate_level=45)
        d.h.shutters = {"a": c}
        d.h.options["stagger"] = 0
        d.h._later = Mock()
        await c.async_day_check()
        if mode == "and":
            await c.async_scheduled("down")
        d.now = d.now.replace(hour=22, minute=0)
        await d.h._on_intermediate_close(d.now)
        await d.h._later.call_args.args[1]()
        d.send.assert_not_awaited()
        assert c.day_info()["down"]["regular"] == (mode == "and")
        d.now += timedelta(minutes=15)
        await change(d, "Bett")
        d.send.assert_awaited_once()
        assert d.send.await_args.args[2]["position"] == 0

    asyncio.run(run(env))


def test_configured_area_and_sun_guard(env):
    async def run(d):
        c = setup(d, "up")
        c.cfg.update(day_shutter=None, area="sleep", up_mode="sleep_auto")
        d.h.options.update(day_global=config(), day_sleep=config(match="all"))
        c._init_day()
        assert c._day_source == "sleep"
        d.h.area_auto = lambda _: False
        d.now += timedelta(hours=1)
        await c.async_scheduled("up")
        assert not c.day_pending
        d.h.area_auto = lambda _: True
        await c.async_scheduled("up")
        assert c.day_pending
        c.cfg["heat_protection"] = False
        await c.async_evaluate_sun()
        assert not await c._send_position(50, source="sun_protect")
        assert not await c._send_position(75, source="connect_heat")
        d.send.assert_not_awaited()
        await change(d, "Auf")
        d.send.assert_awaited_once()

    asyncio.run(run(env))


def manual(c, reset="next_event"):
    original = c._opt
    c._opt = lambda key: reset if key == "manual_reset" else original(key)
    c.manual = True


async def permit(d, direction):
    """Regular trigger and resident permission inside the window."""
    await d.c.async_day_check()
    d.now += timedelta(hours=1, minutes=30)
    await d.c.async_scheduled(direction)
    await change(d, "Auf" if direction == "up" else "Bett")


@pytest.mark.parametrize("direction", day.DIRECTIONS)
def test_manual_ends_with_the_permitted_move(env, direction):
    async def run(d):
        c = setup(d, direction)
        manual(c)
        await c.async_day_check()
        d.now += timedelta(hours=1, minutes=30)
        await c.async_scheduled(direction)
        assert c.manual, "nobody is awake or asleep yet"
        d.send.assert_not_awaited()
        await change(d, "Auf" if direction == "up" else "Bett")
        assert not c.manual and c._day_cycles[direction]["done"] == "released"
        d.send.assert_awaited_once()

    asyncio.run(run(env))


@pytest.mark.parametrize("reset,paused", [("never", False), ("timeout", False), ("next_event", True)])
@pytest.mark.parametrize("direction", day.DIRECTIONS)
def test_manual_that_stays_catches_up_on_resume(env, direction, reset, paused):
    async def run(d):
        c = setup(d, direction)
        manual(c, reset)
        c.paused = paused
        c.desired_level, c.desired_state = (0, "down") if direction == "up" else (100, "up")
        await permit(d, direction)
        d.send.assert_not_awaited()
        assert c.manual and c._day_cycles[direction]["done"] == "manual"
        await c.async_resume()
        assert d.send.await_args.args[2]["position"] == (100 if direction == "up" else 0)

    asyncio.run(run(env))


@pytest.mark.parametrize("paused", [False, True])
def test_manual_stays_while_the_automation_is_off(env, paused):
    async def run(d):
        c = setup(d, "up")
        manual(c)
        c.paused = paused
        c.desired_level, c.desired_state = 0, "down"
        c.auto_up = False
        await permit(d, "up")
        assert c.manual and c._day_cycles["up"]["done"] == "automation"
        assert c.desired_level == 0, "resuming must not open either"
        d.send.assert_not_awaited()

    asyncio.run(run(env))


@pytest.mark.parametrize("value", ["unavailable", "unknown"])
@pytest.mark.parametrize("direction", day.DIRECTIONS)
def test_missing_contact_opens_but_never_closes(env, direction, value):
    async def run(d):
        c = setup(d, direction)
        d.door.state = value
        await permit(d, direction)
        assert d.send.await_count == (direction == "up")
        if direction == "down":
            assert c._day_cycles["down"]["status"] == "safety"
            d.door.state = "off"
            await c.async_day_check()
            d.send.assert_awaited_once()

    asyncio.run(run(env))


def test_open_contact_holds_even_if_the_other_is_missing(env):
    async def run(d):
        c = setup(d, "up")
        c.cfg["tilt_entity"] = "binary_sensor.tilt"
        d.states["binary_sensor.tilt"] = NS(state="on")
        d.door.state = "unavailable"
        await permit(d, "up")
        d.send.assert_not_awaited()
        d.states["binary_sensor.tilt"].state = "unavailable"
        d.door.state = "on"
        await c.async_day_check()
        d.send.assert_not_awaited()

    asyncio.run(run(env))


def test_missed_opening_of_issue_5(env):
    """Manual since the evening, contact offline, resident awake: the opening must still happen."""

    async def run(d):
        c = setup(d, "up", deadline="force")
        manual(c)
        d.door.state = "unavailable"
        await permit(d, "up")
        assert not c.manual and d.send.await_args.args[2]["position"] == 100

    asyncio.run(run(env))


def test_manual_released_but_open_door_waits(env):
    async def run(d):
        c = setup(d, "up")
        manual(c)
        d.door.state = "on"
        await permit(d, "up")
        assert not c.manual and c._day_cycles["up"]["status"] == "safety"
        d.send.assert_not_awaited()
        d.door.state = "off"
        await c.async_day_check()
        d.send.assert_awaited_once()

    asyncio.run(run(env))


@pytest.mark.parametrize("action", ["resume", "group"])
@pytest.mark.parametrize("direction", day.DIRECTIONS)
def test_pause_inside_the_window_keeps_the_day_alive(env, direction, action):
    """Held by hand before the daily move, released later: the automation catches up on it."""

    async def run(d):
        c = setup(d, direction)
        c.desired_level, c.desired_state = (0, "down") if direction == "up" else (100, "up")
        await c.async_day_check()
        d.now += timedelta(minutes=30)
        await c.async_pause(None)
        assert not c._day_cycles[direction].get("done")
        d.now += timedelta(hours=1)
        await c.async_scheduled(direction)
        await change(d, "Auf" if direction == "up" else "Bett")
        d.send.assert_not_awaited()
        assert c.paused and c._day_cycles[direction]["done"] == "manual"
        d.now += timedelta(hours=5)
        await (c.async_resume() if action == "resume" else c.async_command("auto"))
        assert d.send.await_args.args[2]["position"] == (100 if direction == "up" else 0)

    asyncio.run(run(env))


@pytest.mark.parametrize("action", ["resume", "group"])
def test_resume_before_the_opening_still_opens(env, action):
    async def run(d):
        c = setup(d, "up")
        c.desired_level, c.desired_state = 0, "down"
        await c.async_day_check()
        d.now += timedelta(minutes=30)
        await c.async_pause(None)
        await (c.async_resume() if action == "resume" else c.async_command("auto"))
        d.send.reset_mock()
        d.now += timedelta(hours=1)
        await c.async_scheduled("up")
        await change(d, "Auf")
        assert d.send.await_args.args[2]["position"] == 100

    asyncio.run(run(env))


@pytest.mark.parametrize("paused", [False, True])
def test_evening_with_close_delay_and_day_control(env, paused):
    """Daily control hands over to the close delay: manual mode ends, a pause stays."""

    async def run(d):
        c = setup(d, "down")
        c.cfg.update(delay_enabled=True)
        manual(c)
        c.paused = paused
        await permit(d, "down")
        d.send.assert_not_awaited()
        assert c.manual is paused
        d.now = d.now.replace(hour=22, minute=30)
        await c.async_check_delay()
        assert d.send.await_count == (not paused)
        if paused:
            await c.async_resume()
        assert d.send.await_args.args[2]["position"] == 0

    asyncio.run(run(env))
