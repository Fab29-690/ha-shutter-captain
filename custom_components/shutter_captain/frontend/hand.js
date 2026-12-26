// Why a shutter is in manual mode and what a weather warning does, in words for people.
const CAUSE = {
  user: ["in Home Assistant bedient", "operated in Home Assistant"],
  automation: ["durch eine andere Automation in Home Assistant", "by another automation in Home Assistant"],
  script: ["durch ein Skript in Home Assistant", "by a script in Home Assistant"],
  group: ["über eine Rollladengruppe bedient", "operated through a cover group"],
  device: ["vermutlich Wandschalter, Fernbedienung oder App des Herstellers", "probably a wall switch, remote or the manufacturer's app"],
  outage: ["die Höhe war nach einem Ausfall oder Neustart eine andere", "the height was different after an outage or restart"],
  travel: ["die Fahrt dauerte länger als die eingestellte Fahrzeit oder wurde unterwegs gestoppt", "the move took longer than the configured travel time or was stopped on the way"],
  pause: ["mit „Manuell“ angehalten", "held with “Manual”"],
  vent: ["Knopf „Lüften“", "“Vent” button"],
  privacy: ["Knopf „Sichtschutz“", "“Privacy” button"],
  my: ["Knopf „My-Position“", "“My position” button"],
  scene: ["durch eine Szene", "by a scene"],
  dashboard: ["Höhe in Shutter Captain eingestellt", "height set in Shutter Captain"],
};
const NAMED = {
  automation: ["durch die Automation „{n}“", "by the automation “{n}”"],
  script: ["durch das Skript „{n}“", "by the script “{n}”"],
  scene: ["durch die Szene „{n}“", "by the scene “{n}”"],
};

const same = (a, b) => a.toDateString() === b.toDateString();
/** "22:14", with the day in front if it is not today. */
export function clock(iso, locale) {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  const time = { hour: "2-digit", minute: "2-digit" };
  return same(at, new Date()) ? at.toLocaleTimeString(locale, time) : at.toLocaleString(locale, { weekday: "short", ...time });
}

/** "Seit 22:14 Uhr · von 0 auf 50 % · vermutlich Wandschalter …", or "" without a known cause. */
export function manualText(host, info) {
  if (!info || !Object.hasOwn(CAUSE, info.kind)) return "";
  const de = host.lang === "de", i = de ? 0 : 1, at = clock(info.since, host.locale);
  const parts = [];
  if (at) parts.push(de ? `Seit ${at} Uhr` : `Since ${at}`);
  if (typeof info.from === "number" && typeof info.to === "number" && info.from !== info.to)
    parts.push(de ? `von ${info.from} auf ${info.to} %` : `from ${info.from} to ${info.to} %`);
  parts.push(info.name && NAMED[info.kind] ? NAMED[info.kind][i].replace("{n}", () => info.name) : CAUSE[info.kind][i]);
  return parts.join(" · ");
}

/** Reasons of the journal: manual_device, manual_user … */
export const JOURNAL = [0, 1].map((i) => Object.fromEntries(Object.entries(CAUSE).map(([k, v]) =>
  [`manual_${k}`, `${["Handbetrieb", "Manual mode"][i]}: ${v[i]}`])));

/* ---- weather warnings ---- */
/** "Amtliche WARNUNG vor STURMBÖEN · bis 21:00 Uhr" */
export function warningText(host, w) {
  const de = host.lang === "de", now = Date.now();
  const start = w.start && new Date(w.start) > now ? clock(w.start, host.locale) : "", end = w.end ? clock(w.end, host.locale) : "";
  const span = [start && (de ? `ab ${start}` : `from ${start}`), end && (de ? `bis ${end}` : `until ${end}`)].filter(Boolean).join(" ");
  return [w.text || (de ? "Unwetterwarnung" : "Weather warning"), span && (de ? span + " Uhr" : span)].filter(Boolean).join(" · ");
}

/** Entities that carry official warnings, so nobody has to know their names. */
export function warningSources(states) {
  return Object.values(states).filter((s) => {
    const a = s.attributes || {}, id = s.entity_id || "";
    return (id.startsWith("sensor.") && ("warning_count" in a && "region_name" in a ||
        (a.options || []).join() === "none,yellow,orange,red")) ||
      (id.startsWith("binary_sensor.") && ("awareness_level" in a || /meteoalarm/i.test(a.attribution || "")));
  }).map((s) => s.entity_id).sort();
}

