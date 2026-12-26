import { coverRoom, roomName, roomList, editRoom } from "./rooms.js?v=4.13.0";
import { shutterSetup } from "./setup.js?v=4.13.0";
import { studio, startPage } from "./studio.js?v=4.13.0";
import { quickList, quickButtons, runQuick } from "./favorites.js?v=4.13.0";
import { preferences, loadViews, readView, writeView, sharing, setSharing, hasOwnView, shareOwnView } from "./views.js?v=4.13.0";
import { homeCards, buildOverview, fillDevices, wireOverview, homeEditor, OVERVIEW_CSS } from "./overview.js?v=4.13.0";
import { cockpit } from "./operations.js?v=4.13.0";
import { wireSolar, solarRows, solarSummary, solarMode, solarList, conditionHint } from "./solar.js?v=4.6.3";
import { dayRows, daySummary, wireDay, dayError } from "./day-control.js?v=4.5.0";
import { appearance, observeAppearance } from "./captain-appearance.js";
import { manualText, warningText, warningBox, JOURNAL } from "./hand.js?v=4.13.0";
import { placeHouse } from "./captain-deviations.js?v=4.13.0";

const isDropdown = eid => /^(input_select|select)\./.test(eid);

/* Shutter Captain – sidebar panel for Home Assistant.
 * Plain web component (no build step). Uses Home Assistant theme variables,
 * so light and dark themes work automatically.
 */

const DOMAIN = "shutter_captain";
const AREAS = ["living", "sleep", "children"];
const LANG_KEY = "shutter-captain-language";
const LAYOUT_KEY = "shutter-captain-layout";
const MENU_KEY = "shutter-captain-menu"; // {off: [section], closed: bool}, see views.js

const T = {
  de: {
    title: "Shutter Captain",
    overview: "Übersicht",
    shutters: "Rollläden bearbeiten",
    settings: "Einstellungen",
    all: "Alle",
    living: "Wohnen",
    sleep: "Schlafen",
    children: "Kinder",
    open: "Öffnen",
    close: "Schließen",
    stop: "Stopp",
    sun_protect: "Sonnenschutz",
    auto: "Automatik",
    resume: "Fortsetzen",
    pause: "Pause",
    pause_1h: "1 Std. pausieren",
    pause_3h: "3 Std. pausieren",
    pause_inf: "Bis Fortsetzen pausieren",
    today: "Heute",
    workday: "Arbeitstag",
    free_day: "Freier Tag",
    tomorrow_free: "morgen frei",
    tomorrow_work: "morgen Arbeitstag",
    vacation_home: "Urlaub zu Hause",
    vacation: "Verreist",
    school_holiday: "Schulferien",
    am_auto: "Automatik",
    am_manual: "Manuell",
    aw_extend: "Ausfahren", aw_retract: "Einfahren", none_of_type: "Noch keine eingerichtet.",
    master: "Automatik",
    vent: "Lüften",
    summer: "Sommer",
    xmas: "Weihnachtszeit",
    sun: "Sonne",
    azimuth: "Richtung",
    elevation: "Höhe",
    next_open: "Öffnet",
    next_close: "Schließt",
    tomorrow: "morgen",
    no_plan: "—",
    auto_up: "Auf",
    auto_down: "Ab",
    auto_sun: "Sonne",
    window_open: "Fenster offen",
    window_tilted: "Fenster gekippt",
    alarm_active: "Alarm aktiv",
    until: "bis",
    edit: "Bearbeiten",
    add: "Rollladen hinzufügen",
    duplicate: "Duplizieren",
    delete: "Löschen",
    save: "Speichern",
    cancel: "Abbrechen",
    saved: "Gespeichert",
    confirm_delete: "Rollladen „{name}“ wirklich entfernen? Die Entitäten werden gelöscht.",
    bulk_edit: "Auswahl gemeinsam bearbeiten",
    bulk_hint: "Nur Felder, die du änderst, werden auf alle {n} Rollläden übertragen.",
    selected: "ausgewählt",
    empty_title: "Noch keine Rollläden",
    empty_text: "Füge deinen ersten Rollladen hinzu – Zeiten, Sonnenschutz und Fensterkontakt stellst du direkt hier ein.",
    not_setup: "Shutter Captain ist noch nicht eingerichtet. Füge die Integration unter Einstellungen → Geräte & Dienste hinzu.",
    readonly: "Nur Administratoren können Einstellungen ändern.",
    col_name: "Rollladen",
    col_open: "Öffnen",
    col_close: "Schließen",
    col_sun: "Sonnenschutz",
    col_window: "Fenster",
    yes: "ja",
    no: "—",
    search: "Suchen …",
    unsaved: "Ungespeicherte Änderungen",
    why: "Grund",
    position: "Position",
    alarms: { fire: "Feuer", rain: "Regen", wind1: "Wind 1", wind2: "Wind 2", frost: "Frost", hail: "Hagelwarnung" },
  },
  en: {
    title: "Shutter Captain",
    overview: "Overview",
    shutters: "Edit shutters",
    settings: "Settings",
    all: "All",
    living: "Living",
    sleep: "Sleeping",
    children: "Children",
    open: "Open",
    close: "Close",
    stop: "Stop",
    sun_protect: "Sun protection",
    auto: "Automatic",
    resume: "Resume",
    pause: "Pause",
    pause_1h: "Pause 1 h",
    pause_3h: "Pause 3 h",
    pause_inf: "Pause until resumed",
    today: "Today",
    workday: "Workday",
    free_day: "Day off",
    tomorrow_free: "tomorrow off",
    tomorrow_work: "tomorrow workday",
    vacation_home: "Holiday at home",
    vacation: "Travelling",
    school_holiday: "School holidays",
    am_auto: "Automatic",
    am_manual: "Manual",
    aw_extend: "Extend", aw_retract: "Retract", none_of_type: "None set up yet.",
    master: "Automation",
    vent: "Vent",
    summer: "Summer",
    xmas: "Christmas",
    sun: "Sun",
    azimuth: "Azimuth",
    elevation: "Elevation",
    next_open: "Opens",
    next_close: "Closes",
    tomorrow: "tomorrow",
    no_plan: "—",
    auto_up: "Up",
    auto_down: "Down",
    auto_sun: "Sun",
    window_open: "Window open",
    window_tilted: "Window tilted",
    alarm_active: "Alarm active",
    until: "until",
    edit: "Edit",
    add: "Add shutter",
    duplicate: "Duplicate",
    delete: "Delete",
    save: "Save",
    cancel: "Cancel",
    saved: "Saved",
    confirm_delete: "Really remove shutter “{name}”? Its entities will be deleted.",
    bulk_edit: "Edit selection together",
    bulk_hint: "Only fields you change are applied to all {n} shutters.",
    selected: "selected",
    empty_title: "No shutters yet",
    empty_text: "Add your first shutter – schedule, sun protection and window contact are set right here.",
    not_setup: "Shutter Captain is not set up yet. Add the integration under Settings → Devices & services.",
    readonly: "Only administrators can change settings.",
    col_name: "Shutter",
    col_open: "Open",
    col_close: "Close",
    col_sun: "Sun protection",
    col_window: "Window",
    yes: "yes",
    no: "—",
    search: "Search …",
    unsaved: "Unsaved changes",
    why: "Reason",
    position: "Position",
    alarms: { fire: "Fire", rain: "Rain", wind1: "Wind 1", wind2: "Wind 2", frost: "Frost", hail: "Hail warning" },
  },
};

const REASONS = {
  de: {
    delay_entity:"Schließverzögerung · Entität aktiv",delay_presence:"Schließverzögerung · anwesend",
    delay_both:"Schließverzögerung · Entität und Anwesenheit",delay_grace:"Nachlauf vor dem Schließen",
    delay_unknown:"Schließverzögerung · Anwesenheit unklar",
    delay_blocked:"Schließen gesperrt",delay_close:"Automatisch geschlossen",delay_deadline:"Schließfrist erreicht",
    delay_reopen:"Bei Heimkehr geöffnet",delay_expired:"Schließfrist verpasst",
    cc3_gain:"Sonnenwärme nutzen", cc3_shade:"Thermische Beschattung", cc3_night:"Nachtdämmung",
    cc3_shadow:"Gebäudeschatten", cc3_geometry:"Beschattung nach Fenstergeometrie",
    cc3_light_open:"Tageslicht hereinlassen", cc3_light_close:"Lichtszene schließen", cc3_light_shade:"Lichtszene beschatten",
    cc3_away_open:"Verreist · öffnen", cc3_away_close:"Verreist · schließen", cc3_control:"Captain Connect · Positionsbefehl",
    dashboard_manual:"Handbetrieb", studio_cinema:"Kino",studio_return:"Kino beendet",studio_night:"Nachtdämmung",studio_away_open:"Verreist",studio_away_close:"Verreist",studio_learned:"Lernregel",studio_wake:"Aufwachen",studio_light:"Tageslicht für Light Captain",scene: "Szene", connect_gain: "Sonnenwärme nutzen", connect_shade: "Hitzeschutz",
    start: "Gestartet",
    scheduled_open: "Zeitplan: geöffnet",
    scheduled_close: "Zeitplan: geschlossen",
    late_close: "Spät schließen",
    intermediate_close: "Zwischenposition → ganz geschlossen",
    command_open: "Befehl: öffnen",
    garage_arrival: "Jemand kommt heim – geöffnet", garage_condition_open: "Bedingung erfüllt – geöffnet", garage_condition_close: "Bedingung erfüllt – geschlossen",
    garage_emergency: "NOTFALL-ÖFFNER – Tor als Fluchtweg geöffnet", garage_emergency_cleared: "Notfall-Öffner beendet", garage_vent: "Lüften – Tor auf Lüftungshöhe",
    command_close: "Befehl: schließen",
    command_sun: "Befehl: Sonnenschutz",
    resumed: "Automatik fortgesetzt",
    paused: "Pausiert",
    manual_move: "Von Hand bewegt – Automatik wartet",
    moved_to_known_level: "Von Hand auf bekannte Höhe – Automatik bleibt aktiv",
    window_lockout: "Fenster offen – Aussperrschutz verhindert Fahrt",
    window_open: "Fenster offen – Lüftungshöhe",
    window_tilted: "Fenster gekippt – Lüftungshöhe",
    window_closed: "Fenster zu – Automatik-Position",
    window_closed_stay: "Fenster zu – bleibt stehen (kein Nachfahren eingestellt)",
    master_off: "Automatik (gesamt) ist aus",
    emergency: "Notfall – Notfallposition",
    emergency_cleared: "Notfall beendet – zurück zur Automatik",
    blocked_emergency: "Notfall aktiv – Automatik gesperrt",
    stage2: "Zweite Schließstufe (Nacht)",
    awning_wind: "Wind – Markise eingefahren", awning_rain: "Regen – Markise eingefahren", awning_frost: "Frost – Markise eingefahren", awning_warning: "Unwetterwarnung – Markise eingefahren", roof_warning: "Unwetterwarnung – Dachfenster geschlossen",
    awning_evening: "Abends eingefahren", awning_extend: "Sonne – Markise ausgefahren", awning_retract: "Keine Sonne – Markise eingefahren",
    garage_auto_close: "Stand zu lange offen – geschlossen", garage_close_time: "Abends geschlossen", garage_presence: "Alle weg – geschlossen",
    condition_no_open: "Eigene Bedingung: nicht geöffnet",
    condition_no_close: "Eigene Bedingung: nicht geschlossen",
    condition_half_close: "Eigene Bedingung: nur teilweise geschlossen",
    vent_button: "Lüften – bleibt bis zum nächsten Zeitereignis",
    vent_position: "Geschlossen, wegen offenem Fenster auf Lüftungshöhe",
    sun_sun_protect: "Sonne scheint aufs Fenster",
    sun_heat_protect: "Hitzeschutz",
    sun_up: "Sonnenschutz beendet",
    sun_disabled: "Sonnenschutz deaktiviert",
    summer_no_close: "Sommer – bleibt offen",
    auto_up_off: "Automatisches Öffnen ist aus",
    auto_down_off: "Automatisches Schließen ist aus",
    area_auto_off_up: "Bereichsautomatik aus – nicht geöffnet",
    area_auto_off_down: "Bereichsautomatik aus – nicht geschlossen",
    recently_moved: "Kürzlich bewegt – Öffnen übersprungen",
    blocked_manual: "Handbetrieb – Automatik wartet",
    cover_unavailable: "Rollladen nicht erreichbar",
    alarm_fire: "Feueralarm",
    fire_cleared_waiting: "Feueralarm vorbei – mit Öffnen/Schließen freigeben",
    alarm_rain: "Regenalarm",
    alarm_wind1: "Windalarm 1",
    alarm_wind2: "Windalarm 2",
    alarm_frost: "Frostschutz",
    alarm_hail: "Hagelwarnung – Schutzhöhe", blocked_alarm_hail: "Hagelwarnung – Automatik wartet bis zum Ende", alarm_hail_frost_lock: "Hagelwarnung – wegen Frostsperre nicht gefahren",
    alarm_cleared: "Alarm beendet",
    frost_cleared: "Frost vorbei",
    blocked_alarm_fire: "Feueralarm blockiert",
    blocked_alarm_rain: "Regenalarm blockiert",
    blocked_alarm_wind1: "Windalarm blockiert",
    blocked_alarm_wind2: "Windalarm blockiert",
    open_stage1: "Öffnungsstufe 1 – teilweise geöffnet", open_stage2: "Öffnungsstufe 2 – ganz geöffnet",
    frost_lock: "Frostsperre – keine automatische Fahrt", frost_lock_cleared: "Frostsperre beendet", blocked_frost_lock: "Frostsperre – Fahrt verhindert",
    frost_cleared_open: "Frost vorbei – ganz geöffnet",
    alarm_rain_frost_lock: "Regenalarm – wegen Frostsperre nicht gefahren", alarm_wind1_frost_lock: "Windalarm – wegen Frostsperre nicht gefahren", alarm_wind2_frost_lock: "Windalarm – wegen Frostsperre nicht gefahren",
    insect: "Insektenschutz – kurz ganz hoch", insect_back: "Insektenschutz – zurück", insect_done: "Insektenschutz erledigt",
    privacy_button: "Sichtschutz – bleibt bis zum nächsten Zeitereignis", my_button: "My-Position – bleibt bis zum nächsten Zeitereignis",
    roof_rain: "Regen – Dachfenster geschlossen", roof_wind: "Wind – Dachfenster geschlossen", roof_auto_close: "Stand zu lange offen – geschlossen",
    roof_close_time: "Abends geschlossen", roof_vent: "Lüften – Dachfenster auf Lüftungshöhe", roof_blocked_rain: "Regen – Öffnen nicht möglich", roof_blocked_wind: "Wind – Öffnen nicht möglich",
    privacy_on: "Sichtschutz aktiv", privacy_off: "Sichtschutz beendet – zurück zur Automatik",
    lock_on: "Sperre aktiv – keine automatische Fahrt", blocked_lock: "Gesperrt – Fahrt wird nach der Sperre nachgeholt", lock_cleared: "Sperre beendet", lock_cleared_stay: "Sperre beendet – bleibt stehen (Nachholen ist aus)",
    move_retry: "Position nicht erreicht – Befehl wiederholt", move_failed: "Position nicht erreicht – bitte Antrieb prüfen",
  },
  en: {
    delay_entity:"Close delay · active entity",delay_presence:"Close delay · someone home",
    delay_both:"Close delay · active entity and presence",delay_grace:"Waiting before closing",
    delay_unknown:"Close delay · presence unknown",
    delay_blocked:"Closing blocked",delay_close:"Closed automatically",delay_deadline:"Closing deadline reached",
    delay_reopen:"Opened on arrival",delay_expired:"Closing window expired",
    cc3_gain:"Solar gain", cc3_shade:"Thermal shading", cc3_night:"Night insulation",
    cc3_shadow:"Building shadow", cc3_geometry:"Shading based on window geometry",
    cc3_light_open:"Let daylight in", cc3_light_close:"Light scene · close", cc3_light_shade:"Light scene · shade",
    cc3_away_open:"Travelling · open", cc3_away_close:"Travelling · close", cc3_control:"Captain Connect · position command",
    dashboard_manual:"Manual", studio_cinema:"Cinema",studio_return:"Cinema ended",studio_night:"Night insulation",studio_away_open:"Travelling",studio_away_close:"Travelling",studio_learned:"Learned rule",studio_wake:"Wake up",studio_light:"Daylight for Light Captain",scene: "Scene", connect_gain: "Solar gain", connect_shade: "Heat protection",
    start: "Started",
    scheduled_open: "Schedule: opened",
    scheduled_close: "Schedule: closed",
    late_close: "Late close",
    intermediate_close: "Intermediate → fully closed",
    command_open: "Command: open",
    garage_arrival: "Someone came home – opened", garage_condition_open: "Condition met – opened", garage_condition_close: "Condition met – closed",
    garage_emergency: "EMERGENCY OPENER – door opened as escape route", garage_emergency_cleared: "Emergency opener ended", garage_vent: "Venting – door at vent height",
    command_close: "Command: close",
    command_sun: "Command: sun protection",
    resumed: "Automation resumed",
    paused: "Paused",
    manual_move: "Moved by hand – automation waits",
    moved_to_known_level: "Moved by hand to a known position – automation stays on",
    window_lockout: "Window open – lockout protection blocks the move",
    window_open: "Window open – vent position",
    window_tilted: "Window tilted – vent position",
    window_closed: "Window closed – automation position",
    window_closed_stay: "Window closed – stays put (catch-up is off)",
    master_off: "Automation (all) is off",
    emergency: "Emergency – emergency position",
    emergency_cleared: "Emergency over – back to automation",
    blocked_emergency: "Emergency active – automation blocked",
    stage2: "Second closing stage (night)",
    awning_wind: "Wind – awning retracted", awning_rain: "Rain – awning retracted", awning_frost: "Frost – awning retracted", awning_warning: "Weather warning – awning retracted", roof_warning: "Weather warning – roof window closed",
    awning_evening: "Retracted for the evening", awning_extend: "Sun – awning extended", awning_retract: "No sun – awning retracted",
    garage_auto_close: "Open too long – closed", garage_close_time: "Closed in the evening", garage_presence: "Everyone left – closed",
    condition_no_open: "Own condition: not opened",
    condition_no_close: "Own condition: not closed",
    condition_half_close: "Own condition: closed only partly",
    vent_button: "Venting – held until the next scheduled event",
    vent_position: "Closed, back to vent position because window is open",
    sun_sun_protect: "Sun is shining on the window",
    sun_heat_protect: "Heat protection",
    sun_up: "Sun protection ended",
    sun_disabled: "Sun protection disabled",
    summer_no_close: "Summer – stays open",
    auto_up_off: "Automatic opening is off",
    auto_down_off: "Automatic closing is off",
    area_auto_off_up: "Area automation off – not opened",
    area_auto_off_down: "Area automation off – not closed",
    recently_moved: "Recently moved – opening skipped",
    blocked_manual: "Manual mode – automation waits",
    cover_unavailable: "Cover unavailable",
    alarm_fire: "Fire alarm",
    fire_cleared_waiting: "Fire alarm over – release with open/close",
    alarm_rain: "Rain alarm",
    alarm_wind1: "Wind alarm 1",
    alarm_wind2: "Wind alarm 2",
    alarm_frost: "Frost protection",
    alarm_hail: "Hail warning – protective position", blocked_alarm_hail: "Hail warning – automation waits until it ends", alarm_hail_frost_lock: "Hail warning – not moved because of the frost lock",
    alarm_cleared: "Alarm ended",
    frost_cleared: "Frost over",
    blocked_alarm_fire: "Blocked by fire alarm",
    blocked_alarm_rain: "Blocked by rain alarm",
    blocked_alarm_wind1: "Blocked by wind alarm",
    blocked_alarm_wind2: "Blocked by wind alarm",
    open_stage1: "Opening stage 1 – partly open", open_stage2: "Opening stage 2 – fully open",
    frost_lock: "Frost lock – no automatic moves", frost_lock_cleared: "Frost lock ended", blocked_frost_lock: "Frost lock – move prevented",
    frost_cleared_open: "Frost over – fully opened",
    alarm_rain_frost_lock: "Rain alarm – not moved because of the frost lock", alarm_wind1_frost_lock: "Wind alarm – not moved because of the frost lock", alarm_wind2_frost_lock: "Wind alarm – not moved because of the frost lock",
    insect: "Insect protection – briefly fully up", insect_back: "Insect protection – back", insect_done: "Insect protection done",
    privacy_button: "Privacy – held until the next scheduled event", my_button: "My position – held until the next scheduled event",
    roof_rain: "Rain – roof window closed", roof_wind: "Wind – roof window closed", roof_auto_close: "Open too long – closed",
    roof_close_time: "Closed in the evening", roof_vent: "Venting – roof window at vent position", roof_blocked_rain: "Rain – cannot open", roof_blocked_wind: "Wind – cannot open",
    privacy_on: "Privacy active", privacy_off: "Privacy ended – back to automation",
    lock_on: "Lock active – no automatic moves", blocked_lock: "Locked – move is caught up after the lock", lock_cleared: "Lock ended", lock_cleared_stay: "Lock ended – stays put (catch-up is off)",
    move_retry: "Position not reached – command sent again", move_failed: "Position not reached – please check the drive",
  },
};

const STATE_STYLE = {
  up: { color: "#f2a900", icon: "mdi:window-shutter-open" },
  down: { color: "#5c6bc0", icon: "mdi:window-shutter" },
  intermediate: { color: "#7986cb", icon: "mdi:window-shutter-settings" },
  sun_protect: { color: "#ff8f00", icon: "mdi:weather-sunny" },
  heat_protect: { color: "#e65100", icon: "mdi:thermometer-high" },
  manual: { color: "#8e24aa", icon: "mdi:hand-back-right" },
  paused: { color: "#78909c", icon: "mdi:pause-circle" },
  window_open: { color: "#00897b", icon: "mdi:window-open-variant" },
  window_locked: { color: "#00695c", icon: "mdi:lock" },
  emergency: { color: "#b71c1c", icon: "mdi:alarm-light" },
  fire: { color: "#d32f2f", icon: "mdi:fire-alert" },
  rain: { color: "#1e88e5", icon: "mdi:weather-pouring" },
  wind1: { color: "#26a69a", icon: "mdi:weather-windy" },
  hail: { color: "#5e7ce2", icon: "mdi:weather-hail" },
  wind2: { color: "#00796b", icon: "mdi:weather-windy-variant" },
  frost: { color: "#29b6f6", icon: "mdi:snowflake-alert" },
  frost_lock: { color: "#0277bd", icon: "mdi:snowflake-off" },
  open_partly: { color: "#ffca28", icon: "mdi:window-shutter-settings" },
  insect: { color: "#7cb342", icon: "mdi:bug-outline" },
  privacy: { color: "#6d4c41", icon: "mdi:eye-off-outline" },
  my_position: { color: "#ab47bc", icon: "mdi:star-outline" },
  blocked: { color: "#546e7a", icon: "mdi:lock-outline" },
  none: { color: "#9e9e9e", icon: "mdi:window-shutter-auto" },
};

const esc = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);


/* ---- Window visuals shared by panel and card: sky by sun position, weather, motion, accents ---- */
const ACCENT_COLORS = {
  amber: "#ffb53e", indigo: "#5c6bc0", teal: "#0d9488", ocean: "#0284c7", forest: "#16a34a", rose: "#e11d48",
};

/** CSS classes for the window: time of day from the sun, plus rain/snow/clouds from the weather. */
function degrees(value) {
  return value!=null && value!=="" && Number.isFinite(Number(value)) ? Math.round(Number(value))+"°" : "—";
}
function skyClasses(elevation, azimuth, weather) {
  let phase = "day";
  if (typeof elevation === "number") {
    if (elevation < -6) phase = "night";
    else if (elevation < 5) phase = azimuth < 180 ? "dawn" : "dusk";
  }
  const w = String(weather || "");
  let wx = "";
  if (/rain|pouring|lightning/.test(w)) wx = "rain";
  else if (/snow|hail/.test(w)) wx = "snow";
  else if (/cloud|fog/.test(w)) wx = "cloud";
  return { phase, wx };
}

function applySky(win, elevation, azimuth, weather) {
  const { phase, wx } = skyClasses(elevation, azimuth, weather);
  for (const p of ["day", "dawn", "dusk", "night"]) win.classList.toggle(`sky-${p}`, p === phase);
  for (const w of ["rain", "snow", "cloud"]) win.classList.toggle(`wx-${w}`, w === wx);
}

/** opening / closing / null from the cover entity. */
function motionOf(coverState) {
  return coverState === "opening" || coverState === "closing" ? coverState : null;
}

const SKY_CSS = `
.win { transition: background .8s; }
.win.sky-day   { background: linear-gradient(180deg, #4fa8ec 0%, #a9dcff 62%, #e4f4d2 100%); }
.win.sky-dawn  { background: linear-gradient(180deg, #5b6fc7 0%, #e9a1b4 52%, #ffd59a 100%); }
.win.sky-dusk  { background: linear-gradient(180deg, #2f3483 0%, #b9629a 55%, #ffa566 100%); }
.win.sky-night { background: linear-gradient(180deg, #0b1230 0%, #24305f 100%); }
.win .stars { position: absolute; inset: 0; opacity: 0; transition: opacity .8s; pointer-events: none;
  background-image:
    radial-gradient(1.2px 1.2px at 18% 22%, #fff 50%, transparent 51%), radial-gradient(1px 1px at 62% 14%, #fff 50%, transparent 51%),
    radial-gradient(1.4px 1.4px at 80% 38%, #fff 50%, transparent 51%), radial-gradient(1px 1px at 34% 48%, #dfe7ff 50%, transparent 51%),
    radial-gradient(1px 1px at 70% 66%, #fff 50%, transparent 51%), radial-gradient(1.2px 1.2px at 24% 78%, #dfe7ff 50%, transparent 51%); }
.win.sky-night .stars { opacity: .9; animation: sc-twinkle 4s ease-in-out infinite; }
.win.sky-night.wx-cloud .stars, .win.sky-night.wx-rain .stars, .win.sky-night.wx-snow .stars { opacity: .15; }
.win .wx { position: absolute; inset: 0; pointer-events: none; opacity: 0; transition: opacity .6s; }
.win.wx-cloud .wx, .win.wx-rain .wx, .win.wx-snow .wx { opacity: 1; }
.win.sky-night .wx, .win.sky-dusk .wx { filter: brightness(.55); }
.win.wx-cloud .wx, .win.wx-rain .wx, .win.wx-snow .wx {
  background:
    radial-gradient(circle at 25% 18%, rgba(236,240,246,.95) 0 14%, transparent 15%),
    radial-gradient(circle at 42% 14%, rgba(236,240,246,.95) 0 17%, transparent 18%),
    radial-gradient(circle at 60% 20%, rgba(226,232,240,.9) 0 13%, transparent 14%),
    linear-gradient(180deg, rgba(120,132,150,.45), rgba(160,170,186,.25)); }
.win.wx-rain .wx::after, .win.wx-snow .wx::after { content: ""; position: absolute; inset: -20px 0 0 0; }
.win.wx-rain .wx::after {
  background-image: repeating-linear-gradient(104deg, transparent 0 7px, rgba(255,255,255,.65) 7px 8px, transparent 8px 15px);
  background-size: 15px 15px; animation: sc-rain .45s linear infinite; }
.win.wx-snow .wx::after {
  background-image: radial-gradient(1.6px 1.6px at 20% 30%, #fff 60%, transparent 61%), radial-gradient(1.4px 1.4px at 70% 10%, #fff 60%, transparent 61%),
    radial-gradient(1.8px 1.8px at 45% 65%, #fff 60%, transparent 61%), radial-gradient(1.2px 1.2px at 85% 80%, #fff 60%, transparent 61%);
  background-size: 100% 50%; animation: sc-snow 3s linear infinite; }
.win.moving-closing .slats { animation: sc-slats-down .55s linear infinite; }
.win.moving-opening .slats { animation: sc-slats-up .55s linear infinite; }
.win .mv { position: absolute; right: 4px; top: 4px; z-index: 3; width: 18px; height: 18px; border-radius: 50%;
  display: none; place-items: center; background: var(--sc-motion, #fff); color: #263238; --mdc-icon-size: 14px;
  box-shadow: 0 1px 4px rgba(0,0,0,.35); animation: sc-pulse 1s ease-in-out infinite; }
.win.moving-opening .mv, .win.moving-closing .mv { display: grid; }
@keyframes sc-twinkle { 0%, 100% { opacity: .9; } 50% { opacity: .55; } }
@keyframes sc-rain { to { background-position: -4px 15px; } }
@keyframes sc-snow { to { background-position: 6px 100%; } }
@keyframes sc-slats-down { to { background-position: 0 7px; } }
@keyframes sc-slats-up { to { background-position: 0 -7px; } }
@keyframes sc-pulse { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.18); } }
@media (prefers-reduced-motion: reduce) {
  .win .stars, .win .wx::after, .win .slats, .win .mv { animation: none !important; }
}
`;

