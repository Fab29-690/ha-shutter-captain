"""Close policy, real controller and simulated HA queue. No devices or network required."""

import asyncio
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace as NS
from unittest.mock import Mock, patch
from zoneinfo import ZoneInfo

import pytest

import test_dispatch

hub = test_dispatch.hub
policy = hub.ws.close_delay
TZ = ZoneInfo("Europe/Berlin")
START = datetime(2026, 12, 22, 18, tzinfo=TZ)
BASE = dict(
    hub.SHUTTER_DEFAULTS,
    delay_enabled=True,
    delay_entity="light.tree",
    delay_people=["person.a", "person.b"],
    delay_latest="22:30:00",
)


def inputs(mode="entity", entity="on", a="home", b="not_home", match="any"):
    return policy.signals(
        dict(BASE, delay_mode=mode, delay_match=match), {"light.tree": entity, "person.a": a, "person.b": b}
    )


@pytest.mark.parametrize(
    "mode,entity,a,b,match,hold",
    [
        ("entity", "on", "not_home", "not_home", "any", True),
        ("entity", "unknown", "home", "home", "any", False),
        ("presence", "off", "home", "unavailable", "any", True),
        ("presence", "on", "home", "unavailable", "all", False),
        ("presence", "off", "home", "home", "all", True),
        ("and", "off", "home", "home", "all", False),
        ("and", "on", "home", "home", "all", True),
        ("and", "on", "work", "not_home", "any", False),
        ("or", "unavailable", "home", "not_home", "any", True),
        ("or", "on", "not_home", "work", "any", True),
        ("or", "unknown", "unavailable", "unknown", "any", False),
    ],
)
def test_modes(mode, entity, a, b, match, hold):
    assert inputs(mode, entity, a, b, match).hold is hold


def test_validation():
    assert policy.valid(BASE)
    assert not policy.valid(dict(BASE, delay_entity=None))
    assert not policy.valid(dict(BASE, delay_mode="presence", delay_people=[]))
    assert not policy.valid(dict(BASE, delay_mode="and", delay_people=["light.bad"]))
    assert policy.valid(dict(BASE, delay_enabled=False, delay_entity=None))
    assert policy.present("zone.home", "2")
    assert policy.present("zone.home", "unavailable") is None
    assert policy.Cycle.load({"start": "bad", "latest": 0}) is None


def test_midnight_and_dst():
    assert policy.deadline(START, "00:15") == datetime(2026, 12, 23, 0, 15, tzinfo=TZ)
    assert policy.deadline(START.replace(hour=23), "22:00") < START.replace(hour=23)
    spring = policy.deadline(datetime(2026, 3, 28, 21, tzinfo=TZ), "02:30")
    assert spring == datetime(2026, 3, 29, 3, tzinfo=TZ)
    fall = policy.deadline(datetime(2026, 10, 24, 20, tzinfo=TZ), "02:30")
    assert fall.astimezone(UTC) == datetime(2026, 10, 25, 0, 30, tzinfo=UTC)
    cycle = policy.Cycle(fall.timestamp() - 3600, fall.timestamp())
    assert policy.decide(cycle, inputs(), fall.replace(fold=1, minute=5), 0)[0] == "deadline"
    before = spring - timedelta(hours=1, minutes=5)
    cycle = policy.Cycle(before.timestamp(), spring.timestamp() + 3600)
    _, release = policy.decide(cycle, inputs(entity="off"), before, 10)
    assert datetime.fromtimestamp(release, TZ).strftime("%H:%M") == "03:05"


