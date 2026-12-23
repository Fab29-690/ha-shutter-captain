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
    assert env.c.manual and env.c.reason == "manual_move"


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
    assert fresh.manual is manual


def test_older_storage_without_the_height(env):
    closed_to(env, 4)
    saved = env.c.as_store()
    del saved["stood"]
    env.c = fresh = hub.ShutterController(env.h, "a", "Door", dict(env.c.cfg))
    fresh.restore(saved)
    assert fresh._stood is None