const CSS = SKY_CSS + `
:host {
  display: block;
  min-height: 100vh;
  font-family: var(--paper-font-body1_-_font-family, Roboto, system-ui, sans-serif);
  /* Captain design (dark, amber) – the default */
  --primary-text-color: #f5f5f4;
  --secondary-text-color: #afb5bf;
  --text-primary-color: #1b1206;
  --input-fill-color: rgba(255,255,255,.05);
  --sp-bg: #131416;
  --sp-side: linear-gradient(180deg, #1b1d21 0%, #141518 100%);
  --sp-top: rgba(19,20,22,.94);
  --sp-radius: 18px;
  --sp-card: #202125;
  --sp-card-hi: rgba(255,176,64,.07);
  --sp-muted: #afb5bf;
  --sp-line: rgba(255,214,150,.11);
  --sp-accent: #ffb53e;
  --sp-fill: #ffb53e;
  --card-background-color: #202125;
  --sp-shadow: 0 10px 28px rgba(0,0,0,.45);
  --sp-chip: rgba(255,255,255,.06);
  --sp-btn: rgba(255,255,255,.07);
  --sp-glow: 0 0 18px rgba(245,158,11,.35);
  background:
    radial-gradient(900px 500px at 85% -10%, rgba(245,158,11,.10), transparent 60%),
    radial-gradient(700px 400px at 10% 110%, rgba(245,120,11,.08), transparent 60%),
    var(--sp-bg);
  color: var(--primary-text-color);
  color-scheme: dark;
}
/* Light design: the Home Assistant theme colours, same layout */
:host(.light) {
  --primary-text-color: var(--sc-ha-text, #1f2328);
  --secondary-text-color: var(--sc-ha-muted, #6b7280);
  --text-primary-color: #fff;
  --input-fill-color: rgba(0,0,0,.04);
  --sp-bg: #f7f4ed;
  --card-background-color: #fffefa;
  --sp-accent: #895000;
  --sp-side: linear-gradient(180deg, #fffefa 0%, #f7f4ed 100%);
  --sp-top: rgba(247,244,237,.94);
  --sp-card: #ffffff;
  --sp-card-hi: rgba(245,158,11,.06);
  --sp-muted: #6b6257;
  --sp-line: rgba(120,80,20,.14);
  --sp-shadow: 0 1px 3px rgba(0,0,0,.06), 0 8px 24px rgba(80,50,10,.07);
  --sp-chip: rgba(120,80,20,.07);
  --sp-btn: rgba(120,80,20,.08);
  --sp-glow: 0 0 14px rgba(245,158,11,.25);
  color-scheme: light;
}
* { box-sizing: border-box; }
[hidden] { display: none !important; }

/* ---------- shell: sidebar + content ---------- */
.shell { display: grid; grid-template-columns: 236px minmax(0, 1fr); min-height: 100vh; }
.side { position: sticky; top: 0; height: 100vh; display: flex; flex-direction: column; gap: 4px; padding: 22px 14px 16px;
  background: var(--sp-side); border-right: 1px solid var(--sp-line); overflow: hidden; z-index: 5; }
.side::after { content: ""; position: absolute; left: -40px; right: -40px; bottom: 70px; height: 160px; pointer-events: none;
  background: radial-gradient(60% 50% at 50% 100%, rgba(245,158,11,.22), transparent 70%); }
.brand { display: flex; flex-direction: column; align-items: center; gap: 6px; margin: 2px 0 26px; text-align: center; line-height: 1.05; }
.brand ha-icon { --mdc-icon-size: 64px; color: var(--sp-accent); filter: drop-shadow(0 0 14px rgba(245,158,11,.45)); }
.brand .b1 { font-size: 26px; font-weight: 800; letter-spacing: .01em; }
.brand .b2 { font-size: 26px; font-weight: 800; color: var(--sp-accent); }
.nav { display: flex; flex-direction: column; gap: 4px; position: relative; z-index: 1; }
.tab { display: flex; align-items: center; gap: 14px; width: 100%; border: 0; background: transparent; color: var(--sp-muted);
  font: inherit; font-size: 15px; padding: 12px 16px; border-radius: 12px; cursor: pointer; text-align: left; --mdc-icon-size: 22px;
  transition: background .15s, color .15s; }
.tab:hover { background: var(--sp-chip); color: var(--primary-text-color); }
.tab.active { color: #fff; font-weight: 600;
  background: linear-gradient(90deg, rgba(245,158,11,.95), rgba(245,158,11,.62) 70%, rgba(245,158,11,.28)); text-shadow: 0 1px 2px rgba(0,0,0,.35);
  box-shadow: 0 6px 20px rgba(245,158,11,.22); }
:host(.light) .tab.active { color: #2a1a04; }
.tab.active ha-icon { color: #fff; }
:host(.light) .tab.active ha-icon { color: #2a1a04; }
.side .foot { margin-top: auto; position: relative; z-index: 1; display: flex; align-items: center; gap: 10px; padding: 12px 14px;
  border-radius: 14px; background: var(--sp-chip); border: 1px solid var(--sp-line); font-size: 14px; }
.side .foot .dot { width: 10px; height: 10px; border-radius: 50%; background: #22c55e; box-shadow: 0 0 10px #22c55e; flex: none; }
.side .foot .dot.off { background: #ef4444; box-shadow: 0 0 10px #ef4444; }
.side .foot small { display: block; color: var(--sp-muted); font-size: 12px; margin-top: 2px; }
.content { min-width: 0; display: flex; flex-direction: column; }
.topbar { flex-wrap: wrap; position: sticky; top: 0; z-index: 4; display: flex; align-items: center; gap: 14px; padding: 16px 28px;
  background: var(--sp-top); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px); border-bottom: 1px solid var(--sp-line); }
.topbar .home { --mdc-icon-size: 34px; color: var(--sp-accent); filter: drop-shadow(0 0 10px rgba(245,158,11,.4)); }
.topbar .ttl { flex: 1 1 150px; min-width: 0; }
.topbar h1 { margin: 0; font-size: 21px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.topbar .sub { color: var(--sp-muted); font-size: 13.5px; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pillbtn { display: inline-flex; align-items: center; gap: 8px; border: 1px solid var(--sp-line); background: var(--sp-chip); color: inherit;
  font: inherit; font-size: 14px; padding: 8px 14px; border-radius: 999px; cursor: pointer; white-space: nowrap; --mdc-icon-size: 20px; }
.pillbtn:hover { border-color: rgba(245,158,11,.45); }
.pillbtn.on ha-icon { color: #4ade80; filter: drop-shadow(0 0 6px rgba(74,222,128,.6)); }
.pillbtn.off ha-icon { color: #f87171; }
.iconbtn { position: relative; display: inline-grid; place-items: center; width: 42px; height: 42px; border-radius: 50%; border: 1px solid var(--sp-line);
  background: var(--sp-chip); color: inherit; cursor: pointer; --mdc-icon-size: 22px; }
.iconbtn:hover { border-color: rgba(245,158,11,.45); }
.iconbtn .count { position: absolute; top: -4px; right: -4px; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 999px;
  background: #ef4444; color: #fff; font-size: 11px; font-weight: 700; display: grid; place-items: center; }
.iconbtn .count:empty { display: none; }
.langsel { display: inline-flex; align-items: center; gap: 4px; padding: 0 6px 0 10px; height: 42px; border-radius: 999px;
  background: var(--sp-chip); border: 1px solid var(--sp-line); --mdc-icon-size: 18px; }
.langsel select { border: 0; background: transparent; color: inherit; font: inherit; font-size: 13px; padding: 6px 2px; cursor: pointer; outline: none; }
.langsel select option, select option { background: var(--sp-card); color: var(--primary-text-color); }
main { width: 100%; max-width: 1640px; margin: 0 auto; padding: 22px 28px 96px; }

/* ---------- common ---------- */
.row { display: flex; gap: 12px; flex-wrap: wrap; align-items: stretch; }
.card { background: linear-gradient(160deg, var(--sp-card-hi), transparent 45%), var(--sp-card); border-radius: var(--sp-radius);
  box-shadow: var(--sp-shadow); border: 1px solid var(--sp-line); }
.eyebrow { font-size: 12px; text-transform: uppercase; letter-spacing: .06em; color: var(--sp-muted); margin-bottom: 6px; display: flex; align-items: center; gap: 6px; --mdc-icon-size: 16px; }
.big { font-size: 22px; font-weight: 700; }
.chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
.chip { display: inline-flex; align-items: center; gap: 4px; padding: 5px 11px; border-radius: 999px; font-size: 12px;
  background: var(--sp-chip); color: var(--primary-text-color); border: 1px solid transparent; font-family: inherit; --mdc-icon-size: 14px; }
button.chip { cursor: pointer; }
.day-field [data-day-key] { display:grid; grid-template-columns:minmax(0,1fr); gap:10px; min-width:0; overflow-wrap:anywhere; }
.day-field [data-day-key]:has(> .day-head + [role=alert]:empty) {
  grid-template-columns:repeat(auto-fit,minmax(min(320px,100%),1fr));
}
.day-field section,.day-field details,.day-head { display:grid; grid-template-columns:minmax(0,1fr); gap:9px; background:var(--sp-chip); padding:12px; border-radius:14px; min-width:0; }
.day-field section>b,.day-field [role=alert] { color:var(--sp-accent); }
.day-field [role=alert]:empty { display:none; }
.day-field .input { min-width:0; margin-top:4px; display:flex; }
.day-field label { min-width:0; display:block; font-size:13px; }
.day-field .delay-live:not(:empty) { padding:10px 12px; margin:0; }
.day-field .delay-live strong {white-space:normal; overflow-wrap:anywhere}
.day-field .day-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(180px,100%),1fr)); gap:10px; min-width:0; }
.day-field .combo { z-index:2; }
[data-solar],.solar-pair { display:grid; min-width:0; gap:12px; overflow-wrap:anywhere; grid-template-columns:minmax(0,1fr); }
.solar-pair { grid-template-columns:repeat(auto-fit,minmax(min(345px,100%),1fr)); align-items:start; }
.day-field .solar-sky { grid-template-columns:repeat(auto-fit,minmax(min(245px,100%),1fr)); align-items:center; font-size:14px; }
.solar-dial { width:min(100%,290px); aspect-ratio:1; cursor:crosshair; margin:auto; }
.solar-value { min-width:0; }
.solar-value small { color:var(--sp-muted); }
.solar-value .chip { color:var(--sp-accent); padding:4px; }
.solar-pair .combo:focus-within { z-index:5; }
[data-section="solar"] .fields,[data-section="solar_defaults"] .fields { grid-template-columns:minmax(0,1fr); }
.day-field details>summary { cursor:pointer; padding:4px; font-size:14px; }
.presence-map { background:var(--sp-chip); padding:12px; border-radius:12px; margin-top:10px; overflow-wrap:anywhere; line-height:1.55; }
.presence-map b,.presence-map small { color:var(--sp-accent); }
.presence-row { display:flex; flex-wrap:wrap; gap:5px 12px; align-items:center; justify-content:space-between; margin-top:10px; }
.presence-row .ms { display:flex; flex-wrap:wrap; gap:4px; min-width:0; }
.presence-row button.chip { min-height:34px; padding:5px 8px; }
button.chip.on { background: rgba(245,158,11,.16); border-color: rgba(245,158,11,.45); color: var(--sp-accent); font-weight: 600; }
.alarm-banner { display: flex; gap: 12px; align-items: center; padding: 14px 18px; margin-bottom: 18px; border-radius: var(--sp-radius);
  background: rgba(220,38,38,.16); border: 1px solid rgba(248,113,113,.45); color: #fca5a5; font-weight: 600; }
:host(.light) .alarm-banner { color: #b91c1c; }
.areas { display: grid; gap: 10px; }
.area { display: grid; grid-template-columns: 1fr auto auto auto; gap: 12px; align-items: center; font-size: 14px; }
.area.tm { grid-template-columns: 1fr auto auto; }
.tmode { margin-bottom: 12px; }
.area .t { font-variant-numeric: tabular-nums; color: var(--sp-muted); display: flex; align-items: center; gap: 2px; --mdc-icon-size: 14px; }
.segment { display: inline-flex; flex-wrap:wrap; max-width:100%; min-width:0; padding: 3px; border-radius: 999px; background: var(--sp-chip); border: 1px solid var(--sp-line); }
.segment button { border: 0; background: transparent; padding: 7px 16px; border-radius: 999px; font: inherit; font-size: 14px; color: inherit; cursor: pointer; }
.segment button.active { background: var(--sp-fill); color: #1b1206; font-weight: 700; box-shadow: var(--sp-glow); }
.spacer { flex: 1; }
.btn { display: inline-flex; align-items: center; gap: 6px; border: 1px solid var(--sp-line); border-radius: 999px; padding: 8px 14px; font: inherit; font-size: 13px;
  font-weight: 500; cursor: pointer; background: var(--sp-btn); color: var(--primary-text-color); --mdc-icon-size: 18px; transition: background .15s, transform .1s, border-color .15s; }
.btn:hover { border-color: rgba(245,158,11,.45); }
.btn:active { transform: scale(.97); }
.btn.primary { background: var(--sp-fill); border-color: transparent; color: #1b1206; font-weight: 700; box-shadow: var(--sp-glow); }
.btn.danger { color: #f87171; }
.btn.icon { padding: 8px; }
.btn.ghost { background: transparent; border-color: transparent; }
.progress { height: 8px; border-radius: 999px; background: rgba(255,255,255,.09); overflow: hidden; }
:host(.light) .progress { background: rgba(120,80,20,.12); }
.progress i { display: block; height: 100%; border-radius: inherit; background: linear-gradient(90deg, #ffb53e, #fbbf24); box-shadow: 0 0 10px rgba(245,158,11,.5); }
.ctitle { display: flex; align-items: center; gap: 10px; font-size: 17px; font-weight: 700; margin-bottom: 14px; --mdc-icon-size: 24px; }
.ctitle ha-icon { color: var(--sp-accent); }
.ctitle .aside { margin-left: auto; font-size: 13px; font-weight: 500; color: var(--sp-muted); }

/* ---------- stat tiles ---------- */
#contacts { min-width:0; }
.contacts { height:100%; box-sizing:border-box; position:relative; }
.contacts .grow { min-width:0; overflow-wrap:anywhere; }
.contact-list { font-size:12px; line-height:1.4; max-height:4.2em; overflow:auto; color:var(--sp-muted); }
.contact-list .tilted { color:var(--sp-accent); }
.contact-list .open { color:var(--error-color,#dc5656); }
.contacts summary { cursor:pointer; font-size:12px; color:var(--sp-muted); padding:4px 0; }
.contacts details[open] { position:relative; }
.contact-options { max-height:180px; overflow:auto; }
.contact-options label { display:flex; align-items:center; gap:8px; overflow-wrap:anywhere; min-height:40px; font-size:13px; }
@container (min-width:1260px) { .stats:has(#contacts:not([hidden])) {grid-template-columns:minmax(265px,1.3fr) repeat(4,minmax(0,1fr));} }
@container (min-width:601px) and (max-width:1259px) { main .stats:has(#contacts:not([hidden])) {grid-template-columns:repeat(2,minmax(0,1fr));} .stats:has(#contacts:not([hidden])) .weather {grid-column:1/-1;} }
.contact-options input { accent-color:var(--sp-accent); flex:none; width:18px; height:18px; }
.stats { display: grid; grid-template-columns: minmax(270px, 1.3fr) repeat(3, minmax(0, 1fr)); gap: 16px; margin-bottom: 18px; }
main { container-type: inline-size; }
captain-house-v1 { margin-bottom: 18px; --ch-card: linear-gradient(160deg, var(--sp-card-hi), transparent 45%), var(--sp-card); --ch-menu: var(--sp-card);
  --ch-line: var(--sp-line); --ch-dim: var(--sp-muted); --ch-accent: var(--sp-accent); --ch-btn: var(--sp-btn); --ch-radius: var(--sp-radius); }
@container (max-width:560px) { .segment { border-radius:16px; } .segment button { flex:1 1 115px; min-height:44px; padding:7px; overflow-wrap:anywhere; } }
#subnav {display:flex;flex-wrap:wrap;gap:6px;max-width:1640px;width:100%;margin:0 auto;padding:16px 28px 0}
#subnav .btn {min-height:44px;white-space:normal;justify-content:center}
#subnav [aria-current] {border-color:var(--sp-accent);background:var(--sp-chip);font-weight:700}
@media(max-width:760px){#subnav{padding:10px 12px 0}#subnav .btn{flex:1 1 124px;padding:7px 9px}}
@container (max-width: 1060px) { .stats { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@container (max-width: 600px) { .stats { grid-template-columns: minmax(0, 1fr); } }
.stat .num { overflow-wrap: anywhere; }
.stat { padding: 18px 20px; min-height: 124px; display: flex; align-items: center; gap: 16px; position: relative; overflow: hidden; color: inherit; font: inherit; text-align: left; }
.stat .grow { flex: 1; min-width: 0; }
.stat .bigicon { --mdc-icon-size: 54px; color: var(--sp-accent); filter: drop-shadow(0 0 14px rgba(245,158,11,.55)); flex: none; }
.stat .num { font-size: 32px; font-weight: 800; line-height: 1.05; font-variant-numeric: tabular-nums; }
.stat .num span { font-size: 20px; font-weight: 600; }
.stat .lbl { color: var(--sp-muted); font-size: 14px; margin: 4px 0 10px; }
.stat.weather { background: linear-gradient(150deg, #2a190a 0%, #6b3d10 55%, #c27317 100%); color: #fff7ea; border-color: rgba(251,191,36,.35); }
.stat.weather::after { content: ""; position: absolute; left: 0; right: 0; bottom: 0; height: 38%; pointer-events: none;
  background: radial-gradient(120% 90% at 30% 120%, rgba(20,12,4,.85), transparent 60%), radial-gradient(90% 80% at 85% 130%, rgba(20,12,4,.8), transparent 62%); }
.stat.weather .lbl { color: rgba(255,247,234,.8); margin: 2px 0 0; }
.stat.weather .bigicon { --mdc-icon-size: 64px; color: #ffc53d; }
.stat.weather .vr { width: 1px; align-self: stretch; background: rgba(255,247,234,.25); margin: 6px 0; }
.suntimes { display: grid; gap: 10px; font-size: 20px; font-weight: 700; font-variant-numeric: tabular-nums; position: relative; z-index: 1; }
.suntimes div { display: flex; align-items: center; gap: 10px; --mdc-icon-size: 24px; }
.suntimes ha-icon { color: #ffc53d; }
.stat.weather > * { position: relative; z-index: 1; }
button.stat { cursor: pointer; }
button.stat:hover { border-color: rgba(245,158,11,.45); }
.stat.auto .bigicon { --mdc-icon-size: 58px; }
.stat.auto.off .bigicon { color: #9ca3af; filter: none; }
.stat .ttl2 { font-size: 18px; font-weight: 700; }
.stat .state { display: flex; align-items: center; gap: 6px; font-size: 15px; font-weight: 600; margin: 4px 0; }
.stat .state i { width: 9px; height: 9px; border-radius: 50%; background: #22c55e; box-shadow: 0 0 8px #22c55e; }
.stat .state.off i { background: #ef4444; box-shadow: 0 0 8px #ef4444; }
.stat .state.ok { color: #4ade80; } .stat .state.off { color: #f87171; }
.stat .chev { --mdc-icon-size: 24px; color: var(--sp-muted); }
.stat .lbl.tight { margin: 0; }
.fc { display: grid; grid-template-columns: repeat(3, 1fr); width: 100%; text-align: center; }
.fc > div { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 0 4px; }
.fc > div + div { border-left: 1px solid var(--sp-line); }
.fc b { font-size: 15px; }
.fc ha-icon { --mdc-icon-size: 34px; color: var(--sp-accent); filter: drop-shadow(0 0 8px rgba(245,158,11,.5)); }
.fc span { font-size: 15px; font-weight: 600; font-variant-numeric: tabular-nums; }
.autodet { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 22px; padding: 18px 20px; margin-bottom: 18px; }

/* ---------- rooms bar ---------- */
.sechead { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; margin: 8px 0 14px; }
.sechead h2 { margin: 0; font-size: 20px; font-weight: 700; display: flex; align-items: center; gap: 10px; --mdc-icon-size: 26px; }
.sechead h2 ha-icon { color: var(--sp-accent); }
.selpill { display: inline-flex; align-items: center; gap: 6px; padding: 0 12px; height: 42px; border-radius: 999px; border: 1px solid var(--sp-line);
  background: var(--sp-chip); --mdc-icon-size: 18px; }
.selpill ha-icon { color: var(--sp-muted); }
.selpill select { border: 0; background: transparent; color: inherit; font: inherit; font-size: 14px; font-weight: 600; padding: 8px 2px; outline: none; cursor: pointer; }
#typecard .card { padding: 18px 20px; margin-bottom: 16px; }

/* ---------- device tiles ---------- */
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(310px, 1fr)); gap: 16px; }
.shutter { padding: 16px; display: flex; flex-direction: column; gap: 12px; position: relative; overflow: hidden; }
.ttop { display: grid; grid-template-columns: 112px minmax(0, 1fr); gap: 14px; align-items: start; }
.win { width: 112px; height: 94px; border-radius: 12px; position: relative; overflow: hidden;
  background: linear-gradient(180deg, #8ecdf5 0%, #cfeaff 70%, #e9f5d8 100%);
  box-shadow: inset 0 0 0 4px #3b3229, 0 6px 16px rgba(0,0,0,.45); }
:host(.light) .win { box-shadow: inset 0 0 0 4px #d7cdbf, 0 4px 12px rgba(80,50,10,.15); }
.win .glass { position: absolute; inset: 4px; border-radius: 8px; background: linear-gradient(120deg, rgba(255,255,255,.35) 0 18%, transparent 18% 100%); }
.win .mullion { position: absolute; left: 50%; top: 4px; bottom: 4px; width: 3px; transform: translateX(-50%); background: #3b3229; }
:host(.light) .win .mullion { background: #d7cdbf; }
.win .slats { position: absolute; left: 4px; right: 4px; top: 4px; height: 0; border-radius: 6px 6px 2px 2px;
  background: repeating-linear-gradient(180deg, #c3c7cf 0 6px, #8f96a3 6px 7px);
  box-shadow: 0 2px 4px rgba(0,0,0,.3); transition: height 1.2s cubic-bezier(.4,0,.2,1); }
.win .slats::after { content: ""; position: absolute; left: 0; right: 0; bottom: 0; height: 4px; background: #5b5146; border-radius: 2px; }
.win .sunray { position: absolute; right: -8px; top: -8px; width: 36px; height: 36px; border-radius: 50%;
  background: radial-gradient(circle, #ffd54f 0 40%, rgba(255,213,79,0) 70%); opacity: 0; transition: opacity .6s; }
.win.sunny .sunray { opacity: 1; }
.win .badge { display: none; }
.tinfo { min-width: 0; display: flex; flex-direction: column; gap: 8px; }

.sc4 {container-type:inline-size}
.sc4.tablet {position:fixed;inset:0;z-index:99;overflow:auto;background:var(--sp-bg);max-width:none;padding:14px}
main:has(.sc4.tablet),:host(:has(.sc4.tablet)) {container-type:normal}
.sc4:fullscreen {background:var(--sp-bg);padding:clamp(12px,3vw,40px);width:100%;height:100%;overflow:auto;max-width:none}
.sc4,.sc4 * {min-width:0;box-sizing:border-box;overflow-wrap:anywhere}
.sc4 .scgrid {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
.sc4 form {display:grid;gap:14px;align-items:stretch}
.sc4 .one {grid-template-columns:1fr}
.sc4 section {background:var(--sp-card);border:1px solid var(--sp-line);border-radius:18px;padding:18px;display:flex;flex-direction:column;gap:12px}
.sc4 section section {padding:0;border:0}
.sc4 section h3,.sc4 p {margin:0}
.sc4 strong {font-size:23px;color:var(--sp-accent)}
.sc4 .scplan {position:relative;margin:22px 40px}
.sc4 .scplan img {width:100%;height:auto;aspect-ratio:auto}
.sc4 .scpin {position:absolute;transform:translate(-50%,-50%);background:var(--sp-card);color:var(--sp-accent);padding:4px 8px;min-width:60px;border:1px solid var(--sp-accent)}
.sc4 .track {height:6px;border-radius:4px;background:var(--sp-line);overflow:hidden}
.sc4 .track div {height:100%;background:var(--sp-accent);transition:width .5s}
.sc4 img {display:block;width:100%;aspect-ratio:2;object-fit:cover;border-radius:14px}
.sc4 .opbar {align-items:center}
.sc4 .scdim,.sc4 small {color:var(--sp-muted)}
.ops .btn,.ops select,.ops input:not([type=checkbox],[type=range]) {white-space:normal;height:auto;min-height:42px;max-width:100%}
.ops .opline>div {min-width:0;max-width:100%}
.ops input[type=checkbox]{width:19px;height:19px;vertical-align:middle;accent-color:var(--sp-accent)}
.sc4 .opline {padding:7px 0;align-items:center;flex-wrap:wrap}
.sc4 select {width:100%;text-overflow:ellipsis}
.sc4 .opline input[type=number]{width:95px}
@container (max-width:620px){
 .sc4 .scgrid {grid-template-columns:1fr;gap:10px}
 .sc4 section {padding:13px}
 .sc4 .opbar>.btn {flex:1 1 105px}
 .sc4 .opline>div:last-child {text-align:left}
 .sc4 input,.sc4 select {font-size:16px}
}
@container (max-width:480px){.ops .opline{flex-wrap:wrap;gap:6px}.ops .opline>div:last-child{text-align:left}}
@media(pointer:coarse){.ops .btn,.ops label,.ops select,.tab {min-height:44px}.ops label {display:flex;align-items:center;gap:8px;flex-wrap:wrap}}
.ha-room {box-sizing:border-box;width:min(440px,94vw);padding:22px;border:1px solid var(--sp-line);border-radius:20px;background:var(--sp-card);color:var(--primary-text-color);overflow-wrap:anywhere}
.cc-fields label {display:block;margin:10px 0}
.ha-room .cc-fields input[type=checkbox]{display:inline-block;width:auto;margin:0 9px 0 0}
.cc-detail{margin:4px 0 14px;overflow-wrap:anywhere}
.cc-detail summary{cursor:pointer;padding:9px 0;color:var(--primary-color)}
.cc-sim{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(126px,100%),1fr));gap:10px;margin:12px 0}
.cc-sim input{display:block;width:100%;box-sizing:border-box;min-width:0}
.cc-sim output,.cc-sim button{grid-column:1/-1}
.ha-room::backdrop {background:#08090cb0}
.ha-room h2 {margin-top:0}
.ha-room small {display:block;color:var(--sp-muted);line-height:1.45}
.ha-room footer {display:flex;flex-wrap:wrap;gap:8px;margin-top:18px}
.ha-room footer button {white-space:normal;min-height:44px}
.ha-room [role=alert] {color:var(--error-color,#dc5656)}
.ha-room :is(input,select) {display:block;box-sizing:border-box;width:100%;margin:8px 0;padding:12px;border:1px solid var(--sp-line);border-radius:10px;background:var(--sp-bg);color:inherit;font:inherit}
#areasel {max-width:min(235px,58vw)}
.ops {max-width:1100px;margin:auto}
.opbar,.ops form {display:flex;flex-wrap:wrap;gap:8px;align-items:end}
.opbody section {padding:18px;border:1px solid var(--sp-line);border-radius:18px;background:var(--sp-card);margin:16px 0}
.ops label {display:block;margin:6px 0}
.drive-grid {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr));gap:16px;align-items:start}
.drive-grid .drive {min-width:0;margin:0;padding:16px;overflow-wrap:anywhere}
.drive[data-selected] {border-color:var(--sp-accent)}
.drive-head,.drive-times {display:flex;align-items:center;gap:12px}
.drive-head h3 {margin:0;flex:1;min-width:0;font-size:17px}
.drive-head b,.drive-times strong {color:var(--sp-accent)}
.drive-head .btn {flex:none;min-width:42px;min-height:42px}
.drive-times {align-items:stretch;margin:12px 0;gap:8px}
.drive-times>div {flex:1;min-width:0;padding:10px;border-radius:12px;background:var(--sp-bg)}
.drive small,.drive-note {display:block;color:var(--sp-muted);font-size:13px;line-height:1.45}
.drive-times strong {display:block;margin:4px 0;font-size:16px}
.drive .opline {font-size:14px;padding:8px 0;gap:8px}
.drive .opline>div {min-width:0}
.drive .opline>div:first-child {flex:0 0 36%;color:var(--sp-muted)}
.drive summary {cursor:pointer;font-weight:600;padding:14px 0 4px;color:var(--sp-accent)}
.drive .blocked {color:var(--error-color,#dc5656);font-weight:600}
@container(max-width:420px){.drive-grid .drive {padding:12px}.drive-times>div {padding:8px}.drive-head {gap:6px}}
.opline {display:flex;gap:14px;justify-content:space-between;border-bottom:1px solid var(--sp-line);padding:12px 0;overflow-wrap:anywhere}
.opline>div:last-child {text-align:right}
.ops input:not([type=range]),.ops select,.op-check {box-sizing:border-box;max-width:100%;border:1px solid var(--sp-line);border-radius:9px;padding:8px;color:inherit;background:var(--sp-bg)}
.op-check {display:inline-block;margin:4px;font-size:13px}
.opmsg,.opresult {margin-top:12px;color:var(--sp-accent)}
.shutter h3 { margin: 0; font-size: 16px; font-weight: 700; line-height: 1.25; white-space: normal; overflow-wrap:anywhere; }
.typ { font-size: 13px; color: var(--sp-muted); margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.head { display: flex; align-items: flex-start; gap: 6px; }
.head .titles { flex: 1; min-width: 0; }
.status { display: inline-flex; align-self: flex-start; align-items: center; gap: 6px; font-size: 13px; font-weight: 600; max-width: 100%;
  padding: 4px 11px 4px 8px; border-radius: 999px; --mdc-icon-size: 16px;
  color: color-mix(in srgb, var(--state-color) 55%, #fff); background: color-mix(in srgb, var(--state-color) 18%, transparent);
  border: 1px solid color-mix(in srgb, var(--state-color) 50%, transparent); }
:host(.light) .status { color: color-mix(in srgb, var(--state-color) 80%, #000); }
.status span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pctrow { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.chip.ico { padding: 5px 8px; --mdc-icon-size: 16px; }
.pctbig { font-size: 26px; font-weight: 800; font-variant-numeric: tabular-nums; line-height: 1; }
.pctbig small { font-size: 18px; font-weight: 700; margin-left: 3px; }
.reason { font-size: 12.5px; color: var(--sp-muted); min-height: 16px; margin-top: -2px; }
.times { display: flex; gap: 16px; font-size: 13px; font-variant-numeric: tabular-nums; margin-top: -4px; }
.times span { display: flex; align-items: center; gap: 3px; --mdc-icon-size: 15px; color: var(--sp-muted); }
.times b { color: var(--primary-text-color); font-weight: 600; }
.shutter input[type=range], .rng { -webkit-appearance: none; appearance: none; width: 100%; height: 6px; border-radius: 999px; margin: 6px 0; cursor: pointer;
  background: linear-gradient(90deg, #ffb53e 0, #fbbf24 var(--p, 0%), rgba(255,255,255,.12) var(--p, 0%)); outline: none; }
:host(.light) .shutter input[type=range] { background: linear-gradient(90deg, #ffb53e 0, #fbbf24 var(--p, 0%), rgba(120,80,20,.15) var(--p, 0%)); }
.shutter input[type=range]::-webkit-slider-thumb { -webkit-appearance: none; width: 20px; height: 20px; border-radius: 50%; background: #fbbf24;
  border: 3px solid #fff3d6; box-shadow: 0 0 0 3px rgba(245,158,11,.35), 0 0 12px rgba(245,158,11,.7); }
.shutter input[type=range]::-moz-range-thumb { width: 16px; height: 16px; border-radius: 50%; background: #fbbf24; border: 3px solid #fff3d6;
  box-shadow: 0 0 0 3px rgba(245,158,11,.35), 0 0 12px rgba(245,158,11,.7); }
.shutter input[type=range]:disabled { opacity: .4; }
.controls { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.rbtn { width: 44px; height: 44px; border-radius: 50%; border: 1px solid var(--sp-line); background: var(--sp-btn); color: inherit; cursor: pointer;
  display: grid; place-items: center; --mdc-icon-size: 22px; transition: border-color .15s, box-shadow .15s, transform .1s; flex: none; }
.rbtn:hover { border-color: rgba(245,158,11,.55); box-shadow: var(--sp-glow); }
.rbtn:active { transform: scale(.94); }
button.wide { flex: 1; height: 46px; border-radius: 14px; border: 1px solid var(--sp-line); background: var(--sp-btn); color: inherit; cursor: pointer;
  display: flex; align-items: center; justify-content: center; gap: 10px; font: inherit; font-size: 15px; font-weight: 600; --mdc-icon-size: 22px; }
button.wide ha-icon { color: var(--sp-accent); }
button.wide:hover { border-color: rgba(245,158,11,.55); box-shadow: var(--sp-glow); }
.toggles { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; padding-top: 10px; border-top: 1px solid var(--sp-line); }
.am { display: inline-flex; padding: 2px; border-radius: 999px; background: var(--sp-chip); margin-right: 4px; }
.am button { border: 0; background: transparent; color: inherit; font: inherit; font-size: 12px; padding: 4px 11px; border-radius: 999px; cursor: pointer; }
.am button.on { background: var(--sp-fill); color: #1b1206; font-weight: 700; }
.compass { flex: none; }
.menu { position: relative; }
.menu-list { position: absolute; right: 0; top: 100%; z-index: 3; min-width: 210px; padding: 6px; display: none; max-height: 340px; overflow-y: auto;
  background: var(--sp-card); border: 1px solid var(--sp-line); border-radius: 12px; box-shadow: 0 12px 32px rgba(0,0,0,.45); }
.menu.open .menu-list { display: block; }
.shutter:has(.menu.open) { overflow: visible; z-index: 3; }
.menu-list button { display: flex; width: 100%; gap: 8px; align-items: center; border: 0; background: transparent; color: inherit;
  font: inherit; font-size: 14px; padding: 9px 10px; border-radius: 8px; cursor: pointer; text-align: left; --mdc-icon-size: 18px; }
.menu-list button:hover { background: var(--sp-chip); }
/* list layout */
.grid.list { grid-template-columns: 1fr; gap: 10px; }
.grid.list .shutter { display: grid; grid-template-columns: minmax(280px, 1.25fr) minmax(220px, 1fr) minmax(250px, auto); align-items: center; gap: 6px 22px; padding: 12px 16px; }
.grid.list .ttop { grid-column: 1; grid-row: 1 / span 3; grid-template-columns: 76px minmax(0, 1fr); align-items: center; }
.grid.list .win { width: 76px; height: 64px; }
.grid.list .tinfo { display: grid; grid-template-columns: auto 1fr; align-items: center; gap: 6px 12px; }
.grid.list .tinfo .head { grid-column: 1 / -1; }
.grid.list .pctbig { font-size: 20px; }
.grid.list .reason { grid-column: 2; grid-row: 1; margin: 0; }
.grid.list .times { grid-column: 2; grid-row: 2; margin: 0; }
.grid.list .toggles { grid-column: 2; grid-row: 3; padding-top: 0; border-top: 0; }
.grid.list input[type=range] { grid-column: 3; grid-row: 1; min-width: 200px; }
.grid.list .controls { grid-column: 3; grid-row: 2 / span 2; justify-content: flex-end; }
.grid.list .rbtn { width: 38px; height: 38px; }
.grid.list button.wide { height: 40px; flex: 0 1 220px; }

/* ---------- bottom row ---------- */
.bottom { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 16px; margin-top: 18px; }
.bottom > .card { container-type: inline-size; }
@container (max-width: 330px) { .scenes { grid-template-columns: repeat(2, minmax(0, 1fr)); } .gbody, .wbody { grid-template-columns: 1fr; } .wl { border-left: 0; padding-left: 0; } }
.bottom > .card { padding: 18px 20px; }
.gbody { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 16px; align-items: end; }
.gname { font-size: 20px; font-weight: 800; }
.gbody .lbl { color: var(--sp-muted); font-size: 14px; margin: 2px 0 8px; }
.gbody .num { font-size: 22px; font-weight: 800; margin-bottom: 8px; font-variant-numeric: tabular-nums; }
.gacts { display: flex; flex-direction: column; gap: 10px; align-items: stretch; }
.rbtns { display: flex; gap: 10px; justify-content: flex-end; }
.tbtn { display: flex; align-items: center; gap: 10px; border: 1px solid var(--sp-line); background: var(--sp-btn); color: inherit; cursor: pointer;
  font: inherit; font-size: 14px; font-weight: 600; padding: 9px 14px; border-radius: 12px; --mdc-icon-size: 20px; }
.tbtn ha-icon { color: var(--sp-accent); }
.tbtn:hover { border-color: rgba(245,158,11,.55); }
.scenes { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
.scene { position: relative; aspect-ratio: 1 / 1.08; border-radius: 14px; border: 2px solid transparent; cursor: pointer; overflow: hidden;
  display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 4px; padding: 8px 4px 10px;
  color: #fff; font: inherit; font-size: 12.5px; font-weight: 600; text-shadow: 0 1px 4px rgba(0,0,0,.6); box-shadow: inset 0 -40px 30px -10px rgba(0,0,0,.55); }
.scene ha-icon { position: absolute; top: 18%; left: 50%; transform: translateX(-50%); --mdc-icon-size: 38px; filter: drop-shadow(0 0 10px rgba(255,255,255,.35)); }
.scene:hover { transform: translateY(-1px); }
.scene.active { border-color: var(--sp-accent); box-shadow: var(--sp-glow), inset 0 -40px 30px -10px rgba(0,0,0,.55); }
.scene.s-morning { background: linear-gradient(180deg, #f6b45a 0%, #e0782a 45%, #3b220f 100%); }
.scene.s-morning ha-icon { color: #fff3c4; }
.scene.s-sun { background: linear-gradient(180deg, #4aa3e8 0%, #9fd3f7 55%, #5b7d3a 100%); }
.scene.s-sun ha-icon { color: #ffd54f; }
.scene.s-night { background: linear-gradient(180deg, #0f1638 0%, #2a2f6b 60%, #151530 100%); }
.scene.s-night ha-icon { color: #dfe7ff; }
.scene.s-beach { background: linear-gradient(180deg, #4fb7e8 0%, #8fe0e8 50%, #e9cf8f 78%, #c99b52 100%); }
.scene.s-beach ha-icon { color: #ffffff; }
.scene.s-home { background: linear-gradient(180deg, #f2b8a0 0%, #c96f5a 50%, #4a2230 100%); }
.scene.s-home ha-icon { color: #fff1e6; }
.scene.s-plain { background: linear-gradient(180deg, #5d6470 0%, #3c414a 55%, #22252b 100%); }
.scene.s-own { background: linear-gradient(180deg, #8a5fb8 0%, #5a3d86 50%, #281b40 100%); }
.scene.s-own ha-icon { color: #ffe3a3; }
.scene:focus-visible { outline: 2px solid var(--sp-accent); outline-offset: 2px; }
.scene span { max-width: 100%; overflow-wrap: anywhere; line-height: 1.2; }
.ctitle .btn.aside { color: inherit; }

/* ---------- favourites ---------- */
.sc4 .favquick { grid-template-columns: repeat(auto-fill, minmax(104px, 1fr)); margin: 14px 0; }
.scard .scenes { grid-template-columns: repeat(auto-fill, minmax(92px, 1fr)); }
.scard .scene { aspect-ratio: auto; height: 100px; padding-inline: 0; font-size: 12px; }
.sc4 .favquick .scene { aspect-ratio: auto; height: 112px; }
.favgrid { display: grid; grid-template-columns: repeat(var(--cols), minmax(0, 1fr)); gap: 16px; margin-top: 14px; }
.favtile { display: grid; }
.favtile.wide { grid-column: span min(2, var(--cols)); }
.favtile > .suncard, .favtile > .wcard { padding: 18px 20px; container-type: inline-size; }
.favtile > .ctl { align-content: start; }
.sc4 [data-favlist] { margin-top: 14px; }
.favrows { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.favrow { display: flex; align-items: center; gap: 10px; padding: 6px 8px; border: 1px solid var(--sp-line); border-radius: 12px; background: var(--sp-chip); --mdc-icon-size: 22px; }
.favrow .grip { display: grid; place-items: center; align-self: stretch; min-width: 36px; min-height: 44px; cursor: grab; touch-action: none; user-select: none; color: var(--sp-muted); }
.favrow .name { flex: 1; font-weight: 600; font-size: 14px; }
.favrow .name small { display: block; font-weight: 400; font-size: 12px; }
.favrow .acts { display: flex; gap: 6px; }
.favrow .acts .btn { width: 42px; justify-content: center; }
.favrow .btn[disabled] { opacity: .35; cursor: default; }
.favrow.dragging { opacity: .5; }
.favrow.before { box-shadow: 0 -5px 0 -2px var(--sp-accent); }
.favrow.after { box-shadow: 0 5px 0 -2px var(--sp-accent); }
.favadd { display: grid; gap: 8px; }
.sc4 .favadd .opbar > .btn { flex: 0 1 auto; }
@container (max-width: 1000px) { .favgrid { grid-template-columns: repeat(min(2, var(--cols)), minmax(0, 1fr)); } }
@container (max-width: 700px) { .favgrid { grid-template-columns: minmax(0, 1fr); } .favtile.wide { grid-column: auto; } .favcols, .favrow [data-fav=wide] { display: none; } }
@container (max-width: 520px) { .favrow { flex-wrap: wrap; } .favrow .name { flex-basis: 45%; } .favrow .acts { flex: 1 0 100%; justify-content: flex-end; } }
.suncard svg { width: 100%; height: auto; display: block; }
.sunlbl { display: grid; grid-template-columns: repeat(3, 1fr); text-align: center; margin-top: 4px; }
.sunlbl b { display: block; font-size: 16px; font-variant-numeric: tabular-nums; }
.sunlbl small { color: var(--sp-muted); font-size: 12px; }
.sunlbl > div + div { border-left: 1px solid var(--sp-line); }
.wbody { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 16px; align-items: center; }
.wnow { display: flex; align-items: center; gap: 12px; }
.wnow .wico { --mdc-icon-size: 60px; color: #cfd8e3; filter: drop-shadow(0 0 10px rgba(150,180,220,.35)); }
:host(.light) .wnow .wico { color: #64748b; filter: none; }
.wnow .num { font-size: 30px; font-weight: 800; line-height: 1; }
.wnow .lbl { color: var(--sp-muted); font-size: 13px; margin-top: 4px; }
.wl { list-style: none; margin: 0; padding: 0 0 0 14px; border-left: 1px solid var(--sp-line); display: grid; gap: 8px; font-size: 13.5px; }
.wl li { display: flex; align-items: flex-start; gap: 8px; --mdc-icon-size: 18px; }
.wl li.ok ha-icon { color: #22c55e; }
.wl li.warn ha-icon { color: #ffb53e; }
.wl li.bad ha-icon { color: #ef4444; }
.empty { text-align: center; padding: 48px 16px; }
.empty ha-icon { --mdc-icon-size: 56px; color: var(--sp-accent); }
.empty h2 { margin: 12px 0 6px; }
.empty p { color: var(--sp-muted); max-width: 420px; margin: 0 auto 16px; }

/* ---------- editor & settings ---------- */
.table { width: 100%; border-collapse: collapse; font-size: 14px; }
.table th { text-align: left; font-weight: 600; color: var(--sp-muted); font-size: 12px; text-transform: uppercase; letter-spacing: .04em; padding: 12px; border-bottom: 1px solid var(--sp-line); }
.table td { padding: 11px 12px; border-bottom: 1px solid var(--sp-line); vertical-align: middle; }
.table tr:last-child td { border-bottom: 0; }
.table tbody tr { cursor: pointer; transition: background .12s; }
.table tbody tr:hover { background: var(--sp-chip); }
.table .sub { display: block; font-size: 12px; color: var(--sp-muted); }
.table input[type=checkbox] { width: 18px; height: 18px; accent-color: var(--sp-accent); }
.table-wrap { overflow-x: auto; }
.sections { display: grid; gap: 14px; }
.section { padding: 4px 0 8px; }
.delay-live:not(:empty) { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(150px,100%),1fr)); gap:10px;
  margin:0 16px 14px; padding:12px; border-left:3px solid var(--sp-accent); background:var(--sp-bg); border-radius:8px; }
.delay-live small { display:block; color:var(--sp-muted); margin-bottom:4px; }
.delay-live strong { font-size:14px; overflow-wrap:anywhere; }
[data-section="close_delay"] .fields { grid-template-columns:repeat(auto-fill,minmax(min(260px,100%),1fr)); }
.section > summary { list-style: none; cursor: pointer; display: flex; align-items: center; gap: 10px; padding: 14px 16px;
  font-weight: 700; font-size: 15px; --mdc-icon-size: 20px; }
.section > summary::-webkit-details-marker { display: none; }
.section > summary .chev { margin-left: auto; transition: transform .2s; }
.section[open] > summary .chev { transform: rotate(180deg); }
.section .ico { width: 36px; height: 36px; border-radius: 11px; display: grid; place-items: center;
  background: rgba(245,158,11,.15); color: var(--sp-accent); }
.fields { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 14px 18px; padding: 4px 16px 12px; }
.field { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.field.wide { grid-column: 1 / -1; }
.field label { font-size: 13px; font-weight: 600; }
.field .help { font-size: 12px; color: var(--sp-muted); line-height: 1.35; }
.field.changed:not(.day-field) label::after { content: " •"; color: var(--sp-accent); }
.day-field.changed .day-head { box-shadow:inset 3px 0 var(--sp-accent); }
.input { display: flex; align-items: center; gap: 8px; background: var(--input-fill-color); border-radius: 10px; padding: 0 10px;
  border: 1px solid var(--sp-line); transition: border-color .15s; min-height: 40px; }
.input:focus-within { border-color: var(--sp-accent); }
.input input, .input select { flex: 1; min-width: 0; border: 0; background: transparent; color: var(--primary-text-color); font: inherit; font-size: 14px; padding: 9px 0; outline: none; }
.input select option { background: var(--sp-card); color: var(--primary-text-color); }
.input .unit { color: var(--sp-muted); font-size: 13px; }
.pct { display: flex; align-items: center; gap: 10px; }
.pct input[type=range] { flex: 1; accent-color: var(--sp-accent); }
.pct .input { width: 92px; flex: none; }
.switch { position: relative; width: 44px; height: 24px; flex: none; }
.switch input { opacity: 0; width: 0; height: 0; }
.switch span { position: absolute; inset: 0; border-radius: 999px; background: rgba(160,150,140,.35); transition: background .2s; cursor: pointer; }
.switch span::after { content: ""; position: absolute; top: 3px; left: 3px; width: 18px; height: 18px; border-radius: 50%; background: #fff; box-shadow: 0 1px 3px rgba(0,0,0,.3); transition: transform .2s; }
.switch input:checked + span { background: var(--sp-fill); box-shadow: var(--sp-glow); }
.switch input:checked + span::after { transform: translateX(20px); }
.ms { display: flex; flex-wrap: wrap; gap: 6px; }
.ms .chip { cursor: pointer; }
.ms .chip.on { background: rgba(245,158,11,.16); border-color: rgba(245,158,11,.45); color: var(--sp-accent); font-weight: 600; }
.ents { display: flex; flex-direction: column; gap: 6px; }
.ents .chips { display: flex; flex-wrap: wrap; gap: 6px; margin: 0; }
.ents .chips:empty { display: none; }
.ents .chip button { all: unset; cursor: pointer; display: inline-flex; margin-left: 2px; opacity: .7; }
.ents .chip button:hover { opacity: 1; }
.ents .chip ha-icon { --mdc-icon-size: 14px; }
.boolrow { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 40px; }
.entity-name { font-size: 12px; color: var(--sp-muted); }
.combo { position: relative; }
.combo-chev { color: var(--sp-muted); cursor: pointer; }
.combo-list { position: absolute; left: 0; right: 0; top: calc(100% + 4px); z-index: 20; display: none; max-height: 300px; overflow-y: auto;
  padding: 4px; background: var(--sp-card); border-radius: 12px; box-shadow: 0 12px 32px rgba(0,0,0,.45); border: 1px solid var(--sp-line); }
.combo-list.open { display: block; }
.combo-list .opt { display: flex; flex-direction: column; padding: 7px 10px; border-radius: 8px; cursor: pointer; }
.combo-list .opt small { color: var(--sp-muted); font-size: 12px; }
.combo-list .opt:hover, .combo-list .opt.active { background: var(--sp-chip); }
.combo-list .none { padding: 8px 10px; color: var(--sp-muted); font-size: 13px; }
.savebar { position: fixed; left: 50%; bottom: 20px; transform: translateX(-50%) translateY(140%); z-index: 6;
  display: flex; gap: 10px; align-items: center; padding: 10px 12px 10px 18px; border-radius: 999px; border: 1px solid var(--sp-line);
  background: var(--sp-card); box-shadow: 0 12px 36px rgba(0,0,0,.5); transition: transform .25s cubic-bezier(.4,0,.2,1), visibility .25s; font-size: 14px; visibility: hidden; }
.savebar.show { transform: translateX(-50%) translateY(0); visibility: visible; }
.editor-head { display: flex; align-items: center; gap: 10px; margin-bottom: 14px; flex-wrap: wrap; }
.editor-head h2 { margin: 0; font-size: 22px; flex: 1; min-width: 200px; }
.notice { padding: 12px 16px; border-radius: 12px; background: rgba(245,158,11,.12); border: 1px solid rgba(245,158,11,.3); margin-bottom: 14px; font-size: 14px; }
.hints { border-left: 4px solid #ffb53e; padding: 14px 18px; margin-bottom: 14px; }
.hints ul { margin: 8px 0 0; padding-left: 22px; }
.hints li { margin: 3px 0; }
.linkbtn { all: unset; cursor: pointer; color: var(--sp-accent); text-decoration: underline; padding: 6px 4px; font-size: 14px; }
.linkbtn:focus-visible { outline: 2px solid var(--sp-accent); border-radius: 4px; }
.hint-ico { color: #ffb53e; --mdc-icon-size: 18px; vertical-align: -3px; margin-left: 6px; }
.toast { position: fixed; right: 20px; bottom: 20px; z-index: 7; background: #2a231b; color: #fff; padding: 12px 18px; border-radius: 10px; font-size: 14px;
  border: 1px solid var(--sp-line); opacity: 0; transform: translateY(10px); transition: all .2s; pointer-events: none; }
.toast.show { opacity: 1; transform: none; }
.toast.err { background: #b91c1c; }
.searchbox { max-width: 280px; }
.actions .break { flex-basis: 100%; height: 0; }
.typeseg button { display: inline-flex; align-items: center; gap: 6px; --mdc-icon-size: 16px; }
/* device-type visuals */
.win.t-awning .glass, .win.t-awning .mullion, .win.t-garage .glass, .win.t-garage .mullion, .win.t-garage .sunray { display: none; }
.win.t-awning .slats { background: repeating-linear-gradient(90deg, #ef6c00 0 9px, #fff3e0 9px 18px); border-radius: 0 0 8px 8px; box-shadow: 0 3px 6px rgba(0,0,0,.25); }
.win.t-awning .slats::after { height: 6px; bottom: -3px; background: radial-gradient(circle at 6px 0, #ef6c00 5px, transparent 6px) 0 0 / 12px 6px repeat-x; border-radius: 0; }
.win.t-garage { background: linear-gradient(180deg, #1d2328, #2c353b) !important; }
.win.t-garage .slats { background: repeating-linear-gradient(180deg, #eceff1 0 13px, #b0bec5 13px 15px); }
.win.t-garage .stars, .win.t-garage .wx { display: none; }
.win.t-roof { border-radius: 12px 12px 4px 4px; transform: perspective(240px) rotateX(12deg); }
.win.t-roof .mullion { display: none; }
.win.t-roof .slats { background: linear-gradient(180deg, rgba(187,222,251,.55), rgba(100,181,246,.38)); border-bottom: 4px solid #546e7a; backdrop-filter: blur(1px); }
.win.t-roof .slats::after { display: none; }

/* ---------- small screens ---------- */
@media (max-width: 960px) {
  .shell { grid-template-columns: minmax(0, 1fr); }
  .side { position: sticky; top: 0; height: auto; flex-direction: row; align-items: center; padding: 8px 10px; gap: 6px;
    border-right: 0; border-bottom: 1px solid var(--sp-line); overflow-x: auto; }
  .side::after, .brand, .side .foot { display: none; }
  .nav { flex-direction: row; gap: 4px; }
  .tab { width: auto; padding: 9px 12px; font-size: 13.5px; gap: 8px; white-space: nowrap; }
  .topbar { position: static; padding: 12px 14px; gap: 8px; flex-wrap: wrap; }
  .topbar .ttl { flex: 1 1 160px; }
  main { padding: 14px 12px 96px; }
}
@media (max-width: 640px) {
  .stats { grid-template-columns: minmax(0, 1fr); }
  .sechead .spacer { display: none; }
  .stat.weather .suntimes { font-size: 17px; }
  .tab .lbl { display: none; }
  .topbar .home, .pillbtn .lbl { display: none; }
  .langsel select { max-width: 74px; }
  .grid { grid-template-columns: 1fr; }
  .grid.list .shutter { grid-template-columns: 1fr; }
  .grid.list .ttop, .grid.list .reason, .grid.list .times, .grid.list input[type=range], .grid.list .controls { grid-column: 1; grid-row: auto; }
  .table .hide-sm { display: none; }
  .scenes { grid-template-columns: repeat(2, 1fr); }
  .gbody, .wbody { grid-template-columns: 1fr; }
  .wl { border-left: 0; padding-left: 0; }
}
:host {container-type:inline-size;container-name:captain}
.ops.sc4 form {display:grid;grid-template-columns:minmax(0,1fr);align-items:stretch;gap:14px}
.sc4 .opbar button {line-height:1.35}
.side {overflow-y:auto}
@container captain (max-width:960px) {
  .shell {grid-template-columns:minmax(0,1fr)}
  .side {height:auto;flex-direction:row;align-items:center;padding:8px;overflow-x:auto;border-right:0}
  .side::after,.brand,.side .foot{display:none}
  .nav {flex-direction:row;gap:4px}
  .tab {width:auto;white-space:nowrap;gap:6px;padding:10px}
  .topbar {position:static;flex-wrap:wrap;padding:10px}
  .topbar .ttl {flex:1 1 155px}
  main {padding:12px 10px 90px}
}
.shell.menu-closed {grid-template-columns:minmax(0,1fr)}
.menu-row {display:flex;align-items:center;gap:12px;min-height:48px;cursor:pointer;--mdc-icon-size:22px}
.menu-row .name {flex:1;min-width:0;overflow-wrap:anywhere;font-size:15px;font-weight:500}
.menu-row small {color:var(--sp-muted);font-size:13px}
.menu-row .switch:focus-within {outline:2px solid var(--sp-accent);outline-offset:2px;border-radius:999px}
@container captain (max-width:640px) {
  .topbar .home,.pillbtn .lbl {display:none}
  .tab .lbl {display:block}
  .tab {flex:none;flex-direction:column;justify-content:center;min-width:64px;min-height:48px;gap:3px;padding:5px 9px;font-size:12px;--mdc-icon-size:20px}
  .langsel select{max-width:72px}
  .topbar .ttl {flex-basis:100%}
}

`;