@pytest.fixture
def env():
    case = test_dispatch.DispatchTests()
    case.setUp()
    h = case.setup_studio()
    h.entry.entry_id = "local"
    h.alarms_active = dict.fromkeys(("fire", "rain", "wind1", "wind2", "frost"), False)
    h.emergency_active = h.frost_by_temp = False
    h.options.update(min_minutes_since_move=0)
    h.sun_position = lambda *_: (180, -12)
    c = case.c
    c.cfg.update(
        BASE,
        cover_entity="cover.a",
        window_entity="binary_sensor.door",
        window_profile="custom",
        lockout="open",
        up_mode="sun",
        down_mode="sun",
        verify_move=False,
    )
    c.desired_level = 80
    c.state = c.desired_state = "up"
    states = {
        "cover.a": case.cover,
        "binary_sensor.door": case.door,
        "light.tree": NS(state="on", domain="light"),
        "person.a": NS(state="not_home"),
        "person.b": NS(state="not_home"),
    }
    h.hass.states.get.side_effect = states.get
    d = NS(c=c, h=h, now=START, send=case.send, states=states, door=case.door, cover=case.cover)

    def feedback(pos):
        old = NS(state=case.cover.state, attributes=dict(case.cover.attributes))
        case.cover.attributes["current_position"] = pos
        case.cover.state = "open" if pos else "closed"
        c._observe_evening_motion(old, case.cover)
        c._command_until = None

    d.feedback = feedback

    async def change(eid, value):
        old = states[eid]
        states[eid] = NS(state=value)
        await c._delay_input(NS(data=dict(entity_id=eid, old_state=old, new_state=states[eid])))

    d.change = change
    with (
        patch.object(hub.dt_util, "now", side_effect=lambda: d.now),
        patch.object(hub.dt_util, "utcnow", side_effect=lambda: d.now.astimezone(UTC)),
    ):
        yield d


def test_hold_release_grace_and_late_close(env):
    async def run(d):
        c = d.c
        c.cfg.update(delay_minutes=10, intermediate=True)
        await c.async_scheduled("down")
        assert c.info()["close_delay"]["status"] == "entity"
        await c.async_late_close()
        await c.async_full_close()
        await c._window_closed()
        await d.change("light.tree", "off")
        assert c.delay_info()["status"] == "grace"
        d.now += timedelta(minutes=5)
        await d.change("light.tree", "on")
        d.now += timedelta(minutes=6)
        await c.async_check_delay()
        assert c.desired_level == 80
        d.send.assert_not_awaited()
        await d.change("light.tree", "off")
        d.now += timedelta(minutes=10)
        await c.async_check_delay()
        await c.async_scheduled("down")
        d.send.assert_awaited_once()
        assert d.send.await_args.args[2]["position"] == 0

    asyncio.run(run(env))


HOUSE = "input_select.hausstatus"
OPTIONS = ["Zuhause", "Gäste", "Urlaub", "Abwesend"]


MAPPING = {HOUSE: dict(zip(OPTIONS, ("home", "home", "away", "away"), strict=True))}
SECOND = "select.controller"
OTHER = {**MAPPING, SECOND: {"Zuhause": "away", "x, y": "home", "pause": "ignore"}}


def test_native_assignment_conflict_and_removed_values():
    with pytest.raises(ValueError, match="presence_conflict"):
        policy.assign_options({}, OPTIONS, {"home": ["Gäste"], "away": ["Gäste"]})
    with pytest.raises(ValueError, match="presence_conflict"):
        policy.assign_options({}, OPTIONS, {"away": ["not in options"]})
    groups = {"home": ["Gäste", "Zuhause"], "away": ["Urlaub"], "ignore": ["Abwesend"]}
    result = policy.assign_options({"missing": "home"}, OPTIONS, groups)
    assert result == {**MAPPING[HOUSE], "Abwesend": "ignore", "missing": "home"}


def test_select_restart_does_not_count_as_arrival(env):
    async def run(d):
        c = d.c
        c.cfg.update(delay_people=[SECOND], delay_mode="presence", delay_mapping=OTHER, delay_reopen=True)
        choices = list(OTHER[SECOND])
        old = d.states[SECOND] = house_source("Zuhause", choices)
        await c.async_scheduled("down")
        d.feedback(0)
        fresh = hub.ShutterController(d.h, "a", "Door", c.cfg)
        fresh._opt = c._opt
        fresh.restore(c.as_store())
        new = d.states[SECOND] = house_source("x, y", choices)
        await fresh._delay_input(NS(data=dict(entity_id=SECOND, old_state=old, new_state=new)))
        assert fresh.presence_diagnostics()[SECOND]["suppressed"] == "no_confirmed_close"
        d.send.assert_awaited_once()

    asyncio.run(run(env))


