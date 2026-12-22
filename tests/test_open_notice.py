"""Reminder about open shutters at night, and the last reason after a restart."""

import asyncio
from datetime import datetime, time
import functools
import json
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest

from test_dispatch import hub

# The module that the hub under test uses, with the simulated Home Assistant.
MODULE = hub.OpenNotice.__init__.__globals__
notice = SimpleNamespace(**MODULE)

PHONE = "notify.mobile_app_phone"


def run(test):
    @functools.wraps(test)
    def wrapped(*args, **kwargs):
        asyncio.run(test(*args, **kwargs))
    return wrapped


@pytest.fixture
def env(monkeypatch):
    h = hub.ShutterHub.__new__(hub.ShutterHub)
    h.hass = MagicMock()
    h.hass.config.language = "de"
    h.hass.services.async_call = AsyncMock()
    states = {
        "cover.a": SimpleNamespace(state="open", attributes={"current_position": 80, "supported_features": 4}),
        "cover.b": SimpleNamespace(state="open", attributes={"current_position": 100, "supported_features": 4}),
        "binary_sensor.door": SimpleNamespace(state="off", attributes={}),
    }
    h.hass.states.get.side_effect = states.get
    h.entry = SimpleNamespace(entry_id="e1")
    h.options = {
        "open_notice": True, "open_notice_from": "22:30", "open_notice_to": "05:00",
        "open_notice_delay": 10, "open_notice_targets": [PHONE],
    }
    h.flags, h.counters, h.frost_locked = {}, {}, False
    h.is_summer = h.is_xmas = lambda: False
    h.async_save, h.async_update = MagicMock(), MagicMock()
    h.shutters = {}
    for sid, extra in (("a", {"window_entity": "binary_sensor.door", "window_profile": "custom", "lockout": "open"}), ("b", {})):
        cfg = dict(hub.SHUTTER_DEFAULTS, cover_entity=f"cover.{sid}", down_mode="time", **extra)
        c = h.shutters[sid] = hub.ShutterController(h, sid, {"a": "Terrasse", "b": "Küche"}[sid], cfg)
        c._opt = lambda key: 3
        c.async_command = AsyncMock()
    monkeypatch.setattr(type(h), "active", True, raising=False)
    clock = SimpleNamespace(now=datetime(2026, 1, 10, 22, 0))
    monkeypatch.setitem(MODULE, "dt_util", SimpleNamespace(now=lambda: clock.now))
    n = h.open_notice = hub.OpenNotice(h)

    async def at(hour, minute=0, day=10):
        clock.now = datetime(2026, 1, day, hour, minute)
        h.hass.services.async_call.reset_mock()
        await n.tick()
        return [call.args for call in h.hass.services.async_call.call_args_list]

    return SimpleNamespace(h=h, n=n, at=at, a=h.shutters["a"], b=h.shutters["b"], states=states)


def close(env, *covers):
    for name in covers:
        env.states[f"cover.{name}"].attributes["current_position"] = 0


def test_window():
    late, early = time(22, 30), time(5)
    day = datetime(2026, 1, 1)
    for hour, minute, yes in ((22, 29, False), (22, 30, True), (0, 0, True), (4, 59, True), (5, 0, False)):
        assert notice.in_window(day.replace(hour=hour, minute=minute), late, early) is yes
    assert not notice.in_window(day.replace(hour=12), time(20), time(23))
    assert notice.in_window(day.replace(hour=21), time(20), time(23))


@run
async def test_off_by_default(env):
    assert hub.GLOBAL_DEFAULTS["open_notice"] is False
    env.h.options["open_notice"] = False
    assert not await env.at(23) and not await env.at(23, 30)


@run
async def test_one_message_per_night(env):
    env.states["binary_sensor.door"].state = "on"
    assert not await env.at(22, 0)
    assert not await env.at(22, 30)
    assert not await env.at(22, 39)
    (domain, service, data), = await env.at(22, 40)
    assert f"{domain}.{service}" == PHONE
    assert data["title"] == "2 Rollläden noch offen"
    assert data["message"] == "Terrasse: Tür oder Fenster ist offen\nKüche"
    assert data["data"]["tag"] == env.n.tag
    assert data["data"]["actions"] == [{"action": env.n.action, "title": "Jetzt schließen"}]
    assert env.n.names() == ["Terrasse", "Küche"]
    # Also not again after midnight or after a restart.
    env.n = hub.OpenNotice(env.h, json.loads(json.dumps(env.n.sent)))
    assert env.n.names() == ["Terrasse", "Küche"]
    assert not await env.at(1, day=11)
    # The window ends: the message disappears.
    assert (await env.at(5, day=11))[0][2] == {"message": "clear_notification", "data": {"tag": env.n.tag}}
    assert not env.h.open_notice.names()


@run
async def test_closed_and_offline(env):
    await env.at(22, 30)
    close(env, "b")
    (_, _, data), = await env.at(22, 40)
    assert data["message"] == "Terrasse" and data["title"] == "Rollladen noch offen"
    env.states["cover.a"].state = "unavailable"
    env.states["cover.a"].attributes.clear()
    assert not await env.at(22, 41)
    assert env.n.names() == ["Terrasse"]
    env.states["cover.a"].state = "closed"
    env.states["cover.a"].attributes.update(current_position=0, supported_features=4)
    assert (await env.at(22, 42))[0][2]["message"] == "clear_notification"
    assert not env.n.names()


