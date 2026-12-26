"""House mode, daylight request, TV mode and the replay of recorded moves. All off until switched on."""

import asyncio
from datetime import UTC, date, datetime, timedelta
from types import SimpleNamespace as NS
from unittest.mock import AsyncMock, Mock

import pytest

from test_dispatch import DispatchTests, hub as backend

captains, studio, contract, connect31 = backend.connect.captains, backend.studio, backend.connect.captain_contract, backend.connect.connect31
exchange = backend.connect.captain_exchange
NOW = datetime.now(UTC).isoformat()


# --- The shared follower


def chosen(mode="vacation_away", base=None, since=NOW, modes=(), apply=None):
    return dict(plugin_id="fab3d", mode=mode, name=None, base=base or mode, since=since, modes=list(modes), apply=apply or {})


class Bench:
    def __init__(self, stored=None, fail=False):
        self.calls, self.saves, self.jobs, self.now, self.right = [], 0, [], None, None
        async def apply(action, confirmed):
            if fail:
                raise RuntimeError("offline")
            self.calls.append((action, self.f.last["mode"]))
            self.confirmed = confirmed
            self.now = action
        self.f = exchange.Follower(NS(async_create_task=self.jobs.append), stored, defaults={"home": "vacation:off", "vacation_away": "vacation:on"},
                                   valid=("vacation:on", "vacation:off").__contains__, apply=apply, save=self.save,
                                   matches=lambda action: self.now == action, fits=lambda: self.right)

    def own(self, mode="regular"):
        return dict(plugin_id="shutter_captain", mode=mode)

    def save(self):
        self.saves += 1

    def run(self):
        jobs, self.jobs[:] = list(self.jobs), []
        for job in jobs:
            asyncio.run(job)
        return self.calls


def test_follower_is_off_and_applies_each_choice_once():
    b = Bench()
    b.f.update(chosen())
    assert b.run() == [] and b.f.state()["on"] is False
    b.f.configure(True, {})
    assert b.run() == [("vacation:on", "vacation_away")]
    b.f.update(chosen())
    b.f.update(None)
    b.f.update(chosen())
    assert len(b.run()) == 1, "a manual change must survive until the next choice"
    again = Bench(b.f.stored)
    again.f.update(chosen())
    assert again.run() == [], "also after a restart"
    again.f.update(chosen(since="2026-01-01T00:00:00+00:00"))
    assert len(again.run()) == 1


def test_follower_asks_after_a_change_by_hand():
    b = Bench({"on": True})
    b.f.update(chosen("home"), b.own())
    assert b.run() == [("vacation:off", "home")] and b.f.report() == dict(fits={"home"}, follows=True, since=NOW)
    b.now = "vacation:on"
    later = "2026-01-01T00:00:00+00:00"
    again = Bench(b.f.stored)
    again.now, again.right = "other", ("guests",)
    assert again.f.update(chosen(since=later), again.own()) is True
    assert again.run() == [] and again.f.state()["differs"] and again.f.report()["fits"] == {"guests"}
    # Only the answer to exactly this difference acts, once.
    def ask(text, at="2026-01-01T00:00:01+00:00"):
        return chosen(since=later, apply={"shutter_captain": dict(signature=text, at=at)})

    good = contract.house_signature(chosen(since=later), again.own())
    again.f.update(ask("0" * 16), again.own())
    again.f.update(ask(good), again.own("vacation"))
    again.f.update(ask(good))
    assert again.run() == []
    again.f.update(ask(good), again.own())
    assert again.f.report()["since"] is None, "still changing"
    again.f.update(ask(good), again.own())
    assert again.run() == [("vacation:on", "vacation_away")] and again.confirmed is True
    assert again.f.report() == dict(fits={"guests", "vacation_away"}, follows=True, since=later)
    again.now = "other"
    again.f.update(ask(good), again.own())
    assert len(again.run()) == 1
    # Nobody could answer while this plugin shares no mode. Then every choice counts, and the page says so.
    again.f.update(chosen("home"))
    assert again.run()[-1] == ("vacation:off", "home") and again.confirmed is False
    assert again.f.state()["asks"] is False