def test_preview_upgrade():
    cfg = dict(BASE, delay_mode="and", delay_people=[HOUSE], delay_absent="Urlaub, Abwesend")
    source = NS(attributes={"options": OPTIONS})
    migrated = policy.upgrade(cfg, {HOUSE: source}.get)
    assert migrated["delay_mapping"] == MAPPING
    assert policy.upgrade(migrated, lambda _: None) == migrated
    assert policy.upgrade(cfg, lambda _: None) == cfg
    assert policy.upgrade(BASE, lambda _: None) == BASE


@pytest.mark.parametrize("bad", [
    {HOUSE: {"A": ["home", "away"]}}, {HOUSE: {"B": "bad"}}, {HOUSE: {"unknown": "home"}},
    {"person.a": {"A": "home"}}, {SECOND: []}, "invalid",
])
def test_invalid_mapping(bad):
    assert not policy.valid(dict(BASE, delay_mapping=bad))
    with patch.object(hub.ws.vol, "Invalid", ValueError), pytest.raises(ValueError, match="invalid_delay"):
        hub.ws.coerce(hub.ws.SHUTTER_FIELDS["delay_mapping"], bad)


@pytest.mark.parametrize("state,expected", [
    ("Zuhause", True), ("Gäste", True), ("Urlaub", False), ("Abwesend", False),
    ("new", None), ("unknown", None), ("unavailable", None), (None, None),
])
def test_custom_states(state, expected):
    assert policy.present(HOUSE, state, MAPPING) is expected
    assert policy.present(SECOND, "Zuhause", OTHER) is False
    assert policy.present(SECOND, "pause", OTHER) is None
    assert policy.present(SECOND, "x, y", OTHER) is True


def test_mixed_presence():
    cfg = dict(BASE, delay_mode="and", delay_people=[HOUSE, SECOND, "person.a", "binary_sensor.a"],
               delay_mapping=OTHER)
    assert policy.valid(cfg)
    assert hub.ws.coerce(hub.ws.SHUTTER_FIELDS["delay_mapping"], OTHER) == OTHER
    states = {HOUSE: "Gäste", SECOND: "Zuhause", "person.a": "not_home",
              "binary_sensor.a": "on", "light.tree": "on"}
    assert policy.signals(cfg, states).hold
    cfg["delay_match"] = "all"
    assert policy.signals(cfg, states).presence is False
    states.update({SECOND: "x, y", "person.a": "home"})
    assert policy.signals(cfg, states).hold
    states["light.tree"] = "off"
    assert not policy.signals(cfg, states).hold
    assert policy.signals(dict(cfg, delay_mode="or"), states).hold
    states[SECOND] = "pause"
    assert policy.signals(cfg, states).presence is None
    assert not policy.signals(cfg, states).uncertain
    assert policy.signals(dict(cfg, delay_mode="presence"), states).uncertain


def house_source(value, choices=OPTIONS):
    return NS(state=value, attributes={"options": choices})


async def house_change(d, value, choices=OPTIONS):
    old = d.states.get(HOUSE)
    new = d.states[HOUSE] = house_source(value, choices)
    await d.c._delay_input(NS(data=dict(entity_id=HOUSE, old_state=old, new_state=new)))