// Each destination has one owner. The page numbers preserve 4.0 browser preferences.
const SECTIONS = [
  ["overview", "mdi:home-variant", "nav_overview", [
    ["overview","Übersicht","Overview"], ["favorites","Favoriten","Favorites","studio",0]]],
  ["rooms","mdi:floor-plan","nav_rooms",[["rooms","Räume","Rooms","studio",1]]],
  ["shutters","mdi:window-shutter-cog","nav_shutters"],
  ["awnings","mdi:awning-outline","nav_awnings"],
  ["garages","mdi:garage-variant","nav_garages"],
  ["roofs","mdi:window-open-variant","nav_roofs"],
  ["automation","mdi:calendar-clock","nav_automation",[
    ["automation","Regeln","Rules","studio",2], ["scenes","Szenen","Scenes","operations",3]]],
  ["analysis","mdi:chart-line","nav_analysis",[
    ["analysis","Je Rollladen","By shutter","operations",0], ["forecast","24 Stunden","24 hours","operations",1],
    ["dryrun","Testlauf · alle","Dry run · all","studio",3], ["simulate","Simulator · einzeln","Simulator · single","operations",2],
    ["stats","Statistik","Statistics","studio",4], ["history","Protokoll","History","operations",5],
    ["maintenance","Wartung","Maintenance","studio",5], ["totals","Laufzeiten","Run times","operations",6]]],
  ["settings","mdi:cog","settings",[
    ["settings","Allgemein","General"], ["layout","Übersicht gestalten","Customise overview"], ["menu","Menü","Menu"],
    ["connect","Captain Connect","Captain Connect","studio",6], ["climate","Heizstatus","Heating status","operations",4],
    ["backup","Sicherung & Startseite","Backup & start page","studio",7]]],
];
// Hiding these would leave no way back to the dashboard or to the menu page itself.
const FIXED_SECTIONS = ["overview", "settings"];
const ROUTES = new Map(SECTIONS.flatMap(([section,,,pages]) =>
  (pages || [[section]]).map(([id,de,en,renderer,page]) => [id, {section,de,en,renderer,page}])));
const studioView = index => [...ROUTES].find(([,r]) => r.renderer === "studio" && r.page === index)?.[0] || "overview";

class ShutterCaptainPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._view = "overview";
    this._area = "all";
    this._config = null;
    this._configError = null;
    this._cards = new Map();
    this._editing = null; // {mode: 'new'|'edit'|'bulk', ids:[], data:{}, original:{}}
    this._draftGlobal = null;
    this._selected = new Set();
    this._search = "";
    this._dragging = false;
    this._built = false;
    this._langPref = "auto";
    try { this._langPref = localStorage.getItem(LANG_KEY) || "auto"; } catch (_err) { /* private mode */ }
    this._layout = "tiles";
    try { this._layout = localStorage.getItem(LAYOUT_KEY) === "list" ? "list" : "tiles"; } catch (_err) { /* private mode */ }
    this._autoOpen = false;
  }

  connectedCallback() {
    this._stopAppearance = observeAppearance(() => this._applyTheme());
    this._onVisible = () => this._refreshViews();
    document.addEventListener("visibilitychange", this._onVisible);
    this._refreshViews();
  }

  /* ------------------------------------------------------------ HA hooks */
  set hass(hass) {
    const first = !this._hass;
    const registryChanged = !first && ["areas","entities","devices"].some(k => this._hass[k] !== hass[k]);
    this._hass = hass;
    this.houseCard?.update(hass);
    if (!this._built) this._build();
    if (this._menuButton) {
      this._menuButton.hass = hass;
      this._menuButton.narrow = this._narrow;
    }
    if (first) this._loadConfig();
    this._applyTheme();
    this._updateHeader();
    this._studioUpdate?.(registryChanged);
    if(this._editing?.mode==="edit")this._updateDelay();
    this._editing?.refreshPresence?.();
    (this._editing || this._draftGlobal)?.refreshDay?.();
    (this._editing || this._draftGlobal)?.refreshSolar?.();
    if (registryChanged && ["overview", "layout"].includes(this._view)) {
      this._sig = null;
      this._renderActions();
    }
    if (registryChanged && this._view === "shutters" && !this._editing) this._renderShutterList();
    if (registryChanged && this._editing?.mode === "edit") {
      const label = this.shadowRoot.querySelector("#native-area span");
      if (label) label.textContent = roomName(this, this._editing.original.cover_entity);
    }
    const shutterList = this._view === "shutters" && !this._editing;
    if (!shutterList && !["overview", "layout"].includes(this._view)) return;
    if (shutterList && this._dragging) return;
    // Only redraw when one of our own entities changed.
    // Our entities plus the covers themselves (for the moving animation).
    const ours = Object.values(hass.states).filter((st) => st.attributes.shutter_captain);
    const sig = ours.map((st) => st.last_updated).join(",") + "#" + Object.values(hass.states)
      .filter((st) => st.entity_id.startsWith("cover."))
      .map((st) => st.last_updated)
      .join(",") + "#" + (hass.states["sun.sun"]?.last_updated || "") + (this._config?.options?.weather_entity ? hass.states[this._config.options.weather_entity]?.last_updated || "" : "");
    if (sig === this._sig) {
      if (!shutterList) this._renderContacts();
      return;
    }
    this._sig = sig;
    if (shutterList) { this._renderExtra(); return; }
    this._renderOverview();
  }
  get hass() { return this._hass; }
  set narrow(v) { this._narrow = v; if (this._menuButton) this._menuButton.narrow = v; }
  set panel(v) { this._panel = v; }
  set route(v) { this._route = v; }

  get lang() {
    if (this._langPref === "de" || this._langPref === "en") return this._langPref;
    return (this._hass?.language || "en").startsWith("de") ? "de" : "en";
  }
  get locale() { return this.lang === "de" ? "de-DE" : "en-GB"; }

  _setLanguage(pref) {
    if (this._canLeave && !this._canLeave()) { this.shadowRoot.getElementById("lang").value = this._langPref; return; }
    this._canLeave = null;
    this._langPref = pref;
    try { localStorage.setItem(LANG_KEY, pref); } catch (_err) { /* private mode */ }
    const view = this._view;
    this._built = false;
    this._build();
    this._config = null;
    this._setView(view);
    this._loadConfig();
  }
  t(key) { return T[this.lang][key] ?? T.en[key] ?? key; }

  /* --------------------------------------------------------------- shell */
  _build() {
    this._built = true;
    this._applyTheme();
    const nav = SECTIONS;
    this.shadowRoot.innerHTML = `
      <style>${CSS}${OVERVIEW_CSS}</style>
      <div class="shell">
        <aside class="side" id="side">
          <div class="brand"><ha-icon icon="mdi:garage-variant"></ha-icon><span class="b1">Shutter</span><span class="b2">Captain</span></div>
          <nav class="nav">${nav.map(([v, ic, l]) => `<button class="tab" aria-label="${esc(this.t(l))}" data-view="${v}"><ha-icon icon="${ic}"></ha-icon><span class="lbl">${esc(this.t(l))}</span></button>`).join("")}</nav>
          <div class="foot"><span class="dot" id="sysdot"></span><div><span id="systxt">${esc(this.t("system_online"))}</span><small id="ver"></small></div></div>
        </aside>
        <div class="content">
          <header class="topbar">
            <span id="menu"></span>
            <button type="button" class="iconbtn" id="menutoggle" aria-controls="side"><ha-icon></ha-icon></button>
            <ha-icon class="home" icon="mdi:home-outline"></ha-icon>
            <div class="ttl"><h1 id="ttl"></h1><div class="sub" id="subttl"></div></div>
            <captain-appearance-v1 lang="${this.lang}"></captain-appearance-v1>
            <button class="pillbtn" id="masterbtn"><ha-icon icon="mdi:white-balance-sunny"></ha-icon><span class="lbl" id="mastertxt"></span></button>
            <button class="iconbtn" id="bell" title="${esc(this.t("weather_hints"))}"><ha-icon icon="mdi:bell-outline"></ha-icon><span class="count" id="bellcount"></span></button>
            <label class="langsel" title="Sprache / Language"><ha-icon icon="mdi:translate"></ha-icon>
              <select id="lang" aria-label="Sprache / Language">
                <option value="auto" ${this._langPref === "auto" ? "selected" : ""}>Auto</option>
                <option value="de" ${this._langPref === "de" ? "selected" : ""}>Deutsch</option>
                <option value="en" ${this._langPref === "en" ? "selected" : ""}>English</option>
              </select></label>
          </header>
          <div data-setup-guide hidden style="padding:12px 16px 0;max-width:1640px;width:100%;margin:0 auto"></div>
          <nav id="subnav" aria-label="${this.lang === "de" ? "Unterseiten" : "Subpages"}" hidden></nav>
          <main id="main"></main>
        </div>
      </div>
      <div class="savebar" id="savebar"><span>${esc(this.t("unsaved"))}</span>
        <button class="btn" id="discard">${esc(this.t("cancel"))}</button>
        <button class="btn primary" id="save"><ha-icon icon="mdi:content-save-outline"></ha-icon>${esc(this.t("save"))}</button></div>
      <div class="toast" id="toast"></div>`;
    const menu = document.createElement("ha-menu-button");
    menu.hass = this._hass;
    menu.narrow = this._narrow;
    this._menuButton = menu;
    this.shadowRoot.getElementById("menu").appendChild(menu);
    this.shadowRoot.querySelectorAll(".tab").forEach((b) =>
      b.addEventListener("click", () => this._setView(b.dataset.view)));
    this.shadowRoot.getElementById("menutoggle").addEventListener("click", () => {
      const menu = this._menuPrefs();
      this._saveMenu({ ...menu, closed: !menu.closed });
    });
    this.shadowRoot.getElementById("lang").addEventListener("change", (ev) => this._setLanguage(ev.target.value));
    this.shadowRoot.getElementById("save").addEventListener("click", () => this._save());
    this.shadowRoot.getElementById("discard").addEventListener("click", () => this._discard());
    this.shadowRoot.getElementById("masterbtn").addEventListener("click", () => {
      const hub = this._hub();
      const id = hub && this._entityOnDevice(hub.entity_id, "master");
      if (id) this._hass.callService("switch", "toggle", { entity_id: id });
    });
    // The notice card appears on the overview and among the favorites.
    this.shadowRoot.getElementById("main").addEventListener("click", async (ev) => {
      const service = ev.target.closest("[data-service]")?.dataset.service;
      if (!service) return;
      try { await this._hass.callService(DOMAIN, service, {}); } catch (err) { this._toast(err?.message || String(err), true); }
    });
    this.shadowRoot.getElementById("bell").addEventListener("click", () => {
      if (this._view !== "overview") this._setView("overview");
      setTimeout(() => {
        const card = this.shadowRoot.getElementById("wcard");
        if (card) { card.scrollIntoView({ behavior: "smooth", block: "center" }); return; }
        // The notices are not on this user's overview: name them here.
        const hub = this._hub();
        if (hub) this._toast(this._notices(hub.attributes).map(([, , text]) => text).join(" · ") || this.t("all_ok"));
      }, 50);
    });
    this._setView("overview");
  }

  /** Design from Settings → Appearance: dark (default), light or like Home Assistant. */
  _applyTheme(pref) {
    const local = appearance();
    const choice = local === "default"
      ? pref || this._draftGlobal?.data?.panel_theme || this._config?.options?.panel_theme || "dark"
      : local;
    const light = choice === "light" || (choice === "auto" && this._hass?.themes?.darkMode === false);
    this.classList.toggle("light", light);
  }

  /** Title, master switch, notice bell and the version in the sidebar. */
  _updateHeader() {
    const sr = this.shadowRoot;
    const ttl = sr.getElementById("ttl");
    if (!ttl || !this._hass) return;
    const hub = this._hub();
    const a = hub?.attributes || {};
    const titles = {
      overview: ["home_title", null],
      shutters: ["shutters", "sub_edit"], awnings: ["edit_awnings", "sub_edit"], garages: ["edit_garages", "sub_edit"], roofs: ["edit_roofs", "sub_edit"],
      settings: ["settings", "sub_settings"],
    }[ROUTES.get(this._view).section] || [SECTIONS.find(([id]) => id === ROUTES.get(this._view).section)[2], null];
    ttl.textContent = this.t(titles[0]);
    const sub = titles[1] ? this.t(titles[1])
      : hub ? `${this.t(a.free_day ? "free_day" : "workday")} · ${this.t(a.free_tomorrow ? "tomorrow_free" : "tomorrow_work")}` : this.t("home_sub");
    sr.getElementById("subttl").textContent = sub;
    const masterId = hub && this._entityOnDevice(hub.entity_id, "master");
    const on = masterId ? this._hass.states[masterId]?.state === "on" : a.master !== false;
    const btn = sr.getElementById("masterbtn");
    btn.hidden = !hub;
    btn.classList.toggle("on", on);
    btn.classList.toggle("off", !on);
    btn.querySelector("ha-icon").setAttribute("icon", on ? "mdi:white-balance-sunny" : "mdi:power-off");
    sr.getElementById("mastertxt").textContent = this.t(on ? "auto_active" : "auto_off");
    sr.getElementById("bellcount").textContent = hub ? String(this._notices(a).length || "") : "";
    sr.getElementById("sysdot").classList.toggle("off", !hub);
    sr.getElementById("systxt").textContent = this.t(hub ? "system_online" : "system_offline");
  }

  /** Things worth a look: alarms, emergency, frost lock, awning/roof guards. */
  _notices(a) {
    const out = [];
    if (a.open_notice?.length) out.push(["warn", "mdi:window-shutter-open", `${this.t("n_open")}: ${a.open_notice.join(", ")}`, "close_open"]);
    if (a.emergency) out.push(["bad", "mdi:alarm-light", this.t("emergency_active")]);
    for (const x of a.alarms || []) out.push(["bad", "mdi:alert", `${this.t("alarm_active")}: ${this.t("alarms")[x] || x}`]);
    if (a.frost_locked) out.push(["warn", "mdi:snowflake-off", this.t("n_frost_lock")]);
    for (const w of a.warning?.active || []) out.push(["warn", "mdi:weather-lightning", warningText(this, w)]);
    if (a.awning_guard) out.push(["warn", "mdi:awning-outline", `${this.t("c_awnings")}: ${this.t("g_" + a.awning_guard)}`]);
    if (a.roof_guard) out.push(["warn", "mdi:window-closed-variant", `${this.t("c_roofs")}: ${this.t("g_" + a.roof_guard)}`]);
    return out;
  }

  /** Menu choices of this user. Whether the menu is closed belongs to the browser. Unknown or damaged entries show the full menu. */
  _menuPrefs() {
    if (!this._menu) {
      let saved;
      try { saved = JSON.parse(localStorage.getItem(`${MENU_KEY}.${this._hass?.user?.id || ""}`)); } catch (_err) { /* private mode */ }
      this._menu = {
        off: ((off) => Array.isArray(off) ? off : [])(readView(this, "menu")?.off).filter((id) => !FIXED_SECTIONS.includes(id) && SECTIONS.some(([section]) => section === id)),
        closed: saved?.closed === true,
      };
    }
    return this._menu;
  }

  _forgetViews() {
    this._menu = null;
    this._contactKey = null;
  }

  /** Coming back to this device: show what was changed on another one meanwhile. */
  async _refreshViews() {
    if (!this._config || document.visibilityState !== "visible" || this._editing || this._draftGlobal) return;
    if (!await loadViews(this)) return;
    this._forgetViews();
    this._renderNavigation();
    if (["overview", "layout", "favorites", "rooms", "menu"].includes(this._view) && !this._dragging) this._setView(this._view);
  }

  _saveMenu(menu) {
    const key = `${MENU_KEY}.${this._hass?.user?.id || ""}`;
    const moved = JSON.stringify(menu.off) !== JSON.stringify(this._menuPrefs().off);
    this._menu = menu;
    try {
      let saved;
      try { saved = JSON.parse(localStorage.getItem(key)); } catch (_err) { /* damaged */ }
      localStorage.setItem(key, JSON.stringify({ off: sharing(this) ? saved?.off || [] : menu.off, closed: menu.closed }));
    } catch (_err) { /* session only */ }
    if (moved && sharing(this)) writeView(this, "menu", { off: menu.off });
    this._renderNavigation();
  }

  /** Settings → Menu. Applies at once, so it needs no save bar. */
  _renderMenu() {
    const main = this.shadowRoot.getElementById("main");
    const { off } = this._menuPrefs();
    const de = this.lang === "de";
    const rows = SECTIONS.filter(([id]) => this._config?.is_admin || !ROUTES.get(id).renderer);
    main.innerHTML = `
      <div class="editor-head"><h2>${de ? "Menü anpassen" : "Customise menu"}</h2>
        <button type="button" class="btn" id="menuall" ${off.length ? "" : "disabled"}>${de ? "Alle anzeigen" : "Show all"}</button></div>
      <div class="notice">${de
        ? `Gilt für dich ${sharing(this) ? "auf allen Geräten" : "in diesem Browser"}. Ausgeblendete Bereiche arbeiten unverändert weiter.`
        : `Applies to you ${sharing(this) ? "on all devices" : "in this browser"}. Hidden sections keep working as before.`}</div>
      <div class="card section" style="margin-bottom:14px"><div class="fields"><div class="field wide">
        <div class="boolrow"><label for="viewshare">${de ? "Meine Ansichten auf allen Geräten gleich" : "Same views on all my devices"}</label>
          <label class="switch"><input type="checkbox" id="viewshare" ${sharing(this) ? "checked" : ""}><span></span></label></div>
        <div class="help">${de
          ? "Übersicht, Menü, Favoriten, Schnellwahl, Räume, Kontakte und bestätigte Hinweise. Bilder, Grundrisse, Startseite und Design bleiben je Browser. Aus = dieses Gerät behält seine eigene Ansicht."
          : "Overview, menu, favorites, quick actions, rooms, contacts and confirmed hints. Pictures, floor plans, start page and design stay in each browser. Off = this device keeps its own view."}</div>
        ${hasOwnView(this) ? `<button type="button" class="btn" id="viewpush">${de ? "Frühere Ansicht dieses Geräts überall übernehmen" : "Use this device's earlier view everywhere"}</button>` : ""}</div></div></div>
      <div class="card section"><div class="fields">${rows.map(([id, icon, label]) => {
        const fixed = FIXED_SECTIONS.includes(id);
        return `<label class="menu-row"><ha-icon icon="${icon}"></ha-icon>
          <span class="name">${esc(this.t(label))}${fixed ? `<br><small>${de ? "Immer sichtbar" : "Always visible"}</small>` : ""}</span>
          <span class="switch"><input type="checkbox" data-menu="${id}" ${off.includes(id) ? "" : "checked"} ${fixed ? "disabled" : ""}><span></span></span></label>`;
      }).join("")}</div></div>`;
    const redraw = () => { this._forgetViews(); this._renderNavigation(); this._renderMenu(); };
    main.querySelector("#viewshare").addEventListener("change", async (ev) => {
      ev.target.disabled = true;
      await setSharing(this, ev.target.checked);
      if (this._view === "menu") redraw();
    });
    main.querySelector("#viewpush")?.addEventListener("click", () => {
      if (!confirm(de ? "Die gemeinsame Ansicht durch die dieses Geräts ersetzen?" : "Replace the shared view with this device's view?")) return;
      shareOwnView(this);
      redraw();
    });
    const all = main.querySelector("#menuall");
    main.querySelectorAll("[data-menu]").forEach((input) => input.addEventListener("change", () => {
      const menu = this._menuPrefs();
      const rest = menu.off.filter((id) => id !== input.dataset.menu);
      this._saveMenu({ ...menu, off: input.checked ? rest : [...rest, input.dataset.menu] });
      all.disabled = !this._menuPrefs().off.length;
    }));
    all.addEventListener("click", () => {
      this._saveMenu({ ...this._menuPrefs(), off: [] });
      this._renderMenu();
    });
  }

  _renderNavigation() {
    const current = ROUTES.get(this._view);
    const admin = this._config?.is_admin;
    const sr = this.shadowRoot;
    const menu = this._menuPrefs();
    sr.querySelector(".shell").classList.toggle("menu-closed", menu.closed);
    sr.getElementById("side").hidden = menu.closed;
    const toggle = sr.getElementById("menutoggle");
    toggle.title = this.lang === "de" ? (menu.closed ? "Menü einblenden" : "Menü ausblenden") : (menu.closed ? "Show menu" : "Hide menu");
    toggle.setAttribute("aria-label", toggle.title);
    toggle.setAttribute("aria-expanded", String(!menu.closed));
    toggle.querySelector("ha-icon").setAttribute("icon", menu.closed ? "mdi:chevron-double-right" : "mdi:chevron-double-left");
    for (const button of sr.querySelectorAll(".tab")) {
      const active = button.dataset.view === current.section;
      button.hidden = menu.off.includes(button.dataset.view) || (!admin && !!ROUTES.get(button.dataset.view).renderer);
      button.classList.toggle("active", active);
      if (active) {
        button.setAttribute("aria-current","page");
        const side = button.closest(".side");
        if (side.scrollWidth > side.clientWidth) {
          side.scrollLeft += button.getBoundingClientRect().left - side.getBoundingClientRect().left - (side.clientWidth-button.offsetWidth)/2;
        }
      }
      else button.removeAttribute("aria-current");
    }
    const guide = sr.querySelector("[data-setup-guide]");
    guide.hidden = !admin || this._view !== "settings";
    if (!guide.hidden) shutterSetup(this);
    const sub = sr.getElementById("subnav");
    if (!guide.hidden) sub.after(guide);
    const pages = (SECTIONS.find(([section]) => section === current.section)[3] || []).filter(([,,,renderer]) => admin || !renderer);
    // With the menu closed, the overview shows nothing but the dashboard.
    sub.hidden = pages.length < 2 || (menu.closed && current.section === "overview");
    sub.innerHTML = sub.hidden ? "" : pages.map(([id,de,en]) =>
      `<button type="button" class="btn" data-destination="${id}" ${this._view === id ? 'aria-current="page"' : ""}>${esc(this.lang === "de" ? de : en)}</button>`).join("");
    sub.onclick = e => {
      const id = e.target.closest("[data-destination]")?.dataset.destination;
      if (id && id !== this._view) this._setView(id);
    };
  }

  _setView(view, sid) {
    if (!ROUTES.has(view)) return;
    if (this._canLeave && !this._canLeave()) return;
    this._canLeave = null;
    this._studioUpdate = null;
    this._view = view;
    this._renderNavigation();
    this._updateHeader();
    this._cards.clear();
    this._editing = null;
    this._draftGlobal = null;
    this._showSavebar(false);
    const main = this.shadowRoot.getElementById("main");
    main.innerHTML = "";
    this._sig = null;
    const {renderer, page} = ROUTES.get(view);
    if (view === "overview" || view === "layout") this._renderOverview();
    else if (renderer && !this._config) main.textContent = this._configError ? this.t("not_setup") : "…";
    else if (renderer === "studio") studio(this, main, esc, page, sid);
    else if (renderer === "operations") cockpit(this, main, esc, { ...JOURNAL[this.lang === "de" ? 0 : 1], ...REASONS[this.lang] }, page, sid || this._analysisSid);
    else if (["shutters", "awnings", "garages", "roofs"].includes(view)) { this._editType = { shutters: "shutter", awnings: "awning", garages: "garage", roofs: "roof_window" }[view]; this._renderShutterList(); }
    else if (view === "menu") this._renderMenu();
    else this._renderSettings();
  }

  async _loadConfig() {
    try {
      this._config = await this._hass.callWS({ type: `${DOMAIN}/get_config`, language: this.lang });
      this._configError = null;
      const ver = this.shadowRoot.getElementById("ver");
      if (ver && this._config?.version) ver.textContent = `v${this._config.version}`;
      this._applyTheme();
      await loadViews(this);
      this._forgetViews();
    } catch (err) {
      this._configError = err;
    }
    if (["overview", "layout"].includes(this._view)) {
      // The user's own arrangement is known only now.
      this.shadowRoot.getElementById("main").innerHTML = "";
      this._sig = null;
      this._renderOverview();
    }
    if (["shutters", "awnings", "garages", "roofs"].includes(this._view) && !this._editing) this._renderShutterList();
    this._renderNavigation();
    if (this._config && !this._startChosen) {
      this._startChosen = true;
      const start = startPage(this);
      if (this._view === "overview" && start != null) this._setView(studioView(start));
    }
    if (ROUTES.get(this._view).renderer && !this.shadowRoot.querySelector(".ops")) this._setView(this._view);
    if (this._view === "settings" && !this._draftGlobal) this._renderSettings();
    if (this._view === "menu") this._renderMenu();
    if (this._config?.is_admin && !this._config.shutters.length) shutterSetup(this)?.offer();
  }

  /** The setup guide, from any page. */
  async _startSetup() {
    if (!this._config) await this._loadConfig();
    if (this._config?.is_admin) shutterSetup(this)?.launch();
  }

  _toast(text, error = false) {
    const el = this.shadowRoot.getElementById("toast");
    el.textContent = text;
    el.classList.toggle("err", error);
    el.classList.add("show");
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
  }

  _showSavebar(show) { this.shadowRoot.getElementById("savebar").classList.toggle("show", show); }

  /* ----------------------------------------------------------- data */
  _hub() {
    return Object.values(this._hass.states).find((s) => s.attributes.shutter_captain === "hub");
  }
  _shutterStates() {
    return Object.values(this._hass.states)
      .filter((s) => s.attributes.shutter_captain === "shutter")
      .sort((a, b) => String(a.attributes.name).localeCompare(String(b.attributes.name)));
  }
  _entityOnDevice(statusEntityId, translationKey) {
    const ents = this._hass.entities || {};
    const device = ents[statusEntityId]?.device_id;
    if (!device) return undefined;
    return Object.values(ents).find((e) => e.device_id === device && e.platform === DOMAIN && e.translation_key === translationKey)?.entity_id;
  }

  _fmtTime(iso) {
    if (!iso) return this.t("no_plan");
    const d = new Date(iso);
    const now = new Date();
    const time = d.toLocaleTimeString(this.locale, { hour: "2-digit", minute: "2-digit" });
    const tomorrow = new Date(now); tomorrow.setDate(now.getDate() + 1);
    if (d.toDateString() === now.toDateString()) return time;
    if (d.toDateString() === tomorrow.toDateString()) return `${time} <small>${esc(this.t("tomorrow"))}</small>`;
    return `${d.toLocaleDateString(this.locale, { weekday: "short" })} ${time}`;
  }

  _stateLabel(state, type = "shutter") {
    const own = { awning: { sun_protect: "st_extended", down: "st_retracted", up: "st_retracted" }, garage: { up: "st_open", down: "st_closed" }, roof_window: { up: "st_open", down: "st_closed" } }[type]?.[state];
    if (own) return this.t(own);
    return this._config?.labels?.entity?.sensor?.status?.state?.[state] || state;
  }

  /* ------------------------------------------------------------ overview */
  _contactStatus(id, tilt) {
    const read = key => String(this._hass.states[key]?.state ?? "unknown").trim().toLowerCase();
    const active = v => ["on","open","opened","true","1","offen"].includes(v);
    const tilted = v => ["tilted","tilt","gekippt"].includes(v);
    const inactive = v => ["off","closed","close","false","0","zu","geschlossen"].includes(v);
    const primary = read(id), secondary = read(tilt);
    if (tilted(primary) || (tilt && (active(secondary) || tilted(secondary)))) return "tilted";
    if (active(primary)) return "open";
    // A tilt-only sensor cannot prove the window is closed.
    if (id && inactive(primary) && (!tilt || inactive(secondary))) return "closed";
    return "unknown";
  }

  _contactRows() {
    const rows = new Map(), linked = new Set();
    const key = "shutter-captain-contacts:" + this._config.entry_id + ":" + this._hass.user?.id;
    if (this._contactKey !== key) {
      this._contactKey = key;
      this._extraContacts = new Set();
      const ids = readView(this, "contacts");
      if (Array.isArray(ids)) this._extraContacts = new Set(ids.filter(id => typeof id === "string" && id.startsWith("binary_sensor.")));
    }
    const add = (id, tilt, title, profile) => {
      const entity = id || tilt;
      if (!entity) return;
      const dc = this._hass.states[entity]?.attributes?.device_class;
      const row = rows.get(entity) || { entity, names: new Set(), door: dc === "door" || profile === "terrace_door", window: dc === "window" || profile === "vent_window" };
      if (title) row.names.add(title);
      if (tilt) row.tilt = tilt;
      row.status = this._contactStatus(id, row.tilt);
      rows.set(entity, row);
    };
    for (const {data, title} of this._config.shutters) {
      if ((data.device_type || "shutter") !== "shutter") continue;
      const {window_entity: id, tilt_entity: tilt} = data;
      if (id) linked.add(id);
      if (tilt) linked.add(tilt);
      add(id, tilt, title, data.window_profile);
    }
    for (const id of this._extraContacts) if (!linked.has(id)) add(id);
    const order = ["open", "tilted", "unknown", "closed"];
    const sorted = [...rows.values()].sort((a,b) => order.indexOf(a.status)-order.indexOf(b.status)
      || this._friendly(a.entity).localeCompare(this._friendly(b.entity)));
    return {sorted, linked, order};
  }

  _renderContacts() {
    const root = this.shadowRoot.getElementById("contacts");
    if (!root || !this._config) return;
    const {sorted, linked} = this._contactRows();
    const de = this.lang === "de";
    const labels = de ? {open:"Offen", tilted:"Gekippt", unknown:"Unbekannt", closed:"Geschlossen"}
      : {open:"Open", tilted:"Tilted", unknown:"Unknown", closed:"Closed"};
    const choices = new Set(this._extraContacts);
    for (const [id,s] of Object.entries(this._hass.states)) {
      if (id.startsWith("binary_sensor.") && ["door","window","opening"].includes(s.attributes.device_class)) choices.add(id);
    }
    const extras = [...choices].filter(id => !linked.has(id)).sort((a,b) => this._friendly(a).localeCompare(this._friendly(b)));
    root.hidden = !sorted.length && !extras.length;
    if (root.hidden) return;
    if (!root.firstElementChild) {
      root.innerHTML = `<div class="card stat contacts">
        <ha-icon class="bigicon" icon="mdi:window-closed-variant"></ha-icon>
        <div class="grow"><div class="num contact-counts" role="status"></div>
        <div class="lbl">${de?"Fenster & Türen offen":"Windows & doors open"}</div>
        <div class="contact-list"></div>
        <details><summary>${de?"Kontakte wählen":"Choose contacts"}</summary>
        <small>${de?"Zusätzliche Kontakte anzeigen":"Show additional contacts"}</small>
        <div class="contact-options"></div></details></div></div>`;
      root.querySelector("details").addEventListener("change", e => {
        const box = e.target;
        if (!box.matches("input[data-contact]")) return;
        this._extraContacts[box.checked ? "add" : "delete"](box.dataset.contact);
        writeView(this, "contacts", [...this._extraContacts]);
        this._renderContacts();
      });
    }
    const update = (selector, html) => {
      const el = root.querySelector(selector);
      if (el._html !== html) { el.innerHTML = html; el._html = html; }
    };
    const visible = sorted.filter(r => r.status !== "closed");
    const count = visible.filter(r => r.status !== "unknown").length;
    update(".contact-counts", `${count} <span>${esc(this.t("of"))} ${sorted.length}</span>`);
    update(".contact-list", visible.map(r => {
      const name = esc(this._friendly(r.entity));
      const status = labels[r.status];
      return `<span class="${r.status}" title="${status}" aria-label="${name} · ${status}">${name}${r.status==="open"?"":" ("+status+")"}</span>`;
    }).join(" · "));
    root.querySelector("details").hidden = !extras.length;
    update(".contact-options", extras.map(id => `<label><input type="checkbox" data-contact="${esc(id)}">${esc(this._friendly(id))}</label>`).join(""));
    for (const box of root.querySelectorAll("input[data-contact]")) box.checked = this._extraContacts.has(box.dataset.contact);
  }

  _renderOverview() {
    const main = this.shadowRoot.getElementById("main");
    if (!main || !this._hass) return;
    this._updateHeader();
    const hub = this._hub();
    if (!hub) {
      main.innerHTML = `<div class="card empty"><ha-icon icon="mdi:window-shutter-alert"></ha-icon><h2>${esc(this.t("title"))}</h2><p>${esc(this.t("not_setup"))}</p></div>`;
      this._cards.clear();
      return;
    }
    const own = this._view === "layout" ? null : homeCards(this);
    if (this._view === "layout" && !this._config) { main.textContent = this._configError ? this.t("not_setup") : "…"; return; }
    if (!main.querySelector("#stats, #ov") && (own || this._view === "layout")) {
      this._cards.clear();
      if (own) {
        main.innerHTML = `<div id="alarm"></div><div class="ov" id="ov"></div>`;
        buildOverview(main.querySelector("#ov"), own);
        wireOverview(this, main.querySelector("#ov"));
        if (!own.length) main.insertAdjacentHTML("beforeend", `<div class="card empty"><h2>${this.lang === "de" ? "Noch keine Karten" : "No cards yet"}</h2><p>${this.lang === "de" ? "Wähle Karten unter Einstellungen → Übersicht gestalten." : "Choose cards under Settings → Customise overview."}</p></div>`);
      } else {
        homeEditor(this, main, esc); // Fills the cards itself.
        return;
      }
    }
    if (!main.querySelector("#stats, #ov")) {
      main.innerHTML = `<div id="alarm"></div><div data-house></div><section class="stats" id="stats"></section><div id="autodetails"></div><section id="contacts"></section>
        <div class="sechead" id="actions"></div><div id="typecard"></div><section class="grid" id="grid"></section>
        <section class="bottom" id="bottom"></section><section id="extra"></section>`;
      this._cards.clear();
    }
    this._fillOverview();
  }

  /** The place of one card in the user's own arrangement. */
  _slot(name) { return this.shadowRoot.querySelector(`#ov [data-slot="${name}"]`); }

  /** Current values for the standard overview, the user's own one and its editor. */
  _fillOverview() {
    const main = this.shadowRoot.getElementById("main"), hub = this._hub(), ov = main.querySelector("#ov");
    if (!hub) return;
    // Without the device list nobody could change its filter any more.
    if (ov && !main.querySelector("#actions")) { this._area = "all"; this._type = "all"; }
    if (main.querySelector("#actions:empty")) { this._cards.clear(); this._renderActions(); }
    const accent = ACCENT_COLORS[hub.attributes.accent];
    for (const token of ["--sp-accent", "--sp-fill"]) {
      if (accent && hub.attributes.accent !== "amber") this.style.setProperty(token, accent);
      else this.style.removeProperty(token);
    }
    // House mode of 3D Captain. Hidden without 3D Captain.
    placeHouse(this, main.querySelector("[data-house]"), this._hass, { self: DOMAIN, en: this.lang !== "de" });
    this._subscribeForecast();
    this._renderContacts();
    this._renderHero(hub);
    this._renderGrid();
    this._renderBottom(hub);
    if (ov) fillDevices(this, ov);
  }

  /* ---- data helpers for the overview ---- */
  _weatherState() {
    const id = this._config?.options?.weather_entity;
    const st = id ? this._hass.states[id] : null;
    return st && !["unavailable", "unknown"].includes(st.state) ? st : null;
  }
  _wxLabel(cond) { return (WX_LABEL[this.lang] || WX_LABEL.en)[cond] || cond || ""; }
  _sunTimes() {
    const sun = this._hass.states["sun.sun"]?.attributes || {};
    // next_rising / next_setting as today's clock time (good enough for the display and the arc).
    const today = (iso) => {
      if (!iso) return null;
      const d = new Date(iso);
      const t = new Date();
      t.setHours(d.getHours(), d.getMinutes(), 0, 0);
      return t;
    };
    return { rise: today(sun.next_rising), set: today(sun.next_setting) };
  }
  _hm(d) { return d ? d.toLocaleTimeString(this.locale, { hour: "2-digit", minute: "2-digit" }) : "–"; }
  _isClosed(s) {
    const p = s.attributes.position;
    return typeof p === "number" ? p <= Number(s.attributes.close_level ?? 0) + 5 : s.state === "down";
  }
  _dtype() { return { awnings: "awning", garages: "garage", roofs: "roof_window" }[this._type]; }
  _inRoom(id) {
    return !this._area.startsWith("room:") || coverRoom(this._hass,id) === this._area.slice(5);
  }
  /** Devices shown in the grid for the current type and room filter. */
  _filtered() {
    const type = this._type || "all";
    const wantType = { shutters: "shutter", awnings: "awning", garages: "garage", roofs: "roof_window" }[type];
    return this._shutterStates()
      .filter((s) => type === "all" || (wantType && (s.attributes.device_type || "shutter") === wantType))
      .filter((s) => this._area.startsWith("room:") ? this._inRoom(s.attributes.cover_entity)
        : (wantType && wantType !== "shutter") || this._area === "all" || s.attributes.area === this._area
        || [s.attributes.up_mode, s.attributes.down_mode].some((m) => String(m).replace("_auto", "") === this._area));
  }
  _flagOn(hub, key) {
    const id = this._entityOnDevice(hub.entity_id, key);
    return { id, on: id ? this._hass.states[id]?.state === "on" : !!hub.attributes[key] };
  }

  /** Daily forecast for the forecast tile (weather/subscribe_forecast). */
  _subscribeForecast() {
    const entity = this._config?.options?.forecast_entity || this._config?.options?.weather_entity || null;
    if (entity === this._fcEntity) return;
    this._unsubscribeForecast();
    this._fcEntity = entity;
    this._forecast = null;
    if (!entity || !this._hass?.connection?.subscribeMessage) return;
    this._fcUnsub = this._hass.connection.subscribeMessage((msg) => {
      this._forecast = Array.isArray(msg?.forecast) ? msg.forecast : null;
      const hub = this._hub();
      if (["overview", "layout"].includes(this._view) && hub) { this._renderHero(hub); this._renderBottom(hub); }
    }, { type: "weather/subscribe_forecast", forecast_type: "daily", entity_id: entity }).catch(() => null);
  }
  _unsubscribeForecast() {
    if (this._fcUnsub) {
      const p = this._fcUnsub;
      this._fcUnsub = null;
      Promise.resolve(p).then((u) => { if (typeof u === "function") u(); }).catch(() => {});
    }
  }
  disconnectedCallback() { this._stopAppearance?.(); document.removeEventListener("visibilitychange", this._onVisible); this._unsubscribeForecast(); this._fcEntity = undefined; }

  /* ---- top: alarm banner, stat tiles, automation details, type card ---- */
  _renderHero(hub) {
    const a = hub.attributes;
    const sr = this.shadowRoot;
    const alarm = sr.getElementById("alarm");
    if (!alarm) return;
    alarm.innerHTML = a.emergency
      ? `<div class="alarm-banner"><ha-icon icon="mdi:alarm-light"></ha-icon>${esc(this.t("emergency_active"))}</div>`
      : a.alarms?.length
      ? `<div class="alarm-banner"><ha-icon icon="mdi:alert"></ha-icon>${esc(this.t("alarm_active"))}: ${a.alarms.map((x) => esc(this.t("alarms")[x] || x)).join(", ")}</div>`
      : "";

    const elev = Number(a.sun_elevation);
    const w = this._weatherState();
    const cond = w?.state || a.weather;
    const temp = Number.isFinite(w?.attributes?.temperature) ? w.attributes.temperature : null;
    const { rise, set } = this._sunTimes();
    const weatherTile = `<div class="card stat weather">
        <ha-icon class="bigicon" icon="${WX_ICON[cond] || (elev > 0 ? "mdi:weather-sunny" : "mdi:weather-night")}"></ha-icon>
        <div class="grow"><div class="num">${temp != null ? `${Math.round(Number(temp))}${esc(w.attributes.temperature_unit || "°C")}` : degrees(a.sun_elevation)}</div>
          <div class="lbl">${esc(temp != null ? this._wxLabel(cond) : this.t("sun_height"))}</div></div>
        <div class="vr"></div>
        <div class="suntimes"><div><ha-icon icon="mdi:weather-sunset-up"></ha-icon>${esc(this._hm(rise))}</div><div><ha-icon icon="mdi:weather-sunset-down"></ha-icon>${esc(this._hm(set))}</div></div>
      </div>`;

    const shutters = this._shutterStates().filter((s) => (s.attributes.device_type || "shutter") === "shutter");
    const closed = shutters.filter((s) => this._isClosed(s)).length;
    const pct = shutters.length ? Math.round((closed / shutters.length) * 100) : 0;
    const closedTile = `<div class="card stat"><ha-icon class="bigicon" icon="mdi:window-shutter"></ha-icon>
        <div class="grow"><div class="num">${closed} <span>${esc(this.t("of"))} ${shutters.length}</span></div>
          <div class="lbl">${esc(this.t("shutters_closed"))}</div><div class="progress"><i style="width:${pct}%"></i></div></div></div>`;

    const master = this._flagOn(hub, "master");
    const areasOn = AREAS.filter((ar) => this._flagOn(hub, `auto_${ar}`).on).length;
    const autoTile = `<button class="card stat auto ${master.on ? "" : "off"}" id="autotile" aria-expanded="${this._autoOpen ? "true" : "false"}">
        <ha-icon class="bigicon" icon="${master.on ? "mdi:shield-check" : "mdi:shield-off-outline"}"></ha-icon>
        <div class="grow"><div class="ttl2">${esc(this.t("automations"))}</div>
          <div class="state ${master.on ? "ok" : "off"}"><i></i>${esc(this.t(master.on ? "active" : "inactive"))}</div>
          <div class="lbl tight">${esc(this.t("areas_on").replace("{n}", areasOn).replace("{m}", AREAS.length))}</div></div>
        <ha-icon class="chev" icon="${this._autoOpen ? "mdi:chevron-up" : "mdi:chevron-down"}"></ha-icon></button>`;

    const fc = (this._forecast || []).slice(0, 3);
    const fcTile = fc.length
      ? `<div class="card stat"><div class="fc">${fc.map((d) => `<div><b>${esc(new Date(d.datetime).toLocaleDateString(this.locale, { weekday: "short" }))}</b>
          <ha-icon icon="${WX_ICON[d.condition] || "mdi:weather-partly-cloudy"}"></ha-icon>
          <span>${d.temperature != null ? Math.round(d.temperature) : "–"}°${d.templow != null ? `/${Math.round(d.templow)}°` : ""}</span></div>`).join("")}</div></div>`
      : `<div class="card stat"><ha-icon class="bigicon" icon="mdi:calendar-today"></ha-icon><div class="grow">
          <div class="ttl2">${esc(this.t(a.free_day ? "free_day" : "workday"))}</div>
          <div class="lbl tight">${esc(this.t(a.free_tomorrow ? "tomorrow_free" : "tomorrow_work"))}</div>
          ${a.forecast?.max != null ? `<div class="lbl tight">${esc(this.t("forecast_max"))} ${Math.round(a.forecast.max)}°</div>` : ""}</div></div>`;
    const contacts = sr.getElementById("contacts");
    const stats = sr.getElementById("stats");
    if (stats) {
      stats.innerHTML = weatherTile + closedTile + autoTile + fcTile;
      sr.getElementById("autotile").before(contacts);
    } else for (const [name, html] of [["weather", weatherTile], ["closed", closedTile], ["auto", autoTile], ["forecast", fcTile]]) {
      const slot = this._slot(name);
      if (slot) slot.innerHTML = html;
    }
    this._slot("auto")?.closest(".ov-cell").classList.toggle("open", this._autoOpen);
    sr.getElementById("autotile")?.addEventListener("click", () => { this._autoOpen = !this._autoOpen; this._renderHero(hub); });

    // Details behind the automation tile: today, hub switches, area times with their auto switches.
    const flagChip = (key, icon) => {
      const f = this._flagOn(hub, key);
      return `<button class="chip ${f.on ? "on" : ""}" data-toggle="${esc(f.id || "")}"><ha-icon icon="${icon}"></ha-icon>${esc(this.t(key))}</button>`;
    };
    const areaRows = AREAS.map((ar) => {
      const info = a.areas?.[ar] || {};
      const f = this._flagOn(hub, `auto_${ar}`);
      return `<div class="area"><span>${esc(this.t(ar))}</span>
        <span class="t"><ha-icon icon="mdi:arrow-up"></ha-icon>${this._fmtTime(info.open)}</span>
        <span class="t"><ha-icon icon="mdi:arrow-down"></ha-icon>${this._fmtTime(info.close)}</span>
        <label class="switch" title="${esc(this.t("auto"))}"><input type="checkbox" data-toggle-input="${esc(f.id || "")}" ${f.on ? "checked" : ""}><span></span></label></div>`;
    }).join("");
    const det = sr.getElementById("autodetails");
    if (det) det.innerHTML = this._autoOpen ? `<div class="card autodet">
        <div><div class="eyebrow"><ha-icon icon="mdi:calendar-today"></ha-icon>${esc(this.t("today"))}</div>
          <div class="big">${esc(this.t(a.free_day ? "free_day" : "workday"))}</div>
          <div class="entity-name">${esc(this.t(a.free_tomorrow ? "tomorrow_free" : "tomorrow_work"))}</div>
          <div class="chips">${flagChip("master", "mdi:power")}${flagChip("vacation_home", "mdi:home-heart")}${flagChip("vacation", "mdi:airplane")}${flagChip("school_holiday", "mdi:school-outline")}
            ${a.summer ? `<span class="chip"><ha-icon icon="mdi:white-balance-sunny"></ha-icon>${esc(this.t("summer"))}</span>` : ""}
            ${a.xmas ? `<span class="chip"><ha-icon icon="mdi:pine-tree"></ha-icon>${esc(this.t("xmas"))}</span>` : ""}</div></div>
        <div><div class="eyebrow"><ha-icon icon="mdi:clock-outline"></ha-icon>${esc(this.t("auto"))}</div><div class="areas">${areaRows}</div></div>
      </div>` : "";

    // Awnings / garage doors / roof windows: their own Automatic | Manual card.
    const dtype = this._dtype();
    let typeCard = "";
    if (dtype) {
      const devs = this._shutterStates().filter((s) => (s.attributes.device_type || "shutter") === dtype);
      const allAuto = devs.length > 0 && devs.every((s) => !s.attributes.manual);
      const allManual = devs.length > 0 && devs.every((s) => s.attributes.manual);
      const rows = devs.map((s) => {
        const id = this._entityOnDevice(s.entity_id, "automation");
        return `<div class="area tm"><span>${esc(s.attributes.name)}</span><span class="t">${esc(this._stateLabel(s.state, dtype))}</span>
          <label class="switch" title="${esc(this.t("am_auto"))}"><input type="checkbox" data-toggle-input="${esc(id || "")}" ${s.attributes.manual ? "" : "checked"}><span></span></label></div>`;
      }).join("");
      typeCard = `<div class="card"><div class="ctitle"><ha-icon icon="mdi:autorenew"></ha-icon>${esc(this.t("auto"))} · ${esc(this.t({ awning: "c_awnings", garage: "c_garage", roof_window: "c_roofs" }[dtype]))}</div>
        <div class="segment tmode">${[["auto", "am_auto", allAuto], ["manual", "am_manual", allManual]].map(([k, l, on]) => `<button data-tmode="${k}" class="${on ? "active" : ""}">${esc(this.t(l))}</button>`).join("")}</div>
        <div class="areas">${rows || `<div class="entity-name">${esc(this.t("none_of_type"))}</div>`}</div></div>`;
    }
    const types = sr.getElementById("typecard");
    if (types) types.innerHTML = typeCard;

    for (const box of [det, types].filter(Boolean)) {
      box.querySelectorAll("[data-tmode]").forEach((b) => b.addEventListener("click", () =>
        this._hass.callService(DOMAIN, "command", { action: b.dataset.tmode, device_type: dtype })));
      box.querySelectorAll("[data-toggle]").forEach((b) => b.addEventListener("click", () => {
        if (b.dataset.toggle) this._hass.callService("switch", "toggle", { entity_id: b.dataset.toggle });
      }));
      box.querySelectorAll("[data-toggle-input]").forEach((i) => i.addEventListener("change", () => {
        if (i.dataset.toggleInput) this._hass.callService("switch", i.checked ? "turn_on" : "turn_off", { entity_id: i.dataset.toggleInput });
      }));
    }
  }

  /* ---- "Rooms" bar: tiles/list, device type, room ---- */
  _renderActions() {
    const el = this.shadowRoot.getElementById("actions");
    if (!el) return;
    this._type = this._type || "all";
    const dtype = this._dtype();
    const de=this.lang==="de";
    const rooms=roomList(this);
    const roomOption=(id,label)=>`<option value="${esc(id)}" ${this._area===id?"selected":""}>${esc(label)}</option>`;
    if(this._area.startsWith("room:")&&this._area.length>5&&!rooms.some(r=>"room:"+r.area_id===this._area))this._area="all";
    const types = [["all", "all_devices"], ["groups", "c_groups"], ["shutters", "c_shutters"], ["awnings", "c_awnings"], ["garages", "c_garage"], ["roofs", "c_roofs"]];
    el.innerHTML = `<h2><ha-icon icon="mdi:view-grid"></ha-icon>${esc(this.t("rooms"))}</h2><span class="spacer"></span>
      <div class="segment">${[["tiles", "tiles"], ["list", "list"]].map(([k, l]) => `<button data-layout="${k}" class="${this._layout === k ? "active" : ""}">${esc(this.t(l))}</button>`).join("")}</div>
      <label class="selpill"><ha-icon icon="mdi:shape-outline"></ha-icon><select id="typesel" aria-label="${esc(this.t("all_devices"))}">
        ${types.map(([k, l]) => `<option value="${k}" ${this._type === k ? "selected" : ""}>${esc(this.t(l))}</option>`).join("")}</select></label>
      <label class="selpill"><ha-icon icon="mdi:home-outline"></ha-icon><select id="areasel" aria-label="${esc(this.t("all_rooms"))}">
        ${roomOption("all",this.t("all_rooms"))}
        <optgroup label="${de?"Räume in Home Assistant":"Home Assistant rooms"}">
          ${rooms.map(r=>roomOption("room:"+r.area_id,r.name)).join("")}
          ${roomOption("room:",de?"Ohne Raum":"Unassigned")}
        </optgroup>
        ${dtype?"":`<optgroup label="${de?"Zeitprofile":"Schedules"}">${AREAS.map(ar=>roomOption(ar,this.t(ar))).join("")}</optgroup>`}
      </select></label>`;
    el.querySelector("#typesel").addEventListener("change", (ev) => {
      this._type = ev.target.value;
      if(this._dtype() && AREAS.includes(this._area))this._area="all";
      // Areas, sun protection and the cards depend on the type.
      this._renderActions();
      const hub = this._hub();
      if (hub) this._renderHero(hub);
      this._renderGrid();
      if (hub) this._renderBottom(hub);
    });
    el.querySelector("#areasel")?.addEventListener("change", (ev) => {
      this._area = ev.target.value;
      this._renderGrid();
      const hub = this._hub();
      if (hub) this._renderBottom(hub);
    });
    el.querySelectorAll("[data-layout]").forEach((b) => b.addEventListener("click", () => {
      this._layout = b.dataset.layout;
      try { localStorage.setItem(LAYOUT_KEY, this._layout); } catch (_err) { /* private mode */ }
      el.querySelectorAll("[data-layout]").forEach((x) => x.classList.toggle("active", x === b));
      this._renderGrid();
    }));
  }

  _renderGrid() {
    const grid = this.shadowRoot.getElementById("grid");
    if (!grid) return;
    grid.classList.toggle("list", this._layout === "list");
    const type = this._type || "all";
    const shutters = this._filtered();
    this._renderExtra();
    if (!shutters.length && this._area.startsWith("room:")) {
      this._cards.clear();
      grid.innerHTML = `<div class="notice">${this.lang==="de"?"Keine eingerichteten Geräte für diese Auswahl.":"No configured devices for this selection."}</div>`;
      return;
    }
    if (!shutters.length && type !== "all") {
      grid.innerHTML = "";
      this._cards.clear();
      return;
    }
    if (!shutters.length) {
      grid.innerHTML = `<div class="card empty" style="grid-column:1/-1"><ha-icon icon="mdi:window-shutter"></ha-icon>
        <h2>${esc(this.t("empty_title"))}</h2><p>${esc(this.t("empty_text"))}</p>
        ${this._config?.is_admin === false ? "" : `<div style="display:flex;flex-wrap:wrap;gap:10px;justify-content:center">
          <button class="btn primary" id="emptyadd"><ha-icon icon="mdi:auto-fix"></ha-icon>${this.lang === "de" ? "Einrichtung starten" : "Start setup"}</button>
          <button class="btn" id="emptyall">${this.lang === "de" ? "Alle Einstellungen" : "All settings"}</button></div>`}</div>`;
      this._cards.clear();
      grid.querySelector("#emptyadd")?.addEventListener("click", () => this._startSetup());
      grid.querySelector("#emptyall")?.addEventListener("click", () => { this._setView("shutters"); this._openEditor("new"); });
      return;
    }
    const wanted = new Set(shutters.map((s) => s.entity_id));
    for (const [id, card] of this._cards) if (!wanted.has(id)) { card.remove(); this._cards.delete(id); }
    grid.querySelector(".empty")?.remove();
    shutters.forEach((s, index) => {
      let card = this._cards.get(s.entity_id);
      if (!card) {
        card = this._createCard(s);
        this._cards.set(s.entity_id, card);
      }
      if (grid.children[index] !== card) grid.insertBefore(card, grid.children[index] || null);
      this._updateCard(card, s);
    });
  }

  /* ---- bottom: group control, scenes, sun, weather & notices ---- */
  _renderBottom(hub) {
    const box = this.shadowRoot.querySelector("#bottom, #ov");
    if (!box) return;
    const a = hub.attributes;
    const dtype = this._dtype();
    // Area commands only move shutters – count only those (awnings etc. have their own type filter).
    const members = this._filtered().filter((s) => dtype || (s.attributes.device_type || "shutter") === "shutter");
    const closed = members.filter((s) => this._isClosed(s)).length;
    const pos = members.map((s) => s.attributes.position).filter((p) => typeof p === "number");
    const avg = pos.length ? Math.round(pos.reduce((x, y) => x + y, 0) / pos.length) : 0;
    const name = dtype ? this.t({ awning: "c_awnings", garage: "c_garage", roof_window: "c_roofs" }[dtype])
      : this._area === "all" ? this.t("all_shutters") : this.t(this._area);
    const openLbl = this.t(dtype === "awning" ? "aw_extend" : "open");
    const closeLbl = this.t(dtype === "awning" ? "aw_retract" : "close");
    const group = `<div class="card gcard"><div class="ctitle"><ha-icon icon="mdi:account-group"></ha-icon>${esc(this.t("group_control"))}</div>
      <div class="gbody"><div><div class="gname">${esc(name)}</div>
        <div class="lbl">${esc(this.t("n_closed").replace("{n}", closed).replace("{m}", members.length))}</div>
        <div class="num">${avg} %</div><div class="progress"><i style="width:${avg}%"></i></div></div>
        <div class="gacts"><div class="rbtns">
          <button class="rbtn" data-cmd="open" title="${esc(openLbl)}"><ha-icon icon="mdi:arrow-up"></ha-icon></button>
          <button class="rbtn" data-gstop="1" title="${esc(this.t("stop"))}"><ha-icon icon="mdi:stop"></ha-icon></button>
          <button class="rbtn" data-cmd="close" title="${esc(closeLbl)}"><ha-icon icon="mdi:arrow-down"></ha-icon></button></div>
          ${dtype ? "" : `<button class="tbtn" data-cmd="sun_protect"><ha-icon icon="mdi:weather-sunny"></ha-icon>${esc(this.t("sun_protect"))}</button>`}
          <button class="tbtn" data-cmd="auto"><ha-icon icon="mdi:autorenew"></ha-icon>${esc(this.t("auto"))}</button></div></div></div>`;

    const de = this.lang === "de";
    const quick = this._config ? quickButtons(this, esc, quickList(preferences(this))) : "";
    const sceneCard = `<div class="card scard"><div class="ctitle"><ha-icon icon="mdi:star"></ha-icon>${de ? "Schnellwahl" : "Quick actions"}
      ${this._config?.is_admin ? `<button type="button" class="btn aside" id="editquick">${de ? "Anpassen" : "Customize"}</button>` : ""}</div>
      ${quick ? `<div class="scenes">${quick}</div>` : `<div class="lbl">${de ? "Keine Schnellwahl ausgewählt." : "No quick actions selected."}</div>`}</div>`;

    // A native room is not a schedule group. Never send a whole-home action from a filtered room.
    const room = this._area.startsWith("room:");
    if (box.id === "bottom") box.innerHTML = (room ? "" : group + sceneCard) + this._sunCard(hub) + this._weatherCard(hub);
    else for (const [name, html] of [["group", room ? "" : group], ["quick", room ? "" : sceneCard], ["sun", this._sunCard(hub)], ["hints", this._weatherCard(hub)]]) {
      const slot = this._slot(name);
      if (slot) slot.innerHTML = html;
    }
    box.querySelectorAll("[data-cmd]").forEach((b) => b.addEventListener("click", () =>
      this._hass.callService(DOMAIN, "command", dtype ? { action: b.dataset.cmd, device_type: dtype } : { action: b.dataset.cmd, area: this._area })));
    box.querySelector("[data-gstop]")?.addEventListener("click", () => {
      const ids = members.map((s) => s.attributes.cover_entity).filter(Boolean);
      if (ids.length) this._hass.callService("cover", "stop_cover", { entity_id: ids });
    });
    box.querySelectorAll("[data-quick]").forEach((b) => b.addEventListener("click", () => runQuick(this, b.dataset.quick)));
    box.querySelector("#editquick")?.addEventListener("click", () => { this._editFavorites = true; this._setView("favorites"); });
  }

  _sunCard(hub) {
    const a = hub.attributes;
    const elev = Number(a.sun_elevation);
    const { rise, set } = this._sunTimes();
    const now = new Date();
    let frac = rise && set && set > rise ? (now - rise) / (set - rise) : elev > 0 ? 0.5 : -1;
    const day = frac >= 0 && frac <= 1;
    frac = Math.min(1, Math.max(0, frac));
    const P0 = [22, 96], P1 = [130, -26], P2 = [238, 96];
    const q = (t, i) => (1 - t) ** 2 * P0[i] + 2 * (1 - t) * t * P1[i] + t ** 2 * P2[i];
    const sx = q(frac, 0), sy = q(frac, 1);
    return `<div class="card suncard"><div class="ctitle"><ha-icon icon="mdi:white-balance-sunny"></ha-icon>${esc(this.t("sun_pos"))}
        <span class="aside">${esc(this.t("azimuth"))} ${degrees(a.sun_azimuth)}</span></div>
      <svg viewBox="0 0 260 110" aria-hidden="true">
        <defs><linearGradient id="arcg" x1="0" x2="1"><stop offset="0" stop-color="#ffb53e" stop-opacity=".25"/><stop offset=".5" stop-color="#ffb53e"/><stop offset="1" stop-color="#ffb53e" stop-opacity=".25"/></linearGradient>
          <radialGradient id="sung"><stop offset="0" stop-color="#fff3c4"/><stop offset=".45" stop-color="#fbbf24"/><stop offset="1" stop-color="#ffb53e" stop-opacity="0"/></radialGradient></defs>
        <line x1="8" y1="96" x2="252" y2="96" stroke="var(--sp-line)" stroke-width="1.5"/>
        <path d="M${P0.join(",")} Q${P1.join(",")} ${P2.join(",")}" fill="none" stroke="url(#arcg)" stroke-width="3" stroke-linecap="round"/>
        ${day ? `<circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="20" fill="url(#sung)"/><circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="8" fill="#fbbf24"/>`
          : `<circle cx="130" cy="78" r="9" fill="#cbd5e1" opacity=".85"/><circle cx="134" cy="75" r="8" fill="var(--sp-card)"/>`}
      </svg>
      <div class="sunlbl"><div><b>${esc(this._hm(rise))}</b><small>${esc(this.t("sunrise"))}</small></div>
        <div><b>${esc(this._hm(set))}</b><small>${esc(this.t("sunset"))}</small></div>
        <div><b>${degrees(a.sun_elevation)}</b><small>${esc(this.t("sun_height"))}</small></div></div></div>`;
  }

  _weatherCard(hub) {
    const a = hub.attributes;
    const w = this._weatherState();
    const cond = w?.state || a.weather;
    const wa = w?.attributes || {};
    const items = [];
    if (wa.wind_speed != null) items.push(["ok", "mdi:weather-windy", `${this.t("wind")}: ${Math.round(Number(wa.wind_speed))} ${wa.wind_speed_unit || "km/h"}`]);
    const today = (this._forecast || [])[0];
    if (today?.precipitation != null) items.push(["ok", "mdi:weather-rainy", `${this.t("rain")}: ${today.precipitation} ${wa.precipitation_unit || "mm"}`]);
    if (wa.humidity != null) items.push(["ok", "mdi:water-percent", `${this.t("humidity")}: ${Math.round(Number(wa.humidity))} %`]);
    const notices = this._notices(a);
    const list = [...notices, ...items];
    if (!notices.length) list.push(["ok", "mdi:check-circle", this.t("all_ok")]);
    return `<div class="card wcard" id="wcard"><div class="ctitle"><ha-icon icon="mdi:weather-partly-rainy"></ha-icon>${esc(this.t("weather_hints"))}</div>
      <div class="wbody"><div class="wnow"><ha-icon class="wico" icon="${WX_ICON[cond] || "mdi:weather-partly-cloudy"}"></ha-icon>
        <div><div class="num">${wa.temperature != null ? `${Math.round(Number(wa.temperature))}${esc(wa.temperature_unit || "°C")}` : "–"}</div>
        <div class="lbl">${esc(cond ? this._wxLabel(cond) : this.t("no_weather"))}</div></div></div>
        <ul class="wl">${list.map(([k, ic, txt, service]) => `<li class="${k}"><ha-icon icon="${ic}"></ha-icon><span>${esc(txt)}</span>${service ? `<button type="button" class="btn" data-service="${service}">${esc(this.t("close_now"))}</button>` : ""}</li>`).join("")}</ul></div></div>`;
  }

  _controlCss() {
    if (this.shadowRoot.getElementById("control-css")) return;
    const st = document.createElement("style");
    st.id = "control-css";
    st.textContent = CONTROL_CSS;
    this.shadowRoot.appendChild(st);
  }

  /** Covers Shutter Captain does not automate (and the group devices) as simple control tiles. */
  _renderExtra() {
    const box = this.shadowRoot.getElementById("extra");
    if (!box) return;
    this._controlCss();
    const type = this._type || "all";
    const managed = new Set(this._shutterStates().map((s) => s.attributes.cover_entity));
    const map = { groups: "groups", shutters: "shutters", awnings: "awnings", garages: "garage", roofs: "roofs" };
    const shutterList = this._view === "shutters";
    const cats = shutterList ? ["shutters"] : type === "all"
      ? ["groups", "awnings", "garage", "roofs"]
      : type === "shutters" ? [] : [map[type]];
    for (const row of this._config?.shutters || []) managed.add(row.data.cover_entity);
    const query = shutterList ? this._search.trim().toLowerCase() : "";
    const ids = Object.keys(this._hass.states)
      .filter((id) => id.startsWith("cover.") && !managed.has(id) && (shutterList || this._inRoom(id)))
      .filter((id) => !query || id.toLowerCase().includes(query) || this._friendly(id).toLowerCase().includes(query))
      .sort((a, b) => this._friendly(a).localeCompare(this._friendly(b)));
    const sections = cats.map((cat) => {
      const list = ids.filter((id) => this._coverCategory(id) === cat);
      if (!list.length) return "";
      const title = cat === "groups" ? this.t("c_groups") : `${this.t(`c_${cat}`)} · ${this.t("other_devices")}`;
      const icon = COVER_GROUPS.find(([k]) => k === cat)?.[1] || "mdi:window-shutter";
      return `<div class="ctl-sec"><ha-icon icon="${icon}"></ha-icon>${esc(title)}<small>${list.length}</small></div>
        <div class="ctl-grid">${list.map((id) => this._controlTile(id, cat, false)).join("")}</div>`;
    }).join("");
    box.innerHTML = sections;
    box.querySelectorAll("[data-cact]").forEach((b) => b.addEventListener("click", () => this._controlAction(b.dataset.id, b.dataset.cact)));
    box.querySelectorAll("input[data-cpos]").forEach((r) => {
      r.addEventListener("pointerdown", () => { this._dragging = true; });
      r.addEventListener("lostpointercapture", () => { this._dragging = false; });
      r.addEventListener("change", () => {
        this._dragging = false;
        this._hass.callService("cover", "set_cover_position", { entity_id: r.dataset.cpos, position: Number(r.value) });
      });
    });
  }

  /* ---- device tile ---- */
  _createCard(s) {
    const card = document.createElement("div");
    card.className = "card shutter";
    card.innerHTML = `
      <div class="ttop">
        <div class="win"><div class="stars"></div><div class="wx"></div><div class="glass"></div><div class="mullion"></div><div class="sunray"></div><div class="slats"></div><div class="mv"><ha-icon></ha-icon></div><div class="badge"></div></div>
        <div class="tinfo">
          <div class="head"><div class="titles"><h3 class="nm"></h3><div class="typ"></div></div>
            <div class="menu"><button class="btn icon ghost" data-act="menu" title="${esc(this.t("more"))}"><ha-icon icon="mdi:dots-vertical"></ha-icon></button>
              <div class="menu-list">
                <button data-act="resume"><ha-icon icon="mdi:autorenew"></ha-icon>${esc(this.t("resume"))}</button>
                <button data-act="pause60"><ha-icon icon="mdi:pause"></ha-icon>${esc(this.t("pause_1h"))}</button>
                <button data-act="pause180"><ha-icon icon="mdi:pause"></ha-icon>${esc(this.t("pause_3h"))}</button>
                <button data-act="pause0"><ha-icon icon="mdi:pause-octagon-outline"></ha-icon>${esc(this.t("pause_inf"))}</button>
                <button data-act="sun"><ha-icon icon="mdi:weather-sunny"></ha-icon>${esc(this.t("sun_protect"))}</button>
                <button data-act="vent"><ha-icon icon="mdi:weather-windy"></ha-icon>${esc(this.t("vent"))}</button>
                <button data-act="privacy"><ha-icon icon="mdi:eye-off-outline"></ha-icon>${esc(this.t("privacy"))}</button>
                <button data-act="my"><ha-icon icon="mdi:star-outline"></ha-icon>${esc(this.t("my_position"))}</button>
                <button data-act="diagnose"><ha-icon icon="mdi:home-analytics"></ha-icon>${this.lang==="de"?"Diagnose":"Diagnostics"}</button>
                <button data-act="edit"><ha-icon icon="mdi:pencil-outline"></ha-icon>${esc(this.t("edit"))}</button>
              </div></div></div>
          <div class="status"><ha-icon></ha-icon><span></span></div>
          <div class="pctrow"><div class="pctbig"><span class="pv">–</span><small>%</small></div><div class="compass"></div></div>
        </div>
      </div>
      <div class="reason"></div>
      <div class="times"><span><ha-icon icon="mdi:arrow-up"></ha-icon><b class="to"></b></span><span><ha-icon icon="mdi:arrow-down"></ha-icon><b class="tc"></b></span></div>
      <input type="range" min="0" max="100" step="1" aria-label="${esc(this.t("position"))}">
      <div class="controls">
        <button class="rbtn" data-act="open" title="${esc(this.t("open"))}"><ha-icon icon="mdi:arrow-up"></ha-icon></button>
        <button class="rbtn" data-act="stop" title="${esc(this.t("stop"))}"><ha-icon icon="mdi:stop"></ha-icon></button>
        <button class="rbtn" data-act="close" title="${esc(this.t("close"))}"><ha-icon icon="mdi:arrow-down"></ha-icon></button>
        <button class="wide" data-act="toggle" hidden><ha-icon></ha-icon><span></span></button>
        <button class="rbtn" data-act="edit" title="${esc(this.t("edit"))}"><ha-icon icon="mdi:cog"></ha-icon></button>
      </div>
      <div class="toggles">
        <span class="am"><button data-am="on">${esc(this.t("am_auto"))}</button><button data-am="off">${esc(this.t("am_manual"))}</button></span>
        <button class="chip ico" data-auto="auto_up" title="${esc(this.t("auto_up"))}" aria-label="${esc(this.t("auto_up"))}"><ha-icon icon="mdi:arrow-up-bold-box-outline"></ha-icon></button>
        <button class="chip ico" data-auto="auto_down" title="${esc(this.t("auto_down"))}" aria-label="${esc(this.t("auto_down"))}"><ha-icon icon="mdi:arrow-down-bold-box-outline"></ha-icon></button>
        <button class="chip ico" data-auto="auto_sun" title="${esc(this.t("auto_sun"))}" aria-label="${esc(this.t("auto_sun"))}"><ha-icon icon="mdi:weather-sunny"></ha-icon></button>
        <span class="chip win-chip" hidden></span>
      </div>`;
    const range = card.querySelector("input[type=range]");
    range.addEventListener("pointerdown", () => { this._dragging = true; });
    range.addEventListener("input", () => { range.style.setProperty("--p", `${range.value}%`); });
    range.addEventListener("change", () => {
      this._dragging = false;
      const now = Number(this._hass.states[card._cover]?.attributes?.current_position ?? 100);
      if (Number(range.value) < now && !this._okToClose(card._cover)) { range.value = now; range.style.setProperty("--p", `${now}%`); return; }
      this._hass.callService("cover", "set_cover_position", { entity_id: card._cover, position: Number(range.value) });
    });
    card.addEventListener("click", (ev) => {
      const btn = ev.target.closest("[data-act],[data-auto],[data-am]");
      const menu = card.querySelector(".menu");
      if (!btn) { menu.classList.remove("open"); return; }
      const act = btn.dataset.act;
      const cover = card._cover;
      if (btn.dataset.am) {
        const sw = this._entityOnDevice(card._status, "automation");
        if (sw) this._hass.callService("switch", btn.dataset.am === "on" ? "turn_on" : "turn_off", { entity_id: sw });
        return;
      }
      if (btn.dataset.auto) {
        const id = this._entityOnDevice(card._status, btn.dataset.auto);
        if (id) this._hass.callService("switch", "toggle", { entity_id: id });
        return;
      }
      if (act === "menu") { menu.classList.toggle("open"); ev.stopPropagation(); return; }
      menu.classList.remove("open");
      if (act === "toggle") {
        // Garage doors / roof windows: one big button – open, close, or stop while moving.
        if (card._toggle === "stop") this._hass.callService("cover", "stop_cover", { entity_id: cover });
        else if (card._toggle === "close") { if (this._okToClose(cover)) this._hass.callService("cover", "close_cover", { entity_id: cover }); }
        else this._hass.callService("cover", "open_cover", { entity_id: cover });
      }
      if (act === "open") this._hass.callService("cover", "open_cover", { entity_id: cover });
      if (act === "close" && this._okToClose(cover)) this._hass.callService("cover", "close_cover", { entity_id: cover });
      if (act === "stop") this._hass.callService("cover", "stop_cover", { entity_id: cover });
      if (act === "resume") this._hass.callService(DOMAIN, "resume", { entity_id: cover });
      if (act?.startsWith("pause")) {
        const minutes = Number(act.slice(5));
        this._hass.callService(DOMAIN, "pause", minutes ? { entity_id: cover, minutes } : { entity_id: cover });
      }
      if (act === "sun") this._hass.callService("cover", "set_cover_position", { entity_id: cover, position: card._sunLevel });
      if (act === "vent") this._hass.callService(DOMAIN, "vent", { entity_id: cover });
      if (act === "privacy" || act === "my") this._positionAction(card._status, act === "privacy" ? "privacy" : "my_position");
      if (act === "diagnose") { this._setView("analysis", card._subentry); }
      if (act === "edit") { this._setView({ awning: "awnings", garage: "garages", roof_window: "roofs" }[card._dtype] || "shutters"); this._openEditor("edit", [card._subentry]); }
    });
    return card;
  }

  /** Privacy / My position: our service; in front of an open door only after confirmation. */
  _positionAction(statusId, service) {
    const a = this._hass.states[statusId]?.attributes || {};
    const level = Number(service === "privacy" ? a.privacy_level : a.my_level);
    const down = typeof a.position === "number" && level < a.position - 2;
    let override = false;
    if (down && a.closing_locked) {
      if (!confirm(this.t("confirm_close_locked").replace("{names}", a.name))) return;
      override = true;
    }
    this._hass.callService(DOMAIN, service, { entity_id: a.cover_entity, override_lockout: override });
  }

  _updateCard(card, s) {
    const a = s.attributes;
    const state = this._hass.states[s.entity_id]?.state || "none";
    const style = STATE_STYLE[state] || STATE_STYLE.none;
    card._cover = a.cover_entity;
    card._status = s.entity_id;
    card._subentry = a.subentry_id;
    card._sunLevel = a.sun_level;
    card.style.setProperty("--state-color", style.color);
    card.querySelector(".nm").textContent = a.name;
    const statusIcon = card.querySelector(".status ha-icon");
    statusIcon.setAttribute("icon", style.icon);
    const dtype = a.device_type || "shutter";
    card._dtype = dtype;
    for (const edit of card.querySelectorAll('[data-act="edit"]')) {
      edit.hidden = !this._config?.is_admin;
      edit.setAttribute("aria-label", this.t("edit")+" · "+a.name);
    }
    card.querySelector('[data-act="diagnose"]').style.display = dtype==="shutter" && this._config?.is_admin ? "" : "none";
    // Garage doors: no schedule, no sun – only the Automatic/Manual switch.
    const isGarage = dtype === "garage";
    // Awnings: no schedule either – only their sun automation.
    const isAwning = dtype === "awning";
    // Roof windows: rain/wind closing and venting only – no schedule, no sun.
    const isRoof = dtype === "roof_window";
    const area = roomName(this,a.cover_entity);
    card.querySelector(".typ").textContent = [this.t(`type_${dtype}`), area].filter(Boolean).join(" · ");
    card.querySelectorAll("[data-auto]").forEach((b) => { b.hidden = isGarage || isRoof || (isAwning && b.dataset.auto !== "auto_sun"); });
    card.querySelector(".times").hidden = isGarage || isAwning || isRoof;
    card.querySelector(".compass").hidden = isGarage || isRoof;
    card.querySelector(".menu-list [data-act=\"sun\"]")?.toggleAttribute("hidden", isGarage || isRoof);
    card.querySelectorAll(".menu-list [data-act=\"privacy\"],.menu-list [data-act=\"my\"]").forEach((b) => b.toggleAttribute("hidden", isGarage || isRoof));

    const coverState = this._hass.states[a.cover_entity]?.state;
    const motion = motionOf(coverState);
    let label = this._stateLabel(state, dtype);
    if (a.manual_until) label += ` · ${this.t("until")} ${new Date(a.manual_until).toLocaleTimeString(this.locale, { hour: "2-digit", minute: "2-digit" })}`;
    if (motion) { label = this.t("in_motion"); statusIcon.setAttribute("icon", "mdi:play"); }
    card.querySelector(".status span").textContent = label;
    card.querySelector(".reason").textContent = manualText(this,a.manual_info) || daySummary(this,a.day_control) || solarSummary(this,a.solar) || REASONS[this.lang][a.reason] || "";
    card.querySelector(".to").innerHTML = this._fmtTime(a.next_open);
    card.querySelector(".tc").innerHTML = this._fmtTime(a.next_close);

    const pos = typeof a.position === "number" ? a.position : null;
    card.querySelector(".pv").textContent = pos === null ? "–" : String(pos);
    const win = card.querySelector(".win");
    const hub = this._hub();
    const elev = Number(hub?.attributes.sun_elevation ?? 0);
    applySky(win, elev, Number(hub?.attributes.sun_azimuth ?? 0), hub?.attributes.weather);
    win.classList.toggle("moving-opening", motion === "opening");
    win.classList.toggle("moving-closing", motion === "closing");
    if (motion) win.querySelector(".mv ha-icon").setAttribute("icon", motion === "opening" ? "mdi:arrow-up" : "mdi:arrow-down");
    win.classList.toggle("sunny", state === "sun_protect" || state === "heat_protect" || !!a.sun_checks?.azimuth);
    win.classList.toggle("t-awning", isAwning);
    win.classList.toggle("t-garage", isGarage);
    win.classList.toggle("t-roof", isRoof);
    // Awning: the fabric grows with the position (extended = open). Shutter/garage: the curtain comes down.
    const cover = isAwning ? pos : (pos === null ? null : 100 - pos);
    card.querySelector(".slats").style.height = cover === null ? "0" : `calc(${cover}% - ${cover * 0.08}px)`;
    if (!motion) {
      if (isRoof && (state === "up" || state === "down")) statusIcon.setAttribute("icon", state === "up" ? "mdi:window-open-variant" : "mdi:window-closed-variant");
      if (isGarage && (state === "up" || state === "down")) statusIcon.setAttribute("icon", state === "up" ? "mdi:garage-open-variant" : "mdi:garage-variant");
      if (isAwning && ["up", "down", "sun_protect"].includes(state)) statusIcon.setAttribute("icon", state === "sun_protect" ? "mdi:awning" : "mdi:awning-outline");
    }
    card.querySelector(".badge").textContent = pos === null ? "?" : `${pos}%`;
    const range = card.querySelector("input[type=range]");
    if (!this._dragging && pos !== null) { range.value = pos; range.style.setProperty("--p", `${pos}%`); }
    range.disabled = pos === null;

    // Garage doors and roof windows: one big open/close button like a wall switch (stop while moving).
    const big = isGarage || isRoof;
    card.querySelectorAll(".controls [data-act=\"open\"],.controls [data-act=\"stop\"],.controls [data-act=\"close\"]").forEach((b) => { b.hidden = big; });
    range.hidden = isGarage;
    const wide = card.querySelector(".controls [data-act=\"toggle\"]");
    wide.hidden = !big;
    if (big) {
      const isOpen = coverState === "open" || (pos !== null && pos > Number(a.close_level ?? 0) + 3);
      card._toggle = motion ? "stop" : isOpen ? "close" : "open";
      wide.querySelector("ha-icon").setAttribute("icon", motion ? "mdi:stop" : isOpen ? "mdi:arrow-down" : isGarage ? "mdi:car" : "mdi:arrow-up");
      wide.querySelector("span").textContent = this.t(motion ? "stop" : isOpen ? "close" : "open");
    }

    const azimuth = a.solar ? a.solar.azimuth : Number(hub?.attributes.sun_azimuth ?? 0);
    const altitude = a.solar ? a.solar.elevation : elev;
    const showCompass = a.solar ? Number.isFinite(azimuth)&&Number.isFinite(altitude) : a.sun_mode!=="off";
    const compassKey = `${showCompass}|${Math.round(azimuth)}|${Math.round(altitude)}|${a.window_azimuth}|${a.azimuth_range}`;
    if (card._compassKey !== compassKey) {
      card._compassKey = compassKey;
      card.querySelector(".compass").innerHTML = showCompass ? this._compass(azimuth, altitude, a.window_azimuth, a.azimuth_range, 34) : "";
    }
    card.querySelectorAll("[data-auto]").forEach((b) => b.classList.toggle("on", !!a[b.dataset.auto]));
    card.querySelectorAll("[data-am]").forEach((b) => b.classList.toggle("on", (b.dataset.am === "on") === !a.manual));
    const wc = card.querySelector(".win-chip");
    if (a.window === "unknown") {
      wc.hidden = false;
      wc.textContent = this.lang === "de" ? "Kontakt unbekannt" : "Contact unknown";
    } else if (a.window && a.window !== "closed") {
      wc.hidden = false;
      wc.innerHTML = `<ha-icon icon="mdi:window-open-variant"></ha-icon>${esc(this.t(a.window === "tilted" ? "window_tilted" : "window_open"))}`;
    } else wc.hidden = true;
  }

  _compass(sunAz, sunEl, winAz, range, size) {
    const r = size / 2;
    const c = r;
    const pt = (deg, rad) => {
      const a = ((deg - 90) * Math.PI) / 180;
      return [c + rad * Math.cos(a), c + rad * Math.sin(a)];
    };
    let wedge = "";
    if (winAz !== null && winAz !== undefined) {
      const [x1, y1] = pt(winAz - range, r - 2);
      const [x2, y2] = pt(winAz + range, r - 2);
      const large = range * 2 > 180 ? 1 : 0;
      wedge = `<path d="M${c},${c} L${x1},${y1} A${r - 2},${r - 2} 0 ${large} 1 ${x2},${y2} Z" fill="var(--sp-accent)" opacity=".3"/>`;
      const [wx, wy] = pt(winAz, r * 0.62);
      wedge += `<line x1="${c}" y1="${c}" x2="${wx}" y2="${wy}" stroke="var(--sp-accent)" stroke-width="2" stroke-linecap="round"/>`;
    }
    const up = sunEl > 0;
    const [sx, sy] = pt(sunAz, r - Math.max(5, size * 0.12));
    const n = pt(0, r - size * 0.2);
    return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true">
      <circle cx="${c}" cy="${c}" r="${r - 1}" fill="none" stroke="var(--sp-line)" stroke-width="1.5"/>
      ${wedge}
      ${size > 50 ? `<text x="${n[0]}" y="${n[1] + 4}" text-anchor="middle" font-size="10" fill="var(--sp-muted)">N</text>` : ""}
      <circle cx="${sx}" cy="${sy}" r="${Math.max(3.5, size * 0.08)}" fill="${up ? "#ffb300" : "#90a4ae"}" ${up ? 'stroke="#fff3c4" stroke-width="2"' : ""}/>
    </svg>`;
  }

  /* --------------------------------------------------- shutter editor */
  _renderShutterList() {
    const main = this.shadowRoot.getElementById("main");
    if (this._editing) return;
    if (this._configError) {
      main.innerHTML = `<div class="card empty"><ha-icon icon="mdi:alert"></ha-icon><p>${esc(this.t("not_setup"))}</p></div>`;
      return;
    }
    if (!this._config) { main.innerHTML = ""; return; }
    const cfg = this._config;
    const sel = (key, val) => this._optionLabel(key, val);
    const q = this._search.toLowerCase();
    const etype = this._editType || "shutter";
    const rows = cfg.shutters
      .filter((s) => (s.data.device_type || "shutter") === etype)
      .filter((s) => !q || s.title.toLowerCase().includes(q) || String(s.data.cover_entity).includes(q) || roomName(this,s.data.cover_entity).toLowerCase().includes(q));
    const admin = cfg.is_admin;
    main.innerHTML = `
      ${admin ? "" : `<div class="notice">${esc(this.t("readonly"))}</div>`}
      <div class="editor-head"><h2>${esc(this.t({ shutter: "shutters", awning: "edit_awnings", garage: "edit_garages", roof_window: "edit_roofs" }[this._editType || "shutter"]))}</h2>
        <div class="input searchbox"><ha-icon icon="mdi:magnify"></ha-icon><input id="search" placeholder="${esc(this.t("search"))}" value="${esc(this._search)}"></div>
        ${admin && this._selected.size > 1 ? `<button class="btn" id="bulk"><ha-icon icon="mdi:checkbox-multiple-marked-outline"></ha-icon>${esc(this.t("bulk_edit"))} (${this._selected.size})</button>` : ""}
        ${admin && etype === "shutter" ? `<button class="btn" id="guide"><ha-icon icon="mdi:auto-fix"></ha-icon>${this.lang === "de" ? "Assistent" : "Setup guide"}</button>` : ""}
        ${admin ? `<button class="btn primary" id="add"><ha-icon icon="mdi:plus"></ha-icon>${esc(this.t({ shutter: "add", awning: "add_awning", garage: "add_garage", roof_window: "add_roof" }[this._editType || "shutter"]))}</button>` : ""}</div>
      ${cfg.shutters.length ? `<div class="card table-wrap"><table class="table"><thead><tr>
        <th style="width:40px"><input type="checkbox" id="selall" ${this._selected.size && this._selected.size === cfg.shutters.length ? "checked" : ""}></th>
        <th>${esc(this.t("col_name"))}</th><th>${esc(this.t("col_open"))}</th><th>${esc(this.t("col_close"))}</th>
        <th class="hide-sm">${esc(this.t("col_sun"))}</th><th class="hide-sm">${esc(this.t("col_window"))}</th><th style="width:96px"></th></tr></thead><tbody>
        ${rows.map((s) => `<tr data-id="${esc(s.subentry_id)}">
          <td><input type="checkbox" data-sel="${esc(s.subentry_id)}" ${this._selected.has(s.subentry_id) ? "checked" : ""}></td>
          <td><b>${esc(s.title)}</b>${(() => { const h = shutterHints(s.data, cfg.options, this._hass.states).filter((k) => !this._confirmedHints(s.subentry_id).includes(k)); return h.length ? `<ha-icon class="hint-ico" icon="mdi:alert-outline" title="${esc(h.map((k) => this.t(k)).join("\n"))}"></ha-icon>` : ""; })()}<span class="sub">${esc(roomName(this,s.data.cover_entity))} · ${esc(s.data.cover_entity)}</span></td>
          <td>${esc(sel("up_mode", s.data.up_mode))}<span class="sub">${s.data.open_level}%</span></td>
          <td>${esc(sel("down_mode", s.data.down_mode))}<span class="sub">${s.data.close_level}%</span></td>
          <td class="hide-sm">${esc(solarList(this,s.data)) || (esc(sel("sun_mode",s.data.sun_mode))+(s.data.sun_mode !== "off" ? `<span class="sub">${s.data.azimuth}° ± ${s.data.azimuth_range}° · ${s.data.sun_level}%</span>` : ""))}</td>
          <td class="hide-sm">${s.data.window_entity ? esc(this._friendly(s.data.window_entity)) : esc(this.t("no"))}</td>
          <td>${admin ? `<button class="btn icon" data-dup="${esc(s.subentry_id)}" title="${esc(this.t("duplicate"))}"><ha-icon icon="mdi:content-copy"></ha-icon></button>
            <button class="btn icon danger" data-del="${esc(s.subentry_id)}" title="${esc(this.t("delete"))}"><ha-icon icon="mdi:delete-outline"></ha-icon></button>` : ""}</td></tr>`).join("")}
        </tbody></table></div>`
        : `<div class="card empty"><ha-icon icon="mdi:window-shutter"></ha-icon><h2>${esc(this.t("empty_title"))}</h2><p>${esc(this.t("empty_text"))}</p></div>`}`;

    if (this._view === "shutters") {
      main.insertAdjacentHTML("beforeend", '<section id="extra"></section>');
      this._renderExtra();
    }
    const search = main.querySelector("#search");
    search?.addEventListener("input", () => {
      this._search = search.value;
      const pos = search.selectionStart;
      this._renderShutterList();
      const s2 = this.shadowRoot.getElementById("search");
      s2.focus(); s2.setSelectionRange(pos, pos);
    });
    main.querySelector("#guide")?.addEventListener("click", () => this._startSetup());
    main.querySelector("#add")?.addEventListener("click", () => this._openEditor("new"));
    main.querySelector("#bulk")?.addEventListener("click", () => this._openEditor("bulk", [...this._selected]));
    main.querySelector("#selall")?.addEventListener("change", (ev) => {
      this._selected = ev.target.checked ? new Set(cfg.shutters.map((s) => s.subentry_id)) : new Set();
      this._renderShutterList();
    });
    main.querySelectorAll("tbody tr").forEach((tr) => tr.addEventListener("click", (ev) => {
      const t = ev.target;
      if (t.dataset.sel !== undefined) {
        t.checked ? this._selected.add(t.dataset.sel) : this._selected.delete(t.dataset.sel);
        this._renderShutterList();
        return;
      }
      const dup = t.closest("[data-dup]"); const del = t.closest("[data-del]");
      if (dup) return this._openEditor("duplicate", [dup.dataset.dup]);
      if (del) return this._delete(del.dataset.del);
      if (admin) this._openEditor("edit", [tr.dataset.id]);
    }));
  }

  _friendly(entityId) {
    if (isPhone(entityId)) return `${entityId.slice(18).replace(/_/g, " ")} (${this.lang === "de" ? "Handy oder Tablet, mit Knopf" : "phone or tablet, with button"})`;
    return this._hass.states[entityId]?.attributes?.friendly_name || entityId;
  }

  /** Entities to choose from. Phones are services: only those can show a button in the message. */
  _choices(domains) {
    const ids = Object.keys(this._hass.states).filter((e) => !domains.length || domains.includes(e.split(".")[0]));
    return domains.includes("notify") ? [...Object.keys(this._hass.services?.notify || {}).map((k) => `notify.${k}`).filter(isPhone), ...ids] : ids;
  }

  _optionLabel(key, value) {
    const tk = this._translationKey(key);
    return this._config?.labels?.selector?.[tk]?.options?.[value] || value;
  }
  _translationKey(key) {
    return /^(living|sleep|children)_/.test(key) ? key.split("_").slice(1).join("_") : key;
  }

  async _openEditor(mode, ids = [], preset = null, fromAnalysis = false) {
    if (!this._config) await this._loadConfig();
    const cfg = this._config;
    const find = (id) => cfg.shutters.find((s) => s.subentry_id === id);
    let data;
    if (mode === "new") data = { ...cfg.shutter_defaults, device_type: this._editType || "shutter", ...(this._editType === "garage" ? { up_mode: "off", down_mode: "off" } : this._editType === "awning" ? { up_mode: "off", down_mode: "off", open_level: 100, close_level: 0, sun_level: 100, sun_mode: "azimuth" } : this._editType === "roof_window" ? { up_mode: "off", down_mode: "off", open_level: 100, close_level: 0, area: "none" } : {}) };
    else if (mode === "duplicate") data = { ...find(ids[0]).data, name: "", cover_entity: null };
    else data = { ...find(ids[0]).data };
    if (mode === "new" && preset) Object.assign(data, preset);
    this._editing = { mode, ids, data, fromAnalysis, original: { ...data }, changed: new Set(preset ? Object.keys(preset) : []) };
    this._renderEditor();
  }

  _solarRows(x) { return solarRows(this,x); }
  _solarSummary(x) { return solarSummary(this,x); }
  _dayRows(x) { return dayRows(this,x); }

  _delayRows(x,d) {
    const t=(de,en)=>this.lang==="de"?de:en;
    const labels={idle:t("Bereit","Ready"),entity:t("Entität aktiv","Entity active"),presence:t("Anwesenheit","Presence"),
      both:t("Beide aktiv","Both active"),grace:t("Nachlauf","Countdown"),closed:t("Schließauftrag verarbeitet","Close processed"),
      cancelled:t("Beendet","Ended"),reopened:t("Heimkehr","Arrival"),blocked:t("Gesperrt","Blocked"),clear:t("Inaktiv","Inactive"),
      unknown:t("Unbekannt","Unknown")};
    const time=v=>v?String(v).slice(11,16):"—";
    const rows=[[t("Schließverzögerung","Close Delay"),labels[x.status]||"—"],
      [t("Regulär schließen","Regular close"),x.regular?time(x.regular):d.down_mode==="brightness"?t("Helligkeit","Brightness"):t("Bei Auslösung","On trigger")],
      [t("Spätestens","Latest close"),time(x.latest)+(x.regular&&x.latest?.slice(0,10)>x.regular.slice(0,10)?" (+1)":"")]];
    if(d.delay_mode!=="entity")rows.push([t("Anwesenheit","Presence"),x.presence==null?labels.unknown:x.presence?t("Anwesend","Home"):t("Abwesend","Away")]);
    if(d.delay_mode!=="presence")rows.push([t("Entität","Entity"),x.entity==null?labels.unknown:x.entity?t("Aktiv","Active"):labels.clear]);
    if(x.release&&x.status==="grace")rows.push([t("Schließen um","Close at"),time(x.release)]);
    return rows;
  }

  _updateDelay() {
    const box=this.shadowRoot.querySelector('[data-section="close_delay"] > .delay-live');
    if(!box)return;
    const ed=this._editing;
    const x=Object.values(this._hass.states).find(s=>s.attributes?.shutter_captain==="shutter"&&
      s.attributes.subentry_id===ed.ids[0])?.attributes.close_delay;
    const rows=x?this._delayRows(x,ed.original):[];
    const html=rows.map(([key,value])=>`<div><small>${esc(key)}</small><strong>${esc(value)}</strong></div>`).join("");
    if(box.innerHTML!==html)box.innerHTML=html;
  }

  _renderEditor() {
    const main = this.shadowRoot.getElementById("main");
    const ed = this._editing;
    const cfg = this._config;
    const titleMap = { new: this.t("add"), duplicate: this.t("duplicate"), bulk: `${this.t("bulk_edit")} (${ed.ids.length})` };
    const title = titleMap[ed.mode] || cfg.shutters.find((s) => s.subentry_id === ed.ids[0])?.title;
    const icons = { solar:"mdi:compass-outline", daily:"mdi:weather-sunset-up", main: "mdi:window-shutter", window: "mdi:window-open-variant", sun: "mdi:weather-sunny", conditions: "mdi:function-variant", close_delay: "mdi:timer-sand", stages: "mdi:stairs", extra: "mdi:tune-variant", positions: "mdi:shield-star-outline" };
    const labels = cfg.labels?.config_subentries?.shutter?.step || {};
    const hidden = ed.mode === "bulk" ? new Set(["name", "cover_entity"]) : new Set();
    main.innerHTML = `
      <div class="editor-head"><button class="btn icon" id="back"><ha-icon icon="mdi:arrow-left"></ha-icon></button><h2>${esc(title)}</h2>
        ${ed.mode === "edit" ? `<button class="btn danger" id="del"><ha-icon icon="mdi:delete-outline"></ha-icon>${esc(this.t("delete"))}</button>` : ""}</div>
      ${ed.mode === "bulk" ? `<div class="notice">${esc(this.t("bulk_hint").replace("{n}", ed.ids.length))}</div>` : ""}
      ${ed.mode==="edit"&&cfg.is_admin?`<button id="native-area" class="btn" type="button"><ha-icon icon="mdi:home-outline"></ha-icon> ${this.lang==="de"?"Raum":"Room"} · <span>${esc(roomName(this,ed.original.cover_entity))}</span></button>`:""}
      <div id="hints"></div>
      <div class="sections">${Object.entries(cfg.shutter_schema).map(([section, fields], i) => `
        <details class="card section" data-section="${section}" ${i < 2 || ed.mode !== "edit" ? "open" : ""}>
          <summary><span class="ico"><ha-icon icon="${icons[section]}"></ha-icon></span>${esc(labels[section]?.title || section)}<ha-icon class="chev" icon="mdi:chevron-down"></ha-icon></summary>
          ${section==="close_delay"&&ed.mode==="edit"?'<div class="delay-live" aria-live="polite"></div>':""}
          <div class="fields">${fields.filter((f) => !hidden.has(f.key)).map((f) => this._fieldHtml(f, ed.data[f.key], labels[section])).join("")}</div>
        </details>`).join("")}</div>`;
    this._updateDelay();
    const roomButton=main.querySelector("#native-area");
    if(roomButton)roomButton.onclick=()=>editRoom(this,ed.original.cover_entity,()=>{
      roomButton.querySelector("span").textContent=roomName(this,ed.original.cover_entity);
    });
    main.querySelector("#back").addEventListener("click", () => this._closeEditor());
    main.querySelector("#del")?.addEventListener("click", () => this._delete(ed.ids[0]));
    this._wireFields(main, ed.data, ed.changed, cfg.shutter_schema);
    this._applyShowIf(main, ed.data, cfg.shutter_schema);
    this._showSavebar(ed.mode !== "edit" || ed.changed.size > 0);
  }

  _closeEditor() {
    if (this._editing?.fromAnalysis) return this._setView("analysis", this._editing.ids[0]);
    this._editing = null;
    this._showSavebar(false);
    this._renderShutterList();
  }

  async _delete(id) {
    const s = this._config.shutters.find((x) => x.subentry_id === id);
    if (!s || !confirm(this.t("confirm_delete").replace("{name}", s.title))) return;
    try {
      await this._hass.callWS({ type: `${DOMAIN}/delete_shutter`, entry_id: this._config.entry_id, subentry_id: id });
      this._selected.delete(id);
      this._editing = null;
      this._showSavebar(false);
      await this._loadConfig();
      this._renderShutterList();
    } catch (err) { this._toast(err.message || String(err), true); }
  }

  /* ------------------------------------------------------- settings */
  _sg() { return SETTINGS_GROUPS[this._settingsGroup] ? this._settingsGroup : "shutters"; }

  _renderSettings() {
    const main = this.shadowRoot.getElementById("main");
    if (this._configError) {
      main.innerHTML = `<div class="card empty"><ha-icon icon="mdi:alert"></ha-icon><p>${esc(this.t("not_setup"))}</p></div>`;
      return;
    }
    if (!this._config) { main.innerHTML = ""; return; }
    const cfg = this._config;
    if (!this._draftGlobal) this._draftGlobal = { data: { ...cfg.options }, changed: new Set() };
    const draft = this._draftGlobal;
    // Split the panel tabs without changing the HA options flow or stored keys.
    const schema = { ...cfg.global_schema };
    const appearanceFields = schema.appearance || [];
    const isWeather = f => f.key === "weather_entity" || f.key === "forecast_entity";
    schema.weather = appearanceFields.filter(isWeather);
    schema.appearance = appearanceFields.filter(f => !isWeather(f));
    const labels = { ...cfg.labels?.options?.step };
    labels.weather = {
      title: this.lang === "de" ? "Wetterquellen" : "Weather sources",
      data: labels.appearance?.data,
      data_description: {
        weather_entity: this.lang === "de"
          ? "Liefert aktuelles Wetter, Temperatur, Wind und Luftfeuchtigkeit für die Übersicht."
          : "Provides current conditions, temperature, wind and humidity for the overview.",
        forecast_entity: this.lang === "de"
          ? "Liefert die Tagesvorhersage und die erwartete Regenmenge. Leer lassen, um die Wetter-Entität zu verwenden."
          : "Provides the daily forecast and expected rainfall. Leave blank to use the current weather entity.",
      },
    };
    const icons = {
      weather: "mdi:weather-partly-cloudy",
      solar_defaults:"mdi:compass-outline", day_control:"mdi:weather-sunset-up", area_living: "mdi:sofa-outline", area_sleep: "mdi:bed-outline", area_children: "mdi:teddy-bear", astro: "mdi:weather-sunset",
      days: "mdi:calendar-star", seasons: "mdi:pine-tree", brightness: "mdi:brightness-6", special: "mdi:clock-star-four-points-outline", open_notice: "mdi:bell-ring-outline",
      warnings: "mdi:weather-lightning", alarms: "mdi:alarm-light-outline", behaviour: "mdi:hand-back-right-outline", appearance: "mdi:palette-outline", awnings: "mdi:awning-outline", garages: "mdi:garage-variant", roof_windows: "mdi:window-open-variant",
    };
    main.innerHTML = `
      ${cfg.is_admin ? "" : `<div class="notice">${esc(this.t("readonly"))}</div>`}
      <div id="hints"></div>
      <div class="editor-head"><h2>${esc(this.t("settings"))}</h2>
        <div class="segment">${Object.keys(SETTINGS_GROUPS).map((g) => `<button data-sg="${g}" class="${this._sg() === g ? "active" : ""}">${esc(this.t("sg_" + g))}</button>`).join("")}</div></div>
      <div class="sections">${SETTINGS_GROUPS[this._sg()].filter(section => schema[section]?.length).map((section, i) => [section, schema[section], i]).map(([section, fields, i]) => `
        <details class="card section" ${i < 1 ? "open" : ""}>
          <summary><span class="ico"><ha-icon icon="${icons[section] || "mdi:cog"}"></ha-icon></span>${esc(labels[section]?.title || section)}<ha-icon class="chev" icon="mdi:chevron-down"></ha-icon></summary>
          ${labels[section]?.description ? `<div class="fields"><div class="field wide"><div class="help">${esc(labels[section].description)}</div></div></div>` : ""}
          ${section === "warnings" ? `<div class="fields"><div class="field wide" data-warning-box></div></div>` : ""}
          <div class="fields">${fields.map((f) => this._fieldHtml(f, draft.data[f.key], labels[section])).join("")}</div>
        </details>`).join("")}</div>`;
    main.querySelectorAll("[data-sg]").forEach((b) => b.addEventListener("click", () => { this._settingsGroup = b.dataset.sg; this._renderSettings(); }));
    this._wireFields(main, draft.data, draft.changed, cfg.global_schema);
    this._applyShowIf(main, draft.data, cfg.global_schema);
    if (!cfg.is_admin) main.querySelectorAll("input,select").forEach((i) => { i.disabled = true; });
  }

  /* --------------------------------------------------------- fields */
  _fieldHtml(f, value, labels = {}) {
    const label = f.key==="area" ? (this.lang==="de"?"Steuergruppe für Gruppenbefehle":"Group for shared commands") : labels?.data?.[f.key] || f.key.replace(/_/g, " ");
    const help = labels?.data_description?.[f.key];
    const id = `f_${f.key}`;
    let control = "";
    const v = value ?? "";
    if (f.kind === "solar") {
      return `<div class="field wide day-field" data-field="${f.key}"><div data-solar="${f.key}"></div></div>`;
    }
    if (f.kind === "day") {
      return `<div class="field wide day-field" data-field="${f.key}"><div data-day-key="${f.key}"></div></div>`;
    }
    if (f.kind === "presence") {
      return `<div class="field" data-field="delay_mapping"><strong>${esc(label)}</strong>
        <div class="help">${esc(help || "")}</div><div data-presence></div></div>`;
    }
    if (f.kind === "bool") {
      return `<div class="field" data-field="${f.key}"><div class="boolrow"><label for="${id}">${esc(label)}</label>
        <label class="switch"><input type="checkbox" id="${id}" data-key="${f.key}" ${value ? "checked" : ""}><span></span></label></div>
        ${help ? `<div class="help">${esc(help)}</div>` : ""}</div>`;
    }
    if ((f.kind === "int" || f.kind === "float") && f.unit === "%" && f.min === 0 && f.max === 100) {
      control = `<div class="pct"><input type="range" min="0" max="100" step="1" value="${esc(v)}" data-key="${f.key}" data-mirror="1">
        <div class="input"><input type="number" id="${id}" min="0" max="100" step="1" value="${esc(v)}" data-key="${f.key}"><span class="unit">%</span></div></div>`;
    } else if (f.kind === "int" || f.kind === "float") {
      control = `<div class="input"><input type="number" id="${id}" data-key="${f.key}" value="${esc(v)}"
        ${f.min !== null ? `min="${f.min}"` : ""} ${f.max !== null ? `max="${f.max}"` : ""} step="${f.step || 1}">
        ${f.unit ? `<span class="unit">${esc(f.unit)}</span>` : ""}</div>`;
    } else if (f.kind === "time") {
      control = `<div class="input"><input type="time" id="${id}" data-key="${f.key}" value="${esc(String(v).slice(0, 5))}"></div>`;
    } else if (f.kind === "select") {
      const tk = this._translationKey(f.key);
      const opts = this._config.labels?.selector?.[tk]?.options || {};
      control = `<div class="input"><select id="${id}" data-key="${f.key}">${f.options.map((o) =>
        `<option value="${esc(o)}" ${String(v) === o ? "selected" : ""}>${esc(opts[o] || o)}</option>`).join("")}</select></div>`;
    } else if (f.kind === "multiselect") {
      const opts = this._config.labels?.selector?.[f.key]?.options || {};
      const chosen = Array.isArray(value) ? value : [];
      control = `<div class="ms">${f.options.map((o) => `<button type="button" class="chip ${chosen.includes(o) ? "on" : ""}" data-ms-key="${f.key}" data-ms-val="${esc(o)}">${esc(opts[o] || o)}</button>`).join("")}</div>`;
    } else if (f.kind === "entities") {
      const chosen = Array.isArray(value) ? value : [];
      control = `<div class="ents" data-ents-key="${f.key}"><div class="chips">${chosen.map((e) => `<span class="chip">${esc(this._friendly(e))}<button type="button" data-ents-del="${esc(e)}" title="${esc(e)}"><ha-icon icon="mdi:close"></ha-icon></button></span>`).join("")}</div>
        <div class="combo"><div class="input"><ha-icon icon="mdi:plus"></ha-icon><input id="${id}" data-ents-add="${f.key}" data-combo="${esc(f.domains.join(","))}"
          placeholder="${esc(this.t("pick_entity"))}" autocomplete="off" role="combobox" aria-expanded="false"><ha-icon class="combo-chev" icon="mdi:menu-down"></ha-icon></div>
          <div class="combo-list" role="listbox"></div></div></div>`;
    } else if (f.kind === "entity") {
      control = `<div class="combo"><div class="input"><ha-icon icon="mdi:shape-outline"></ha-icon><input id="${id}" data-key="${f.key}" value="${esc(v)}" data-combo="${esc(f.domains.join(","))}"
        placeholder="${esc(this.t("pick_entity"))}" autocomplete="off" role="combobox" aria-expanded="false"><ha-icon class="combo-chev" icon="mdi:menu-down"></ha-icon></div>
        <div class="combo-list" role="listbox"></div></div>
        <div class="entity-name" data-name-for="${f.key}">${v ? esc(this._friendly(v)) : ""}</div>`;
    } else {
      control = `<div class="input"><input id="${id}" data-key="${f.key}" value="${esc(v)}" ${f.kind === "daymonth" ? 'placeholder="TT.MM."' : ""}></div>`;
    }
    if(f.key==="azimuth"){
      const de=this.lang==="de";
      const names=de?["Nord","Nordost","Ost","Südost","Süd","Südwest","West","Nordwest"]:
        ["North","Northeast","East","Southeast","South","Southwest","West","Northwest"];
      control=`<div class="input"><select data-facing aria-label="${de?"Blickrichtung nach draußen":"Window facing outwards"}">
        <option value="">${de?"Grad selbst eingeben":"Custom angle"}</option>
        ${names.map((n,i)=>`<option value="${i*45}" ${String(v)===String(i*45)?"selected":""}>${n} · ${i*45}°</option>`).join("")}
        </select></div>`+control;
    }
    return `<div class="field" data-field="${f.key}"><label for="${id}">${esc(label)}</label>${control}${help ? `<div class="help">${esc(help)}</div>` : ""}</div>`;
  }

  _renderPresence(box, snapshot, data, changed) {
    const t = (de,en) => this.lang === "de" ? de : en;
    const labels = {home:t("Anwesend","Home"), away:t("Abwesend","Away"), ignore:t("Ignorieren","Ignore")};
    const unknown = t("Unbekannt","Unknown");
    const focus = [...box.querySelectorAll("button")].indexOf(this.shadowRoot.activeElement);
    box.replaceChildren();
    for (const [eid, state, raw] of snapshot) {
      const options = Array.isArray(raw) ? raw.filter(v => v && !["unknown","unavailable"].includes(v)) : [];
      const rows = data.delay_mapping?.[eid] || {};
      const current = options.includes(state) && Object.hasOwn(rows,state) ? rows[state] : null;
      const detected = ["home","away"].includes(current) ? labels[current] : unknown;
      const section = document.createElement("section");
      section.className = "presence-map";
      section.innerHTML = `<strong>${esc(eid)}</strong>
        <div aria-live="polite">${t("Aktueller Zustand","Current state")} · ${esc(state || unknown)}
        <br>${t("Erkannte Anwesenheit","Detected presence")} · <b>${detected}</b></div>`;
      if (!options.length) section.insertAdjacentHTML("beforeend",
        `<small>${t("Keine Optionen verfügbar. Gespeicherte Werte bleiben erhalten.","No options available. Saved values are retained.")}</small>`);
      for (const value of new Set([...options, ...Object.keys(rows)])) {
        const active = options.includes(value);
        const assigned = Object.hasOwn(rows,value) ? rows[value] : null;
        const warning = !active ? (options.length ? t("Entfernt","Removed") : t("Nicht verfügbar","Unavailable"))
          : !assigned ? t("Nicht zugeordnet","Unassigned")
          : !Object.hasOwn(labels,assigned) ? t("Ungültig","Invalid") : "";
        const row = document.createElement("div");
        row.className = "presence-row";
        row.innerHTML = `<span>${esc(value)} ${warning ? `<small>${warning}</small>` : ""}</span>`;
        const controls = document.createElement("div");
        controls.className = "ms";
        controls.setAttribute("role","group");
        controls.setAttribute("aria-label",value);
        for (const [role,label] of Object.entries(labels)) {
          const button = document.createElement("button");
          button.type = "button";
          button.textContent = label;
          button.disabled = !active;
          button.className = assigned === role ? "chip on" : "chip";
          button.setAttribute("aria-pressed",String(assigned === role));
          button.title = value + " → " + (role === "ignore" ? unknown : label);
          button.onclick = () => {
            data.delay_mapping = {...data.delay_mapping, [eid]:{...rows, [value]:role}};
            changed.add("delay_mapping");
            box.closest("[data-field]").classList.add("changed");
            this._editing.refreshPresence();
            this._showSavebar(true);
          };
          controls.append(button);
        }
        row.append(controls);
        section.append(row);
      }
      box.append(section);
    }
    if (focus >= 0) box.querySelectorAll("button")[focus]?.focus({preventScroll:true});
  }

  _wireFields(root, data, changed, schema) {
    wireDay(this,root,data,changed,esc);
    wireSolar(this,root,data,changed,esc);
    const fields = Object.fromEntries(Object.values(schema).flat().map((f) => [f.key, f]));
    root.querySelectorAll("[data-facing]").forEach(select=>{
      const angle=select.closest("[data-field]").querySelector('[data-key="azimuth"]');
      select.onchange=()=>{
        if(select.value===""){angle.focus();angle.select();return}
        angle.value=select.value;
        angle.dispatchEvent(new Event("input",{bubbles:true}));
      };
      angle.addEventListener("input",()=>{select.value=angle.valueAsNumber%45===0?angle.value:""});
    });
    root.querySelectorAll("[data-ms-key]").forEach((btn) => btn.addEventListener("click", () => {
      const key = btn.dataset.msKey;
      const list = new Set(Array.isArray(data[key]) ? data[key] : []);
      if (list.has(btn.dataset.msVal)) list.delete(btn.dataset.msVal); else list.add(btn.dataset.msVal);
      data[key] = fields[key].options.filter((o) => list.has(o));
      btn.classList.toggle("on", list.has(btn.dataset.msVal));
      changed.add(key);
      root.querySelector(`[data-field="${key}"]`)?.classList.add("changed");
      this._showSavebar(true);
    }));
    const presence = root.querySelector("[data-presence]");
    if (presence && this._editing) {
      let signature;
      this._editing.refreshPresence = () => {
        const ids = (data.delay_people || []).filter(isDropdown);
        const snapshot = ids.map(eid => {
          const entity = this._hass.states[eid];
          return [eid, entity?.state, entity?.attributes?.options];
        });
        const next = JSON.stringify([snapshot, data.delay_mapping]);
        if (signature === next) return;
        signature = next;
        this._renderPresence(presence, snapshot, data, changed);
      };
      this._editing.refreshPresence();
    }
    const setEnts = (key, list) => {
      data[key] = list;
      if (key === "delay_people") this._editing?.refreshPresence?.();
      changed.add(key);
      const field = root.querySelector(`[data-field="${key}"]`);
      if (field) {
        field.classList.add("changed");
        const tmp = document.createElement("div");
        tmp.innerHTML = this._fieldHtml(fields[key], list);
        const fresh = tmp.querySelector(".ents");
        field.querySelector(".ents").replaceWith(fresh);
        wireEnts(fresh);
      }
      this._applyShowIf(root, data, schema);
      this._showSavebar(true);
    };
    this._addEntity = (key, id) => { if (!(data[key] || []).includes(id)) setEnts(key, [...(data[key] || []), id]); };
    const wireEnts = (box) => {
      const key = box.dataset.entsKey;
      this._wireCombo(box.querySelector("[data-combo]"), () => data[key] || []);
      box.querySelectorAll("[data-ents-del]").forEach((b) => b.addEventListener("click", () =>
        setEnts(key, (data[key] || []).filter((e) => e !== b.dataset.entsDel))));
      const input = box.querySelector("[data-ents-add]");
      const add = () => {
        const v = input.value.trim();
        if (!v || !this._choices(fields[key].domains).includes(v)) return;
        const list = Array.isArray(data[key]) ? data[key] : [];
        if (!list.includes(v)) setEnts(key, [...list, v]); else input.value = "";
      };
      input.addEventListener("change", add);
      input.addEventListener("keydown", (ev) => { if (ev.key === "Enter") { ev.preventDefault(); add(); } });
    };
    root.querySelectorAll("[data-ents-key]").forEach(wireEnts);
    root.querySelectorAll("[data-key][data-combo]").forEach((input) => this._wireCombo(input, () => []));
    root.querySelectorAll("[data-key]").forEach((input) => {
      const key = input.dataset.key;
      const f = fields[key];
      const handler = () => {
        let value;
        if (f.kind === "bool") value = input.checked;
        else if (f.kind === "int") value = input.value === "" ? null : parseInt(input.value, 10);
        else if (f.kind === "float") value = input.value === "" ? null : parseFloat(input.value);
        else if (f.kind === "time") value = input.value ? `${input.value}:00` : null;
        else value = input.value === "" ? null : input.value;
        data[key] = value;
        changed.add(key);
        root.querySelectorAll(`[data-key="${key}"]`).forEach((other) => {
          if (other !== input && other.type !== "checkbox") other.value = value ?? "";
        });
        root.querySelector(`[data-field="${key}"]`)?.classList.add("changed");
        const nm = root.querySelector(`[data-name-for="${key}"]`);
        if (nm) nm.textContent = value ? this._friendly(value) : "";
        this._applyShowIf(root, data, schema);
        this._editing?.refreshDay?.();
        if(["area","up_mode","down_mode"].includes(key))this._editing?.redrawSolar?.();
        this._showSavebar(true);
      };
      const isText = input.tagName === "INPUT" && input.type !== "checkbox";
      input.addEventListener(isText ? "input" : "change", handler);
    });
  }

  // Own drop-down for entity fields: <datalist> does not work inside a shadow root in Firefox,
  // Safari and the companion apps, so the list of matching entities is drawn here.
  _wireCombo(input, exclude) {
    if (!input) return;
    const list = input.closest(".combo").querySelector(".combo-list");
    const domains = (input.dataset.combo || "").split(",").filter(Boolean);
    let active = -1;
    let items = [];
    const close = () => { list.classList.remove("open"); input.setAttribute("aria-expanded", "false"); active = -1; };
    const mark = () => list.querySelectorAll(".opt").forEach((o, i) => {
      o.classList.toggle("active", i === active);
      if (i === active) o.scrollIntoView({ block: "nearest" });
    });
    const render = (filter) => {
      const q = filter ? input.value.trim().toLowerCase() : "";
      const skip = new Set(exclude());
      items = this._choices(domains)
        .filter((e) => !skip.has(e))
        .filter((e) => !q || e.toLowerCase().includes(q) || this._friendly(e).toLowerCase().includes(q))
        .sort((a, b) => this._friendly(a).localeCompare(this._friendly(b)))
        .slice(0, 200);
      list.innerHTML = items.length
        ? items.map((e, i) => `<div class="opt" role="option" data-i="${i}"><span>${esc(this._friendly(e))}</span><small>${esc(e)}</small></div>`).join("")
        : `<div class="none">${esc(this.t("no_entities"))}</div>`;
      active = -1;
      list.classList.add("open");
      input.setAttribute("aria-expanded", "true");
    };
    const pick = (i) => {
      input.value = items[i];
      close();
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    };
    // A field that already holds an entity shows the whole list on focus, not just that one.
    input.addEventListener("focus", () => render(false));
    input.addEventListener("click", () => { if (!list.classList.contains("open")) render(false); });
    input.addEventListener("input", (ev) => { if (ev.isTrusted) render(true); });
    input.addEventListener("blur", () => setTimeout(close, 150));
    input.closest(".combo").querySelector(".combo-chev")?.addEventListener("mousedown", (ev) => {
      ev.preventDefault();
      if (list.classList.contains("open")) close(); else { input.focus(); render(false); }
    });
    list.addEventListener("mousedown", (ev) => {
      ev.preventDefault();
      const o = ev.target.closest(".opt");
      if (o) pick(Number(o.dataset.i));
    });
    input.addEventListener("keydown", (ev) => {
      const open = list.classList.contains("open");
      if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
        ev.preventDefault();
        if (!open) render(false);
        if (!items.length) return;
        active = ev.key === "ArrowDown" ? (active + 1) % items.length : (active <= 0 ? items.length - 1 : active - 1);
        mark();
      } else if (ev.key === "Enter" && open && active >= 0) {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        pick(active);
      } else if (ev.key === "Escape" && open) {
        ev.stopPropagation();
        close();
      }
    });
  }

  _applyShowIf(root, data, schema) {
    for (const f of Object.values(schema).flat()) {
      const el = root.querySelector(`[data-field="${f.key}"]`);
      if (!el) continue;
      let show = true;
      if (f.show_if) show = f.show_if.values.includes(data[f.show_if.key]);
      // Hide settings that cannot have any effect in the current configuration.
      const dep = DEPENDS[f.key];
      if (dep) show = show && dep(data);
      // Fields that make no sense for awnings / garage doors.
      const hideFor = TYPE_HIDDEN_FIELDS[data.device_type || "shutter"];
      if (hideFor && hideFor.includes(f.key)) show = false;
      el.hidden = !show;
    }
    const hiddenSections = TYPE_HIDDEN_SECTIONS[data.device_type || "shutter"] || [];
    root.querySelectorAll("[data-section]").forEach((sec) => { sec.hidden = hiddenSections.includes(sec.dataset.section) || (["solar","daily","close_delay"].includes(sec.dataset.section) && (data.device_type||"shutter")!=="shutter"); });
    const legacy=root.querySelector('[data-section="sun"]');
    if(legacy&&(data.device_type||"shutter")==="shutter")legacy.hidden=solarMode(data,this._config.options)==="v2";
    const box = root.querySelector("[data-warning-box]");
    if (box) {
      box.innerHTML = warningBox(this, esc, data, this._hub()?.attributes.warning, this._hass.states);
      box.querySelectorAll("[data-warning-add]").forEach((b) => b.addEventListener("click", () => this._addEntity?.("warning_entities", b.dataset.warningAdd)));
    }
    this._renderHints(root, data);
    if (!this._editing && this._view === "settings") this._applyTheme(data.panel_theme);
  }

  /** Hints this user marked as intended. */
  _confirmedHints(sid) {
    const list = sid ? readView(this, "hints")?.[sid] : null;
    return Array.isArray(list) ? list : [];
  }

  /** Plausibility hints: settings that contradict each other or can never have an effect. */
  _renderHints(root, data) {
    const box = root.querySelector("#hints");
    if (!box) return;
    const list = this._editing ? shutterHints(data, this._config?.options || {}, this._hass.states) : this._sg() === "shutters" ? globalHints(data) : [];
    const sid = !this._editing ? "global" : this._editing.mode === "edit" ? this._editing.ids[0] : null;
    const done = this._confirmedHints(sid), open = list.filter((k) => !done.includes(k));
    const confirmed = list.length - open.length;
    box.innerHTML = list.length
      ? `<div class="card hints"><div class="eyebrow"><ha-icon icon="mdi:alert-outline"></ha-icon> ${esc(this.t("hints_title"))}</div><ul>${open.map((k) => `<li>${esc(this.t(k))}${sid ? ` <button type="button" class="linkbtn" data-hint="${k}">${esc(this.t("hint_ok"))}</button>` : ""}</li>`).join("")}</ul>
        ${confirmed ? `<button type="button" class="linkbtn" data-hint="">${esc(this.t("hint_back"))} (${confirmed})</button>` : ""}</div>`
      : "";
    box.querySelectorAll("[data-hint]").forEach((b) => b.addEventListener("click", () => {
      const all = { ...readView(this, "hints") }, key = b.dataset.hint;
      all[sid] = key ? [...done, key] : [];
      if (!all[sid].length) delete all[sid];
      writeView(this, "hints", all);
      this._renderHints(root, data);
    }));
  }

  /* ------------------------------------------------------------ save */
  _discard() {
    if (this._editing) { this._closeEditor(); return; }
    this._draftGlobal = null;
    this._showSavebar(false);
    this._renderSettings();
  }

  async _save() {
    const cfg = this._config;
    const problem=(this._editing||this._draftGlobal)?.solarError?.()||dayError((this._editing||this._draftGlobal)?.data||{},this.lang);
    if(problem){this._toast(problem,true);return;}
    try {
      if (this._editing) {
        const ed = this._editing;
        if (ed.mode === "bulk") {
          const changes = Object.fromEntries([...ed.changed].map((k) => [k, ed.data[k]]));
          for (const id of ed.ids) {
            if(ed.changed.has("solar_shutter"))changes.solar_shutter=ed.solarFor(id);
            await this._hass.callWS({ type: `${DOMAIN}/save_shutter`, entry_id: cfg.entry_id, subentry_id: id, data: changes });
          }
        } else {
          await this._hass.callWS({
            type: `${DOMAIN}/save_shutter`, entry_id: cfg.entry_id,
            subentry_id: ed.mode === "edit" ? ed.ids[0] : null, data: ed.data,
          });
        }
        this._editing = null;
        this._showSavebar(false);
        this._toast(this.t("saved"));
        await this._loadConfig();
        if (ed.fromAnalysis) this._setView("analysis", ed.ids[0]);
        else this._renderShutterList();
      } else if (this._draftGlobal) {
        const d = this._draftGlobal;
        const changes = Object.fromEntries([...d.changed].map((k) => [k, d.data[k]]));
        await this._hass.callWS({ type: `${DOMAIN}/update_options`, entry_id: cfg.entry_id, options: changes });
        this._draftGlobal = null;
        this._showSavebar(false);
        this._toast(this.t("saved"));
        await this._loadConfig();
        this._renderSettings();
      }
    } catch (err) {
      const message=err.message || String(err);
      this._toast(message==="invalid_delay" ? this._config?.labels?.config_subentries?.shutter?.error?.invalid_delay||message : message,true);
    }
  }
}

// Shutters, awnings and garage doors have completely separate settings; appearance is the panel itself.
const SETTINGS_GROUPS = {
  shutters: ["area_living", "day_control", "solar_defaults", "area_sleep", "area_children", "astro", "days", "brightness", "seasons", "special", "open_notice", "alarms", "behaviour"],
  awnings: ["awnings"],
  garages: ["garages"],
  roof_windows: ["roof_windows"],
  warnings: ["warnings"],
  weather: ["weather"],
  appearance: ["appearance"],
};
const TYPE_HIDDEN_SECTIONS = {
  awning: ["window", "stages", "privacy"],
  garage: ["window", "sun", "conditions", "stages", "extra", "positions", "privacy", "drive"],
  roof_window: ["window", "sun", "conditions", "stages", "extra", "positions", "privacy", "drive"],
};
const TYPE_HIDDEN_FIELDS = {
  awning: ["open_tilt", "close_tilt", "elevation", "keep_sun", "heat_protection", "heat_temp", "sun_tilt", "alarm_fire", "alarm_rain", "alarm_wind1", "alarm_wind2", "alarm_frost", "hail_action",
    "frost_open_level", "frost_lock", "insect_enabled", "insect_from", "insect_to", "insect_temp_entity", "insect_min_temp", "insect_entity",
    "open_keep_height", "close_keep_height", "sun_keep_height", "tilt_after_height"],
  garage: ["up_mode", "down_mode", "open_level", "close_level", "open_tilt", "close_tilt", "elevation"],
  roof_window: ["up_mode", "down_mode", "area", "open_tilt", "close_tilt", "elevation"],
};
const LOCKOUT_OF_PROFILE = { terrace_door: "open", vent_window: "close", protect_only: "open" };
const noTime = (v) => !v || String(v).startsWith("00:00");
function shutterHints(d, o, states) {
  const type = d.device_type || "shutter";
  const out = [];
  if (type === "roof_window") {
    if (!o.roof_window_rain_entity) out.push("h_roof_no_rain");
    return out;
  }
  if (type !== "shutter") return out;
  const profile = d.window_profile || "custom";
  const lockout = LOCKOUT_OF_PROFILE[profile] || d.lockout;
  if (d.window_entity && profile === "custom" && ["close", "open_close"].includes(lockout)) out.push("h_lockout_close");
  if (d.up_mode !== "off" && d.down_mode !== "off" && Number(d.open_level) <= Number(d.close_level)) out.push("h_open_le_close");
  if (d.close2_enabled && !(Number(d.close2_lux) > 0) && !d.close2_entity && noTime(d.close2_from)) out.push("h_stage2_none");
  if (d.open2_enabled && !(Number(d.open2_lux) > 0) && !d.open2_entity && noTime(d.open2_from)) out.push("h_open2_none");
  if (d.open2_enabled && d.up_mode === "off") out.push("h_open2_no_open");
  if (Number(d.frost_open_level) >= 0 && !o.alarm_frost_entity && !(o.frost_temp_entity && Number(o.frost_protect_below) > -50)) out.push("h_frost_no_source");
  if (d.frost_lock && !(o.frost_temp_entity && Number(o.frost_lock_below) > -50)) out.push("h_frost_lock_off");
  if (d.alarm_frost && !o.alarm_frost_entity && !(o.frost_temp_entity && Number(o.frost_protect_below) > -50)) out.push("h_frost_alarm_off");
  if (d.hail_action && d.hail_action !== "off" && !(o.warning_enabled && o.warning_entities?.length)) out.push("h_hail_no_source");
  if (d.hail_action === "down" && d.window_entity) out.push("h_hail_door");
  if (d.insect_enabled && d.up_mode !== "off" && Number(d.open_level) >= 97) out.push("h_insect_full_open");
  const noTilt = (v) => v === undefined || v === null || Number(v) < 0;
  if ((d.open_keep_height && noTilt(d.open_tilt)) || (d.close_keep_height && noTilt(d.close_tilt)) || (d.sun_keep_height && noTilt(d.sun_tilt))) out.push("h_keep_no_tilt");
  if (d.privacy_keep_height && noTilt(d.privacy_tilt)) out.push("h_privacy_nothing");
  if (d.verify_move && d.no_position) out.push("h_verify_no_position");
  const never = (v) => !v || v === "off";
  if (d.window_entity && profile === "custom" && d.window_action === "open" && !d.drive_after_close && !never(d.down_mode)) out.push("h_door_stays");
  if ([d.up_mode, d.down_mode].includes("manual") && ![d.up_mode, d.down_mode].every((v) => v === "manual")) out.push("h_manual_group");
  if (d.late_close && d.intermediate && String(o.late_close_time) < String(o.intermediate_close_time)) out.push("h_late_order");
  if (solarMode(d, o) !== "v2" && sunOn(d)) {
    const missing = (id) => !id || (states && !states[id]);
    if ((sunHas("out")(d) && missing(d.out_temp_entity)) || (sunHas("in")(d) && missing(d.in_temp_entity))) out.push("h_sun_temp");
    if (Number(d.sun_level) >= Number(d.open_level)) out.push("h_sun_level");
  }
  const condition = conditionHint(d, states, o);
  if (condition) out.push(condition);
  return out;
}
function globalHints(o) {
  const out = [];
  if (o.brightness_entity && String(o.brightness_open_from || "04:00") >= String(o.brightness_close_from || "12:00")) out.push("h_lux_overlap");
  if (Number(o.brightness_open) <= Number(o.brightness_close) && o.brightness_entity) out.push("h_lux_values");
  if ((Number(o.frost_protect_below) > -50 || Number(o.frost_lock_below) > -50) && !o.frost_temp_entity) out.push("h_frost_temp_missing");
  if (Number(o.frost_lock_below) > -50 && Number(o.frost_protect_below) > -50 && Number(o.frost_lock_below) > Number(o.frost_protect_below)) out.push("h_frost_order");
  if (o.open_notice && String(o.open_notice_from).slice(0, 5) === String(o.open_notice_to).slice(0, 5)) out.push("h_notice_window");
  return out;
}
const sunOn = (d) => d.sun_mode && d.sun_mode !== "off";
const sunHas = (t) => (d) => ({
  in_out_temp: ["in", "out"], azimuth: ["az"], all: ["in", "out", "az"], out_temp_azimuth: ["out", "az"], out_temp: ["out"], in_temp: ["in"],
}[d.sun_mode] || []).includes(t);
const hasWindow = (d) => !!d.window_entity;
const isPhone = (id) => String(id).startsWith("notify.mobile_app_");
const noticeOn = (d) => !!d.open_notice;
const DEPENDS = {
  open_notice_from: noticeOn, open_notice_to: noticeOn, open_notice_delay: noticeOn, open_notice_targets: noticeOn, open_notice_contacts: noticeOn,
  delay_mode:d=>d.delay_enabled,
  delay_entity:d=>d.delay_enabled&&d.delay_mode!=="presence",
  delay_people:d=>d.delay_enabled&&d.delay_mode!=="entity",
  delay_mapping:d=>d.delay_enabled&&d.delay_mode!=="entity"&&d.delay_people?.some(isDropdown),
  delay_match:d=>d.delay_enabled&&d.delay_mode!=="entity",
  delay_latest:d=>d.delay_enabled,
  delay_minutes:d=>d.delay_enabled,
  delay_period:d=>d.delay_enabled,
  delay_reopen:d=>d.delay_enabled&&d.delay_mode!=="entity",
  delay_level:d=>d.delay_enabled&&d.delay_mode!=="entity"&&d.delay_reopen,
  elevation: (d) => d.up_mode === "elevation" || d.down_mode === "elevation",
  tilt_entity: hasWindow,
  window_action: (d) => hasWindow(d) && (d.window_profile || "custom") === "custom",
  window_open_level: hasWindow,
  window_tilt_level: (d) => hasWindow(d),
  lockout: (d) => hasWindow(d) && (d.window_profile || "custom") === "custom",
  vent_on_close: (d) => hasWindow(d) && (d.window_profile || "custom") === "custom",
  drive_after_close: (d) => hasWindow(d) && (d.window_profile || "custom") === "custom",
  window_profile: hasWindow,
  window_open_delay: hasWindow,
  window_close_delay: hasWindow,
  sun_level: sunOn,
  sun_tilt: sunOn,
  azimuth: sunHas("az"),
  azimuth_range: sunHas("az"),
  out_temp_entity: (d) => sunHas("out")(d) || d.heat_protection,
  out_temp_setpoint: sunHas("out"),
  out_temp_hyst: sunHas("out"),
  in_temp_entity: (d) => sunHas("in")(d) || d.heat_protection,
  in_temp_setpoint: sunHas("in"),
  in_temp_hyst: sunHas("in"),
  light_entity: sunOn,
  light_setpoint: (d) => sunOn(d) && !!d.light_entity,
  light_hyst: (d) => sunOn(d) && !!d.light_entity,
  keep_sun: sunOn,
  sun_end_delay: sunOn,
  heat_temp: (d) => !!d.heat_protection,
  sun_start_delay: sunOn,
  sun_month_from: sunOn,
  sun_month_to: sunOn,
  forecast_temp: sunOn,
  weather_conditions: sunOn,
  cond_logic: (d) => d.cond_mode && d.cond_mode !== "off",
  cond1_entity: (d) => d.cond_mode && d.cond_mode !== "off",
  cond1_op: (d) => d.cond_mode !== "off" && !!d.cond1_entity,
  cond1_value: (d) => d.cond_mode !== "off" && !!d.cond1_entity && ["gt", "lt", "eq", "ne"].includes(d.cond1_op),
  cond2_entity: (d) => d.cond_mode && d.cond_mode !== "off",
  cond2_op: (d) => d.cond_mode !== "off" && !!d.cond2_entity,
  cond2_value: (d) => d.cond_mode !== "off" && !!d.cond2_entity && ["gt", "lt", "eq", "ne"].includes(d.cond2_op),
  cond_level: (d) => d.cond_mode === "half_close",
  lamp_brightness: (d) => !!d.lamp_entity,
  garage_switch_entity: (d) => d.device_type === "garage",
  garage_open_entity: (d) => !!d.garage_open_mode && d.garage_open_mode !== "off",
  garage_open_op: (d) => !!d.garage_open_mode && d.garage_open_mode !== "off" && !!d.garage_open_entity,
  garage_open_value: (d) => !!d.garage_open_mode && d.garage_open_mode !== "off" && !!d.garage_open_entity && ["gt", "lt", "eq", "ne"].includes(d.garage_open_op),
  garage_close_entity: (d) => !!d.garage_close_mode && d.garage_close_mode !== "off",
  garage_close_op: (d) => !!d.garage_close_mode && d.garage_close_mode !== "off" && !!d.garage_close_entity,
  garage_close_value: (d) => !!d.garage_close_mode && d.garage_close_mode !== "off" && !!d.garage_close_entity && ["gt", "lt", "eq", "ne"].includes(d.garage_close_op),
  garage_light_minutes: (d) => !!d.garage_light_entity,
  garage_light_off_on_close: (d) => !!d.garage_light_entity,
  garage_light_close_delay: (d) => !!d.garage_light_entity && !!d.garage_light_off_on_close,
  close1_from: (d) => !!d.close1_entity,
  close2_level: (d) => !!d.close2_enabled,
  close2_tilt: (d) => !!d.close2_enabled,
  close2_lux: (d) => !!d.close2_enabled,
  close2_lux_entity: (d) => !!d.close2_enabled && Number(d.close2_lux) > 0,
  close2_lux_minutes: (d) => !!d.close2_enabled && Number(d.close2_lux) > 0,
  close2_entity: (d) => !!d.close2_enabled,
  close2_from: (d) => !!d.close2_enabled,
  close2_logic: (d) => !!d.close2_enabled,
  open1_level: (d) => !!d.open2_enabled,
  open2_lux: (d) => !!d.open2_enabled,
  open2_lux_entity: (d) => !!d.open2_enabled && Number(d.open2_lux) > 0,
  open2_lux_minutes: (d) => !!d.open2_enabled && Number(d.open2_lux) > 0,
  open2_entity: (d) => !!d.open2_enabled,
  open2_from: (d) => !!d.open2_enabled,
  open2_logic: (d) => !!d.open2_enabled,
  insect_from: (d) => !!d.insect_enabled,
  insect_to: (d) => !!d.insect_enabled,
  insect_temp_entity: (d) => !!d.insect_enabled,
  insect_min_temp: (d) => !!d.insect_enabled && !!d.insect_temp_entity,
  insect_entity: (d) => !!d.insect_enabled,
  privacy_invert: (d) => !!d.privacy_entity,
  privacy_keep_height: (d) => !!d.privacy_entity,
  privacy_sun: (d) => !!d.privacy_entity,
  privacy_sun_level: (d) => !!d.privacy_entity && !!d.privacy_sun,
  privacy_sun_tilt: (d) => !!d.privacy_entity && !!d.privacy_sun,
  privacy2_level: (d) => !!d.privacy2_entity,
  privacy2_tilt: (d) => !!d.privacy2_entity,
  lock_catch_up: (d) => !!d.lock_entity,
  verify_retries: (d) => !!d.verify_move,
  roof_window_wind_speed: (d) => !!d.roof_window_wind_entity,
  emergency_level: (d) => !!d.emergency_entity,
  brightness_open_from: (d) => !!d.brightness_entity,
  brightness_close_from: (d) => !!d.brightness_entity,
  random_only_vacation: (d) => Number(d.random_offset) > 0,
  xmas_level: (d) => !!d.xmas,
  intermediate_level: (d) => !!d.intermediate,
  brightness_close: (d) => !!d.brightness_entity,
  brightness_open: (d) => !!d.brightness_entity,
  brightness_delay: (d) => !!d.brightness_entity,
  ...Object.fromEntries(["fire", "rain", "wind1", "wind2", "frost"].map((a) => [`alarm_${a}_level`, (d) => !!d[`alarm_${a}_entity`]])),
};




/* ================================================================== control view
 * Every cover in Home Assistant – shutters, awnings, garage doors and gates – in one place,
 * also the ones Shutter Captain does not automate.
 */

Object.assign(T.de, {
  control: "Steuern",
  c_all: "Alle", c_groups: "Gruppen", c_shutters: "Rollläden & Jalousien", c_awnings: "Markisen", c_garage: "Garagentore & Tore",
  c_search: "Suchen …", c_none: "Keine passenden Geräte.",
  c_confirm_open: "„{name}“ wirklich öffnen?", c_confirm_close: "„{name}“ wirklich schließen?",
  c_managed: "Automatik",
  c_setup: "Automatik einrichten", pick_entity: "Entität auswählen oder suchen …", no_entities: "Keine passende Entität gefunden",
  t_all: "Alle", other_devices: "ohne Automatik",
  edit_awnings: "Markisen bearbeiten", edit_garages: "Garagentore bearbeiten",
  add_awning: "Markise hinzufügen", add_garage: "Garagentor hinzufügen",
  st_extended: "Ausgefahren", st_retracted: "Eingefahren", st_open: "Offen", st_closed: "Geschlossen",
  sg_weather: "Wetter & Wettervorhersage", sg_warnings: "Unwetter", sg_appearance: "Darstellung", sg_shutters: "Rollläden", sg_awnings: "Markisen", sg_garages: "Garagentore",
  confirm_close_locked: "Tür/Fenster offen (Aussperrschutz) bei: {names}. Trotzdem herunterfahren?",
  emergency_active: "Notfall aktiv – alle Rollläden in Notfallposition",
  c_roofs: "Dachfenster", edit_roofs: "Dachfenster bearbeiten", add_roof: "Dachfenster hinzufügen", sg_roof_windows: "Dachfenster",
  privacy: "Sichtschutz", my_position: "My-Position", hints_title: "Hinweise zur Einstellung", n_open: "Noch offen", close_now: "Jetzt schließen", hint_ok: "Ist so gewollt", hint_back: "Bestätigte Hinweise wieder zeigen",
  h_door_stays: "Öffnet die Tür den Rollladen, bleibt er nach dem Schließen der Tür oben, auch abends. Das Profil „Terrassentür“ oder „Nach Schließen des Fensters nachfahren“ fährt ihn wieder zu, „Spät schließen“ zur festen Uhrzeit.",
  h_manual_group: "„Nur manuell“ nimmt den Rollladen auch von Gruppenbefehlen und vom Sonnenschutz aus. Mit „Aus“ statt „Nur manuell“ bleibt er dabei.",
  h_late_order: "„Spät schließen“ liegt vor dem Ende der Zwischenposition. Der Rollladen schließt dann schon früher ganz.",
  h_sun_temp: "Der Sonnenschutz richtet sich nach einer Temperatur, aber der Temperatursensor fehlt oder ist gelöscht. Er startet so nicht.",
  h_sun_level: "Die Höhe beim Sonnenschutz ist nicht kleiner als „Höhe offen“. Der Rollladen beschattet so nicht.",
  h_notice_window: "Meldung „noch offen“: „Melden ab“ und „Melden bis“ sind gleich. So wird nichts gemeldet.",
  h_lockout_close: "Aussperrschutz erlaubt das Schließen bei offener Tür – du kannst ausgesperrt werden. Für Türen „Nur Öffnen“ oder das Profil „Terrassentür“ wählen.",
  h_open_le_close: "„Höhe offen“ ist nicht größer als „Höhe geschlossen“.",
  h_stage2_none: "Zweite Schließstufe ist an, hat aber keinen Auslöser (Helligkeit, Uhrzeit oder Entität) – sie fährt nie.",
  h_open2_none: "Zweite Öffnungsstufe ist an, hat aber keinen Auslöser – es wird gleich ganz geöffnet.",
  h_cond_sun_blocked: "„Sonnenschutz nur wenn erfüllt“ ist aktiv, aber eine benötigte Entität ist nicht ausgewählt, gelöscht oder deaktiviert. Der Sonnenschutz startet dadurch nicht. Entität neu wählen oder „Eigene Bedingung wirkt auf“ auf „Aus“ stellen.",
  h_cond_missing: "Eine Entität unter „Eigene Bedingungen“ ist gelöscht oder deaktiviert. Diese Bedingung gilt immer als nicht erfüllt.",
  h_open2_no_open: "Zweite Öffnungsstufe ist an, aber „Öffnen nach“ ist aus.",
  h_frost_no_source: "„Bei Frost nur öffnen bis“ ist gesetzt, aber es gibt weder Frost-Auslöser noch Frost-Temperatur (Einstellungen → Alarme).",
  h_frost_lock_off: "Frostsperre ist an, aber unter Einstellungen → Alarme fehlt der Temperatursensor oder „Frostsperre wenn kälter als“.",
  h_frost_alarm_off: "Alarm Frost ist an, aber es gibt weder Frost-Auslöser noch Frost-Temperatur.",
  h_hail_no_source: "„Bei Hagelwarnung“ ist eingestellt, aber die Unwetterwarnung ist aus oder hat keine Quelle (Einstellungen → Unwetter).",
  h_hail_door: "Bei Hagelwarnung soll der Rollladen schließen. Steht die Tür oder das Fenster offen, bleibt er wegen des Aussperrschutzes oben.",
  h_insect_full_open: "Der Rollladen öffnet täglich ganz – der Insektenschutz entfällt dann meistens.",
  h_roof_no_rain: "Kein Regensensor eingestellt (Einstellungen → Dachfenster) – das Dachfenster schließt bei Regen nicht.",
  h_lux_overlap: "Helligkeit: „öffnet ab“ liegt nicht vor „schließt ab“ – die Zeitfenster überschneiden sich, morgens würde nie geöffnet.",
  h_lux_values: "Helligkeit: der Öffnen-Wert ist nicht größer als der Schließen-Wert – das führt zu Hin- und Herfahren.",
  h_frost_temp_missing: "Frost per Temperatur ist eingestellt, aber der Temperatursensor fehlt.",
  h_frost_order: "Die Frostsperre-Temperatur liegt über der Frostschutz-Temperatur – normalerweise ist die Sperre die kältere Stufe.",
  h_keep_no_tilt: "„Höhe unverändert“ ist an, aber der passende Lamellenwinkel steht auf −1 – dann fährt in diesem Zustand gar nichts.",
  h_privacy_nothing: "Sichtschutz mit „Höhe unverändert“ und Lamellenwinkel −1 bewegt nichts.",
  h_verify_no_position: "„Fahrten prüfen“ wirkt nicht bei „Antrieb meldet keine Position“.",
});
Object.assign(T.en, {
  control: "Control",
  c_all: "All", c_groups: "Groups", c_shutters: "Shutters & blinds", c_awnings: "Awnings", c_garage: "Garage doors & gates",
  c_search: "Search …", c_none: "No matching devices.",
  c_confirm_open: "Really open “{name}”?", c_confirm_close: "Really close “{name}”?",
  c_managed: "Automatic",
  c_setup: "Set up automation", pick_entity: "Pick or search an entity …", no_entities: "No matching entity found",
  t_all: "All", other_devices: "without automation",
  edit_awnings: "Edit awnings", edit_garages: "Edit garage doors",
  add_awning: "Add awning", add_garage: "Add garage door",
  st_extended: "Extended", st_retracted: "Retracted", st_open: "Open", st_closed: "Closed",
  sg_weather: "Weather & forecast", sg_warnings: "Storms", sg_appearance: "Appearance", sg_shutters: "Shutters", sg_awnings: "Awnings", sg_garages: "Garage doors",
  confirm_close_locked: "Door/window open (lockout) at: {names}. Close anyway?",
  emergency_active: "Emergency active – all shutters in emergency position",
  c_roofs: "Roof windows", edit_roofs: "Edit roof windows", add_roof: "Add roof window", sg_roof_windows: "Roof windows",
  privacy: "Privacy", my_position: "My position", hints_title: "Hints on these settings", n_open: "Still open", close_now: "Close now", hint_ok: "This is intended", hint_back: "Show confirmed hints again",
  h_door_stays: "If the door opens the shutter, it stays up after the door is closed, also in the evening. The “Terrace door” profile or catching up after closing brings it down again, “Late close” does so at a fixed time.",
  h_manual_group: "“Manual only” also excludes the shutter from group commands and sun protection. “Off” instead of “Manual only” keeps it included.",
  h_late_order: "“Late close” is earlier than the end of the intermediate position. The shutter then closes fully earlier.",
  h_sun_temp: "Sun protection depends on a temperature, but the temperature sensor is missing or deleted. It will not start.",
  h_sun_level: "The sun protection height is not below the open height, so the shutter does not shade.",
  h_notice_window: "“Still open” reminder: start and end are the same, so nothing is reported.",
  h_lockout_close: "The lockout protection allows closing while the door is open – you can be locked out. For doors choose 'Opening only' or the 'Terrace door' profile.",
  h_open_le_close: "'Open position' is not higher than 'Closed position'.",
  h_stage2_none: "The second closing stage is on but has no trigger (brightness, time or entity) – it never runs.",
  h_open2_none: "The second opening stage is on but has no trigger – the shutter opens fully at once.",
  h_cond_sun_blocked: "'Sun protection only when met' is active, but a required entity is not selected, deleted or disabled. Sun protection will not start. Choose another entity or set 'Own condition controls' to 'Off'.",
  h_cond_missing: "An entity under 'Own conditions' is deleted or disabled. That condition always counts as not met.",
  h_open2_no_open: "The second opening stage is on, but 'Open by' is off.",
  h_frost_no_source: "'On frost only open to' is set, but there is neither a frost trigger nor a frost temperature (Settings → Alarms).",
  h_frost_lock_off: "Frost lock is on, but the temperature sensor or 'Frost lock when colder than' is missing under Settings → Alarms.",
  h_frost_alarm_off: "The frost alarm is on, but there is neither a frost trigger nor a frost temperature.",
  h_hail_no_source: "“On a hail warning” is set, but the weather warning is off or has no source (Settings → Storms).",
  h_hail_door: "The shutter should close on a hail warning. While the door or window is open, the lockout protection keeps it up.",
  h_insect_full_open: "The shutter opens fully every day – insect protection is then usually skipped.",
  h_roof_no_rain: "No rain sensor set (Settings → Roof windows) – the roof window does not close when it rains.",
  h_lux_overlap: "Brightness: 'opens from' is not before 'closes from' – the time windows overlap, it would never open in the morning.",
  h_lux_values: "Brightness: the open value is not higher than the close value – this makes shutters go up and down.",
  h_frost_temp_missing: "Frost by temperature is set, but the temperature sensor is missing.",
  h_frost_order: "The frost lock temperature is above the frost protection temperature – usually the lock is the colder level.",
  h_keep_no_tilt: "'Keep height' is on, but the matching slat tilt is −1 – nothing moves in that state.",
  h_privacy_nothing: "Privacy with 'keep height' and slat tilt −1 moves nothing.",
  h_verify_no_position: "'Check moves' has no effect with 'Drive reports no position'.",
});

/* ---- Captain design (3.4): texts, weather labels and icons ---- */
Object.assign(T.de, {
  nav_rooms: "Räume", nav_automation: "Automatik", nav_analysis: "Analyse", nav_overview: "Übersicht", nav_shutters: "Rollläden", nav_awnings: "Markisen", nav_garages: "Garagentore", nav_roofs: "Dachfenster",
  system_online: "System online", system_offline: "Nicht eingerichtet", weather_hints: "Wetter & Hinweise",
  home_title: "Mein Zuhause", home_sub: "Alles im Blick – intelligent gesteuert", sub_edit: "Geräte einrichten und anpassen", sub_settings: "Zeiten, Alarme, Verhalten und Darstellung",
  auto_active: "Automatik aktiv", auto_off: "Automatik aus", n_frost_lock: "Frostsperre aktiv – keine automatische Fahrt",
  g_wind: "Wind – eingefahren / geschlossen", g_rain: "Regen – eingefahren / geschlossen", g_frost: "Frost – eingefahren", g_evening: "abends eingefahren",
  of: "von", shutters_closed: "Rollläden geschlossen", automations: "Automationen", active: "aktiv", inactive: "aus",
  areas_on: "{n} von {m} Zeitprofilen", forecast_max: "Heute bis", sun_height: "Sonnenhöhe",
  rooms: "Räume", tiles: "Kacheln", list: "Liste", all_devices: "Alle Geräte", all_rooms: "Alle Räume",
  group_control: "Gruppensteuerung", all_shutters: "Alle Rollläden", n_closed: "{n} von {m} geschlossen",
  scenes: "Szenen", sc_morning: "Morgen", sc_sun: "Sonnenschutz", sc_evening: "Abend", sc_vacation: "Verreist",
  sun_pos: "Sonnenstand", sunrise: "Sonnenaufgang", sunset: "Sonnenuntergang",
  wind: "Wind", rain: "Regen", humidity: "Luftfeuchte", all_ok: "Alles in Ordnung – keine Warnungen", no_weather: "Keine Wetter-Entität",
  more: "Mehr", in_motion: "In Bewegung",
  type_shutter: "Rollladen", type_awning: "Markise", type_garage: "Garagentor", type_roof_window: "Dachfenster",
});
Object.assign(T.en, {
  nav_rooms: "Rooms", nav_automation: "Automation", nav_analysis: "Analysis", nav_overview: "Overview", nav_shutters: "Shutters", nav_awnings: "Awnings", nav_garages: "Garage doors", nav_roofs: "Roof windows",
  system_online: "System online", system_offline: "Not set up", weather_hints: "Weather & notices",
  home_title: "My home", home_sub: "Everything at a glance – smartly controlled", sub_edit: "Set up and adjust devices", sub_settings: "Times, alarms, behaviour and appearance",
  auto_active: "Automation on", auto_off: "Automation off", n_frost_lock: "Frost lock active – no automatic moves",
  g_wind: "Wind – retracted / closed", g_rain: "Rain – retracted / closed", g_frost: "Frost – retracted", g_evening: "retracted for the evening",
  of: "of", shutters_closed: "shutters closed", automations: "Automations", active: "on", inactive: "off",
  areas_on: "{n} of {m} schedules", forecast_max: "Today up to", sun_height: "Sun elevation",
  rooms: "Rooms", tiles: "Tiles", list: "List", all_devices: "All devices", all_rooms: "All rooms",
  group_control: "Group control", all_shutters: "All shutters", n_closed: "{n} of {m} closed",
  scenes: "Scenes", sc_morning: "Morning", sc_sun: "Sun protection", sc_evening: "Evening", sc_vacation: "Travelling",
  sun_pos: "Sun position", sunrise: "Sunrise", sunset: "Sunset",
  wind: "Wind", rain: "Rain", humidity: "Humidity", all_ok: "All good – no warnings", no_weather: "No weather entity",
  more: "More", in_motion: "Moving",
  type_shutter: "Shutter", type_awning: "Awning", type_garage: "Garage door", type_roof_window: "Roof window",
});
const WX_LABEL = {
  de: { sunny: "Sonnig", "clear-night": "Klare Nacht", partlycloudy: "Teilweise bewölkt", cloudy: "Bewölkt", fog: "Nebel", rainy: "Regen", pouring: "Starkregen",
    lightning: "Gewitter", "lightning-rainy": "Gewitter mit Regen", snowy: "Schnee", "snowy-rainy": "Schneeregen", hail: "Hagel", windy: "Windig", "windy-variant": "Windig, bewölkt", exceptional: "Unwetter" },
  en: { sunny: "Sunny", "clear-night": "Clear night", partlycloudy: "Partly cloudy", cloudy: "Cloudy", fog: "Fog", rainy: "Rain", pouring: "Pouring",
    lightning: "Thunderstorm", "lightning-rainy": "Thunderstorm, rain", snowy: "Snow", "snowy-rainy": "Sleet", hail: "Hail", windy: "Windy", "windy-variant": "Windy, cloudy", exceptional: "Severe weather" },
};
const WX_ICON = {
  sunny: "mdi:weather-sunny", "clear-night": "mdi:weather-night", partlycloudy: "mdi:weather-partly-cloudy", cloudy: "mdi:weather-cloudy", fog: "mdi:weather-fog",
  rainy: "mdi:weather-rainy", pouring: "mdi:weather-pouring", lightning: "mdi:weather-lightning", "lightning-rainy": "mdi:weather-lightning-rainy",
  snowy: "mdi:weather-snowy", "snowy-rainy": "mdi:weather-snowy-rainy", hail: "mdi:weather-hail", windy: "mdi:weather-windy", "windy-variant": "mdi:weather-windy-variant",
  exceptional: "mdi:alert-circle-outline",
};

const COVER_GROUPS = [
  ["groups", "mdi:window-shutter-cog"],
  ["shutters", "mdi:window-shutter"],
  ["awnings", "mdi:awning-outline"],
  ["garage", "mdi:garage"],
  ["roofs", "mdi:window-open-variant"],
];

const CONTROL_CSS = `
.ctl-head { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-bottom: 14px; }
.ctl-head h2 { margin: 0; font-size: 22px; flex: 1; min-width: 160px; }
.ctl-sec { margin: 18px 0 10px; display: flex; align-items: center; gap: 8px; font-weight: 600; font-size: 15px; --mdc-icon-size: 20px; }
.ctl-sec small { color: var(--sp-muted); font-weight: 400; }
.ctl-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 12px; }
.ctl { padding: 14px; display: grid; grid-template-columns: 44px 1fr; gap: 10px 12px; align-items: center; position: relative; overflow: hidden; }
.ctl::before { content: ""; position: absolute; inset: 0 auto 0 0; width: 4px; background: var(--c, var(--sp-line)); }
.ctl .ico { width: 44px; height: 44px; border-radius: 12px; display: grid; place-items: center; --mdc-icon-size: 26px;
  background: color-mix(in srgb, var(--c, var(--sp-accent)) 14%, transparent); color: var(--c, var(--sp-accent)); }