/** Live box at the top of the warning settings. */
export function warningBox(host, esc, data, saved, states) {
  const t = (de, en) => host.lang === "de" ? de : en;
  const chosen = data.warning_entities || [];
  const line = (icon, text) => `<div class="help"><ha-icon icon="${icon}" style="--mdc-icon-size:18px"></ha-icon> ${text}</div>`;
  const out = [];
  if (!data.warning_enabled) {
    out.push(line("mdi:information-outline", esc(t(
      "Deine Wind- und Regensensoren merken erst etwas, wenn es schon weht oder regnet. Eine amtliche Warnung kommt oft früher. Eingeschaltet fährt Shutter Captain Markisen vorher ein und schließt Dachfenster. Deine Sensoren arbeiten unverändert weiter. Rollläden reagieren nur auf Hagel, und nur wenn du es beim einzelnen Rollladen unter „Extras & Alarme“ einstellst.",
      "Your wind and rain sensors only notice the weather once it has arrived. An official warning often comes earlier. When switched on, Shutter Captain retracts awnings and closes roof windows beforehand. Your sensors keep working as before. Shutters only react to hail, and only if you choose it for the single shutter under “Extras & alarms”."))));
    return out.join("");
  }
  const found = warningSources(states).filter((id) => !chosen.includes(id));
  if (found.length) out.push(line("mdi:lightbulb-on-outline", esc(t("In Home Assistant gefunden:", "Found in Home Assistant:")) + " " + found.slice(0, 6).map((id) =>
    `<button type="button" class="chip" data-warning-add="${esc(id)}">+ ${esc(states[id]?.attributes.friendly_name || id)}</button>`).join(" ")));
  if (!chosen.length) out.push(line("mdi:alert-outline", esc(found.length
    ? t("Tippe auf einen Vorschlag. Beim Deutschen Wetterdienst nimmst du am besten beide Sensoren: die aktuelle Warnstufe und die Vorabwarnung.", "Tap a suggestion. For the German weather service it is best to take both sensors: the current warning level and the advance warning.")
    : t("Noch keine Quelle gefunden. Füge zuerst in Home Assistant unter Einstellungen → Geräte & Dienste → Integration hinzufügen einen Warndienst hinzu: in Deutschland „Deutscher Wetterdienst (DWD) Weather Warnings“, in Österreich „GeoSphere Austria Warnings“, sonst in Europa „MeteoAlarm“. Danach erscheint er hier als Vorschlag.",
        "No source found yet. First add a warning service in Home Assistant under Settings → Devices & services → Add integration: “Deutscher Wetterdienst (DWD) Weather Warnings” for Germany, “GeoSphere Austria Warnings” for Austria, “MeteoAlarm” elsewhere in Europe. It then shows up here as a suggestion."))));
  if (saved) {
    const name = (id) => states[id]?.attributes.friendly_name || id;
    for (const w of saved.active || []) out.push(line("mdi:weather-lightning", "<b>" + esc(t("Jetzt aktiv: ", "Active now: ") + warningText(host, w)) + "</b>"));
    for (const w of saved.coming || []) out.push(line("mdi:clock-outline", esc(t("Kommt noch: ", "Coming up: ") + warningText(host, w))));
    if (chosen.length && !saved.active?.length && !saved.coming?.length) out.push(line("mdi:check-circle-outline", esc(t("Im Moment gibt es keine passende Warnung.", "There is no matching warning at the moment."))));
    for (const id of saved.silent || []) out.push(line("mdi:alert-outline", esc(name(id) + t(" antwortet gerade nicht. Eine bekannte Warnung gilt bis zu ihrem Ende weiter.", " does not respond right now. A known warning stays valid until it ends."))));
    for (const id of saved.unreadable || []) out.push(line("mdi:alert-outline", esc(name(id) + t(" verrät nicht, wovor gewarnt wird, und wird deshalb nicht beachtet. Bei NINA ist das immer so.", " does not say what the warning is about, so it is ignored. This is always the case with NINA."))));
  }
  return out.join("");
}