def test_house_status_dispatch(env):
    async def run(d):
        c = d.c
        assert "delay_mapping" not in c._delay_key()
        c.cfg.update(delay_people=[HOUSE], delay_mapping=MAPPING,
                     delay_mode="and", delay_reopen=True, delay_level=75)
        assert c._delay_ids() == [HOUSE, "light.tree"]
        d.states[HOUSE] = house_source("Zuhause")
        await c.async_scheduled("down")
        await house_change(d, "Gäste")
        await house_change(d, "new", [*OPTIONS, "new"])
        assert c.presence_diagnostics()[HOUSE]["unmapped"] == ["new"]
        assert c._signals().presence is None
        d.send.assert_not_awaited()
        await house_change(d, "Urlaub")
        d.feedback(0)
        for value in ("Abwesend", "unavailable", "Zuhause", "Urlaub", "Abwesend"):
            await house_change(d, value)
        d.send.assert_awaited_once()
        await house_change(d, "Gäste")
        assert c.presence_diagnostics()[HOUSE]["transition"] == "arrival"
        assert c.presence_diagnostics()[HOUSE]["suppressed"] is None
        await house_change(d, "Zuhause")
        assert [x.args[2]["position"] for x in d.send.await_args_list] == [0, 75]

    asyncio.run(run(env))


@pytest.mark.parametrize("block", ["manual", "deadline", "auto_up", "unknown"])
def test_house_status_no_reopening(env, block):
    async def run(d):
        c = d.c
        c.cfg.update(delay_people=[HOUSE], delay_mapping=MAPPING, delay_mode="presence", delay_reopen=True)
        d.states[HOUSE] = house_source("Urlaub")
        await c.async_scheduled("down")
        d.feedback(0)
        if block == "manual":
            c.manual = True
        elif block == "deadline":
            d.now = START.replace(hour=22, minute=30)
        elif block == "auto_up":
            c.auto_up = False
        else:
            await house_change(d, "unknown")
        await house_change(d, "Zuhause")
        d.send.assert_awaited_once()
    asyncio.run(run(env))


def test_house_status_restart_and_removed_option(env):
    import json

    async def run(d):
        c = d.c
        c.cfg.update(delay_people=[HOUSE], delay_mapping=MAPPING, delay_mode="presence")
        d.states[HOUSE] = house_source("Zuhause")
        await c.async_scheduled("down")
        await house_change(d, "Zuhause", ["Gäste"])
        report = c.presence_diagnostics()[HOUSE]
        assert "Zuhause" in report["removed"] and report["presence"] is None
        saved = json.loads(json.dumps(c.as_store()))
        fresh = hub.ShutterController(d.h, "a", "Door", json.loads(json.dumps(c.cfg)))
        fresh._opt = c._opt
        fresh.restore(saved)
        assert fresh.delay_pending and fresh.cfg["delay_mapping"] == MAPPING
        assert fresh._presence_events == {}
        await fresh.async_check_delay()
        d.send.assert_not_awaited()
        d.now = START.replace(hour=22, minute=30)
        await fresh.async_check_delay()
        d.send.assert_awaited_once()

    asyncio.run(run(env))


def test_arrival_and_departure(env):
    async def run(d):
        c = d.c
        c.cfg.update(delay_mode="and", delay_reopen=True, delay_level=75, delay_minutes=10)
        await c.async_scheduled("down")
        d.feedback(0)
        await d.change("person.a", "home")
        d.feedback(75)
        await d.change("person.b", "home")
        await d.change("person.a", "not_home")
        assert c.desired_level == 75
        await d.change("person.b", "not_home")
        d.now += timedelta(minutes=10)
        await c.async_check_delay()
        assert [x.args[2]["position"] for x in d.send.await_args_list] == [0, 75, 0]

    asyncio.run(run(env))


