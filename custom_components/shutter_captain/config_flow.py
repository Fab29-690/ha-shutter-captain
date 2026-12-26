"""Config flow (hub), options flow (global settings) and shutter subentry flow."""

from __future__ import annotations

from typing import Any

import voluptuous as vol

from homeassistant.config_entries import (
    ConfigEntry,
    ConfigFlow,
    ConfigFlowResult,
    ConfigSubentryFlow,
    OptionsFlow,
    SubentryFlowResult,
)
from homeassistant.core import callback
from homeassistant.helpers import selector

from . import logic
from . import close_delay, day_control, solar
from .const import (
    DOMAIN,
    GLOBAL_DEFAULTS,
    GLOBAL_SECTIONS,
    NAME,
    SHUTTER_DEFAULTS,
    SHUTTER_SECTIONS,
    SUBENTRY_SHUTTER,
    Field,
)


def _selector(field: Field) -> Any:
    if field.kind in ("day", "solar"):
        return selector.ObjectSelector()
    if field.kind == "bool":
        return selector.BooleanSelector()
    if field.kind in ("int", "float"):
        return selector.NumberSelector(
            selector.NumberSelectorConfig(
                min=field.min,
                max=field.max,
                step=field.step or 1,
                unit_of_measurement=field.unit,
                mode=selector.NumberSelectorMode.BOX,
            )
        )
    if field.kind == "time":
        return selector.TimeSelector()
    if field.kind == "select":
        return selector.SelectSelector(
            selector.SelectSelectorConfig(
                options=list(field.options),
                translation_key=field.key.split("_", 1)[1]
                if field.key.startswith(("living_", "sleep_", "children_"))
                else field.key,
                mode=selector.SelectSelectorMode.DROPDOWN,
            )
        )
    if field.kind == "multiselect":
        return selector.SelectSelector(
            selector.SelectSelectorConfig(
                options=list(field.options),
                translation_key=field.key,
                multiple=True,
                mode=selector.SelectSelectorMode.LIST,
            )
        )
    if field.kind == "entities":
        return selector.EntitySelector(selector.EntitySelectorConfig(domain=list(field.domains), multiple=True))
    if field.kind == "entity":
        if field.domains:
            return selector.EntitySelector(selector.EntitySelectorConfig(domain=list(field.domains)))
        return selector.EntitySelector(selector.EntitySelectorConfig())
    return selector.TextSelector()


def build_schema(fields: list[Field], values: dict[str, Any]) -> vol.Schema:
    """Voluptuous schema for a list of fields, pre-filled with `values`."""
    schema: dict[Any, Any] = {}
    for field in fields:
        current = values.get(field.key, field.default)
        if field.optional:
            key = vol.Optional(field.key, description={"suggested_value": current})
        elif current is None:
            key = vol.Required(field.key)
        else:
            key = vol.Required(field.key, default=current)
        schema[key] = _selector(field)
    return vol.Schema(schema)


def clean(fields: list[Field], user_input: dict[str, Any]) -> tuple[dict[str, Any], dict[str, str]]:
    """Normalise input: cleared optional fields become None, numbers get their type."""
    data: dict[str, Any] = {}
    errors: dict[str, str] = {}
    for field in fields:
        value = user_input.get(field.key)
        if field.kind == "entities":
            data[field.key] = [v for v in (value or []) if isinstance(v, str) and v]
            continue
        if value in (None, "") and field.optional:
            data[field.key] = None
            continue
        if field.kind == "solar" and not solar.valid(value):
            errors[field.key] = "invalid_solar"
        if field.kind == "day" and not day_control.valid(field.key, value):
            errors[field.key] = "invalid_day"
        if field.kind == "multiselect":
            value = [v for v in (value or []) if v in field.options]
        elif field.kind == "int" and value is not None:
            value = int(value)
        elif field.kind == "float" and value is not None:
            value = float(value)
        elif field.kind == "daymonth" and not logic.valid_day_month(value):
            errors[field.key] = "invalid_day_month"
        data[field.key] = value
    return data, errors


# --------------------------------------------------------------------- hub


class ShutterCaptainConfigFlow(ConfigFlow, domain=DOMAIN):
    """Create the single Shutter Captain hub."""

    VERSION = 1

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        """Confirm and create."""
        if user_input is not None:
            return self.async_create_entry(title=NAME, data={}, options=dict(GLOBAL_DEFAULTS))
        return self.async_show_form(step_id="user", data_schema=vol.Schema({}))

    @staticmethod
    @callback
    def async_get_options_flow(config_entry: ConfigEntry) -> OptionsFlow:
        """Global settings."""
        return ShutterCaptainOptionsFlow()

    @classmethod
    @callback
    def async_get_supported_subentry_types(
        cls, config_entry: ConfigEntry
    ) -> dict[str, type[ConfigSubentryFlow]]:
        """Shutters are subentries of the hub."""
        return {SUBENTRY_SHUTTER: ShutterSubentryFlow}


# ----------------------------------------------------------------- options