def test_follower_assignments():
    b = Bench({"on": True, "map": {"away": "vacation:on", "gone": "profile:x"}})
    assert b.f.action("own", "away") == "vacation:on"
    assert b.f.action("gone", "home") == "vacation:off", "an action that no longer exists falls back"
    assert b.f.action("guests", "guests") == "keep"
    b.f.update(chosen("party", "guests", modes=[dict(id="party", name="Party", base="guests")]))
    assert b.run() == [("keep", "party")]
    b.f.configure(True, {"party": "vacation:off"})
    assert b.run()[-1] == ("vacation:off", "party"), "a changed assignment of the current mode counts at once"
    b.f.configure(True, {"party": "vacation:off", "home": "vacation:on"})
    assert len(b.run()) == 2, "other modes do not repeat the current one"
    assert b.f.state()["modes"] == [dict(id="party", name="Party", base="guests", default="keep")]
    for on, table in ((1, {}), (True, {"home": "light:on"}), (True, {"A b": "keep"}), (True, [])):
        with pytest.raises(ValueError):
            b.f.configure(on, table)


def test_follower_reports_a_failure():
    b = Bench({"on": True}, fail=True)
    b.f.update(chosen())
    b.run()
    assert b.f.state()["last"]["ok"] is False


# --- Shutter Captain


@pytest.fixture
def h():
    case = DispatchTests()
    case.setUp()
    hub = case.setup_studio()
    case.c.cfg["window_entity"] = ""
    case.cover.attributes["current_position"] = 0
    case.c.state = "down"
    case.c.desired_state = "down"
    case.c.plan_today = NS(open=None, close=None)
    hub.flags["master"] = True
    hub.trips = {}
    hub.connect_manager = NS(rules={}, closed=False, identity=lambda eid: dict(area_id="living"), evaluate=AsyncMock(return_value=False),
                             exchange=NS(paused=lambda *e: []))
    hub.case, hub.c = case, case.c
    case.c._sun_wanted = lambda *a: (False, False)
    case.c._set_reason = Mock()
    return hub


def allow(h, **settings):
    h.studio["settings"] = settings
    h.studio["devices"] = {"a": {"request": True}}


def ask(h, **data):
    return asyncio.run(captains.daylight(h, data))


def test_daylight_needs_its_own_release(h):
    assert ask(h, cover="cover.a") == []
    h.case.send.assert_not_awaited()
    allow(h)
    assert ask(h, cover="cover.other") == ask(h, area_id="bath", reason="wake") == ask(h) == []
    assert ask(h, cover="cover.a", zone="Living") == ["a"]
    assert h.case.send.await_args.args[:2] == ("cover", "set_cover_position")
    assert (h.c.state, h.c.desired_state, h.c.desired_level) == ("up", "up", 100)


def test_daylight_by_room(h):
    allow(h)
    assert ask(h, area_id="living", reason="wake") == ["a"]


@pytest.mark.parametrize("change", ["night", "early", "evening", "manual", "sun", "test", "alarm", "deviation", "shade", "open", "door"])
def test_daylight_respects_every_guard(h, change):
    allow(h)
    now = datetime.now()
    if change == "night":
        h.sun_position = lambda *_: (0, -3)
    if change == "early":
        h.c.plan_today.open = now + timedelta(hours=1)
    if change == "evening":
        h.c.plan_today.close = now - timedelta(minutes=1)
    if change == "manual":
        h.c.paused = True
    if change == "sun":
        h.c.auto_sun = True
        h.c._sun_wanted = lambda *a: (True, False)
    if change == "test":
        h.studio["settings"]["test"] = True
    if change == "alarm":
        h.c.alarm = "wind"
    if change == "deviation":
        h.connect_manager.exchange.paused = lambda *e: ["device.area"]
    if change == "shade":
        h.c.state = "sun_protect"
    if change == "open":
        h.case.cover.attributes["current_position"] = 100
    if change == "door":
        h.c.window_state = lambda: "open"
    assert ask(h, cover="cover.a") == []
    h.case.send.assert_not_awaited()