@pytest.mark.parametrize(
    "block",
    [
        "deadline",
        "manual",
        "known",
        "already_closed",
        "day",
        "unknown",
        "unavailable",
        "missing",
        "auto_up",
        "pause",
        "off",
        "privacy",
        "window",
        "feedback",
    ],
)
def test_no_unsafe_reopen(env, block):
    async def run(d):
        c = d.c
        c.cfg.update(delay_mode="presence", delay_reopen=True)
        if block == "already_closed":
            d.feedback(0)
        await c.async_auto_close()
        d.feedback(0)
        d.send.reset_mock()
        if block == "manual":
            c.manual = True
        if block == "known":
            await c.async_command("close")
        if block == "deadline":
            d.now = d.now.replace(hour=22, minute=30)
        if block == "day":
            d.h.sun_position = lambda *_: (180, 3)
        if block in ("unavailable", "unknown"):
            d.states["person.a"].state = block
        if block == "missing":
            d.states["person.a"].state = None
        if block == "auto_up":
            c.auto_up = False
        if block == "pause":
            await c.async_pause(None)
        if block == "off":
            c.cfg["delay_reopen"] = False
        if block == "privacy":
            c.privacy_target = lambda: (10, None)
        if block == "window":
            d.door.state = "on"
        if block == "feedback":
            d.cover.attributes.pop("current_position")
        await d.change("person.a", "home")
        d.send.assert_not_awaited()

    asyncio.run(run(env))


@pytest.mark.parametrize(
    "block",
    ["door", "alarm", "manual", "lock", "frost", "emergency", "privacy", "auto", "group", "renew", "stop"],
)
def test_final_queue_guard(env, block):
    async def run(d):
        c = d.c
        c.cfg["down_mode"] = "living_auto"
        await c.async_auto_close()
        async with d.h._cmd_lock:
            task = asyncio.create_task(d.change("light.tree", "off"))
            await asyncio.sleep(0)
            assert not task.done()
            if block == "door":
                d.door.state = "on"
            if block == "alarm":
                c.alarm = "fire"
            if block == "manual":
                c.manual = True
            if block == "lock":
                c._locked = lambda: True
            if block == "emergency":
                d.h.emergency_active = True
            if block == "frost":
                d.h.frost_locked = True
            if block == "privacy":
                c.privacy_target = lambda: (10, None)
            if block == "auto":
                c.auto_down = False
            if block == "group":
                d.h.area_auto = lambda _: False
            if block == "renew":
                d.states["light.tree"].state = "on"
            if block == "stop":
                c.async_stop()
        await task
        assert c.desired_level == 80
        d.send.assert_not_awaited()

    asyncio.run(run(env))


@pytest.mark.parametrize("minutes,expected", [(0, 1), (30, 1), (100, 0)])
def test_restart_after_deadline(env, minutes, expected):
    async def run(d):
        c = d.c
        c.cfg["delay_latest"] = "00:15"
        await c.async_auto_close()
        data = c.as_store()
        c.async_stop()
        d.now = datetime(2026, 12, 23, 0, 15, tzinfo=TZ) + timedelta(minutes=minutes)
        fresh = hub.ShutterController(d.h, "a", "Door", c.cfg)
        fresh._opt = c._opt
        fresh.restore(data)
        await fresh.async_check_delay()
        await fresh.async_check_delay()
        assert d.send.await_count == expected

    asyncio.run(run(env))


def test_close1_brightness_studio_and_cleanup(env):
    async def run(d):
        c = d.c
        c.cfg.update(down_mode="brightness", close1_entity="light.tree", close2_enabled=True)
        c._listen_delay()
        unsub = c._unsubs[-1]
        await c.async_check_stages()
        assert c.delay_pending
        timer = c._delay_timer
        await c.async_scheduled("down")
        assert c.brightness_done("down")
        assert not await hub.studio.apply_rules(c)
        await c.async_check_stages()
        d.send.assert_not_awaited()
        c.async_stop()
        assert unsub.called and timer.called
        await d.change("light.tree", "off")
        d.send.assert_not_awaited()

    asyncio.run(run(env))


def test_deadline_and_duplicate_prevention(env):
    async def run(d):
        c = d.c
        await c.async_auto_close()
        d.now = d.now.replace(hour=22, minute=30)
        async with d.h._cmd_lock:
            task = asyncio.create_task(c.async_check_delay())
            await asyncio.sleep(0)
            await c.async_check_delay()
            await c.async_scheduled("down")
        await task
        d.send.assert_awaited_once()
        assert c.reason == "delay_deadline"

    asyncio.run(run(env))


