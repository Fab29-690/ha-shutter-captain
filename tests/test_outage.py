"""A cover that comes back after an outage: same height = nobody moved it, other height = manual."""

import json
from types import SimpleNamespace as NS

import pytest

from test_close_delay import env as env, hub

GAPS = [None, "unavailable", "unknown"]


def cover(state, position=None):
    attributes = {"supported_features": 15}
    if position is not None:
        attributes["current_position"] = position
    return NS(state=state, attributes=attributes, context=None, last_changed=hub.dt_util.utcnow())


def show(d, old, new):
    d.states["cover.a"] = new
    d.c._on_cover_change(NS(data={"old_state": old, "new_state": new}))


def closed_to(d, position):
    """The automatic close was sent for 0 %, the drive reports its rest inside the travel time."""
    c = d.c
    c._opt = lambda key: {"manual_reset": "next_event", "manual_round": "5", "wait_time": 60}.get(key, 3)
    c._expected, c.desired_level, c.desired_state = 0, 0, "down"
    c.reason = "delay_deadline"
    c._command_until = hub.dt_util.utcnow() + hub.timedelta(seconds=60)
    show(d, cover("closing", 40), cover("open", position))
    c._command_until = None
    assert not c.manual


def wait(d):
    """The time in which a wrong height after an outage may correct itself is over."""
    assert d.c.settling
    d.c._end_settle()


def gap(d, value):
    if value:
        show(d, d.states["cover.a"], cover(value))
    return cover(value) if value else None


@pytest.mark.parametrize("value", GAPS)
@pytest.mark.parametrize("before,after", [(4, 4), (10, 10), (10, 12)])
def test_same_height_is_no_manual_move(env, value, before, after):
    closed_to(env, before)
    show(env, gap(env, value), cover("open", after))
    assert not env.c.manual and env.c.reason == "delay_deadline"
    assert env.c.desired_level == 0


@pytest.mark.parametrize("value", GAPS)
def test_other_height_stays_manual(env, value):
    closed_to(env, 4)
    show(env, gap(env, value), cover("open", 40))
    assert not env.c.manual, "a wrong height may still correct itself"
    wait(env)
    assert env.c.manual and env.c.reason == "manual_move"
    assert env.c.manual_info["kind"] == "outage"
    assert (env.c.manual_info["from"], env.c.manual_info["to"]) == (4, 40)


def test_moved_by_hand_without_outage_stays_manual(env):
    closed_to(env, 4)
    show(env, cover("open", 4), cover("open", 40))
    assert env.c.manual


def test_manual_mode_survives_an_outage(env):
    closed_to(env, 4)
    show(env, cover("open", 4), cover("open", 40))
    show(env, gap(env, "unavailable"), cover("open", 40))
    assert env.c.manual


def test_dropout_while_moved_by_hand(env):
    """A height reported on the way is no rest: stopping there was a move by hand."""
    closed_to(env, 4)
    show(env, cover("open", 4), cover("opening", 50))
    show(env, gap(env, "unavailable"), cover("open", 50))
    wait(env)
    assert env.c.manual


def test_height_follows_later(env):
    closed_to(env, 4)
    show(env, gap(env, "unavailable"), cover("open"))
    assert env.c.desired_state == "down", "open without a height is not 100 %"
    show(env, cover("open"), cover("open", 4))
    assert not env.c.manual and env.c.desired_level == 0


@pytest.mark.parametrize("position,manual", [(4, False), (40, True)])
def test_restart(env, position, manual):
    closed_to(env, 4)
    saved = json.loads(json.dumps(env.c.as_store()))
    env.c = fresh = hub.ShutterController(env.h, "a", "Door", dict(env.c.cfg))
    fresh._opt = lambda key: {"manual_reset": "next_event", "manual_round": "5"}.get(key, 3)
    fresh.restore(saved)
    show(env, cover("unavailable"), cover("open", position))
    wait(env)
    assert fresh.manual is manual


def test_older_storage_without_the_height(env):
    closed_to(env, 4)
    saved = env.c.as_store()
    del saved["stood"]
    env.c = fresh = hub.ShutterController(env.h, "a", "Door", dict(env.c.cfg))
    fresh.restore(saved)
    assert fresh._stood is None


@pytest.mark.parametrize("value", GAPS)
@pytest.mark.parametrize("wrong", [50, 100])
def test_wrong_height_for_a_moment(env, value, wrong):
    """0 %, gone, 50 %, 0 %: the drive only reported nonsense, nobody touched it."""
    closed_to(env, 0)
    show(env, gap(env, value), cover("open", wrong))
    assert not env.c.manual and env.c._stood == 0 and env.c._top_day is None
    assert env.c.desired_level == 0 and env.c.desired_state == "down"
    show(env, cover("open", wrong), cover("closed", 0))
    wait(env)
    assert not env.c.manual and env.c.reason == "delay_deadline"
    assert env.c.desired_level == 0


def test_wrong_height_keeps_the_waiting_day(env):
    closed_to(env, 0)
    env.c._cancel_day = lambda *_: pytest.fail("the day must go on")
    show(env, gap(env, "unavailable"), cover("open", 100))
    show(env, cover("open", 100), cover("closed", 0))
    wait(env)