def test_wake_light_may_open_before_the_schedule(h):
    allow(h)
    h.c.plan_today.open = datetime.now() + timedelta(hours=1)
    assert ask(h, area_id="living", reason="wake") == ["a"]


def light(*rows, kind="calculated"):
    def snapshot(area=None):
        out = contract.Builder("light_captain", "light", ())
        for room, value in rows:
            out.add(room, None, contract.make("room.activity", value, kind))
        return out.result()
    class Adapter:
        get_snapshot_v31 = staticmethod(snapshot)
    return NS(domain="light_captain", entry_id="light", state="loaded", runtime_data=NS(captain_connect=Adapter()))


def test_tv_mode_only_in_the_same_room_and_only_when_chosen(h):
    h.hass.config_entries.async_entries.return_value = entries = [light(("living", "tv"), ("office", "work"))]
    assert not studio.movie(h, h.c)
    h.studio["settings"] = {"tv": True, "cinema": "Film"}
    h.scenes["Film"] = {"a": 10}
    assert studio.movie(h, h.c) and not studio.movie(h)
    h.connect_manager.rules["a"] = {"override": "office"}
    assert not studio.movie(h, h.c)
    h.connect_manager.rules.clear()
    h.case.cover.attributes["current_position"] = 100
    h.c.state = h.c.desired_state = "up"
    assert asyncio.run(studio.apply_rules(h.c))
    assert h.case.send.await_args.args[2]["position"] == 10
    h.case.cover.attributes["current_position"] = 10
    entries[:] = [light(("living", "relax"))]
    asyncio.run(studio.apply_rules(h.c))
    assert h.case.send.await_args.args[2]["position"] == 100, "back to where it was"
    entries[:] = [NS(domain="light_captain", entry_id="old", state="loaded", runtime_data=NS(captain_connect=NS()))]
    assert not studio.movie(h, h.c)


def moved(position, state="open"):
    return NS(state=state, attributes={"current_position": position})


def test_moves_are_recorded_only_on_ordinary_days(h):
    travel = moved(50, "opening")
    captains.observe(h.c, travel, moved(100))
    assert h.trips == {}
    h.studio["settings"] = {"replay": True}
    h.flags["vacation"] = True
    captains.observe(h.c, travel, moved(100))
    assert h.trips == {}
    h.flags.update(vacation=False, vacation_home=True)
    captains.observe(h.c, travel, moved(100))
    assert h.trips == {}, "a day off at home is no ordinary day"
    h.flags["vacation_home"] = False
    h.c.state = "sun_protect"
    captains.observe(h.c, travel, moved(100))
    assert h.trips == {}
    h.c.state = "up"
    captains.observe(h.c, moved(40), moved(40))
    assert h.trips == {}
    captains.observe(h.c, travel, moved(70))
    captains.observe(h.c, travel, moved(100))
    (day, row), = h.trips["a"].items()
    assert day == datetime.now().date().isoformat() and len(row) == 1 and row[0][1] == 100, "one stop within five minutes"
    assert captains.recorded(h) == 1
    h.trips["a"].update({f"2020-01-{i:02}": [[1, 2]] for i in range(1, 31)})
    captains.observe(h.c, travel, moved(20))
    assert len(h.trips["a"]) == captains.DAYS and day in h.trips["a"]


def test_replay_takes_the_same_weekday(h):
    today = date(2026, 12, 22)
    assert captains.replay(h.c, today) is None
    h.trips["a"] = {"2026-12-15": [[430, 100], [1100, 0]], "2026-12-20": [[600, 100]]}
    moves = captains.replay(h.c, today)
    assert [m[1] for m in moves] == [100, 0] and abs(moves[0][0] - 430) <= 7 and abs(moves[1][0] - 1100) <= 7
    assert moves == captains.replay(h.c, today) != captains.replay(h.c, today + timedelta(days=7))
    assert captains.replay(h.c, today + timedelta(days=1))[0][1] == 100, "without that weekday the latest day counts"


