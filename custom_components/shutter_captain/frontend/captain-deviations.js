/* Captain Connect 3.1: differences between the plugins. Identical in all plugins. */

const NAMES = { shutter_captain: "Shutter Captain", heating_captain: "Heating Captain",
  light_captain: "Light Captain", fab3d: "3D Captain", home_assistant: "Home Assistant" };
const PANELS = { shutter_captain: "/shutter-captain", heating_captain: "/heating-captain",
  light_captain: "/light-captain", fab3d: "/fab3d" };
const RULES = {
  "device.area": ["Raum unterschiedlich hinterlegt", "Different room stored"],
  "room.floor": ["Etage unterschiedlich hinterlegt", "Different floor stored"],
  "window.azimuth": ["Fensterausrichtung unterschiedlich hinterlegt", "Different window orientation stored"],
  "cover.thermostat": ["Thermostat unterschiedlich hinterlegt", "Different thermostat stored"],
  "window.contact": ["Fensterkontakt unterschiedlich gemeldet", "Window contact reported differently"],
  "building.vacation": ["Urlaub nicht überall gleich", "Vacation mode differs"],
  "room.temperature": ["Raumtemperatur weicht über 2 °C ab", "Room temperature differs by more than 2 °C"],
};
const WORDS = { closed: ["Geschlossen", "Closed"], open: ["Offen", "Open"], tilted: ["Gekippt", "Tilted"] };

function shown(rule, value, hass, i) {
  if (value == null) return "–";
  if (rule === "device.area") return hass.areas?.[value]?.name || value;
  if (rule === "room.floor") return hass.floors?.[value]?.name || value;
  if (rule === "cover.thermostat") return hass.states?.[value]?.attributes?.friendly_name || value;
  if (rule === "window.azimuth") return value + "°";
  if (rule === "room.temperature") return value + " °C";
  if (typeof value === "boolean") return value ? ["An", "On"][i] : ["Aus", "Off"][i];
  return WORDS[value]?.[i] || value;
}

/** items: deviations from the backend. self: this plugin. button(signature, accept, label) returns HTML. */
export function deviationsView(items, { self, hass, en, esc, button }) {
  const i = en ? 1 : 0, t = (de, english) => en ? english : de;
  const entry = d => {
    const subject = d.entity_id ? hass.states?.[d.entity_id]?.attributes?.friendly_name || d.entity_id
      : d.area_id ? hass.areas?.[d.area_id]?.name || d.area_id : t("Gebäude", "Building");
    const device = /^[A-Za-z0-9_-]+$/.test(d.device_id || "") ? "/config/devices/device/" + d.device_id : "/config/areas/dashboard";
    const sides = d.sides.map(s => {
      const url = s.plugin_id === "home_assistant" ? device : PANELS[s.plugin_id];
      const name = esc(NAMES[s.plugin_id] || s.plugin_id);
      return `<li>${url && s.plugin_id !== self ? `<a href="${url}" style="color:inherit">${name}</a>` : name}: <b>${esc(String(shown(d.rule, s.value, hass, i)))}</b></li>`;
    }).join("");
    const other = d.accepted && d.accepted_by !== self;
    const note = d.accepted ? (other ? t("Bestätigt in ", "Confirmed in ") + esc(NAMES[d.accepted_by] || "Captain Connect") : t("Als gewollt bestätigt.", "Confirmed as intended."))
      : d.pause ? t("Die gemeinsame Automatik pausiert für dieses Gerät. Jedes Plugin läuft allein weiter.", "Joint automation is paused for this device. Each plugin keeps running on its own.")
      : t("Nur ein Hinweis, nichts pausiert.", "Information only, nothing is paused.");
    return `<div class="cc-deviation" style="padding:12px 0;border-top:1px solid var(--divider-color);overflow-wrap:anywhere">
      <b>${esc(subject)}</b> · ${esc(RULES[d.rule]?.[i] || d.rule)}
      <ul style="margin:6px 0;padding-left:20px">${sides}</ul><p style="margin:6px 0">${note}</p>
      ${other ? "" : button(d.signature, !d.accepted, d.accepted ? t("Wieder melden", "Report again") : t("Ist so gewollt", "This is intended"))}</div>`;
  };
  const open = (items || []).filter(d => !d.accepted), done = (items || []).filter(d => d.accepted);
  const intro = open.length
    ? t("Gleiche den Wert in einem der Plugins an, dann verschwindet der Hinweis.", "Align the value in one of the plugins and the notice disappears.")
    : t("Keine offenen Abweichungen in den freigegebenen Daten.", "No open differences in the shared data.");
  return `<p>${intro}</p>${open.map(entry).join("")}` + (done.length
    ? `<details><summary>${t("Gewollte Unterschiede", "Intended differences")} (${done.length})</summary>${done.map(entry).join("")}</details>` : "");
}