@pytest.mark.parametrize("device", ["awning", "garage", "roof_window", "shutter"])
def test_legacy_and_other_devices(env, device):
    c = env.c
    c.cfg.update(device_type=device, delay_enabled=device != "shutter")
    assert not c.delay_enabled
    assert not asyncio.run(c._delay_trigger())
    assert "evening" not in c.as_store()
    if device == "shutter":
        asyncio.run(c.async_scheduled("down"))
        env.send.assert_awaited_once()
        assert c.reason == "scheduled_close"


def test_season_and_unavailable(env):
    c = env.c
    c.cfg.update(delay_period="xmas")
    env.h.is_xmas = Mock(return_value=False)
    assert not asyncio.run(c._delay_trigger())
    env.h.is_xmas.return_value = True
    asyncio.run(c.async_auto_close())
    asyncio.run(env.change("light.tree", "unavailable"))
    env.send.assert_awaited_once()


@pytest.mark.parametrize(
    "event", ["pause", "deadline", "group", "departure", "alarm", "motion", "late", "offline"]
)
def test_arrival_loses_authority_while_queued(env, event):
    async def run(d):
        c = d.c
        c.cfg.update(delay_mode="presence", delay_reopen=True)
        await c.async_auto_close()
        d.feedback(0)
        async with d.h._cmd_lock:
            task = asyncio.create_task(d.change("person.a", "home"))
            await asyncio.sleep(0)
            assert not task.done()
            if event == "pause":
                await c.async_pause(None)
            if event == "deadline":
                d.now = d.now.replace(hour=22, minute=30)
            if event == "group":
                c.note_external_move(0)
            if event == "alarm":
                c.alarm = "fire"
            if event == "departure":
                await d.change("person.a", "not_home")
            if event == "motion":
                d.feedback(25)
                d.feedback(0)
            if event == "late":
                await c.async_late_close()
            if event == "offline":
                c._observe_evening_motion(d.cover, None)
        await task
        d.send.assert_awaited_once()
        assert c.desired_level == 0

    asyncio.run(run(env))


def test_unconfirmed_late_manual_close(env):
    async def run(d):
        c = d.c
        c.cfg.update(delay_mode="presence", delay_reopen=True)
        await c.async_auto_close()
        d.now += timedelta(minutes=30)
        d.feedback(0)
        await d.change("person.a", "home")
        d.send.assert_awaited_once()

    asyncio.run(run(env))


def test_hold_survives_reload_grace_and_settings_change(env):
    async def run(d):
        c = d.c
        c.cfg.update(delay_minutes=15)
        await c.async_auto_close()
        await d.change("light.tree", "off")
        saved = c.as_store()
        c.async_stop()
        d.now += timedelta(minutes=9)
        fresh = hub.ShutterController(d.h, "a", "Door", c.cfg)
        fresh._opt = c._opt
        fresh.restore(saved)
        await fresh.async_check_delay()
        assert fresh.delay_pending and fresh._delay_timer is not None
        d.send.assert_not_awaited()
        d.now += timedelta(minutes=6)
        await fresh.async_check_delay()
        d.send.assert_awaited_once()
        changed = hub.ShutterController(d.h, "a", "Door", dict(c.cfg, delay_minutes=0))
        changed.restore(saved)
        assert not changed.delay_pending

    asyncio.run(run(env))


def test_late_close_lockout_and_window_return(env):
    async def run(d):
        c = d.c
        await c.async_auto_close()
        await c.async_late_close()
        d.door.state = "on"
        d.now = d.now.replace(hour=22, minute=31)
        await c.async_check_delay()
        d.send.assert_not_awaited()
        assert c.desired_level == 80
        d.door.state = "off"
        await c._window_closed()
        await c.async_check_delay()
        d.send.assert_awaited_once()
        assert c.desired_level == 0

    asyncio.run(run(env))