def test_replay_replaces_the_random_times(h):
    now = datetime(2026, 12, 22, 7, 0)
    h.studio["settings"] = {"holiday": True, "replay": True}
    h.trips["a"] = {"2026-12-15": [[430, 60]]}
    at = captains.replay(h.c, now.date())[0][0]
    when = now.replace(hour=at // 60, minute=at % 60)

    def options(moment, vacation=True):
        return studio.options(h.c, moment, False, vacation, 20)

    assert options(when) == [("away_open", 60)] and options(when, False) == []
    every = [options(now.replace(hour=m // 60, minute=m % 60)) for m in range(1440)]
    assert sum(map(bool, every)) == 1, "no random moves beside the recorded ones"
    h.case.cover.attributes["current_position"] = 90
    assert options(when) == [("away_close", 60)]
    h.trips.clear()
    every = [options(now.replace(hour=m // 60, minute=m % 60)) for m in range(1440)]
    assert sum(map(bool, every)) == 2, "without a record the former times stay"


def test_next_move_field():
    now = datetime.now(UTC)
    c = NS(hub=NS(active=True), paused=False, manual_only=False, auto_up=True, auto_down=True,
           next_event=lambda d: now + timedelta(hours=8 if d == "up" else 2),
           _manual_active=lambda: c.manual, manual=False, manual_until=None, manual_ends_on_event=False, _day_cycles={})
    field, when = connect31.next_move(c)
    assert field == "shutter.next_close" and contract.valid(field, when)
    c.auto_down = False
    assert connect31.next_move(c)[0] == "shutter.next_open"
    c.auto_down = c.hub.area = c.hub.summer = True
    c.hub.area_auto, c.hub.is_summer = lambda area: c.hub.area, lambda: c.hub.summer
    c.conditions_ok = lambda: True
    for cfg, area, summer, wanted in (
            (dict(down_mode="living_auto"), True, False, "shutter.next_close"), (dict(down_mode="living_auto"), False, False, "shutter.next_open"),
            (dict(summer_no_close=True), True, True, "shutter.next_open"), (dict(summer_no_close=True), True, False, "shutter.next_close"),
            (dict(cond_mode="no_close"), True, False, "shutter.next_open"), (dict(cond_mode="no_open"), True, False, "shutter.next_close")):
        c.cfg, c.hub.area, c.hub.summer = cfg, area, summer
        assert connect31.next_move(c)[0] == wanted, cfg
    c.cfg, c.manual = {}, True
    assert connect31.next_move(c) is None, "manual mode without an end"
    c.manual_until = now + timedelta(hours=4)
    assert connect31.next_move(c)[0] == "shutter.next_open", "over before the opening"
    c.manual_ends_on_event = True
    assert connect31.next_move(c)[0] == "shutter.next_close"
    c._day_cycles = {"down": dict(done="cancelled", stop=(now + timedelta(hours=3)).timestamp())}
    assert connect31.next_move(c)[0] == "shutter.next_open", "today's closing is finished"
    c.paused = True
    assert connect31.next_move(c) is None


def test_house_mode_switches_only_the_own_vacation():
    hub = NS(flags={"vacation": False, "vacation_home": False}, vacation=False, vacation_home=False, async_set_flag=AsyncMock(), async_save=Mock())
    jobs = []
    f = connect31.follower(NS(hub=hub, hass=NS(async_create_task=jobs.append)), {"on": True})
    f.update(chosen("home", since="2026-01-01T00:00:00+00:00"))
    asyncio.run(jobs.pop())
    hub.async_set_flag.assert_not_awaited()
    f.update(chosen("vacation_away"))
    asyncio.run(jobs.pop())
    hub.async_set_flag.assert_awaited_once_with("vacation", True)


def test_time_off_at_home_and_travelling_are_two_things(h):
    """Both use the times for days off. Only travelling makes the house look lived in."""
    h.async_save, h._schedule_day, h.async_update = Mock(), Mock(), Mock()
    h.options.update(random_offset=30, random_only_vacation=True)
    monday = datetime(2030, 1, 7).date()
    assert not h.vacation and not h.vacation_home and not h.is_free_day(monday)
    asyncio.run(h.async_set_flag("vacation_home", True))
    assert h.vacation_home and not h.vacation and h.is_free_day(monday)
    assert h._random_minutes(h.c, "up", monday) == 0
    asyncio.run(h.async_set_flag("vacation", True))
    assert h.vacation and not h.vacation_home and h.is_free_day(monday)
    assert h.flags["vacation_home"] is False, "one switch turns the other off"
    assert h._random_minutes(h.c, "up", monday)
    asyncio.run(h.async_set_flag("vacation_home", True))
    assert h.flags["vacation"] is False and h.vacation_home
    asyncio.run(h.async_set_flag("vacation_home", False))
    assert not h.is_free_day(monday)
    assert h._schedule_day.call_count == 4


def test_travelling_wins_when_entities_say_both(h):
    on = {"calendar.off": NS(state="on"), "input_boolean.away": NS(state="on")}
    h.hass.states.get.side_effect = on.get
    h.options.update(vacation_home_entity="calendar.off", vacation_entity="input_boolean.away")
    assert h.vacation and not h.vacation_home
    on["input_boolean.away"] = NS(state="off")
    assert h.vacation_home and not h.vacation


def test_flags_stored_before_the_split_keep_their_meaning():
    flags = {**backend.HUB_FLAG_DEFAULTS, "vacation": True}
    assert flags["vacation"] is True and flags["vacation_home"] is False


@pytest.mark.parametrize("on, mode, fits", [
    (None, "regular", {"home", "away", "guests", "homeoffice"}),
    ("vacation_home", "vacation_home", {"vacation_home"}),
    ("vacation", "vacation_away", {"vacation_away"}),
])
def test_house_mode_reports_both_kinds_apart(on, mode, fits):
    hub = NS(flags={}, vacation=on == "vacation", vacation_home=on == "vacation_home", async_save=Mock())
    follower = connect31.follower(NS(hub=hub, hass=NS()), {})
    block = connect31.house(NS(hub=hub, exchange=NS(follower=follower)), [{"active": True, "policy": {"details": True}}])
    assert block["mode"] == mode and set(block["fits"]) == fits


def test_house_mode_adopts_both_kinds_and_keeps_old_assignments():
    hub = NS(flags={"vacation": False, "vacation_home": False}, async_save=Mock())

    async def switch(flag, value):
        hub.flags[flag] = value
        if value:
            hub.flags["vacation" if flag == "vacation_home" else "vacation_home"] = False
        hub.vacation, hub.vacation_home = hub.flags["vacation"], hub.flags["vacation_home"]

    hub.async_set_flag, hub.vacation, hub.vacation_home = switch, False, False
    jobs = []

    def adopt(f, mode, day):
        f.update(chosen(mode, since=f"2026-01-0{day}T00:00:00+00:00"))
        asyncio.run(jobs.pop())
        return hub.vacation, hub.vacation_home

    f = connect31.follower(NS(hub=hub, hass=NS(async_create_task=jobs.append)), {"on": True})
    assert adopt(f, "vacation_home", 1) == (False, True)
    assert adopt(f, "vacation_away", 2) == (True, False)
    assert adopt(f, "vacation_home", 3) == (False, True)
    assert adopt(f, "home", 4) == (False, False)
    f.configure(True, {"vacation_home": "vacation:on"})
    assert adopt(f, "vacation_home", 5) == (True, False), "chosen by the user before 4.13"


def test_partner_vacation_closes_nothing_while_the_residents_are_home(h):
    h.studio["settings"] = {"holiday": True}
    sky = {"elevation": 5, "front": False, "sunlit": 0}
    morning = [datetime.now().replace(hour=7 + m // 60, minute=m % 60) for m in range(90)]
    proposals = backend.ShutterController._day_unsafe.__globals__["coordination"].proposals

    def away():
        return [mode for now in morning for mode, _ in proposals(h.c, {"heating": {"vacation": True}}, sky, None, now)]

    assert away() == ["away_open"]
    h.flags["vacation_home"] = True
    assert not away()
