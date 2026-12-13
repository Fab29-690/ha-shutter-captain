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
        "homeassistant.util", "homeassistant.components.cover", "homeassistant.helpers.start", "astral",
    ):
        modules[name] = MagicMock()
    modules["homeassistant.core"].callback = lambda fn: fn
    modules["homeassistant.const"].STATE_UNKNOWN = "unknown"
    modules["homeassistant.const"].STATE_UNAVAILABLE = "unavailable"
    modules["homeassistant.util"].dt.utcnow = datetime.now
    modules['homeassistant.components.cover'].CoverEntityFeature.SET_POSITION = 4
    with patch.dict(sys.modules, modules):
        return importlib.import_module(package.__name__ + ".hub")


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
