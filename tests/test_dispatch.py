"""Regression tests using the real integration modules with a simulated HA boundary."""

import asyncio
from datetime import datetime
import importlib
from pathlib import Path
import sys
from types import ModuleType, SimpleNamespace
import unittest
from unittest.mock import AsyncMock, MagicMock, patch


def load_hub():
    package = ModuleType("_test_shutter_captain")
    package.__path__ = [str(Path(__file__).parents[1] / "custom_components" / "shutter_captain")]
    modules = {package.__name__: package}
    for name in (
        "homeassistant.core", "homeassistant.const", "homeassistant.helpers.event",
        "homeassistant.helpers.storage", "homeassistant.helpers.dispatcher",
        "homeassistant.util", "homeassistant.components.cover", "homeassistant.helpers", "homeassistant.helpers.start", "astral",
    ):
        modules[name] = MagicMock()
    modules["homeassistant.core"].callback = lambda fn: fn
    modules["homeassistant.const"].STATE_UNKNOWN = "unknown"
    modules["homeassistant.const"].STATE_UNAVAILABLE = "unavailable"
    modules["homeassistant.util"].dt.utcnow = datetime.now
    modules['homeassistant.components.cover'].CoverEntityFeature.SET_POSITION = 4
    with patch.dict(sys.modules, modules):
        backend = importlib.import_module(package.__name__ + ".hub")
        sys.modules["voluptuous"] = MagicMock()
        sys.modules["homeassistant.loader"] = SimpleNamespace(async_get_custom_components=AsyncMock(return_value={}))
        sys.modules["homeassistant.components"] = MagicMock()
        sys.modules["homeassistant.config_entries"] = MagicMock()
        backend.connect = importlib.import_module(package.__name__ + ".connect")
        backend.ws = importlib.import_module(package.__name__ + ".websocket")
        return backend


hub = load_hub()


class DispatchTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        h = self.h = hub.ShutterHub.__new__(hub.ShutterHub)
        h.hass = MagicMock()
        h.hass.services.async_call = self.send = AsyncMock()
        self.cover = SimpleNamespace(state="open", attributes={"current_position": 80, "supported_features": 4})
        self.door = SimpleNamespace(state="off")
        h.hass.states.get.side_effect = {"cover.a": self.cover, "binary_sensor.door": self.door}.get
        h.options = {}
        h._cmd_lock = asyncio.Lock()
        h._last_cmd = 0
        h.async_update = MagicMock()
        cfg = dict(hub.SHUTTER_DEFAULTS, cover_entity="cover.a", window_entity="binary_sensor.door",
                   window_profile="custom", lockout="open", verify_move=True)
        self.c = hub.ShutterController(h, "a", "Door", cfg)
        h.shutters = {"a": self.c}
        self.c._changed = MagicMock()
        self.c._opt = lambda key: 3
        self.c._locked = lambda: False

    def prepare_ops(self):
        h = self.h
        h.journal, h.counters, h.pairs, h.scenes, h.flags = [], {}, {}, {}, {}
        h.async_save = MagicMock()
        h.is_summer = lambda: False
        h.area_auto = lambda _: True
        h.frost_locked = False
        h.sun_events = lambda _: {}
        h.sun_position = lambda *_: (180, 40)
        h.forecast = {}
        self.c.cfg.update(up_mode="time", down_mode="time", sun_mode="azimuth")
        self.c._moment = lambda direction, day, _: datetime(day.year, day.month, day.day, 8 if direction == "up" else 19)
        hub.operations.dt_util.now = datetime.now

    def setup_studio(self):
        self.prepare_ops()
        h = self.h
        h.previous = None
        h.entry = SimpleNamespace(options={}, subentries={"a": SimpleNamespace(data=self.c.cfg)})
        h.alerts, h.studio, h.daily, h.learning = {}, {}, {}, {}
        h.flags.update(vacation=False, vacation_home=False)
        h.alarms_active = {}
        h.hass.config_entries.async_loaded_entries.return_value = []
        self.c.cfg["heat_protection"] = False
        self.c._insect_back = None
        self.c._opt = lambda k: 3
        return h

    def test_connection_diagnostics_remain_visible_when_paused(self):
        h = self.setup_studio()
        h.pairs["a"] = "climate.living"
        h.studio["settings"] = {"test": True, "connect_weather": True}
        result = h.captain_connections()
        self.assertTrue(result["test"])
        self.assertEqual(result["forecast"], "missing")
        self.assertEqual(result["links"][0]["cover"], "cover.a")
        self.assertFalse(result["links"][0]["online"])
        h.options["weather_entity"] = "weather.home"
        h.hass.states.get.side_effect = {"weather.home": SimpleNamespace(state="sunny")}.get
        now = datetime.now().timestamp()
        h._hourly_at = now - 3601
        h._hourly = [(now + 900, 20, True)]
        self.assertEqual(h.captain_connections()["forecast"], "stale")
        h._hourly_at = now
        self.assertEqual(h.captain_connections()["forecast"], "ok")

    async def test_room_command(self):
        h = self.setup_studio()
        h.options["stagger"] = 7
        h._later = MagicMock()

        def make(key, **cfg):
            return hub.ShutterController(h, key, key, dict(self.c.cfg, cover_entity="cover." + key, **cfg))

        h.shutters.update(b=make("b"), hand=make("hand", up_mode="manual"), other=make("other"), awning=make("awning", device_type="awning"))
        room = ["cover.a", "cover.b", "cover.hand", "cover.awning", "cover.unknown"]

        def send(action, covers):
            return hub.ws._studio(h.hass, h, "room", {"action": action, "covers": covers})

        self.assertEqual(await send("sun_protect", room), {"count": 2})
        self.assertEqual([call.args[0] for call in h._later.call_args_list], [0, 7])
        for ctrl in h.shutters.values():
            ctrl.async_command = AsyncMock()
        h._later.reset_mock()
        await send("close", room)
        for call in h._later.call_args_list:
            await call.args[1]()
        self.assertEqual([key for key, c in h.shutters.items() if c.async_command.await_count], ["a", "b"])
        h.shutters["b"].async_command.assert_awaited_once_with("close")
        for action, covers in (("auto", room), ("open", "cover.a")):
            with self.assertRaises(ValueError):
                await send(action, covers)

    def test_independent_dashboard(self):
        h = self.setup_studio()
        h.pairs["a"] = "climate.living"
        result = hub.studio.dashboard(h)
        self.assertFalse(result["partner"])
        self.assertIsNone(result["rows"][0]["energy"])
        self.assertEqual(len(result["rows"][0]["days"]), 4)
        self.assertFalse(result["settings"]["learn"])

    def test_learning_is_opt_in(self):
        h = self.setup_studio()
        hub.studio.manual(self.c, 41)
        self.assertFalse(h.learning)
        h.studio["settings"] = {"learn": True}
        for day in (10, 11, 12, 13):
            with patch.object(hub.studio.dt_util, "now", return_value=datetime(2026, 12, day, 18, 3)):
                hub.studio.manual(self.c, 41)
                hub.studio.manual(self.c, 42)
                result = hub.studio.suggestion(self.c)
        self.assertEqual(result, {"at": 1080, "level": 40, "days": 4})
        self.assertFalse(hub.studio.device(self.c)["enabled"])
        self.send.assert_not_awaited()

    async def test_dashboard_guard(self):
        h = self.setup_studio()
        self.door.state = "on"
        with self.assertRaises(ValueError):
            await hub.studio.position(h, "a", 0)
        self.send.assert_not_awaited()
        self.door.state = "off"
        await hub.studio.position(h, "a", 50)
        self.assertTrue(self.c.manual)
        self.assertEqual(hub.studio.summary(self.c)[0]["manual"], 1)

    def test_vacation_contract(self):
        h = self.setup_studio()
        h.flags["vacation"] = True
        h.pairs["a"] = "climate.room"
        self.assertFalse(h.captain_vacation({"climate.room"}))
        h.studio["settings"] = {"holiday": True}
        self.assertTrue(h.captain_vacation({"climate.room"}))
        self.assertFalse(h.captain_vacation({"climate.other"}))
        h.flags.update(vacation=False, vacation_home=True)
        self.assertFalse(h.captain_vacation({"climate.room"}), "nobody left, so nothing is lowered")
        h.flags.update(vacation=True, vacation_home=False)
        h.studio["settings"]["test"] = True
        self.assertFalse(h.captain_vacation({"climate.room"}))

    def test_wake_steps_and_daily_totals(self):
        h = self.setup_studio()
        h.studio["devices"] = {"a": {"wake": 30}}
        self.c._wake_start = datetime(2026, 12, 12, 7).timestamp()
        levels = [hub.studio.options(self.c, datetime(2026, 12, 12, 7, minute), False, False, 8)[0][1]
                  for minute in (0, 10, 20, 30)]
        self.assertEqual(levels, [25, 50, 75, 100])
        h.daily["a"] = {"2026-12-11": {"runs": 1}, "2026-12-01": {"runs": 4}}
        with patch.object(hub.studio.dt_util, "now", return_value=datetime(2026, 12, 12, 7)):
            self.assertEqual([a["runs"] for a in hub.studio.summary(self.c)], [0, 1, 5, 5])

    async def test_roundtrip(self):
        h = self.setup_studio()

        async def call(action, data=None):
            return await hub.ws._studio(h.hass, h, action, data or {})

        snap = await call("dashboard")
        original = await call("export")
        await call("configure", {"settings": {**snap["settings"], "learn": True},
                                 "policy": {"enabled": True}, "sid": "a"})
        self.assertEqual(h.previous, original)
        await call("restore")
        self.assertFalse(h.studio["settings"]["learn"])
        self.assertTrue(await call("preview", {"time": 450, "movie": False, "vacation": False,
                                              "inside": 21, "outside": 25, "lux": 30000}))
        self.send.assert_not_awaited()

    def test_backup_integrity(self):
        h = self.setup_studio()
        h.scenes["Movie"] = {"a": 25}
        b = hub.studio.backup(h)
        hub.studio.validate_backup(h, b)
        b["scenes"]["Movie"]["a"] = 102
        with self.assertRaises(ValueError):
            hub.studio.validate_backup(h, b)
        self.assertEqual(h.scenes["Movie"]["a"], 25)
        for key, value in [("threshold", 0), ("notify", "cover.open_cover"), ("holiday", "false")]:
            with self.assertRaises(ValueError):
                hub.studio.validate({key: value}, hub.studio.DEFAULT)

    def test_conflict_preview_is_read_only(self):
        h = self.setup_studio()
        h.scenes["Movie"] = {"a": 10}
        h.studio = {"settings": {"cinema": "Movie"}, "devices": {"a": {"enabled": True, "at": 800, "level": 35}}}
        data = {"time": 800, "movie": True, "vacation": False, "outside": 19, "inside": 22, "lux": 12000}
        result = hub.studio.preview(h, data)[0]
        self.assertTrue(result["conflict"])
        self.assertEqual(result["choices"][0][0], "cinema")
        self.assertEqual(self.c.position, 80)
        self.send.assert_not_awaited()

    async def test_studio_guard_and_dispatch(self):
        h = self.setup_studio()
        h.studio = {"settings": {}, "devices": {"a": {"enabled": True, "at": 600, "level": 40}}}
        with patch.object(hub.studio.dt_util, "now", return_value=datetime(2026, 12, 12, 10)):
            self.door.state = "on"
            self.assertFalse(await hub.studio.apply_rules(self.c))
            self.door.state = "off"
            h.studio["settings"]["test"] = True
            self.assertFalse(await hub.studio.apply_rules(self.c))
            h.studio["settings"]["test"] = False
            self.send.assert_not_awaited()
            self.assertTrue(await hub.studio.apply_rules(self.c))
            self.assertTrue(await hub.studio.apply_rules(self.c))
            self.send.assert_awaited_once()

    def test_weather_and_altitude(self):
        h = self.setup_studio()
        h.studio["devices"] = {"a": {"forecast": True, "angle": True}}
        h.forecast = {"max": 33, "condition": "sunny", "day": datetime.now().date().isoformat()}
        self.assertTrue(hub.studio.solar(self.c, False, False, 45, True, True))
        self.assertGreaterEqual(self.c._adaptive_level, self.c.cfg["sun_level"])
        h.forecast["condition"] = "cloudy"
        self.assertFalse(hub.studio.solar(self.c, False, False, 45, True, True))

    def test_night_requires_live_partner(self):
        h = self.setup_studio()
        h.studio["devices"] = {"a": {"night": True}}
        h.pairs["a"] = "climate.test"
        args = (self.c, datetime(2026, 1, 1, 22), False, False, -12)
        self.assertEqual(hub.studio.options(*args), [])
        reader = SimpleNamespace(captain_energy=lambda _: {"cool": False, "outdoor": 5})
        h.hass.config_entries.async_loaded_entries.return_value = [SimpleNamespace(runtime_data=reader)]
        self.assertEqual(hub.studio.options(*args)[0][0], "night")
        h.hass.config_entries.async_loaded_entries.return_value = []
        self.assertEqual(hub.studio.options(*args), [])

    async def test_maintenance(self):
        h = self.setup_studio()
        h.counters["a"] = {"full_runs": [10]*5+[13]*3}
        self.assertEqual(hub.studio.issue(self.c), "slow")
        h.studio["settings"] = {"reminder": True}
        await hub.studio.tick(h)
        await hub.studio.tick(h)
        self.send.assert_awaited_once()
        self.assertEqual(self.send.await_args.args[0], "persistent_notification")

    def independent_shading(self):
        h = self.setup_studio()
        self.c.cfg.update(up_mode="off", sun_mode="azimuth", azimuth=180, sun_level=70,
                          open_level=100, sun_end_delay=0, keep_sun=False)
        self.cover.attributes["current_position"] = 100
        self.c.desired_state, self.c.desired_level = "down", 0
        return h

    async def test_shading_without_morning_event(self):
        h = self.independent_shading()
        await self.c.async_evaluate_sun()
        self.assertEqual(self.send.await_args.args[2]["position"], 70)
        self.cover.attributes["current_position"] = 70
        h.sun_position = lambda *_: (300, 40)
        await self.c.async_evaluate_sun()
        self.assertEqual(self.send.await_args.args[2]["position"], 100)
        self.assertEqual(self.send.await_count, 2)

    async def test_connect_without_morning_event(self):
        h = self.independent_shading()
        self.c.cfg["sun_mode"] = "out_temp_azimuth"
        await self.c.async_evaluate_sun()
        self.send.assert_not_awaited()
        self.assertEqual(self.c.desired_state, "down")
        h.pairs["a"] = "climate.kitchen"
        service = SimpleNamespace(captain_climate=lambda _: {"temp": 22, "target": 20.5, "cool": False})
        h.hass.config_entries.async_loaded_entries.return_value = [SimpleNamespace(runtime_data=service)]
        await self.c.async_evaluate_sun()
        self.assertEqual(self.c.reason, "connect_shade")
        self.assertEqual(self.send.await_args.args[2]["position"], 70)

    async def test_independent_shading_requires_confirmed_open_position(self):
        self.independent_shading()
        for state, pos in [("closed", 0), ("open", 45), ("open", None), ("closing", 100), ("unavailable", 100)]:
            with self.subTest(state=state, position=pos):
                self.cover.state = state
                self.cover.attributes["current_position"] = pos
                await self.c.async_evaluate_sun()
                self.send.assert_not_awaited()
        self.cover.state = "open"
        for field, value in (("auto_sun", False), ("paused", True), ("manual", True), ("pending", True)):
            with self.subTest(field=field), patch.object(self.c, field, value):
                await self.c.async_evaluate_sun()
                self.send.assert_not_awaited()
        self.door.state = "on"
        await self.c.async_evaluate_sun()
        self.send.assert_not_awaited()

    async def test_independent_shading_obeys_evening_close(self):
        self.independent_shading()
        self.c.plan_today = SimpleNamespace(close=datetime(2026, 6, 1, 18))
        with patch.object(hub.operations.dt_util, "now", return_value=datetime(2026, 6, 1, 18)):
            await self.c.async_evaluate_sun()
        self.send.assert_not_awaited()

    async def test_independent_shading_restarts_delay(self):
        self.independent_shading()
        self.c.cfg["sun_start_delay"] = 5
        await self.c.async_evaluate_sun()
        self.assertIsNotNone(self.c._sun_start_since)
        self.cover.attributes["current_position"] = 40
        await self.c.async_evaluate_sun()
        self.assertIsNone(self.c._sun_start_since)
        self.assertEqual(self.c.desired_state, "down")
        self.send.assert_not_awaited()

    def test_hourly_forecast_guards(self):
        module = hub.studio.outlook
        now = datetime.fromisoformat("2026-06-01T10:00:00+02:00")
        rows = [{"datetime": "2026-06-01T09:00:00Z", "temperature": 86, "condition": "sunny"},
                {"datetime": "2026-06-01T10:00:00Z", "temperature": "nan"},
                {"datetime": "bad"}, None]
        h = self.independent_shading()
        self.c.cfg.update(azimuth_range=40)
        h._hourly_at = now.timestamp()
        h._hourly = module.hours(rows, "°F", h._hourly_at)
        self.assertEqual(module.window(self.c, now), {"low": 30, "high": 30, "sun_in": 60})
        h.sun_position = lambda *_: (90, 45)
        self.assertIsNone(module.window(self.c, now)["sun_in"])
        h._hourly_at -= 3601
        self.assertFalse(module.window(self.c, now))
        self.assertFalse(module.hours(rows, None, now.timestamp()))

    def test_paired_covered_terrace_does_not_predict_solar_gain(self):
        h = self.independent_shading()
        h.pairs["a"] = "climate.living"
        h._weather_state = lambda: "sunny"
        h.studio["settings"] = {"connect_weather": True}
        forecast = {"low": 10, "high": 15, "sun_in": 30}
        with patch.object(hub.studio.outlook, "window", return_value=forecast):
            self.assertEqual(h.captain_outlook("climate.living")["sun_in"], 30)
            for auto, mode in [(False, "azimuth"), (True, "off")]:
                self.c.auto_sun = auto
                self.c.cfg["sun_mode"] = mode
                result = h.captain_outlook("climate.living")
                self.assertEqual(result["windows"], 1)
                self.assertFalse(result["sunny"])
                self.assertIsNone(result["sun_in"])

    def test_solar_signal_requires_open_window_cover_and_active_partner(self):
        h = self.independent_shading()
        h.pairs["a"] = "climate.kitchen"
        h._weather_state = lambda: "sunny"
        self.assertIsNone(h.captain_outlook("climate.other"))
        self.assertTrue(h.captain_outlook("climate.kitchen")["sunny"])
        self.cover.attributes.clear()
        self.assertFalse(h.captain_outlook("climate.kitchen")["sunny"])
        h.studio["settings"] = {"test": True}
        self.assertIsNone(h.captain_outlook("climate.kitchen"))

    def test_weather_never_replaces_protection(self):
        adjust = hub.studio.outlook.adjust
        data = {"temp": 21, "target": 21, "cool": False}
        hot = {"low": 23, "high": 30}
        self.assertEqual(adjust(data, hot, False, "", False, True, True), (True, "shade"))
        for heat, front, extra in [(True, True, True), (False, False, True), (False, True, False)]:
            self.assertEqual(adjust(data, hot, False, "", heat, front, extra), (False, ""))
        data["temp"] = 20.8
        self.assertEqual(adjust(data, {"low": 4, "high": 8}, True, "", False, True, True), (False, "gain"))

    async def test_optional_room_matching(self):
        h = self.independent_shading()
        partner = SimpleNamespace(captain_energy=lambda _: None, captain_rooms=lambda: {"climate.kitchen": "kitchen"})
        h.hass.config_entries.async_loaded_entries.return_value = [SimpleNamespace(runtime_data=partner)]
        h.hass.states.get.side_effect = {"climate.kitchen": SimpleNamespace(state="heat"), "cover.a": self.cover}.get
        request = {"sid": "a", "entity": "climate.kitchen", "suggested": True}
        self.assertFalse(hub.studio.dashboard(h)["rooms"])
        with self.assertRaises(ValueError):
            await hub.ws._studio(h.hass, h, "pair", request)
        h.studio["settings"] = {"connect_match": True}
        self.assertEqual(hub.studio.dashboard(h)["rooms"], {"climate.kitchen": "kitchen"})
        self.assertFalse(h.pairs)
        await hub.ws._studio(h.hass, h, "pair", request)
        self.assertEqual(h.pairs["a"], "climate.kitchen")
        with self.assertRaises(ValueError):
            await hub.ws._studio(h.hass, h, "pair", request)

    def test_connect(self):
        decide = hub.operations.coordinated
        data = {"cool": False, "temp": 18, "target": 20}
        self.assertEqual(decide(data, True, False, True, True, 5, ""), (False, "gain"))
        self.assertEqual(decide(data, True, True, True, True, 5, ""), (True, ""))
        data["temp"] = 22
        self.assertEqual(decide(data, False, False, True, True, 25, ""), (True, "shade"))
        self.assertEqual(decide(data, False, False, False, True, 25, ""), (False, ""))

    def test_motion_counts(self):
        self.prepare_ops()
        old = SimpleNamespace(state="opening", last_changed=datetime(2026, 1, 1, 8))
        new = SimpleNamespace(state="open", last_changed=datetime(2026, 1, 1, 8, 0, 20))
        hub.operations.observe_motion(self.c, old, new)
        self.assertEqual(self.h.counters["a"], {"runs": 1, "seconds": 20})
        hub.operations.observe_motion(self.c, new, new)
        self.assertEqual(self.h.counters["a"]["runs"], 1)

    def test_paired_controller(self):
        self.prepare_ops()
        self.h.pairs["a"] = "climate.living"
        entries = self.h.hass.config_entries.async_loaded_entries
        entries.return_value = []
        self.assertIsNone(hub.operations.climate(self.c))
        service = SimpleNamespace(captain_climate=lambda _: {"temp": 21.6, "target": 21, "cool": False, "eco": True})
        entries.return_value = [SimpleNamespace(runtime_data=service)]
        self.c.cfg["sun_mode"] = "off"
        self.assertIsNone(hub.operations.climate(self.c))
        self.c.solar_rules = {"heat": {}}  # Solar protection 2.0 replaces the legacy mode.
        self.assertIsNotNone(hub.operations.climate(self.c))
        self.c.solar_rules = None
        self.c.cfg["sun_mode"] = "azimuth"
        data = hub.operations.climate(self.c)
        self.assertEqual(hub.operations.coordinated(data, False, False, True, True, 25, ""), (True, "shade"))
        self.send.assert_not_awaited()

    async def test_cockpit(self):
        self.prepare_ops()
        snap = hub.operations.snapshot(self.h)
        self.assertEqual(len(snap["plan"]), 2)
        flags = self.c._sun_flags.copy()
        result = await hub.operations.operate(self.h, "simulate", {
            "sid": "a", "time": "12:30", "inside": 28, "outside": 32, "lux": 40000,
        })
        self.assertEqual(result["az"], 180)
        self.assertEqual(flags, self.c._sun_flags)
        self.send.assert_not_awaited()

    async def test_scene(self):
        self.prepare_ops()
        ops = hub.operations.operate
        with self.assertRaises(ValueError):
            await ops(self.h, "save", {"name": "TV", "targets": {"a": 101}})
        await ops(self.h, "save", {"name": "TV", "targets": {"a": 30}})
        self.door.state = "on"
        self.assertFalse((await ops(self.h, "run", {"name": "TV"}))["result"][0]["sent"])
        self.door.state = "off"
        self.cover.attributes["supported_features"] = 0
        self.assertFalse((await ops(self.h, "run", {"name": "TV"}))["result"][0]["sent"])
        self.send.assert_not_awaited()
        self.cover.attributes["supported_features"] = 4
        self.assertTrue((await ops(self.h, "run", {"name": "TV"}))["result"][0]["sent"])
        self.assertEqual(self.h.counters["a"]["sent"], 1)
        self.assertTrue(self.c.manual)

    async def test_unknown_height(self):
        self.cover.state = "closing"
        self.cover.attributes.clear()
        self.door.state = "on"
        await self.c.async_position("my")
        self.send.assert_not_awaited()
        self.assertTrue(self.c.lockout_blocks(30))
        self.assertFalse(self.c.lockout_blocks(100))
        self.door.state = "off"
        self.assertFalse(self.c.lockout_blocks(30))

    async def test_open_door_before_dispatch(self):
        for command in (
            self.h.async_cover_call("close_cover", {"entity_id": "cover.a"}),
            self.c._send_position(20),
        ):
            self.door.state = "off"
            async with self.h._cmd_lock:
                task = asyncio.create_task(command)
                await asyncio.sleep(0)
                self.assertFalse(task.done())
                self.door.state = "on"
            self.assertFalse(await task)
        self.send.assert_not_awaited()

    async def test_permitted_commands(self):
        self.assertTrue(await self.c._send_position(20))
        self.door.state = "on"
        self.assertTrue(await self.c._send_position(100))
        self.assertTrue(await self.c._send_position(0, override_lockout=True))
        self.assertEqual(self.send.await_count, 3)

    async def test_pause_cancels_queued_retry(self):
        c = self.c
        c._expected = c._verify_target = 0
        c._verify_left = 2
        generation = c._verify_generation
        async with self.h._cmd_lock:
            task = asyncio.create_task(c._verify(generation))
            await asyncio.sleep(0)
            self.assertFalse(task.done())
            await c.async_pause(None)
        await task
        await c._verify(generation)
        self.send.assert_not_awaited()
        self.assertIsNone(c._verify_target)
        self.assertEqual(c.reason, "paused")

    async def test_binary_drive_checks_actual_direction(self):
        # A requested rise from 20 to 30 becomes a full close without SET_POSITION.
        self.cover.attributes.update(current_position=20, supported_features=0)
        self.door.state = "on"
        self.assertFalse(await self.c._move(30, force=True, reason="vent_button"))
        self.send.assert_not_awaited()
        self.assertEqual(self.c.reason, "window_lockout")
        self.assertIsNone(self.c._verify_target)

    async def test_retry_while_active(self):
        c = self.c
        c._expected = c._verify_target = 0
        c._verify_left = 2
        await c._verify(c._verify_generation)
        self.send.assert_awaited_once_with(
            "cover", "set_cover_position", {"entity_id": "cover.a", "position": 0}, blocking=False
        )
        self.assertEqual(c._verify_left, 1)
        self.assertEqual(c.reason, "move_retry")