.ctl .nm { font-weight: 600; font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ctl .st { font-size: 12px; color: var(--sp-muted); display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
.ctl .tag { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; padding: 1px 6px; border-radius: 6px;
  background: color-mix(in srgb, var(--sp-accent) 14%, transparent); color: var(--sp-accent); }
.ctl .acts { grid-column: 1 / -1; display: flex; align-items: center; gap: 6px; }
.ctl .acts input[type=range] { flex: 1; min-width: 60px; accent-color: var(--c, var(--sp-accent)); }
.ctl .acts .btn[disabled] { opacity: .4; cursor: default; }
`;

Object.assign(ShutterCaptainPanel.prototype, {
  /** Lockout: ask before a shutter goes down in front of an open door/window. */
  _okToClose(coverId) {
    const members = this._hass.states[coverId]?.attributes?.entity_id;
    const ids = Array.isArray(members) ? members : [coverId];
    const locked = this._shutterStates().filter((s) => ids.includes(s.attributes.cover_entity) && s.attributes.closing_locked);
    if (!locked.length) return true;
    return confirm(this.t("confirm_close_locked").replace("{names}", locked.map((s) => s.attributes.name).join(", ")));
  },

  _coverCategory(id) {
    const ent = this._hass.entities?.[id];
    if (ent?.platform === DOMAIN) return "groups";
    const dc = this._hass.states[id]?.attributes?.device_class;
    if (dc === "awning") return "awnings";
    if (["garage", "gate", "door"].includes(dc)) return "garage";
    if (dc === "window") return "roofs";
    return "shutters";
  },

  _renderControl() {
    const main = this.shadowRoot.getElementById("main");
    if (!main || !this._hass) return;
    this._controlCss();
    this._ctlFilter = this._ctlFilter || "all";
    const q = (this._ctlSearch || "").toLowerCase();
    const managed = new Set(this._shutterStates().map((s) => s.attributes.cover_entity));
    const covers = Object.keys(this._hass.states)
      .filter((id) => id.startsWith("cover."))
      .filter((id) => !q || id.includes(q) || this._friendly(id).toLowerCase().includes(q))
      .sort((a, b) => this._friendly(a).localeCompare(this._friendly(b)));
    const byCat = Object.fromEntries(COVER_GROUPS.map(([k]) => [k, []]));
    covers.forEach((id) => byCat[this._coverCategory(id)].push(id));

    const keepSearch = main.querySelector("#ctlsearch");
    const pos = keepSearch ? keepSearch.selectionStart : null;
    main.innerHTML = `
      <div class="ctl-head"><h2>${esc(this.t("control"))}</h2>
        <div class="segment">${[["all", "c_all"], ...COVER_GROUPS.map(([k]) => [k, `c_${k}`])].map(([k, l]) =>
          `<button data-cf="${k}" class="${this._ctlFilter === k ? "active" : ""}">${esc(this.t(l))}</button>`).join("")}</div>
        <div class="input searchbox"><ha-icon icon="mdi:magnify"></ha-icon><input id="ctlsearch" placeholder="${esc(this.t("c_search"))}" value="${esc(this._ctlSearch || "")}"></div>
      </div>
      ${COVER_GROUPS.filter(([k]) => this._ctlFilter === "all" || this._ctlFilter === k).map(([k, icon]) => byCat[k].length ? `
        <div class="ctl-sec"><ha-icon icon="${icon}"></ha-icon>${esc(this.t(`c_${k}`))}<small>${byCat[k].length}</small></div>
        <div class="ctl-grid">${byCat[k].map((id) => this._controlTile(id, k, managed.has(id))).join("")}</div>` : "").join("")
        || `<div class="card empty"><p>${esc(this.t("c_none"))}</p></div>`}`;

    main.querySelectorAll("[data-cf]").forEach((b) => b.addEventListener("click", () => { this._ctlFilter = b.dataset.cf; this._renderControl(); }));
    const search = main.querySelector("#ctlsearch");
    search.addEventListener("input", () => { this._ctlSearch = search.value; this._renderControl(); });
    if (pos !== null && document.activeElement === this) { search.focus(); search.setSelectionRange(pos, pos); }
    main.querySelectorAll("[data-cact]").forEach((b) => b.addEventListener("click", () => this._controlAction(b.dataset.id, b.dataset.cact)));
    main.querySelectorAll("input[data-cpos]").forEach((r) => {
      r.addEventListener("pointerdown", () => { this._dragging = true; });
      r.addEventListener("change", () => {
        this._dragging = false;
        const now = Number(this._hass.states[r.dataset.cpos]?.attributes?.current_position ?? 100);
        if (Number(r.value) < now && !this._okToClose(r.dataset.cpos)) { r.value = now; return; }
        this._hass.callService("cover", "set_cover_position", { entity_id: r.dataset.cpos, position: Number(r.value) });
      });
    });
  },

  _controlTile(id, cat, managed) {
    const st = this._hass.states[id];
    const a = st.attributes;
    const features = Number(a.supported_features || 0);
    const pos = typeof a.current_position === "number" ? a.current_position : null;
    const avail = st.state !== "unavailable";
    const open = ["open", "opening"].includes(st.state);
    const colors = { groups: "var(--sp-accent)", shutters: open ? "#f2a900" : "#5c6bc0", awnings: open ? "#ff8f00" : "#78909c", garage: open ? "#e53935" : "#43a047", roofs: open ? "#0288d1" : "#546e7a" };
    const icons = {
      groups: "mdi:window-shutter-cog",
      shutters: open ? "mdi:window-shutter-open" : "mdi:window-shutter",
      awnings: open ? "mdi:awning" : "mdi:awning-outline",
      garage: a.device_class === "gate" ? (open ? "mdi:gate-open" : "mdi:gate") : (open ? "mdi:garage-open-variant" : "mdi:garage-variant"),
      roofs: open ? "mdi:window-open-variant" : "mdi:window-closed-variant",
    };
    const label = this._hass.formatEntityState ? this._hass.formatEntityState(st) : st.state;
    const dis = avail ? "" : "disabled";
    return `<div class="card ctl" style="--c:${avail ? colors[cat] : "var(--sp-line)"}">
      <div class="ico"><ha-icon icon="${a.icon || icons[cat]}"></ha-icon></div>
      <div style="min-width:0"><div class="nm">${esc(this._friendly(id))}</div>
        <div class="st">${esc(label)}${pos !== null ? ` · ${pos}%` : ""}${managed ? `<span class="tag">${esc(this.t("c_managed"))}</span>` : ""}</div></div>
      <div class="acts">
        ${features & 1 ? `<button class="btn icon" data-cact="open_cover" data-id="${esc(id)}" ${dis}><ha-icon icon="mdi:arrow-up"></ha-icon></button>` : ""}
        ${features & 8 ? `<button class="btn icon" data-cact="stop_cover" data-id="${esc(id)}" ${dis}><ha-icon icon="mdi:stop"></ha-icon></button>` : ""}
        ${features & 2 ? `<button class="btn icon" data-cact="close_cover" data-id="${esc(id)}" ${dis}><ha-icon icon="mdi:arrow-down"></ha-icon></button>` : ""}
        ${features & 4 && pos !== null ? `<input type="range" min="0" max="100" step="1" value="${pos}" data-cpos="${esc(id)}" ${dis}>` : ""}
        ${!managed && cat !== "groups" && this._config?.is_admin !== false ? `<button class="btn icon" data-cact="setup" data-id="${esc(id)}" title="${esc(this.t("c_setup"))}"><ha-icon icon="mdi:cog-outline"></ha-icon></button>` : ""}
      </div></div>`;
  },

  _controlAction(id, service) {
    const cat = this._coverCategory(id);
    if (service === "setup") {
      // Open "Add" with this cover already chosen, in the list that fits its type.
      this._setView({ awnings: "awnings", garage: "garages", roofs: "roofs" }[cat] || "shutters");
      this._openEditor("new", [], { cover_entity: id, name: this._friendly(id) });
      return;
    }
    if (service === "close_cover") {
      if (!this._okToClose(id)) return;
      // Confirmed for a group: move the members directly (the group itself skips locked ones).
      const members = this._hass.states[id]?.attributes?.entity_id;
      if (Array.isArray(members)) { this._hass.callService("cover", "close_cover", { entity_id: members }); return; }
    }
    // Garage doors and gates: ask first – they can hurt people and lock you out.
    if (cat === "garage" && service !== "stop_cover") {
      const key = service === "open_cover" ? "c_confirm_open" : "c_confirm_close";
      if (!confirm(this.t(key).replace("{name}", this._friendly(id)))) return;
    }
    this._hass.callService("cover", service, { entity_id: id });
  },
});

if (!customElements.get("shutter-captain-panel")) customElements.define("shutter-captain-panel", ShutterCaptainPanel);