def test_operated_in_home_assistant_right_after_the_outage(env):
    """A named cause needs no waiting time."""
    closed_to(env, 0)
    show(env, gap(env, "unavailable"), cover("closed", 0))
    env.c.note_origin("automation", "Lüften")
    show(env, cover("closed", 0), cover("open", 50))
    assert env.c.manual and env.c.manual_info["name"] == "Lüften"


def test_wall_switch_during_the_waiting_time(env):
    closed_to(env, 0)
    show(env, gap(env, "unavailable"), cover("closed", 0))
    show(env, cover("closed", 0), cover("opening", 20))
    show(env, cover("opening", 20), cover("open", 50))
    assert not env.c.manual
    wait(env)
    assert env.c.manual and env.c.manual_info["kind"] == "device"


def test_still_moving_when_the_waiting_time_ends(env):
    closed_to(env, 0)
    show(env, gap(env, "unavailable"), cover("closed", 0))
    show(env, cover("closed", 0), cover("opening", 20))
    wait(env)
    assert env.c.settling and not env.c.manual
    show(env, cover("opening", 20), cover("open", 50))
    wait(env)
    assert env.c.manual


def restarted(d, position):
    saved = json.loads(json.dumps(d.c.as_store()))
    d.c = fresh = hub.ShutterController(d.h, "a", "Door", dict(d.c.cfg))
    fresh._opt = lambda key: {"manual_reset": "next_event", "manual_round": "5", "wait_time": 60}.get(key, 3)
    fresh.restore(saved)
    d.states["cover.a"] = cover("open", position)
    fresh.async_start()
    return fresh


def test_wrong_height_at_the_start(env):
    closed_to(env, 4)
    c = restarted(env, 50)
    show(env, cover("open", 50), cover("open", 4))
    wait(env)
    assert not c.manual and c._stood == 4


def test_moved_while_home_assistant_was_down(env):
    """As before: the automation does not know who moved it and simply goes on."""
    closed_to(env, 4)
    c = restarted(env, 50)
    assert c._stood == 4
    wait(env)
    assert not c.manual and c._stood == 50


def test_gone_again_while_waiting(env):
    closed_to(env, 0)
    show(env, gap(env, "unavailable"), cover("open", 50))
    show(env, cover("open", 50), cover("unavailable"))
    wait(env)
    assert not env.c.manual and env.c._stood == 0


# --- why a shutter is in manual mode


def test_cause_wall_switch(env):
    closed_to(env, 0)
    show(env, cover("closed", 0), cover("open", 50))
    info = env.c.info()["manual_info"]
    assert (info["kind"], info["from"], info["to"], info["name"]) == ("device", 0, 50, None)
    since = info["since"]
    env.now += hub.timedelta(minutes=5)
    show(env, cover("open", 50), cover("open", 30))
    assert env.c.manual_info["since"] == since and env.c.manual_info["to"] == 50, "the first move is the cause"
    env.c.manual = False
    assert env.c.info()["manual_info"] is None


@pytest.mark.parametrize("user,parent,kind", [("u", None, "user"), (None, "p", "automation")])
def test_cause_from_the_state(env, user, parent, kind):
    closed_to(env, 0)
    moving = cover("opening", 10)
    moving.context = NS(user_id=user, parent_id=parent)
    show(env, cover("closed", 0), moving)
    show(env, moving, cover("open", 50))
    assert env.c.manual_info["kind"] == kind


def test_old_command_does_not_explain_a_later_move(env):
    closed_to(env, 0)
    env.c.note_origin("user")
    env.now += hub.timedelta(minutes=10)
    show(env, cover("closed", 0), cover("open", 50))
    assert env.c.manual_info["kind"] == "device"


def test_cause_long_travel(env):
    closed_to(env, 0)
    c = env.c
    c._expected, c.last_move = 100, hub.dt_util.utcnow()
    env.now += hub.timedelta(seconds=70)
    show(env, cover("opening", 60), cover("open", 80))
    assert c.manual_info["kind"] == "travel"


def test_cause_survives_a_restart(env):
    closed_to(env, 0)
    show(env, cover("closed", 0), cover("open", 50))
    before = env.c.manual_info
    c = restarted(env, 50)
    assert c.manual and c.manual_info == before


@pytest.mark.parametrize("bad", [None, "x", {}, {"kind": "device"}, {"kind": "x", "since": "2026-12-22T18:00:00"}])
def test_damaged_cause(bad):
    assert hub.by_hand.load(bad) is None


def test_service_call_names_the_automation(env):
    context = NS(id="c1", user_id=None, parent_id=None)
    automation = NS(name="Lüften", context=NS(id="c1"))
    env.h.hass.states.async_all = lambda domain: [automation] if domain == "automation" else []
    env.h.shutters = {"a": env.c}
    call = NS(context=context, data={"domain": "cover", "service_data": {"entity_id": ["cover.a"]}})
    env.h._own_call = True
    env.h._on_service_call(call)
    assert env.c._origin is None, "own commands are no cause"
    env.h._own_call = False
    env.h._on_service_call(call)
    assert env.c._origin[:2] == ("automation", "Lüften")