class ShutterCaptainOptionsFlow(OptionsFlow):
    """Menu with one page per settings group."""

    async def async_step_init(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        """Menu."""
        return self.async_show_menu(step_id="init", menu_options=list(GLOBAL_SECTIONS))

    async def _section(self, section: str, user_input: dict[str, Any] | None) -> ConfigFlowResult:
        fields = GLOBAL_SECTIONS[section]
        current = {**GLOBAL_DEFAULTS, **self.config_entry.options}
        errors: dict[str, str] = {}
        if user_input is not None:
            data, errors = clean(fields, user_input)
            if section == "solar_defaults" and any(
                not solar.valid_config({**current, **data}, s.data) for s in self.config_entry.subentries.values()
            ):
                errors["base"] = "invalid_solar"
            if not errors:
                return self.async_create_entry(data={**current, **data})
            current.update(user_input)
        return self.async_show_form(
            step_id=section, data_schema=build_schema(fields, current), errors=errors
        )

    async def async_step_solar_defaults(self, user_input=None) -> ConfigFlowResult:
        return await self._section("solar_defaults", user_input)

    async def async_step_day_control(self, user_input=None) -> ConfigFlowResult:
        return await self._section("day_control", user_input)

    async def async_step_area_living(self, user_input=None) -> ConfigFlowResult:
        """Living area times."""
        return await self._section("area_living", user_input)

    async def async_step_area_sleep(self, user_input=None) -> ConfigFlowResult:
        """Sleeping area times."""
        return await self._section("area_sleep", user_input)

    async def async_step_area_children(self, user_input=None) -> ConfigFlowResult:
        """Children area times."""
        return await self._section("area_children", user_input)

    async def async_step_astro(self, user_input=None) -> ConfigFlowResult:
        """Astro settings."""
        return await self._section("astro", user_input)

    async def async_step_days(self, user_input=None) -> ConfigFlowResult:
        """Workdays, holidays, vacation."""
        return await self._section("days", user_input)

    async def async_step_seasons(self, user_input=None) -> ConfigFlowResult:
        """Summer and Christmas."""
        return await self._section("seasons", user_input)

    async def async_step_brightness(self, user_input=None) -> ConfigFlowResult:
        """Brightness sensor."""
        return await self._section("brightness", user_input)

    async def async_step_special(self, user_input=None) -> ConfigFlowResult:
        """Special times."""
        return await self._section("special", user_input)

    async def async_step_open_notice(self, user_input=None) -> ConfigFlowResult:
        """Reminder of shutters that are still open at night."""
        return await self._section("open_notice", user_input)

    async def async_step_alarms(self, user_input=None) -> ConfigFlowResult:
        """Alarms."""
        return await self._section("alarms", user_input)

    async def async_step_warnings(self, user_input=None) -> ConfigFlowResult:
        """Official weather warnings."""
        return await self._section("warnings", user_input)

    async def async_step_behaviour(self, user_input=None) -> ConfigFlowResult:
        """General behaviour."""
        return await self._section("behaviour", user_input)

    async def async_step_awnings(self, user_input=None) -> ConfigFlowResult:
        """Awning settings."""
        return await self._section("awnings", user_input)

    async def async_step_garages(self, user_input=None) -> ConfigFlowResult:
        """Garage door settings."""
        return await self._section("garages", user_input)

    async def async_step_roof_windows(self, user_input=None) -> ConfigFlowResult:
        """Roof window settings."""
        return await self._section("roof_windows", user_input)

    async def async_step_appearance(self, user_input=None) -> ConfigFlowResult:
        """Colours and weather for panel and card."""
        return await self._section("appearance", user_input)


# ----------------------------------------------------------------- shutter


class ShutterSubentryFlow(ConfigSubentryFlow):
    """Add or edit one shutter in four steps."""

    def __init__(self) -> None:
        """Init."""
        self._data: dict[str, Any] = {}
        self._reconfigure = False

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> SubentryFlowResult:
        """New shutter."""
        self._data = dict(SHUTTER_DEFAULTS)
        return await self.async_step_main()

    async def async_step_reconfigure(
        self, user_input: dict[str, Any] | None = None
    ) -> SubentryFlowResult:
        """Edit an existing shutter."""
        self._reconfigure = True
        self._data = {**SHUTTER_DEFAULTS, **self._get_reconfigure_subentry().data}
        return await self.async_step_main()

    async def _step(
        self, step: str, nxt: str | None, user_input: dict[str, Any] | None
    ) -> SubentryFlowResult:
        fields = [f for f in SHUTTER_SECTIONS[step] if f.kind != "presence"]
        errors: dict[str, str] = {}
        if user_input is not None:
            data, errors = clean(fields, user_input)
            if step == "solar" and not solar.valid_config(self._get_entry().options, {**self._data, **data}):
                errors["base"] = "invalid_solar"
            if step == "close_delay" and not close_delay.valid({**self._data, **data}):
                errors["base"] = "invalid_delay"
            if step == "main" and not errors:
                errors = self._check_cover(data["cover_entity"])
            if not errors:
                self._data.update(data)
                if step == "close_delay" and data["delay_enabled"] and data["delay_mode"] != "entity":
                    self._data = close_delay.upgrade(self._data, self.hass.states.get)
                    self._pending_sources = close_delay.select_ids(self._data)
                    return await self.async_step_presence_mapping()
                if nxt is None:
                    return self._finish()
                return await getattr(self, f"async_step_{nxt}")()
            self._data.update(user_input)
        return self.async_show_form(
            step_id=step,
            data_schema=build_schema(fields, self._data),
            errors=errors,
            last_step=nxt is None,
        )

    def _check_cover(self, cover: str) -> dict[str, str]:
        own = self._get_reconfigure_subentry().subentry_id if self._reconfigure else None
        for sub in self._get_entry().subentries.values():
            if sub.subentry_id != own and sub.data.get("cover_entity") == cover:
                return {"cover_entity": "already_configured"}
        return {}

    async def async_step_main(self, user_input=None) -> SubentryFlowResult:
        """Cover, modes and heights."""
        return await self._step("main", "window", user_input)

    async def async_step_window(self, user_input=None) -> SubentryFlowResult:
        """Window/door contact."""
        return await self._step("window", "sun", user_input)

    async def async_step_sun(self, user_input=None) -> SubentryFlowResult:
        """Sun protection."""
        nxt = "solar" if self._data.get("device_type", "shutter") == "shutter" else "conditions"
        return await self._step("sun", nxt, user_input)

    async def async_step_solar(self, user_input=None) -> SubentryFlowResult:
        return await self._step("solar", "conditions", user_input)

    async def async_step_conditions(self, user_input=None) -> SubentryFlowResult:
        """Own conditions."""
        nxt = "daily" if self._data.get("device_type", "shutter") == "shutter" else "stages"
        return await self._step("conditions", nxt, user_input)

    async def async_step_daily(self, user_input=None) -> SubentryFlowResult:
        return await self._step("daily", "close_delay", user_input)

    async def async_step_close_delay(self, user_input=None) -> SubentryFlowResult:
        """Optional evening hold and arrival settings."""
        return await self._step("close_delay", "stages", user_input)

    async def async_step_presence_mapping(self, user_input=None) -> SubentryFlowResult:
        """One form per dropdown, preserving mappings for temporarily missing values."""
        if not self._pending_sources:
            return await self.async_step_stages()
        eid = self._pending_sources[0]
        options = close_delay.options(self.hass.states.get(eid))
        mapping = self._data.get("delay_mapping") or {}
        rows = mapping.get(eid, {})
        errors = {}
        choices = ("home", "away", "ignore")
        if user_input is not None:
            try:
                updated = close_delay.assign_options(rows, options, user_input)
            except ValueError:
                errors["base"] = "presence_conflict"
            else:
                self._data["delay_mapping"] = {**mapping, eid: updated}
                self._pending_sources.pop(0)
                return await self.async_step_presence_mapping()
        schema = {}
        if options:
            for role in choices:
                current = [v for v in options if rows.get(v) == role]
                schema[vol.Optional(role, description={"suggested_value": current})] = selector.SelectSelector(
                    selector.SelectSelectorConfig(options=options, multiple=True)
                )
        return self.async_show_form(
            step_id="presence_mapping", data_schema=vol.Schema(schema), errors=errors,
            description_placeholders={"entity": eid, "count": str(len(options))},
        )

    async def async_step_stages(self, user_input=None) -> SubentryFlowResult:
        """Closing stages."""
        return await self._step("stages", "extra", user_input)

    async def async_step_extra(self, user_input=None) -> SubentryFlowResult:
        """Extras and alarms."""
        return await self._step("extra", "positions", user_input)

    async def async_step_positions(self, user_input=None) -> SubentryFlowResult:
        """Privacy/My position, frost and insect protection."""
        return await self._step("positions", "privacy", user_input)

    async def async_step_privacy(self, user_input=None) -> SubentryFlowResult:
        """Privacy by entity."""
        return await self._step("privacy", "drive", user_input)

    async def async_step_drive(self, user_input=None) -> SubentryFlowResult:
        """Lock entity, move check, drive without position feedback, height and slats."""
        return await self._step("drive", None, user_input)

    def _finish(self) -> SubentryFlowResult:
        cover = self._data["cover_entity"]
        title = self._data.get("name") or _friendly(self.hass, cover)
        if self._reconfigure:
            return self.async_update_and_abort(
                self._get_entry(),
                self._get_reconfigure_subentry(),
                title=title,
                data=self._data,
                unique_id=cover,
            )
        return self.async_create_entry(title=title, data=self._data, unique_id=cover)


def _friendly(hass, entity_id: str) -> str:
    state = hass.states.get(entity_id)
    if state and state.attributes.get("friendly_name"):
        return str(state.attributes["friendly_name"])
    return entity_id