@run
async def test_button(env):
    env.states["binary_sensor.door"].state = "on"
    await env.at(22, 30)
    await env.at(22, 40)
    env.h.hass.services.async_call.reset_mock()
    await env.n.on_action(SimpleNamespace(data={"action": "SHUTTER_CAPTAIN_CLOSE_other"}))
    env.b.async_command.assert_not_awaited()
    await env.n.on_action(SimpleNamespace(data={"action": env.n.action}))
    env.b.async_command.assert_awaited_once_with("close")
    env.a.async_command.assert_not_awaited()  # lockout: the door is open
    (_, _, data), = (call.args for call in env.h.hass.services.async_call.call_args_list)
    assert data["title"] == "Nicht alles geschlossen"
    assert data["message"] == "Terrasse: Tür oder Fenster ist offen"
    assert "actions" not in data["data"]


@pytest.mark.parametrize("door,reason", [("on", "door"), ("unavailable", "unknown")])
def test_lockout_has_no_button(env, door, reason):
    env.states["binary_sensor.door"].state = door
    assert notice.finding(env.a) == reason
    assert not notice.closable(env.a)


def test_reasons(env, monkeypatch):
    a = env.a
    assert notice.finding(a) == ""
    a.reason = "window_closed_stay"
    assert notice.finding(a) == "stayed"
    a.cfg["down_mode"] = "off"
    assert notice.finding(a) == "never" and notice.closable(a)
    a.manual = True
    assert notice.finding(a) == "manual"
    env.h.frost_locked, a.cfg["frost_lock"] = True, True
    assert notice.finding(a) == "manual" and not notice.closable(a)
    a.manual = False
    assert notice.finding(a) == "frost"
    monkeypatch.setattr(a, "_locked", lambda: True)
    assert notice.finding(a) == "lock" and not notice.closable(a)
    monkeypatch.setattr(type(env.h), "active", False, raising=False)
    assert notice.finding(a) == "master"


@pytest.mark.parametrize("change", [
    lambda e: setattr(e.a, "emergency", True),
    lambda e: setattr(e.a, "fire_latched", True),
    lambda e: e.a.cfg.update(device_type="awning"),
    lambda e: e.a.cfg.update(open_notice_skip=True),
    lambda e: (e.a.cfg.update(summer_no_close=True), setattr(e.h, "is_summer", lambda: True)),
    lambda e: (e.a._set_reason("vent_button"), e.states["cover.a"].attributes.update(current_position=e.a.cfg["vent_level"])),
])
def test_open_on_purpose(env, change):
    change(env)
    assert notice.finding(env.a) is None and not notice.closable(env.a)


@run
async def test_open_door_behind_closed_shutter(env):
    close(env, "a", "b")
    env.states["binary_sensor.door"].state = "on"
    await env.at(22, 30)
    assert not await env.at(22, 40)
    env.h.options["open_notice_contacts"] = True
    await env.at(22, 41)
    (_, _, data), = await env.at(22, 51)
    assert data["title"] == "Tür oder Fenster noch offen" and "actions" not in data["data"]


@run
async def test_targets(env):
    close(env, "b")
    has = env.h.hass.services.has_service = MagicMock(side_effect=lambda _domain, name: name != "tablet")
    env.h.options["open_notice_targets"] = ["notify.family", "notify.tablet", "light.no"]
    await env.at(22, 30)
    calls = await env.at(22, 40)
    assert has.called and calls == [
        ("notify", "family", {"message": "Terrasse", "title": "Rollladen noch offen"}),
        ("notify", "send_message", {"entity_id": "notify.tablet", "message": "Terrasse", "title": "Rollladen noch offen"}),
    ]
    env.n.sent = {}
    env.h.options["open_notice_targets"] = []
    assert [c[:2] for c in await env.at(22, 41)] == [("persistent_notification", "create")]
    assert [c[:2] for c in await env.at(6, day=11)] == [("persistent_notification", "dismiss")]


@run
async def test_failing_phone_does_not_repeat(env):
    env.h.hass.services.async_call.side_effect = RuntimeError
    await env.at(22, 30)
    assert await env.at(22, 40)
    assert not await env.at(22, 41)


def test_reason_after_restart(env):
    env.a._set_reason("window_closed_stay")
    for _ in range(2):  # also after a second restart without any event
        saved = json.loads(json.dumps(env.a.as_store()))
        fresh = hub.ShutterController(env.h, "a", "Terrasse", env.a.cfg)
        fresh._opt = lambda key: 3
        fresh.restore(saved)
        assert fresh.reason == "start"  # rules that look at the reason start fresh
        assert fresh.info()["reason"] == "window_closed_stay"  # also what Captain Connect shares
        env.a = fresh
    fresh._set_reason("scheduled_close")
    assert fresh.shown_reason == "scheduled_close"
    old = {k: v for k, v in saved.items() if k != "reason"}
    first = hub.ShutterController(env.h, "a", "Terrasse", env.a.cfg)
    first.restore(old)
    assert first.shown_reason == "start"