def test_stages_do_not_run_before_delayed_close(env):
    async def run(d):
        c = d.c
        c.cfg.update(close_level=30, close2_enabled=True, close2_level=0, close2_from="17:00:00")
        await c.async_auto_close()
        await c.async_check_stages()
        assert c._stage1_at is None
        await d.change("light.tree", "off")
        await c.async_check_stages()
        d.send.assert_awaited_once()
        d.feedback(30)
        await c.async_check_stages()
        await c.async_check_stages()
        assert [x.args[2]["position"] for x in d.send.await_args_list] == [30, 0]
        assert c.as_store()["evening"]["cycle"]["stage_done"]

    asyncio.run(run(env))


def test_summer_no_close_and_disabled_late_lockout(env):
    c = env.c
    env.h.is_summer = lambda *args: True
    c.cfg.update(delay_period="summer", summer_no_close=True)
    asyncio.run(c.async_auto_close())
    assert not c.delay_pending
    c.cfg.update(delay_enabled=False, summer_no_close=False)
    env.door.state = "on"
    asyncio.run(c.async_late_close())
    env.send.assert_not_awaited()
    assert c.pending


def test_no_reopen_after_unobserved_interval(env):
    async def run(d):
        c = d.c
        c.cfg.update(delay_mode="presence", delay_reopen=True)
        await c.async_auto_close()
        d.feedback(0)
        assert c._cycle.confirmed
        saved = c.as_store()
        c.async_stop()
        fresh = hub.ShutterController(d.h, "a", "Door", c.cfg)
        fresh._opt = c._opt
        fresh.restore(saved)
        d.states["person.a"].state = "home"
        await fresh.async_check_delay(arrival=True)
        assert fresh._cycle.phase == "closed"
        d.send.assert_awaited_once()

    asyncio.run(run(env))


@pytest.mark.parametrize(
    "reason", ["privacy_off", "lock_cleared", "emergency_cleared", "alarm_cleared", "frost_cleared"]
)
def test_safety_release_cannot_replay_a_stale_close(env, reason):
    async def run(d):
        await d.c.async_auto_close()
        await d.c._apply(0, "down", reason=reason)
        assert d.c.desired_level == 80
        d.send.assert_not_awaited()

    asyncio.run(run(env))


def test_deadline_caps_grace_and_can_be_triggered_by_timer(env):
    async def run(d):
        c = d.c
        c.cfg.update(delay_minutes=30)
        timers = Mock()
        with patch.dict(c._arm_delay.__globals__, async_track_point_in_time=timers):
            await c.async_scheduled("down")
        wake = timers.call_args.args[1]
        d.now = d.now.replace(hour=22, minute=25)
        await d.change("light.tree", "off")
        assert c._delay_due == START.replace(hour=22, minute=30).timestamp()
        d.now += timedelta(minutes=5)
        await wake(d.now)
        assert c.reason == "delay_deadline"
        d.send.assert_awaited_once()

    asyncio.run(run(env))


def test_legacy_config_and_translation_consistency():
    import json
    from pathlib import Path

    base = Path(__file__).parents[1] / "custom_components" / "shutter_captain"
    for language in ("de", "en"):
        labels = json.loads((base / "translations" / (language + ".json")).read_text("utf8"))
        step = labels["config_subentries"]["shutter"]["step"]["close_delay"]
        assert set(step["data"]) == {k for k in hub.SHUTTER_DEFAULTS if k.startswith("delay_")}
        for field in hub.ws.SHUTTER_SECTIONS["close_delay"]:
            if field.kind == "select":
                assert set(labels["selector"][field.key]["options"]) == set(field.options)
    assert hub.SHUTTER_DEFAULTS["delay_enabled"] is False
    assert hub.SHUTTER_DEFAULTS["delay_reopen"] is False
    assert hub.ws.coerce(hub.ws.SHUTTER_FIELDS["delay_latest"], "00:15") == "00:15:00"


