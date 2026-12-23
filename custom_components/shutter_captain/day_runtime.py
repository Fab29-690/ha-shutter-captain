"""Day control on the existing shutter controller and HA event loop."""

from __future__ import annotations

from datetime import UTC, datetime

from homeassistant.helpers.event import async_track_point_in_time, async_track_state_change_event
from homeassistant.util import dt as dt_util

from . import coordination, day_control as policy, facade
from .const import STATE_DOWN, STATE_INTERMEDIATE, STATE_UP


class DayMixin:
    def _init_day(self):
        self._day_cycles = {}
        self._day_busy = False
        self._day_timer = self._day_due = None
        self._day_dirty = False
        self._day_source, self._day_config = policy.resolve(self.hub.options, self.cfg, self.area())
        if self.device_type != "shutter":
            self._day_config = None
        self._day_rules = {}
        if self._day_config:
            for d in policy.DIRECTIONS:
                r = policy.rule(self._day_config, d)
                if r["mode"] != "off" and self.cfg[d + "_mode"] not in ("manual", "off"):
                    self._day_rules[d] = r

    def _day_key(self):
        return [
            self.cover_entity,
            self._day_source,
            self._day_config,
            self.cfg["up_mode"],
            self.cfg["down_mode"],
        ]

    def _day_store(self):
        return {"settings": self._day_key(), "cycles": {k: dict(v) for k, v in self._day_cycles.items()}}

    def _restore_day(self, saved):
        if not self._day_rules or not isinstance(saved, dict) or saved.get("settings") != self._day_key():
            return
        now = dt_util.now()
        cycles = saved.get("cycles")
        if not isinstance(cycles, dict):
            return
        for d in self._day_rules:
            old = cycles.get(d)
            if not isinstance(old, dict) or old.get("day") != policy.window(self._day_config, d, now)[0]:
                continue
            if any(type(old.get(k)) is not bool for k in ("regular", "armed", "full")):
                continue
            if not isinstance(old.get("status"), str) or "permission" not in old:
                continue
            if not isinstance(old.get("since"), (float, int)):
                continue
            if old.get("release") is not None and not isinstance(old["release"], (float, int)):
                continue
            _, start, end, stop = policy.window(self._day_config, d, now)
            self._day_cycles[d] = dict(old, start=start, end=end, stop=stop)

    def _listen_day(self):
        if self._day_rules:
            self._unsubs.append(
                async_track_state_change_event(self.hass, list(self._day_config["entities"]), self._day_event)
            )

    async def _day_event(self, event):
        await self.async_day_check(event=event)
        self.hub.async_update()

    def _day_states(self):
        return {
            eid: policy.interpret(eid, self.hass.states.get(eid), rows)
            for eid, rows in self._day_config["entities"].items()
        }

    def _day_permission(self, d):
        return policy.permission(self._day_states().values(), d, self._day_config.get("match", "any"))

    def _stop_day_timer(self):
        if self._day_timer:
            self._day_timer()
        self._day_timer = self._day_due = None

    def _arm_day(self, due):
        if due == self._day_due:
            return
        self._stop_day_timer()
        if due is None or self._delay_stopped:
            return

        async def wake(_now):
            self._day_timer = self._day_due = None
            await self.async_day_check()

        self._day_due = due
        self._day_timer = async_track_point_in_time(self.hass, wake, datetime.fromtimestamp(due, UTC))

    def _cancel_day(self, direction=None):
        for d, c in self._day_cycles.items():
            if (
                (not direction or d == direction)
                and not c.get("done")
                and (c["regular"] or c["start"] <= dt_util.now().timestamp() < c["stop"])
            ):
                c["done"] = c["status"] = "cancelled"
                self._changed()

    @property
    def day_pending(self):
        return any(self.day_waiting(direction) for direction in self._day_cycles)

    def day_waiting(self, direction):
        c = self._day_cycles.get(direction)
        return bool(
            c and not c.get("done")
            and c.get("armed")
            and (c["regular"] or c["status"] not in ("outside", "regular", "idle"))
        )

    @property
    def day_intermediate(self):
        """Keep a pending intermediate close in the hub's existing full-close schedule."""
        c = self._day_cycles.get("down")
        if not c or c.get("done") or c["full"] or not c["armed"]:
            return False
        if not c["regular"] and self._day_rules["down"]["mode"] == "and":
            return False
        return self.cfg["intermediate"] or (
            self.cfg.get("cond_mode") == "half_close" and self.conditions_ok()
        )

    def _day_released(self, d):
        c = self._day_cycles.get(d, {})
        return (
            c.get("done") in ("released", "forced")
            and dt_util.now().timestamp() < c["stop"]
            and c["day"] == policy.window(self._day_config, d, dt_util.now())[0]
        )

    def _contact_missing(self):
        """No configured contact reports open, but at least one does not answer."""
        return self.window_state() in ("closed", "unknown") and facade.contact(self) is None

    def _day_unsafe(self, d):
        # Going up never locks anybody out, so a contact that does not answer must not hold the
        # morning back. Downwards the lockout stays strict.
        absent = d == "up" and self._contact_missing()
        return self._blocked_for_stages(d, contact=not absent) or [
            b for b in coordination.safety_blocks(self) if not (absent and b == "door")
        ]

    def _day_release_manual(self, d, c):
        """The permitted daily move is the time event that ends manual mode, as without daily control."""
        block = self._day_block(d, manual=False)
        if block in ("manual", "automation", "summer", "condition"):
            return block
        if not self.manual_ends_on_event:
            self._day_remember(d, c)
            return "manual"
        self._event_releases_manual()
        return self._day_block(d)

    def _day_remember(self, d, c):
        """Manual mode outlasts this move: resuming later must not return to the previous target."""
        if d == "up":
            level, state = self._open_level(), STATE_UP
        elif c["full"]:
            level, state = int(self.cfg["close_level"]), STATE_DOWN
        elif self.cfg.get("cond_mode") == "half_close" and self.conditions_ok():
            level, state = int(self.cfg["cond_level"]), STATE_INTERMEDIATE
        else:
            level, state = self._close_target()
        self.desired_level, self.desired_state, self.desired_tilt = level, state, None

    def _day_block(self, d, *, manual=True):
        mode = self.cfg[d + "_mode"]
        if self._delay_stopped or self.manual_only or (manual and (self._manual_active() or self.paused)):
            return "manual"
        if not self.hub.active or not getattr(self, "auto_" + d):
            return "automation"
        if mode.endswith("_auto") and not self.hub.area_auto(mode[:-5]):
            return "automation"
        if d == "down" and self.cfg["summer_no_close"] and self.hub.is_summer():
            return "summer"
        if self.cfg.get("cond_mode") == ("no_open" if d == "up" else "no_close") and self.conditions_ok():
            return "condition"
        if self._day_unsafe(d):
            return "safety"
        if self.privacy_target() is not None or self._privacy_on is not None or self._vent_timer:
            return "privacy"
        cover = self.hass.states.get(self.cover_entity)
        if not cover or cover.state not in ("open", "closed"):
            return "drive"
        if self.position is None or (self._command_until and dt_util.utcnow() < self._command_until):
            return "drive"
        if d == "up":
            if self.last_move and (dt_util.utcnow() - self.last_move).total_seconds() < (
                self.hub.options.get("min_minutes_since_move", 0) * 60
            ):
                return "drive"
            if self.solar_rules is None and self.auto_sun and self.cfg["heat_protection"] and self._sun_wanted()[1]:
                return "heat"
        return None

    def _sample_day(self, d, now, trigger, full, event):
        stamp = now.timestamp()
        day, start, end, stop = policy.window(self._day_config, d, now)
        c = self._day_cycles.get(d)
        value = self._day_permission(d)
        if not c or c["day"] != day:
            # Loading an entry mid-window must not manufacture a wake/sleep event.
            c = self._day_cycles[d] = dict(
                day=day,
                regular=False,
                full=False,
                status="idle",
                armed=stamp <= start or bool(c and c["day"] < day and stamp < end),
                permission=value,
                since=stamp,
                release=None,
            )
        c.update(start=start, end=end, stop=stop)
        if c.get("done"):
            return c
        if c["permission"] is not value:
            c.update(permission=value, since=stamp)
            # Even a brief loss during a queued move invalidates the original grant.
            if not (self._day_rules[d]["mode"] == "or" and c["regular"]):
                c["release"] = None
        limit = stop if self._day_rules[d]["deadline"] == "wait" else end
        if event and stamp < limit and value is True:
            eid = event.data["entity_id"]
            rows = self._day_config["entities"].get(eid, {})
            old = policy.interpret(eid, event.data.get("old_state"), rows)
            new = policy.interpret(eid, event.data.get("new_state"), rows)
            if old is not None and old != new and new == ("awake" if d == "up" else "asleep"):
                c["armed"] = True
        if d == "down" and full:
            c["full"] = True
        if trigger == d:
            c["regular"] = True
            if self._day_rules[d]["mode"] != "only" or self._day_config.get("unknown") == "regular":
                c["armed"] = True
        return c

    def _day_decide(self, d, c, ts):
        return policy.evaluate(self._day_rules[d], c, ts, self._day_config.get("unknown", "wait"))

    async def async_day_check(self, trigger=None, *, full=False, event=None):
        if not self._day_rules or self._delay_stopped:
            return
        now = dt_util.now()
        before = {d: dict(c) for d, c in self._day_cycles.items()}
        for d in self._day_rules:
            self._sample_day(d, now, trigger, full, event)
        if self._day_busy:
            self._day_dirty = True
            return
        self._day_busy = True
        try:
            due = []
            for d in self._day_rules:
                c = self._day_cycles[d]
                if c.get("done") or not c["armed"]:
                    continue
                stamp = now.timestamp()
                action, wake = self._day_decide(d, c, stamp)
                if action == "grant":
                    c["release"] = stamp
                    action, wake = self._day_decide(d, c, stamp)
                if action not in ("delay", "ready", "force"):
                    c["release"] = None
                c["status"] = action
                if wake:
                    due.append(wake)
                if action in ("expired", "skipped"):
                    c["done"] = action
                if action not in ("ready", "force"):
                    continue
                block = self._day_block(d)
                if block == "manual":
                    block = self._day_release_manual(d, c)
                if block:
                    c["status"] = block
                    if block in ("manual", "automation", "summer"):
                        c["done"] = block
                    elif c["end"] > stamp:
                        due.append(c["end"])
                    continue
                await self._day_dispatch(d, c, action)
            if self._day_dirty:
                self._day_dirty = False
                due.append(dt_util.now().timestamp() + 0.1)
            self._arm_day(min(due, default=None))
        finally:
            self._day_busy = False
            if before != self._day_cycles:
                self._changed()

    async def _day_dispatch(self, d, c, action):
        full = c["full"]

        def guard():
            if c["full"] != full:
                return False
            now = dt_util.now()
            if self._day_cycles.get(d) is not c or c.get("done") or self._day_block(d):
                return False
            if self._day_decide(d, c, now.timestamp())[0] != action:
                return False
            return action == "force" or c["permission"] is self._day_permission(d)

        if d == "up":
            accepted = await self.async_auto_open(day_guard=guard)
        elif c["full"]:
            accepted = await self.async_late_close(day_guard=guard)
        else:
            accepted = await self.async_auto_close(day_guard=guard)
        if accepted:
            c["status"] = c["done"] = "forced" if action == "force" else "released"
            c["accepted"] = dt_util.now().timestamp()
        elif not c.get("done"):
            c["status"] = "blocked"

    def day_info(self):
        result = {
            "source": self._day_source,
            "states": self._day_states(),
            "brightness": self.hub.brightness(),
        }
        for d, r in self._day_rules.items():
            c = self._day_cycles.get(d, {})
            release = c.get("release")
            result[d] = {
                "trigger": self.cfg[d + "_mode"],
                "regular": c.get("regular", False),
                "permission": self._day_permission(d),
                "status": c.get("status", "idle"),
                "start": c.get("start"),
                "deadline": c.get("end"),
                "granted": c.get("accepted") if c.get("done") == "forced" else release,
                "due": release + r["delay"] * 60 if release is not None and c.get("done") != "forced" else None,
                "accepted": c.get("accepted"),
                "pending": bool(
                    c.get("armed")
                    and not c.get("done")
                    and (c.get("regular") or c.get("status") not in ("outside", "regular"))
                ),
            }
        return result