def test_conditional_partial_becomes_full_while_held(env):
    async def run(d):
        c = d.c
        c.cfg.update(cond_mode="half_close", cond1_entity="light.tree", cond1_op="on", cond_level=45)
        await c.async_scheduled("down")
        assert c.delay_intermediate
        await c.async_full_close()
        assert c._cycle.full
        d.send.assert_not_awaited()
        d.now = d.now.replace(hour=22, minute=30)
        await c.async_check_delay()
        assert d.send.await_args.args[2]["position"] == 0

    asyncio.run(run(env))


def test_controller_timer_unload_and_midnight(env):
    async def run(d):
        c = d.c
        c.cfg.update(delay_latest="00:20")
        timers = Mock()
        with patch.dict(c._arm_delay.__globals__, async_track_point_in_time=timers):
            await c.async_scheduled("down")
            wake, when = timers.call_args.args[1:]
            assert when == datetime(2026, 12, 22, 23, 20, tzinfo=UTC)
            d.now = datetime(2026, 12, 23, 0, 10, tzinfo=TZ)
            await c.async_check_delay()
            timers.assert_called_once()
            c.async_stop()
            timers.return_value.assert_called_once()
            d.now += timedelta(minutes=10)
            await wake(when)
            d.send.assert_not_awaited()

    asyncio.run(run(env))


def by_hand(c, reset="next_event", paused=False):
    original = c._opt
    c._opt = lambda key: reset if key == "manual_reset" else original(key)
    c.manual, c.paused, c.state = True, paused, "manual"


@pytest.mark.parametrize("end", ["released", "deadline"])
def test_manual_ends_with_the_delayed_close(env, end):
    async def run(d):
        c = d.c
        by_hand(c)
        await c.async_scheduled("down")
        assert not c.manual and c.state != "manual" and c.delay_pending
        d.send.assert_not_awaited()
        if end == "released":
            await d.change("light.tree", "off")
        else:
            d.now = START.replace(hour=22, minute=30)
            await c.async_check_delay()
        d.send.assert_awaited_once()
        assert d.send.await_args.args[2]["position"] == 0

    asyncio.run(run(env))


def test_late_close_alone_ends_manual(env):
    async def run(d):
        by_hand(d.c)
        d.now = START.replace(hour=22, minute=30)
        await d.c.async_late_close()
        d.send.assert_awaited_once()
        assert not d.c.manual

    asyncio.run(run(env))


@pytest.mark.parametrize("reset,paused", [("never", False), ("timeout", False), ("next_event", True)])
def test_lasting_manual_survives_the_delayed_close(env, reset, paused):
    async def run(d):
        c = d.c
        by_hand(c, reset, paused)
        await c.async_scheduled("down")
        d.now = START.replace(hour=22, minute=30)
        await c.async_check_delay()
        await c.async_late_close()
        d.send.assert_not_awaited()
        assert c.manual and c.reason == "blocked_manual"
        await c.async_resume()
        d.send.assert_awaited_once()
        assert d.send.await_args.args[2]["position"] == 0

    asyncio.run(run(env))


def test_paused_during_the_hold_and_resumed_before_its_end(env):
    async def run(d):
        c = d.c
        d.feedback(80)
        await c.async_scheduled("down")
        await c.async_pause(None)
        assert c.delay_pending
        await c.async_resume()
        assert c.delay_pending and not c.manual
        d.send.reset_mock()
        d.feedback(80)
        await d.change("light.tree", "off")
        assert d.send.await_args.args[2]["position"] == 0

    asyncio.run(run(env))


def test_moved_by_hand_during_the_hold_stays(env):
    async def run(d):
        c = d.c
        await c.async_scheduled("down")
        c._expected = 80
        old = NS(state="open", attributes={"current_position": 80})
        d.cover.attributes["current_position"] = 45
        c._on_cover_change(NS(data=dict(old_state=old, new_state=d.cover)))
        assert c.manual and not c.delay_pending
        d.now = START.replace(hour=22, minute=30)
        await c.async_check_delay()
        await c.async_scheduled("down")
        d.send.assert_not_awaited()
        assert c.manual

    asyncio.run(run(env))
