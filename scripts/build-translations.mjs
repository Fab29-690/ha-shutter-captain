// Run: node scripts/build-translations.mjs
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "custom_components", "shutter_captain");

// Hints for Home Assistant Repairs. Keys match captain_exchange.py.
const CONNECT_ISSUES = (i) => ({
  connect_device_area: { title: ["Raum von {subject} ist unterschiedlich hinterlegt", "Room of {subject} is stored differently"][i],
    description: ["Die Plugins haben unterschiedliche Werte:\n\n{values}\n\nDie gemeinsame Automatik pausiert für dieses Gerät. Jedes Plugin läuft allein weiter.\n\nGleiche den Wert in einem Plugin an oder bestätige ihn dort unter Captain Connect → Abweichungen mit „Ist so gewollt“.", "The plugins store different values:\n\n{values}\n\nJoint automation is paused for this device. Each plugin keeps running on its own.\n\nAlign the value in one plugin, or confirm it there under Captain Connect → Differences with “This is intended”."][i] },
  connect_room_floor: { title: ["Etage von {subject} ist unterschiedlich hinterlegt", "Floor of {subject} is stored differently"][i],
    description: ["Die Plugins haben unterschiedliche Werte:\n\n{values}\n\nDas ist nur ein Hinweis, nichts pausiert.\n\nGleiche den Wert in einem Plugin an oder bestätige ihn dort unter Captain Connect → Abweichungen mit „Ist so gewollt“.", "The plugins store different values:\n\n{values}\n\nThis is for information only, nothing is paused.\n\nAlign the value in one plugin, or confirm it there under Captain Connect → Differences with “This is intended”."][i] },
  connect_window_azimuth: { title: ["Fensterausrichtung von {subject} ist unterschiedlich hinterlegt", "Window orientation of {subject} is stored differently"][i],
    description: ["Die Plugins haben unterschiedliche Werte:\n\n{values}\n\nDie gemeinsame Automatik pausiert für dieses Gerät. Jedes Plugin läuft allein weiter.\n\nGleiche den Wert in einem Plugin an oder bestätige ihn dort unter Captain Connect → Abweichungen mit „Ist so gewollt“.", "The plugins store different values:\n\n{values}\n\nJoint automation is paused for this device. Each plugin keeps running on its own.\n\nAlign the value in one plugin, or confirm it there under Captain Connect → Differences with “This is intended”."][i] },
  connect_cover_thermostat: { title: ["Thermostat für {subject} ist unterschiedlich hinterlegt", "Thermostat for {subject} is stored differently"][i],
    description: ["Die Plugins haben unterschiedliche Werte:\n\n{values}\n\nDie gemeinsame Automatik pausiert für dieses Gerät. Jedes Plugin läuft allein weiter.\n\nGleiche den Wert in einem Plugin an oder bestätige ihn dort unter Captain Connect → Abweichungen mit „Ist so gewollt“.", "The plugins store different values:\n\n{values}\n\nJoint automation is paused for this device. Each plugin keeps running on its own.\n\nAlign the value in one plugin, or confirm it there under Captain Connect → Differences with “This is intended”."][i] },
});

// [de, en, descDe?, descEn?]
const AREA = {
  mode: ["Art der Automatik", "Automatic type", "Nur Zeit, Sonnenauf-/-untergang oder Golden Hour – jeweils begrenzt durch die Zeiten unten.", "Fixed time, sunrise/sunset or golden hour – always limited by the times below."],
  down_week: ["Schließen (Arbeitswoche)", "Close (workweek)", "Spätester Zeitpunkt zum Schließen, wenn morgen ein Arbeitstag ist (gilt auch sonntags).", "Latest close time when tomorrow is a workday (also on Sundays)."],
  up_week_min: ["Früheste Öffnung (Woche)", "Earliest opening (week)"],
  up_week_max: ["Späteste Öffnung (Woche)", "Latest opening (week)"],
  down_weekend: ["Schließen (Wochenende/Feiertag)", "Close (weekend/holiday)", "Gilt, wenn morgen frei ist – also auch freitags.", "Used when tomorrow is free – so also on Fridays."],
  up_weekend_min: ["Früheste Öffnung (Wochenende)", "Earliest opening (weekend)"],
  up_weekend_max: ["Späteste Öffnung (Wochenende)", "Latest opening (weekend)"],
  stagger: ["Versatz zwischen den Rollläden", "Delay between shutters", "Sekunden zwischen zwei Rollläden dieses Bereichs (Funkentlastung).", "Seconds between two shutters of this area (less radio traffic)."],
  school_holiday: ["Schulferien = Wochenendzeiten", "School holidays = weekend times"],
};
const AREA_NAMES = { living: ["Wohnbereich", "Living area"], sleep: ["Schlafbereich", "Sleeping area"], children: ["Kinderbereich", "Children's area"] };

const dayHelp = ["Im Shutter-Captain-Panel unter Einstellungen → Bewohnerstatus bequem einrichten. Hier optional als Konfigurationsobjekt.", "Use the Shutter Captain panel under Settings → Resident state for guided editing. Optional configuration object here."];
const solarHelp=["Optionale Regeln im Shutter-Captain-Panel einrichten. Leere Felder erben die übergeordnete Konfiguration.","Configure optional rules in the Shutter Captain panel. Omitted values inherit the parent configuration."];
const GLOBAL = {
  solar_global:["Global","Global",...solarHelp],
  solar_living:["Wohnen","Living",...solarHelp],
  solar_sleep:["Schlafen","Sleeping",...solarHelp],
  solar_children:["Kinder","Children",...solarHelp],
  day_global:["Global","Global", ...dayHelp],
  day_living:["Wohnen","Living", ...dayHelp],
  day_sleep:["Schlafen","Sleeping", ...dayHelp],
  day_children:["Kinder","Children", ...dayHelp],
  astro_offset_up: ["Astro-Versatz Öffnen", "Astro offset opening", "Minuten, die auf Sonnenaufgang/Golden Hour addiert werden.", "Minutes added to sunrise/golden hour."],
  astro_offset_down: ["Astro-Versatz Schließen", "Astro offset closing", "Minuten, die auf Sonnenuntergang/Golden Hour addiert werden.", "Minutes added to sunset/golden hour."],
  sun_end_elevation: ["Sonnenschutz endet unter Sonnenhöhe", "Sun protection ends below elevation", "Gleicht Schatten durch Nachbarhäuser oder Bäume aus.", "Compensates for shade from buildings or trees."],
  stagger: ["Versatz (allgemein)", "Delay (general)", "Sekunden zwischen Rollläden bei Astro-, Helligkeits- und Gruppenbefehlen.", "Seconds between shutters for astro, brightness and group commands."],
  workday_entity: ["Arbeitstag-Sensor (heute)", "Workday sensor (today)", "Z. B. die Workday-Integration – erkennt Feiertage. Leer = nur Sa/So frei.", "E.g. the Workday integration – detects public holidays. Empty = only Sat/Sun free."],
  workday_tomorrow_entity: ["Arbeitstag-Sensor (morgen)", "Workday sensor (tomorrow)", "Workday mit Tagesversatz 1 – damit vor Feiertagen später geschlossen wird.", "Workday with day offset 1 – closes later before holidays."],
  saturday_is_workday: ["Samstag ist Arbeitstag", "Saturday is a workday"],
  vacation_home_entity: ["Urlaub zu Hause (Entität)", "Holiday at home (entity)", "Für freie Tage, an denen du da bist, z. B. ein Kalender. Wenn an: Zeiten für freie Tage, sonst fährt alles wie gewohnt. Ohne Entität nimmst du den Schalter „Urlaub zu Hause“.", "For days off that you spend at home, e.g. a calendar. When on: times for days off, everything else stays as usual. Without an entity use the 'Holiday at home' switch."],
  vacation_entity: ["Verreist (Entität)", "Travelling (entity)", "Für Tage, an denen niemand da ist. Wenn an: Zeiten für freie Tage und, falls eingeschaltet, Anwesenheitssimulation und Heizungsabsenkung. Ohne Entität nimmst du den Schalter „Verreist“. Sind beide an, gilt „Verreist“.", "For days when nobody is home. When on: times for days off and, if enabled, presence simulation and heating setback. Without an entity use the 'Travelling' switch. If both are on, 'Travelling' counts."],
  school_holiday_entity: ["Schulferien (Entität)", "School holidays (entity)", "Kalender oder Schalter; aktiviert Wochenend-Öffnung für Bereiche mit Schulferien-Option.", "Calendar or switch; enables weekend opening for areas with the school-holiday option."],
  summer_start: ["Sommer Beginn (TT.MM.)", "Summer start (DD.MM.)"],
  summer_end: ["Sommer Ende (TT.MM.)", "Summer end (DD.MM.)"],
  xmas_start: ["Weihnachtszeit Beginn (TT.MM.)", "Christmas start (DD.MM.)"],
  xmas_end: ["Weihnachtszeit Ende (TT.MM.)", "Christmas end (DD.MM.)"],
  brightness_entity: ["Helligkeitssensor", "Brightness sensor"],
  brightness_close: ["Schließen unter (abends)", "Close below (evening)"],
  brightness_open: ["Öffnen über (morgens)", "Open above (morning)"],
  brightness_delay: ["Mindestdauer", "Minimum duration", "So lange muss der Wert anliegen, bevor gefahren wird (gegen Wolken).", "How long the value must hold before moving (against clouds)."],
  warning_enabled: ["Auf amtliche Unwetterwarnungen reagieren", "React to official weather warnings", "Fährt Markisen ein und schließt Dachfenster, bevor Sturm, Gewitter, Hagel oder Starkregen da sind. Ausgeschaltet ändert sich nichts.", "Retracts awnings and closes roof windows before a storm, thunderstorm, hail or heavy rain arrives. Nothing changes while this is off."],
  warning_entities: ["Woher kommen die Warnungen?", "Where do the warnings come from?", "Sensoren von Deutscher Wetterdienst (DWD), MeteoAlarm oder GeoSphere Austria. Auch ein eigener Schalter oder Hagelsensor geht: Ist er an, gilt das als Warnung vor allem. NINA nennt die Art der Warnung nicht und wird deshalb nicht beachtet.", "Sensors of Deutscher Wetterdienst (DWD), MeteoAlarm or GeoSphere Austria. A helper or hail sensor of your own works too: on counts as a warning of everything. NINA does not tell the kind of warning and is therefore ignored."],
  warning_level: ["Reagieren ab", "React from", "Stufe 2 passt für die meisten: Ab hier warnt der Wetterdienst vor Sturmböen und starkem Gewitter. Stufe 1 löst oft schon bei Windböen aus.", "Level 2 suits most homes: from here on the weather service warns of gales and strong thunderstorms. Level 1 often reacts to mere gusts."],
  warning_lead: ["So lange vorher", "This long before", "Minuten vor dem gemeldeten Beginn. Beginnt die Warnung sofort, wird sofort gefahren.", "Minutes before the announced start. If the warning starts at once, the move starts at once."],
  warning_awnings: ["Markisen einfahren", "Retract awnings", "Einmal zu Beginn der Warnung, auch im Handbetrieb. Bis zum Ende fährt die Automatik sie nicht wieder aus.", "Once when the warning begins, also in manual mode. The automation does not extend them again until it ends."],
  warning_roofs: ["Dachfenster schließen", "Close roof windows", "Einmal zu Beginn der Warnung, auch im Handbetrieb. Danach öffnest du sie wieder selbst.", "Once when the warning begins, also in manual mode. Afterwards you open them again yourself."],
  open_notice: ["Offene Rollläden melden", "Report open shutters", "Meldet jeden Rollladen einmal, wenn er im Zeitraum offen steht. Schließverzögerung, Sommerregel und Alarme werden berücksichtigt.", "Reports each shutter once if it is open during this period. Close Delay, the summer rule and alarms are taken into account."],
  open_notice_from: ["Melden ab", "Report from"],
  open_notice_to: ["Melden bis", "Report until"],
  open_notice_delay: ["Erst melden nach", "Report after", "So lange muss der Rollladen im Zeitraum offen sein.", "The shutter has to be open this long during the period."],
  open_notice_targets: ["Benachrichtigen", "Notify", "Handys mit der Home-Assistant-App erhalten den Knopf „Jetzt schließen“. Ohne Auswahl erscheint die Meldung in Home Assistant.", "Phones with the Home Assistant app get a “Close now” button. Without a choice the message appears in Home Assistant."],
  open_notice_contacts: ["Auch offene Türen und Fenster melden", "Also report open doors and windows", "Meldet offene Kontakte hinter geschlossenen Rollläden. Gekippte Fenster zählen nicht.", "Reports open contacts behind closed shutters. Tilted windows do not count."],
  late_close_time: ["Spät schließen um", "Late close at", "Aussperrschutz und Schließverzögerung bleiben aktiv.", "Lockout protection and close delay still apply."],
  intermediate_close_time: ["Zwischenposition komplett schließen um", "Close intermediate position at"],
  min_minutes_since_move: ["Öffnen nur, wenn letzte Fahrt älter als", "Open only if last move older than"],
  wait_time: ["Fahrzeit / Wartezeit", "Travel / wait time", "Mindestens die Fahrzeit des Rollladens. Bewegungen in dieser Zeit gelten nicht als Handbetrieb.", "At least the shutter travel time. Moves during this time are not treated as manual."],
  position_tolerance: ["Positionstoleranz", "Position tolerance"],
  manual_round: ["Bekannte Höhen runden auf", "Round known heights to", "Wird von Hand auf eine konfigurierte Höhe gefahren, bleibt die Automatik aktiv.", "Moving by hand to a configured height keeps the automation active."],
  manual_reset: ["Handbetrieb endet", "Manual mode ends"],
  manual_timeout: ["Handbetrieb-Dauer", "Manual mode duration"],
  awning_wind_entity: ["Windsensor (Markisen)", "Wind sensor (awnings)", "Schalter/Binärsensor (an = Wind) oder Windgeschwindigkeit in km/h.", "Switch/binary sensor (on = wind) or wind speed in km/h."],
  awning_wind_speed: ["Einfahren ab Windgeschwindigkeit", "Retract from wind speed"],
  awning_rain_entity: ["Regensensor (Markisen)", "Rain sensor (awnings)", "An/Regen oder Regenmenge > 0 → Markisen fahren ein.", "On/rain or rain amount > 0 → awnings retract."],
  awning_temp_entity: ["Außentemperatur (Markisen)", "Outside temperature (awnings)"],
  awning_frost_temp: ["Einfahren bei Frost unter", "Retract on frost below", "−50 = aus.", "−50 = off."],
  awning_min_temp: ["Ausfahren erst ab", "Extend only from", "Zusätzlich zum Sonnenschutz: nur ausfahren, wenn es mindestens so warm ist. 0 = egal.", "On top of sun protection: only extend when at least this warm. 0 = ignore."],
  awning_retract_time: ["Abends einfahren um", "Retract in the evening at", "Danach bleiben Markisen bis Mitternacht eingefahren. 00:00 = aus (eingefahren wird dann mit dem Sonnenstand).", "Awnings then stay in until midnight. 00:00 = off (they then retract with the sun)."],
  garage_emergency_entities: ["Notfall-Öffner", "Emergency opener", "Z. B. Rauchmelder (auch mehrere). HÖCHSTE PRIORITÄT – überschreibt alles: Sobald einer auslöst, fährt das Garagentor auf jeden Fall ganz auf (Fluchtweg) – egal was sonst eingestellt ist, auch bei Handbetrieb, ausgeschaltetem Hauptschalter, Bedingungen oder Zeiten. Solange er aktiv ist, schließt das Tor nicht automatisch.", "E.g. smoke detectors (several possible). HIGHEST PRIORITY – overrides everything: as soon as one triggers, the garage door always opens fully (escape route) – no matter what else is set, even in manual mode, with the main switch off, conditions or times. While active the door never closes automatically."],
  garage_emergency_alarms: ["Notfall-Öffner auch bei Feueralarm und Notfall-Eingang", "Emergency opener also on fire alarm and emergency input", "Öffnet die Garagentore zusätzlich, wenn der Feueralarm oder der Notfall-Eingang (Alarme) auslöst – mit derselben höchsten Priorität.", "Also opens the garage doors when the fire alarm or the emergency input (Alarms) triggers – with the same highest priority."],
  garage_open_level: ["Öffnungshöhe", "Opening height", "So weit öffnet die Automatik das Tor (100 % = ganz auf). Nur bei Toren mit Positionsangabe; sonst fährt das Tor ganz auf.", "How far the automation opens the door (100% = fully). Only for doors that report a position; otherwise it opens fully."],
  garage_close_level: ["Schließhöhe", "Closing height", "Bis zu dieser Höhe schließt die Automatik das Tor (0 % = ganz zu). Nur bei Toren mit Positionsangabe; sonst schließt das Tor ganz.", "The automation closes the door down to this height (0% = fully closed). Only for doors that report a position; otherwise it closes fully."],
  garage_vent_level: ["Lüftungshöhe", "Vent height", "Der Lüften-Knopf fährt das Tor auf diese Höhe. Das „Automatisch schließen nach“ wartet dann; abends, bei „alle weg“ und per Bedingung wird trotzdem geschlossen. Braucht ein Tor mit Positionsangabe.", "The vent button moves the door to this height. \"Close automatically after\" then waits; closing in the evening, when everyone left or by condition still happens. Needs a door that reports a position."],
  garage_arrival_entities: ["Öffnen wenn jemand heimkommt", "Open when someone comes home", "Eine oder mehrere Personen: wechselt eine davon auf „zu Hause“, öffnet das Garagentor (sofern „Öffnen nur erlaubt, wenn“ erfüllt ist).", "One or more persons: when one of them changes to home, the garage door opens (if \"opening only allowed while\" is met)."],
  garage_open_mode: ["Öffnen per Bedingung", "Open by condition", "„Öffnen, wenn erfüllt“: Das Tor öffnet, sobald die Bedingung erfüllt wird. „Öffnen nur erlaubt, wenn“: automatisches Öffnen (z. B. bei Heimkehr) nur, solange sie erfüllt ist.", "\"Open when met\": the door opens as soon as the condition becomes true. \"Opening only allowed while\": automatic opening (e.g. on arrival) only while it is true."],
  garage_open_entity: ["Öffnen: Entität", "Open: entity"],
  garage_open_op: ["Öffnen: ist", "Open: is"],
  garage_open_value: ["Öffnen: Wert", "Open: value", "Für größer/kleiner/gleich, z. B. 24 oder home.", "For greater/less/equal, e.g. 24 or home."],
  garage_close_mode: ["Schließen per Bedingung", "Close by condition", "„Schließen, wenn erfüllt“: Das Tor schließt, sobald die Bedingung erfüllt wird. „Schließen nur erlaubt, wenn“: automatisches Schließen (Zeit, Dauer, alle weg) nur, solange sie erfüllt ist.", "\"Close when met\": the door closes as soon as the condition becomes true. \"Closing only allowed while\": automatic closing (time, duration, everyone left) only while it is true."],
  garage_close_entity: ["Schließen: Entität", "Close: entity"],
  garage_close_op: ["Schließen: ist", "Close: is"],
  garage_close_value: ["Schließen: Wert", "Close: value", "Für größer/kleiner/gleich, z. B. 24 oder home.", "For greater/less/equal, e.g. 24 or home."],
  garage_light_entity: ["Licht beim Öffnen", "Light when opening", "Wird eingeschaltet, sobald das Tor öffnet – auch per Hand oder Fernbedienung.", "Turned on as soon as the door opens – also by hand or remote."],
  garage_light_minutes: ["Licht an für (nach dem Öffnen)", "Light on for (after opening)", "So lange bleibt das Licht nach dem Öffnen an, dann geht es aus. 0 = bleibt an (bis zum Schließen, falls unten eingestellt).", "How long the light stays on after opening before it turns off. 0 = stays on (until closing, if set below)."],
  garage_light_off_on_close: ["Licht aus beim Schließen", "Light off when closing", "Schaltet das Licht aus, wenn das Tor zu ist – nach der Nachlaufzeit.", "Turns the light off once the door is closed – after the delay."],
  garage_light_close_delay: ["Nachlaufzeit nach dem Schließen", "Delay after closing", "So lange bleibt das Licht nach dem Schließen noch an. 0 = sofort aus.", "How long the light stays on after closing. 0 = off immediately."],
  awning_sun_end_elevation: ["Ausfahren endet unter Sonnenhöhe", "Extending ends below elevation", "Unter dieser Sonnenhöhe fahren Markisen ein (Schatten durch Nachbarhäuser oder Bäume).", "Below this sun elevation awnings retract (shade from buildings or trees)."],
  awning_emergency_entities: ["Notfall: einfahren", "Emergency: retract", "Z. B. Rauchmelder (auch mehrere). Höchste Priorität für Markisen: sie fahren sofort ein – auch bei Handbetrieb oder ausgeschaltetem Hauptschalter.", "E.g. smoke detectors (several possible). Highest priority for awnings: they retract at once – even in manual mode or with the main switch off."],
  awning_emergency_alarms: ["Auch bei Feueralarm und Notfall-Eingang der Rollläden einfahren", "Also retract on the shutters fire alarm and emergency input"],
  awning_wait_time: ["Fahrzeit / Wartezeit", "Travel / wait time", "Mindestens die Fahrzeit der Markise. Bewegungen in dieser Zeit gelten nicht als Handbetrieb.", "At least the awning travel time. Moves during this time are not treated as manual."],
  awning_position_tolerance: ["Positionstoleranz", "Position tolerance"],
  awning_manual_round: ["Bekannte Höhen runden auf", "Round known heights to", "Wird von Hand auf eine konfigurierte Höhe gefahren, bleibt die Automatik aktiv.", "Moving by hand to a configured height keeps the automation active."],
  awning_manual_reset: ["Handbetrieb endet", "Manual mode ends"],
  awning_manual_timeout: ["Handbetrieb-Dauer", "Manual mode duration"],
  garage_position_tolerance: ["Positionstoleranz", "Position tolerance", "So viel % Abweichung gilt noch als „erreicht“ (Öffnungs-, Schließ- und Lüftungshöhe).", "Deviation in % that still counts as reached (opening, closing and vent height)."],
  garage_auto_close_minutes: ["Automatisch schließen nach", "Close automatically after", "Wenn das Tor so lange offen steht. 0 = aus.", "When the door has been open this long. 0 = off."],
  garage_close_time: ["Abends schließen um", "Close in the evening at", "Schließt offene Garagentore zu dieser Uhrzeit. 00:00 = aus.", "Closes open garage doors at this time. 00:00 = off."],
  garage_presence_entity: ["Schließen wenn alle weg", "Close when everyone left", "Person, Gruppe oder Zone: wechselt sie auf abwesend/aus, schließen die Garagentore.", "Person, group or zone: when it changes to away/off, garage doors close."],
  emergency_entity: ["Notfall-Eingang", "Emergency input", "Z. B. Rauchmelder. Höchste Priorität: überschreibt Alarme, Handbetrieb und Hauptschalter für alle Rollläden. Markisen fahren ein.", "E.g. smoke detector. Highest priority: overrides alarms, manual mode and the main switch for all shutters. Awnings retract."],
  emergency_level: ["Notfall-Position", "Emergency position", "100 % = ganz offen (Fluchtweg).", "100% = fully open (escape route)."],
  brightness_open_from: ["Helligkeit öffnet ab", "Brightness opens from"],
  brightness_close_from: ["Helligkeit schließt ab", "Brightness closes from", "Davor wird nur geöffnet, danach nur geschlossen.", "Before this time only opening, after it only closing."],
  command_gap: ["Mindestabstand zwischen Fahrbefehlen", "Minimum gap between commands", "Gilt für alle Rollläden zusammen – nie mehrere Funkbefehle gleichzeitig (Homematic IP Duty-Cycle).", "Applies to all shutters together – never several radio commands at once (Homematic IP duty cycle)."],
  random_offset: ["Anwesenheitssimulation ±", "Presence simulation ±", "Verschiebt die Fahrzeiten täglich zufällig um bis zu so viele Minuten. 0 = aus.", "Shifts the times randomly each day by up to this many minutes. 0 = off."],
  random_only_vacation: ["Simulation nur, wenn verreist", "Simulation only while travelling"],
  panel_theme: ["Design des Panels", "Panel design", "Dunkel: das Captain-Design mit Bernstein-Akzenten · Hell: helle Flächen, gleiche Anordnung · Automatisch: folgt dem Hell/Dunkel-Modus von Home Assistant. Gilt für alle Geräte.", "Dark: the Captain design with amber accents · Light: light surfaces, same layout · Automatic: follows the Home Assistant light/dark mode. Applies on every device."],
  accent: ["Akzentfarbe", "Accent colour", "Farbe für Panel und Dashboard-Karte. „Home Assistant“ = Farbe deines Themes.", "Colour for panel and dashboard card. 'Home Assistant' = your theme colour."],
  forecast_entity: ["Vorhersage-Entität", "Forecast entity", "Wetter-Entität mit Tagesvorhersage für „Nur wenn heute erwartet ab“. Leer = Wetter-Entität oben.", "Weather entity with a daily forecast for 'Only if today's forecast reaches'. Empty = weather entity above."],
  weather_entity: ["Wetter-Entität", "Weather entity", "Zeigt Regen, Schnee und Wolken im Fenster von Panel und Karte.", "Shows rain, snow and clouds in the window of panel and card."],
  frost_temp_entity: ["Frost: Temperatursensor", "Frost: temperature sensor", "Außentemperatur für Frostschutz und Frostsperre (Sensor oder Wetter-Entität).", "Outside temperature for frost protection and frost lock (sensor or weather entity)."],
  frost_protect_below: ["Frostschutz wenn kälter als", "Frost protection when colder than", "Darunter gilt der Frost-Alarm wie über den Frost-Auslöser: Rollläden mit Alarm Frost fahren abends auf die Frost-Höhe, Rollläden mit Frost-Öffnungshöhe öffnen morgens nur so weit. Aus erst wieder 1 °C darüber. −50 = aus.", "Below this the frost alarm is active, like with the frost trigger: shutters with the frost alarm close to the frost position, shutters with a frost opening position only open that far. Off again 1 °C above. −50 = off."],
  frost_lock_below: ["Frostsperre wenn kälter als", "Frost lock when colder than", "Darunter fahren Rollläden mit „Frostsperre“ gar nicht mehr automatisch (festgefroren). Bedienung von Hand bleibt möglich. −50 = aus.", "Below this, shutters with 'Frost lock' are no longer moved automatically (frozen). Manual control still works. −50 = off."],
  roof_window_rain_entity: ["Regensensor (Dachfenster)", "Rain sensor (roof windows)", "An/Regen oder Regenmenge > 0 → Dachfenster schließen – auch bei Handbetrieb und ausgeschaltetem Hauptschalter.", "On/rain or rain amount > 0 → roof windows close – also in manual mode and with the main switch off."],
  roof_window_wind_entity: ["Windsensor (Dachfenster)", "Wind sensor (roof windows)", "Schalter/Binärsensor (an = Wind) oder Windgeschwindigkeit in km/h.", "Switch/binary sensor (on = wind) or wind speed in km/h."],
  roof_window_wind_speed: ["Schließen ab Windgeschwindigkeit", "Close from wind speed"],
  roof_window_vent_level: ["Lüftungshöhe", "Vent position", "Der Lüften-Knopf öffnet die Dachfenster so weit. Bei Regen oder Wind nicht.", "The vent button opens the roof windows this far. Not in rain or wind."],
  roof_window_auto_close_minutes: ["Automatisch schließen nach", "Close automatically after", "Wenn ein Dachfenster so lange offen ist. 0 = aus.", "When a roof window has been open this long. 0 = off."],
  roof_window_close_time: ["Abends schließen um", "Close in the evening at", "Schließt offene Dachfenster zu dieser Uhrzeit. 00:00 = aus.", "Closes open roof windows at this time. 00:00 = off."],
  roof_window_wait_time: ["Fahrzeit / Wartezeit", "Travel / wait time", "Mindestens die Fahrzeit des Dachfensters.", "At least the travel time of the roof window."],
  roof_window_position_tolerance: ["Positionstoleranz", "Position tolerance"],
};
const ALARM_NAMES = { fire: ["Feuer", "Fire"], rain: ["Regen", "Rain"], wind1: ["Wind Stufe 1", "Wind level 1"], wind2: ["Wind Stufe 2", "Wind level 2"], frost: ["Frost", "Frost"] };
for (const [a, [de, en]] of Object.entries(ALARM_NAMES)) {
  GLOBAL[`alarm_${a}_entity`] = [`${de}: Auslöser`, `${en}: trigger`];
  GLOBAL[`alarm_${a}_level`] = [`${de}: Höhe`, `${en}: position`];
}

const SHUTTER = {
  solar_shutter:["Hitze- und Blendschutz","Heat and glare protection",...solarHelp],
  day_shutter:["Tagessteuerung","Daily control","Im Shutter-Captain-Panel am Rollladen einrichten. Hier optional als Konfigurationsobjekt.","Use the shutter editor in the Shutter Captain panel. Optional configuration object here."],
  name: ["Name", "Name", "Leer = Name der Rollladen-Entität.", "Empty = name of the cover entity."],
  cover_entity: ["Rollladen", "Cover"],
  up_mode: ["Öffnen nach", "Open by"],
  down_mode: ["Schließen nach", "Close by"],
  area: ["Bereich (Gruppe)", "Area (group)", "In welcher Bereichs-Gruppe der Rollladen steuerbar ist. Automatisch = aus „Öffnen/Schließen nach“.", "Which area group the shutter belongs to. Automatic = taken from 'Open/Close by'."],
  open_level: ["Höhe offen", "Open position", "Home Assistant: 100 % = ganz offen.", "Home Assistant: 100% = fully open."],
  close_level: ["Höhe geschlossen", "Closed position"],
  elevation: ["Sonnenhöhe für Modus „Sonnenhöhe“", "Elevation for 'Sun elevation' mode"],
  window_entity: ["Fenster-/Türkontakt", "Window/door contact"],
  tilt_entity: ["Kipp-Kontakt (optional)", "Tilt contact (optional)", "Separater Sensor für „gekippt“. Sensoren mit Zustand „tilted“ werden auch erkannt.", "Separate sensor for 'tilted'. Sensors with state 'tilted' are detected too."],
  window_profile: ["Tür-/Fensterverhalten", "Door/window behaviour", "Terrassentür: beim Öffnen hoch, solange offen nie runter, nach dem Schließen zurück zur Automatik · Lüftungsfenster: beim Öffnen/Kippen auf Lüftungshöhe, abends erst zu und dann auf Lüftungshöhe · Nur Schutz: keine Reaktion, aber solange offen nie runter · Eigene: die Einzelfelder unten.", "Terrace door: up when opened, never down while open, back to automation after closing · Vent window: vent position when opened/tilted, at night first closed then vent position · Protection only: no reaction, but never down while open · Custom: the single fields below."],
  window_action: ["Fahren bei Fensteränderung", "Move on window change"],
  window_open_level: ["Höhe bei offenem Fenster", "Position when window open"],
  window_tilt_level: ["Höhe bei gekipptem Fenster", "Position when window tilted"],
  lockout: ["Aussperrschutz: erlaubt bei offenem Fenster", "Lockout: allowed while window open", "Welche Richtung die Automatik fahren darf, solange Fenster/Tür offen ist.", "Which direction the automation may move while the window/door is open."],
  vent_on_close: ["Lüftungshöhe beim Schließen", "Vent position when closing", "Bei offenem Fenster erst ganz schließen, dann auf die Fensterhöhe fahren.", "With an open window, close fully first, then move to the window position."],
  drive_after_close: ["Nach Schließen des Fensters nachfahren", "Catch up after window closes"],
  window_open_delay: ["Verzögerung bei Öffnen", "Delay on opening"],
  window_close_delay: ["Verzögerung bei Schließen", "Delay on closing"],
  sun_mode: ["Sonnenschutz-Auslöser", "Sun protection trigger", "Alle gewählten Auslöser müssen aktiv sein. Ein Lichtsensor wird zusätzlich UND-verknüpft.", "All selected triggers must be active. A light sensor is ANDed on top."],
  sun_level: ["Höhe Sonnenschutz", "Sun protection position"],
  sun_tilt: ["Lamellenwinkel im Sonnenschutz", "Slat tilt in sun protection", "Für Jalousien mit Lamellen. −1 = nicht verstellen.", "For venetian blinds. −1 = do not change."],
  azimuth: ["Fensterausrichtung", "Window orientation", "Vom Fenster gerade nach draußen blicken. Eine Himmelsrichtung wählen oder den genauen Winkel eingeben.", "Face straight out of the window. Choose a compass direction or enter the exact angle."],
  azimuth_range: ["± Bereich", "± range", "Ost mit ±45° erfasst Sonnenrichtungen von 45° bis 135°.", "East with ±45° covers solar directions from 45° to 135°."],
  out_temp_entity: ["Außentemperatur", "Outside temperature"],
  out_temp_setpoint: ["Außentemperatur ab", "Outside temperature from"],
  out_temp_hyst: ["Hysterese außen", "Hysteresis outside"],
  in_temp_entity: ["Innentemperatur", "Inside temperature"],
  in_temp_setpoint: ["Innentemperatur ab", "Inside temperature from"],
  in_temp_hyst: ["Hysterese innen", "Hysteresis inside"],
  light_entity: ["Lichtsensor (optional)", "Light sensor (optional)"],
  light_setpoint: ["Licht ab", "Light from"],
  light_hyst: ["Hysterese Licht", "Hysteresis light", "Beispiel: 30.000 lx und 40 % → aktiv bis unter 18.000 lx.", "Example: 30,000 lx and 40% → active until below 18,000 lx."],
  keep_sun: ["Im Sonnenschutz halten bis abends", "Keep sun protection until evening"],
  sun_end_delay: ["Verzögerung Sonnenschutz-Ende", "Sun protection end delay"],
  heat_protection: ["Hitzeschutz (ganz schließen)", "Heat protection (close fully)"],
  heat_temp: ["Hitzeschutz ab", "Heat protection from"],
  late_close: ["Spät schließen", "Late close"],
  open_notice_skip: ["Nicht als „noch offen“ melden", "Leave out of the “still open” reminder", "Gilt für die Erinnerung unter Einstellungen → Rollläden → Meldung „noch offen“.", "Applies to the reminder under Settings → Shutters → “Still open” reminder."],
  delay_enabled: ["Schließverzögerung aktivieren", "Enable close delay", "Hält die aktuelle Position ab dem regulären Schließimpuls. Ein Rollladen im Handbetrieb wartet mit und schließt danach auch, wenn der Handbetrieb beim nächsten Zeitereignis endet. Soll er über Nacht offen bleiben, tippe auf „Manuell“. Sicherheit hat Vorrang.", "Hold the current position from the regular closing trigger. A shutter in manual mode waits as well and then closes, too, if manual mode ends at the next scheduled event. Tap “Manual” to leave it open overnight. Safety takes priority."],
  delay_mode: ["Offen halten bei", "Hold open when"],
  delay_entity: ["Entität zum Offenhalten", "Hold entity", "Zum Beispiel die Weihnachtsbeleuchtung. Ein unbekannter Zustand zählt nicht als aktiv.", "For example, the Christmas lights. Unknown states do not count as active."],
  delay_people: ["Anwesenheit erkennen über", "Presence sources", "Personen, Tracker, Gruppen, Zonen, Belegungssensoren oder mehrere Auswahllisten (input_select, select) wählen.", "Select people, trackers, groups, zones, occupancy sensors or multiple dropdowns (input_select, select)."],
  delay_mapping: ["Zustandszuordnung", "State mapping", "Jede Option einzeln zuordnen. Ignorierte und neue Optionen zählen als unbekannt und lösen keine Heimkehr aus.", "Assign each option individually. Ignored and new options are unknown and cannot trigger an arrival."],
  delay_match: ["Anwesenheit gilt für", "Presence requires"],
  delay_latest: ["Spätestens schließen", "Latest closing time", "Zeiten vor 12 Uhr gelten für den Folgemorgen. Eine Sperre kann die Fahrt verhindern.", "Times before noon refer to the following morning. A safety lock can prevent movement."],
  delay_minutes: ["Nachlauf nach Ende der Bedingung", "Delay after hold ends", "0 schließt sofort. Bei erneuter Aktivität beginnt die Wartezeit von vorn.", "0 closes immediately. Renewed activity resets the countdown."],
  delay_period: ["Gültiger Zeitraum", "Active period", "Verwendet die Zeiträume aus den Einstellungen.", "Uses the seasons defined in settings."],
  delay_reopen: ["Bei Heimkehr wieder öffnen", "Reopen on arrival", "Nur nach eigener automatischer Schließung, nach Sonnenuntergang und vor der Frist. Die Haltebedingung muss erfüllt sein.", "Only after this automation closed the shutter, after sunset and before the deadline. The hold condition must be met."],
  delay_level: ["Öffnung bei Heimkehr", "Opening on arrival"],
  close1_entity: ["Stufe 1: auch schließen wenn an", "Stage 1: also close when on", "Z. B. Licht an. Schließt zusätzlich zur Zeit-/Helligkeitsautomatik.", "E.g. a light turning on. Closes in addition to the time/brightness automation."],
  close1_from: ["Stufe 1 per Entität frühestens ab", "Stage 1 by entity not before"],
  close2_enabled: ["Zweite Schließstufe (Nacht)", "Second closing stage (night)", "Fährt nach dem vollständigen Schließen (Stufe 1) auf eine zweite Höhe/Lamellenstellung – nur bei Automatik an, ohne Sperre und mit geschlossenem Fenster.", "After a full close (stage 1) moves to a second position/slat angle – only with automation on, no lock and the window closed."],
  close2_level: ["Stufe 2: Höhe", "Stage 2: position"],
  close2_tilt: ["Stufe 2: Lamellenwinkel", "Stage 2: slat tilt", "−1 = nicht verstellen.", "−1 = do not change."],
  close2_lux: ["Stufe 2 bei Helligkeit unter", "Stage 2 when brightness below", "0 = nicht über Helligkeit.", "0 = not by brightness."],
  close2_lux_entity: ["Stufe 2: Helligkeitssensor", "Stage 2: brightness sensor", "Leer = globaler Helligkeitssensor.", "Empty = global brightness sensor."],
  close2_lux_minutes: ["Stufe 2: so lange darunter", "Stage 2: below for"],
  close2_entity: ["Stufe 2 auch wenn an", "Stage 2 also when on"],
  close2_from: ["Stufe 2 ab Uhrzeit", "Stage 2 from time", "Auslöser Uhrzeit. 00:00 = kein Zeit-Auslöser.", "Time trigger. 00:00 = no time trigger."],
  close2_logic: ["Stufe 2: Verknüpfung der Auslöser", "Stage 2: combine triggers", "UND: alle eingestellten Auslöser (Helligkeit, Uhrzeit, Entität) müssen zutreffen · ODER: einer reicht. Ohne Auslöser fährt Stufe 2 nie.", "AND: all configured triggers (brightness, time, entity) must apply · OR: one is enough. Without a trigger stage 2 never runs."],
  open2_enabled: ["Zweite Öffnungsstufe (morgens)", "Second opening stage (morning)", "Morgens erst nur auf eine Teilhöhe, später ganz öffnen – per Helligkeit, Uhrzeit oder Entität. Ohne Auslöser wird gleich ganz geöffnet.", "In the morning first only to a partial position, fully open later – by brightness, time or entity. Without a trigger it opens fully at once."],
  open1_level: ["Öffnungsstufe 1: Höhe", "Opening stage 1: position"],
  open2_lux: ["Ganz öffnen bei Helligkeit über", "Fully open when brightness above", "0 = nicht über Helligkeit.", "0 = not by brightness."],
  open2_lux_entity: ["Öffnungsstufe 2: Helligkeitssensor", "Opening stage 2: brightness sensor", "Leer = globaler Helligkeitssensor.", "Empty = global brightness sensor."],
  open2_lux_minutes: ["Öffnungsstufe 2: so lange darüber", "Opening stage 2: above for"],
  open2_entity: ["Ganz öffnen wenn an", "Fully open when on"],
  open2_from: ["Ganz öffnen ab Uhrzeit", "Fully open from time", "00:00 = kein Zeit-Auslöser.", "00:00 = no time trigger."],
  open2_logic: ["Öffnungsstufe 2: Verknüpfung", "Opening stage 2: combine triggers"],
  privacy_level: ["Sichtschutz-Höhe", "Privacy position", "Knopf und Dienst „Sichtschutz“ – gehalten bis zum nächsten Zeitereignis.", "Button and service 'Privacy' – held until the next scheduled event."],
  my_level: ["My-Position", "My position", "Lieblingshöhe für Knopf und Dienst „My-Position“ – gehalten bis zum nächsten Zeitereignis.", "Favourite position for the 'My position' button and service – held until the next scheduled event."],
  frost_open_level: ["Bei Frost nur öffnen bis", "On frost only open to", "Solange Frost aktiv ist (Frost-Auslöser oder Temperatur), öffnet die Automatik nur bis zu dieser Höhe. −1 = aus.", "While frost is active (frost trigger or temperature) the automation only opens up to this position. −1 = off."],
  frost_lock: ["Frostsperre", "Frost lock", "Unter der Frostsperre-Temperatur (Einstellungen → Alarme) fährt dieser Rollladen gar nicht automatisch – schützt festgefrorene Panzer und Motoren.", "Below the frost lock temperature (Settings → Alarms) this shutter is not moved automatically at all – protects frozen curtains and motors."],
  insect_enabled: ["Insektenschutz", "Insect protection", "Einmal am Tag kurz ganz hoch und zurück auf die vorige Position (mit Lamellen) – vertreibt Insekten aus dem Rollladenkasten. Entfällt, wenn der Rollladen an dem Tag schon ganz oben war. Wartet bei offenem Fenster, Sperre, Alarm, Frost oder Automatik aus.", "Once a day briefly fully up and back to the previous position (slats included) – drives insects out of the shutter box. Skipped when the shutter was fully up that day. Waits while the window is open, a lock, alarm or frost is active or the automation is off."],
  insect_from: ["Insektenschutz ab", "Insect protection from"],
  insect_to: ["Insektenschutz bis", "Insect protection until"],
  insect_temp_entity: ["Insektenschutz: Temperatursensor", "Insect protection: temperature sensor", "Leer = ohne Temperatur.", "Empty = no temperature check."],
  insect_min_temp: ["Insektenschutz erst ab", "Insect protection only from"],
  insect_entity: ["Insektenschutz nur wenn an", "Insect protection only when on", "Optionale Bedingung, z. B. ein Schalter „Sommer“.", "Optional condition, e.g. a 'summer' switch."],
  garage_switch_entity: ["Tor-Schalter (Impuls)", "Door switch (impulse)", "Optional: Schalter, Taster oder Relais, der das Tor bewegt (z. B. Shelly mit Auto-Aus). Shutter Captain löst dann einen Impuls aus statt den Cover-Befehl; die Position kommt weiter vom Cover oben.", "Optional: switch, button or relay that moves the door (e.g. Shelly with auto-off). Shutter Captain then sends an impulse instead of the cover command; the position still comes from the cover above."],
  device_type: ["Gerät", "Device", "Markise: Wind- und Regenalarm fahren sie in die Geschlossen-Position (eingefahren).", "Awning: wind and rain alarms move it to the closed (retracted) position."],
  open_tilt: ["Lamellenwinkel offen", "Slat tilt open", "−1 = nicht verstellen.", "−1 = do not change."],
  close_tilt: ["Lamellenwinkel geschlossen", "Slat tilt closed", "−1 = nicht verstellen.", "−1 = do not change."],
  vent_level: ["Höhe für den Lüften-Knopf", "Position for the vent button"],
  sun_start_delay: ["Sonnenschutz erst nach", "Start sun protection after", "So lange muss die Sonne anhaltend scheinen – gegen Hoch und Runter bei Wolken.", "Sun must shine this long without a break – avoids up and down with passing clouds."],
  sun_month_from: ["Sonnenschutz ab Monat", "Sun protection from month", "1–12. Über den Jahreswechsel möglich, z. B. 4 bis 9. Im Winter bleibt die Sonne so drin.", "1–12, may wrap the new year, e.g. 4 to 9. Keeps winter sun inside."],
  sun_month_to: ["bis Monat", "to month"],
  forecast_temp: ["Nur wenn heute erwartet ab", "Only if today's forecast reaches", "Höchsttemperatur der Wettervorhersage (Wetter-Entität unter Einstellungen → Darstellung). 0 = egal.", "Maximum temperature of the weather forecast (weather entity under Settings → Appearance). 0 = ignore."],
  weather_conditions: ["Nur bei Wetterlage", "Only with weather", "Leer = egal. Sonst muss das aktuelle Wetter eine der gewählten Lagen sein.", "Empty = ignore. Otherwise the current weather must be one of these."],
  cond_mode: ["Eigene Bedingung wirkt auf", "Own condition controls", "Sonnenschutz nur wenn erfüllt · abends nur bis zur Höhe unten · nicht schließen · nicht öffnen.", "Sun protection only when met · evening close only to the level below · don't close · don't open."],
  cond_logic: ["Verknüpfung", "Combine"],
  cond1_entity: ["Bedingung 1: Entität", "Condition 1: entity"],
  cond1_op: ["Bedingung 1: ist", "Condition 1: is"],
  cond1_value: ["Bedingung 1: Wert", "Condition 1: value", "Für größer/kleiner/gleich, z. B. 24 oder home.", "For greater/less/equal, e.g. 24 or home."],
  cond2_entity: ["Bedingung 2: Entität", "Condition 2: entity"],
  cond2_op: ["Bedingung 2: ist", "Condition 2: is"],
  cond2_value: ["Bedingung 2: Wert", "Condition 2: value"],
  cond_level: ["Höhe bei „nur halb schließen“", "Level for 'close only partly'"],
  lamp_entity: ["Licht beim Schließen", "Light when closing", "Wird beim automatischen Schließen eingeschaltet und beim Öffnen wieder aus.", "Turned on with automatic closing and off again when opening."],
  lamp_brightness: ["Helligkeit des Lichts", "Light brightness"],
  summer_no_close: ["Im Sommer nicht schließen", "Do not close in summer"],
  xmas: ["Weihnachtshöhe verwenden", "Use Christmas position"],
  xmas_level: ["Höhe zur Weihnachtszeit", "Christmas position"],
  intermediate: ["Erst Zwischenposition, später ganz", "Intermediate first, fully later"],
  intermediate_level: ["Höhe Zwischenposition", "Intermediate position"],
  privacy_entity: ["Sichtschutz-Entität", "Privacy entity", "Z. B. Licht oder Belegung im Bad. Solange sie an ist, steht der Rollladen auf der Sichtschutz-Höhe (Positionen) – das hat Vorrang vor Öffnen, Sonnenschutz und Öffnungsstufen; abends schließt er trotzdem. Danach fährt er dorthin, wo die Automatik ihn jetzt haben will. Dienste und Befehle fahren wie verlangt.", "E.g. a bathroom light or occupancy. While it is on the shutter stays at the privacy position (Positions) – this has priority over opening, sun protection and opening stages; it still closes in the evening. Afterwards it goes where the automation wants it now. Services and commands move as asked."],
  privacy_invert: ["Sichtschutz: Bedeutung umkehren", "Privacy: invert", "Sichtschutz, solange die Entität aus ist.", "Privacy while the entity is off."],
  privacy_keep_height: ["Sichtschutz: Höhe unverändert", "Privacy: keep height", "Nur die Lamellen drehen (Raffstore).", "Only turn the slats (venetian blind)."],
  privacy_tilt: ["Sichtschutz: Lamellenwinkel", "Privacy: slat tilt", "Gilt auch für den Sichtschutz-Knopf. −1 = nicht verstellen.", "Also used by the privacy button. −1 = do not change."],
  privacy_sun: ["Eigene Stellung, wenn die Sonne vor dem Fenster steht", "Own position while the sun is in front of the window", "Gerechnet mit Fensterausrichtung und ± Bereich des Sonnenschutzes.", "Uses the window orientation and ± range of the sun protection."],
  privacy_sun_level: ["Sichtschutz bei Sonne: Höhe", "Privacy with sun: position"],
  privacy_sun_tilt: ["Sichtschutz bei Sonne: Lamellenwinkel", "Privacy with sun: slat tilt", "−1 = nicht verstellen.", "−1 = do not change."],
  privacy2_entity: ["Zweite Sichtschutz-Stufe: Entität", "Second privacy stage: entity", "Hat Vorrang vor der ersten Stufe, z. B. Baden = ganz zu. Geht sie aus und die erste ist noch an, gilt wieder die erste. Funktioniert auch ohne erste Stufe.", "Has priority over the first stage, e.g. bathing = fully closed. When it turns off while the first is still on, the first applies again. Works without the first stage too."],
  privacy2_level: ["Zweite Stufe: Höhe", "Second stage: position"],
  privacy2_tilt: ["Zweite Stufe: Lamellenwinkel", "Second stage: slat tilt", "−1 = nicht verstellen.", "−1 = do not change."],
  lock_entity: ["Sperr-Entität", "Lock entity", "Z. B. „Fenster putzen“ oder die Sperre eines KNX-Aktors. Solange sie an ist, schickt Shutter Captain diesem Rollladen keinen automatischen Befehl. Von Hand, per Knopf und Dienst geht alles; Notfall, Feueralarm und der Wind-/Regen-/Frostschutz der Markisen fahren trotzdem.", "E.g. 'window cleaning' or the lock of a KNX actuator. While it is on, Shutter Captain sends no automatic command to this shutter. Manual control, buttons and services still work; emergency, fire alarm and the awning wind/rain/frost protection still move."],
  lock_catch_up: ["Nach der Sperre nachholen", "Catch up after the lock", "Eine zurückgehaltene Fahrt wird einmal nachgeholt, sobald die Sperre endet und das Fenster zu ist. Aus = der Rollladen bleibt stehen.", "A move held back is caught up once when the lock ends and the window is closed. Off = the shutter stays where it is."],
  verify_move: ["Fahrten prüfen", "Check moves", "Nach der Fahrzeit wird geprüft, ob die Höhe erreicht ist; sonst wird der Befehl wiederholt (gegen verschluckte Funkbefehle). Wird der Rollladen während der Fahrt von Hand gestoppt, fährt er weiter.", "After the travel time it checks whether the position was reached; otherwise the command is sent again (against lost radio commands). A shutter stopped by hand while moving continues."],
  verify_retries: ["Wiederholungen", "Retries"],
  no_position: ["Antrieb meldet keine Position", "Drive reports no position", "Für Funk ohne Rückmeldung (Somfy RTS u. a.): Shutter Captain merkt sich die zuletzt gesendete Höhe. Handbetrieb wird dann nicht erkannt.", "For one-way radio (Somfy RTS etc.): Shutter Captain remembers the position it sent last. Manual moves are then not detected."],
  my_button_entity: ["My-Knopf des Antriebs", "My button of the drive", "Taster/Szene, der die am Motor angelernte My-Stellung anfährt. Wird für die My-Position genutzt und – bei Antrieben ohne Positionsangabe oder Rückmeldung – für Ziele bis 15 % neben der My-Position (z. B. Sonnenschutz).", "Button/scene that moves to the My position taught to the motor. Used for the My position and – for drives without positions or feedback – for targets up to 15% from the My position (e.g. sun protection)."],
  open_keep_height: ["Offen: Höhe unverändert", "Open: keep height", "Nur die Lamellen fahren auf „Lamellenwinkel offen“ – für Raffstores, die den ganzen Tag unten stehen.", "Only the slats move to 'Slat tilt open' – for venetian blinds that stay down all day."],
  close_keep_height: ["Geschlossen: Höhe unverändert", "Closed: keep height", "Nur die Lamellen fahren auf „Lamellenwinkel geschlossen“.", "Only the slats move to 'Slat tilt closed'."],
  sun_keep_height: ["Sonnenschutz: Höhe unverändert", "Sun protection: keep height", "Nur die Lamellen fahren auf den Winkel im Sonnenschutz.", "Only the slats move to the sun protection tilt."],
  tilt_after_height: ["Lamellen erst nach erreichter Höhe senden", "Send slats only once the height is reached", "Viele KNX-Aktoren setzen den Winkel nach einer Höhenfahrt zurück. Spätestens nach 3 Minuten wird der Winkel trotzdem gesendet.", "Many KNX actuators reset the angle after a height move. The angle is sent after 3 minutes at the latest."],
};
for (const [a, [de, en]] of Object.entries(ALARM_NAMES)) SHUTTER[`alarm_${a}`] = [`Alarm ${de}`, `${en} alarm`];
SHUTTER.hail_action = ["Bei Hagelwarnung", "On a hail warning",
  "Hochfahren schont den Rollladen, weil Lamellen leicht verbeulen. Herunterfahren schützt das Glas. Im Zweifel gilt die Empfehlung des Herstellers. Gilt auch nachts und im Handbetrieb; Öffnen oder Schließen von dir hat Vorrang. Braucht die Warnungen unter Einstellungen → Unwetter.",
  "Raising protects the shutter, because slats dent easily. Lowering protects the glass. If in doubt, follow the manufacturer. Also applies at night and in manual mode; your own open or close command wins. Needs the warnings under Settings → Storms."];

const SELECTORS = {
  warning_level: { 1: ["Stufe 1: jede Warnung", "Level 1: every warning"], 2: ["Stufe 2: markantes Wetter (empfohlen)", "Level 2: significant weather (recommended)"], 3: ["Stufe 3: Unwetter", "Level 3: severe weather"], 4: ["Stufe 4: extremes Unwetter", "Level 4: extreme weather"] },
  hail_action: { off: ["Nichts tun", "Do nothing"], up: ["Hochfahren (schützt den Rollladen)", "Raise (protects the shutter)"], down: ["Herunterfahren (schützt das Glas)", "Lower (protects the glass)"] },
  delay_mode: {entity:["Entität aktiv","Entity active"],presence:["Anwesenheit","Presence"],and:["Entität UND Anwesenheit","Entity AND presence"],or:["Entität ODER Anwesenheit","Entity OR presence"]},
  delay_match: {any:["Mindestens eine Quelle","Any source"],all:["Alle Quellen","All sources"]},
  delay_period: {always:["Ganzjährig","All year"],xmas:["Nur Weihnachtszeit","Christmas only"],summer:["Nur Sommer","Summer only"]},
  mode: { time: ["Nur Zeit", "Time only"], sun: ["Sonnenauf-/-untergang", "Sunrise/sunset"], golden_hour: ["Golden Hour", "Golden hour"] },
  drive: {
    off: ["Aus", "Off"], living: ["Wohnbereich", "Living area"], sleep: ["Schlafbereich", "Sleeping area"], children: ["Kinderbereich", "Children's area"],
    living_auto: ["Wohnbereich (Automatik-Schalter)", "Living area (auto switch)"], sleep_auto: ["Schlafbereich (Automatik-Schalter)", "Sleeping area (auto switch)"], children_auto: ["Kinderbereich (Automatik-Schalter)", "Children's area (auto switch)"],
    sun: ["Sonnenauf-/-untergang", "Sunrise/sunset"], elevation: ["Sonnenhöhe", "Sun elevation"], golden_hour: ["Golden Hour", "Golden hour"], brightness: ["Helligkeitssensor", "Brightness sensor"], manual: ["Nur manuell", "Manual only"],
  },
  window_profile: { terrace_door: ["Terrassentür", "Terrace door"], vent_window: ["Lüftungsfenster", "Vent window"], protect_only: ["Nur Schutz", "Protection only"], custom: ["Eigene Einstellung", "Custom"] },
  window_action: { off: ["Aus", "Off"], open: ["Öffnen", "Open"], close: ["Schließen", "Close"], open_close: ["Öffnen und Schließen", "Open and close"] },
  lockout: { off: ["Nichts (komplett gesperrt)", "Nothing (fully locked)"], open: ["Nur Öffnen", "Opening only"], close: ["Nur Schließen", "Closing only"], open_close: ["Öffnen und Schließen", "Opening and closing"] },
  sun_mode: {
    off: ["Aus", "Off"], in_out_temp: ["Innen- & Außentemperatur", "Inside & outside temperature"], azimuth: ["Sonnenstand", "Sun position"], all: ["Temperaturen & Sonnenstand", "Temperatures & sun position"],
    out_temp_azimuth: ["Außentemperatur & Sonnenstand", "Outside temperature & sun position"], out_temp: ["Nur Außentemperatur", "Outside temperature only"], in_temp: ["Nur Innentemperatur", "Inside temperature only"],
  },
  manual_round: { 0: ["Nicht runden", "No rounding"], 5: ["5 %", "5%"], 10: ["10 %", "10%"] },
  area: { auto: ["Automatisch", "Automatic"], living: ["Wohnbereich", "Living area"], sleep: ["Schlafbereich", "Sleeping area"], children: ["Kinderbereich", "Children's area"], none: ["Keiner", "None"] },
  panel_theme: { dark: ["Dunkel (Captain)", "Dark (Captain)"], light: ["Hell", "Light"], auto: ["Automatisch – wie Home Assistant", "Automatic – like Home Assistant"] },
  accent: { ha: ["Home Assistant", "Home Assistant"], amber: ["Bernstein", "Amber"], indigo: ["Indigo", "Indigo"], teal: ["Petrol", "Teal"], ocean: ["Ozean", "Ocean"], forest: ["Wald", "Forest"], rose: ["Rose", "Rose"] },
  device_type: { shutter: ["Rollladen / Jalousie", "Shutter / blind"], awning: ["Markise", "Awning"], garage: ["Garagentor / Tor", "Garage door / gate"], roof_window: ["Dachfenster", "Roof window"] },
  cond_mode: { off: ["Aus", "Off"], sun: ["Sonnenschutz nur wenn erfüllt", "Sun protection only when met"], half_close: ["Abends nur teilweise schließen", "Evening: close only partly"], no_close: ["Nicht automatisch schließen", "Don't close automatically"], no_open: ["Nicht automatisch öffnen", "Don't open automatically"] },
  garage_open_mode: { off: ["Aus", "Off"], trigger: ["Öffnen, wenn erfüllt", "Open when met"], allow: ["Öffnen nur erlaubt, wenn", "Opening only allowed while"] },
  garage_close_mode: { off: ["Aus", "Off"], trigger: ["Schließen, wenn erfüllt", "Close when met"], allow: ["Schließen nur erlaubt, wenn", "Closing only allowed while"] },
  cond_logic: { and: ["Alle erfüllt (UND)", "All met (AND)"], or: ["Eine erfüllt (ODER)", "Any met (OR)"] },
  cond_op: { on: ["an / offen / zu Hause", "on / open / home"], off: ["aus / zu / abwesend", "off / closed / away"], gt: ["größer als", "greater than"], lt: ["kleiner als", "less than"], eq: ["gleich", "equal to"], ne: ["ungleich", "not equal to"] },
  weather_conditions: { sunny: ["Sonnig", "Sunny"], "clear-night": ["Klare Nacht", "Clear night"], partlycloudy: ["Teilweise bewölkt", "Partly cloudy"], cloudy: ["Bewölkt", "Cloudy"], fog: ["Nebel", "Fog"], rainy: ["Regen", "Rainy"], pouring: ["Starkregen", "Pouring"], lightning: ["Gewitter", "Lightning"], "lightning-rainy": ["Gewitter mit Regen", "Lightning, rainy"], snowy: ["Schnee", "Snowy"], "snowy-rainy": ["Schneeregen", "Snowy, rainy"], hail: ["Hagel", "Hail"], windy: ["Windig", "Windy"], "windy-variant": ["Windig, bewölkt", "Windy, cloudy"], exceptional: ["Unwetter", "Exceptional"] },
  manual_reset: { next_event: ["Beim nächsten Zeitereignis", "At next scheduled event"], timeout: ["Nach Ablauf der Dauer", "After the duration"], never: ["Nur manuell (Fortsetzen)", "Only manually (resume)"] },
};

const SECTION_TITLES = {
  solar_defaults:["Sonnenschutz 2.0","Solar protection 2.0"],
  solar:["Hitze- und Blendschutz 2.0","Heat and glare protection 2.0"],
  day_control:["Bewohnerstatus & Tagessteuerung","Resident state & daily control"],
  daily:["Tagessteuerung","Daily control"],
  area_living: ["Wohnbereich", "Living area"], area_sleep: ["Schlafbereich", "Sleeping area"], area_children: ["Kinderbereich", "Children's area"],
  astro: ["Astro & Versatz", "Astro & delays"], days: ["Arbeitstage, Feiertage, Urlaub", "Workdays, holidays, vacation"], seasons: ["Sommer & Weihnachten", "Summer & Christmas"],
  brightness: ["Helligkeitssensor", "Brightness sensor"], special: ["Sonderzeiten", "Special times"], open_notice: ["Meldung „noch offen“", "“Still open” reminder"], alarms: ["Alarme", "Alarms"], warnings: ["Unwetterwarnung", "Weather warning"], behaviour: ["Verhalten & Handbetrieb", "Behaviour & manual mode"], appearance: ["Darstellung", "Appearance"], awnings: ["Markisen", "Awnings"], garages: ["Garagentore", "Garage doors"], roof_windows: ["Dachfenster", "Roof windows"],
  close_delay: ["Schließverzögerung", "Close Delay"],
  main: ["Rollladen & Zeiten", "Shutter & schedule"], window: ["Fenster & Tür", "Window & door"], sun: ["Sonnenschutz", "Sun protection"], conditions: ["Eigene Bedingungen", "Own conditions"], stages: ["Öffnungs- & Schließstufen", "Opening & closing stages"], extra: ["Extras & Alarme", "Extras & alarms"], positions: ["Positionen, Frost & Insekten", "Positions, frost & insects"],
  privacy: ["Sichtschutz per Entität", "Privacy by entity"], drive: ["Antrieb, Sperre & Lamellen", "Drive, lock & slats"],
};

const STATES = {
  none: ["Unbekannt", "Unknown"], up: ["Offen", "Open"], down: ["Geschlossen", "Closed"], intermediate: ["Zwischenposition", "Intermediate"], sun_protect: ["Sonnenschutz", "Sun protection"],
  heat_protect: ["Hitzeschutz", "Heat protection"], manual: ["Handbetrieb", "Manual"], paused: ["Pausiert", "Paused"], window_open: ["Fenster offen", "Window open"], window_locked: ["Aussperrschutz", "Lockout"],
  emergency: ["Notfall", "Emergency"], fire: ["Feueralarm", "Fire alarm"], rain: ["Regenalarm", "Rain alarm"], wind1: ["Windalarm 1", "Wind alarm 1"], wind2: ["Windalarm 2", "Wind alarm 2"], frost: ["Frostschutz", "Frost protection"], hail: ["Hagelwarnung", "Hail warning"],
  open_partly: ["Teilweise geöffnet", "Partly open"], insect: ["Insektenschutz", "Insect protection"], privacy: ["Sichtschutz", "Privacy"], my_position: ["My-Position", "My position"], frost_lock: ["Frostsperre", "Frost lock"],
  blocked: ["Gesperrt", "Locked"],
};

const ENTITIES = {
  sensor: {
    hub_status: { name: ["Status", "Status"], state: { workday: ["Arbeitstag", "Workday"], free_day: ["Freier Tag", "Day off"], vacation_home: ["Urlaub zu Hause", "Holiday at home"], vacation: ["Verreist", "Travelling"], alarm: ["Alarm", "Alarm"] } },
    status: { name: ["Automatik-Status", "Automation status"], state: STATES },
    next_up: { name: ["Nächstes Öffnen", "Next opening"] },
    next_down: { name: ["Nächstes Schließen", "Next closing"] },
  },
  switch: {
    master: { name: ["Automatik (gesamt)", "Automation (all)"] }, vacation_home: { name: ["Urlaub zu Hause", "Holiday at home"] }, vacation: { name: ["Verreist", "Travelling"] }, school_holiday: { name: ["Schulferien", "School holidays"] },
    auto_living: { name: ["Automatik Wohnbereich", "Auto living area"] }, auto_sleep: { name: ["Automatik Schlafbereich", "Auto sleeping area"] }, auto_children: { name: ["Automatik Kinderbereich", "Auto children's area"] },
    automation: { name: ["Automatik", "Automatic"] }, auto_up: { name: ["Automatisch öffnen", "Open automatically"] }, auto_down: { name: ["Automatisch schließen", "Close automatically"] }, auto_sun: { name: ["Sonnenschutz", "Sun protection"] },
    auto_heat: { name: ["Hitzeschutz freigeben", "Allow heat protection"] }, auto_glare: { name: ["Blendschutz freigeben", "Allow glare protection"] },
  },
  button: { resume: { name: ["Automatik fortsetzen", "Resume automation"] }, vent: { name: ["Lüften", "Vent"] }, privacy: { name: ["Sichtschutz", "Privacy"] }, my_position: { name: ["My-Position", "My position"] }, auto_all: { name: ["Alle: Automatik fortsetzen", "All: resume automation"] } },
};
// Group covers are their own devices; the cover takes the device name (good for voice assistants).
const DEVICES = {
  group_living: ["Wohnbereich", "Living area"], group_sleep: ["Schlafbereich", "Sleeping area"],
  group_children: ["Kinderbereich", "Children's area"], group_all: ["Alle Rollläden", "All shutters"],
};
const AREA_LABEL = { all: ["Alle", "All"], ...AREA_NAMES };
const ACTIONS = { open: ["öffnen", "open"], close: ["schließen", "close"], sun_protect: ["Sonnenschutz", "sun protection"] };
for (const [area, [ad, ae]] of Object.entries(AREA_LABEL))
  for (const [act, [d, e]] of Object.entries(ACTIONS)) ENTITIES.button[`${act}_${area}`] = { name: [`${ad}: ${d}`, `${ae}: ${e}`] };
for (const [area, [ad, ae]] of Object.entries(AREA_NAMES)) {
  ENTITIES.sensor[`${area}_next_up`] = { name: [`${ad}: nächstes Öffnen`, `${ae}: next opening`] };
  ENTITIES.sensor[`${area}_next_down`] = { name: [`${ad}: nächstes Schließen`, `${ae}: next closing`] };
}

const AREA_INTRO = ["Zeiten für alle Rollläden, die diesem Bereich zugeordnet sind.", "Times for all shutters assigned to this area."];

function build(i) {
  const pick = (v) => v[i];
  const fieldBlock = (table, keys, prefix = "") => {
    const data = {}, desc = {};
    for (const k of keys) {
      const v = table[k.slice(prefix.length)] ?? table[k];
      data[k] = v[i];
      if (v[2]) desc[k] = v[2 + i];
    }
    return { data, data_description: desc };
  };

  const optionSteps = {
    init: { title: ["Shutter Captain – Einstellungen", "Shutter Captain – settings"][i], menu_options: Object.fromEntries(Object.entries(SECTION_TITLES).filter(([k]) => !["main", "window", "sun", "solar", "conditions", "daily", "close_delay", "stages", "extra", "positions", "privacy", "drive"].includes(k)).map(([k, v]) => [k, v[i]])) },
  };
  for (const area of Object.keys(AREA_NAMES)) {
    const keys = Object.keys(AREA).map((k) => `${area}_${k}`);
    optionSteps[`area_${area}`] = { title: SECTION_TITLES[`area_${area}`][i], description: AREA_INTRO[i], ...fieldBlock(AREA, keys, `${area}_`) };
  }
  const globalSections = {
    solar_defaults:["solar_global","solar_living","solar_sleep","solar_children"],
    day_control:["day_global","day_living","day_sleep","day_children"],
    astro: ["astro_offset_up", "astro_offset_down", "sun_end_elevation", "stagger"],
    days: ["workday_entity", "workday_tomorrow_entity", "saturday_is_workday", "vacation_home_entity", "vacation_entity", "school_holiday_entity"],
    seasons: ["summer_start", "summer_end", "xmas_start", "xmas_end"],
    brightness: ["brightness_entity", "brightness_close", "brightness_open", "brightness_delay", "brightness_open_from", "brightness_close_from"],
    special: ["late_close_time", "intermediate_close_time", "min_minutes_since_move", "random_offset", "random_only_vacation"],
    open_notice: ["open_notice", "open_notice_from", "open_notice_to", "open_notice_delay", "open_notice_targets", "open_notice_contacts"],
    alarms: ["emergency_entity", "emergency_level", "frost_temp_entity", "frost_protect_below", "frost_lock_below", ...Object.keys(GLOBAL).filter((k) => k.startsWith("alarm_"))],
    roof_windows: ["roof_window_rain_entity", "roof_window_wind_entity", "roof_window_wind_speed", "roof_window_vent_level", "roof_window_auto_close_minutes", "roof_window_close_time", "roof_window_wait_time", "roof_window_position_tolerance"],
    warnings: ["warning_enabled", "warning_entities", "warning_level", "warning_lead", "warning_awnings", "warning_roofs"],
    behaviour: ["wait_time", "command_gap", "position_tolerance", "manual_round", "manual_reset", "manual_timeout"],
    appearance: ["panel_theme", "accent", "weather_entity", "forecast_entity"],
    awnings: ["awning_wind_entity", "awning_wind_speed", "awning_rain_entity", "awning_temp_entity", "awning_frost_temp", "awning_min_temp", "awning_retract_time", "awning_sun_end_elevation", "awning_emergency_entities", "awning_emergency_alarms", "awning_wait_time", "awning_position_tolerance", "awning_manual_round", "awning_manual_reset", "awning_manual_timeout"],
    garages: ["garage_emergency_entities", "garage_emergency_alarms", "garage_open_level", "garage_close_level", "garage_vent_level", "garage_position_tolerance", "garage_auto_close_minutes", "garage_close_time", "garage_presence_entity", "garage_arrival_entities", "garage_open_mode", "garage_open_entity", "garage_open_op", "garage_open_value", "garage_close_mode", "garage_close_entity", "garage_close_op", "garage_close_value", "garage_light_entity", "garage_light_minutes", "garage_light_off_on_close", "garage_light_close_delay"],
  };
  for (const [s, keys] of Object.entries(globalSections)) optionSteps[s] = { title: SECTION_TITLES[s][i], ...fieldBlock(GLOBAL, keys) };

  const shutterSections = {
    solar:["solar_shutter"],
    daily:["day_shutter"],
    main: ["name", "cover_entity", "device_type", "garage_switch_entity", "up_mode", "down_mode", "area", "open_level", "close_level", "open_tilt", "close_tilt", "elevation"],
    window: ["window_profile", "window_entity", "tilt_entity", "window_action", "window_open_level", "window_tilt_level", "lockout", "vent_on_close", "drive_after_close", "window_open_delay", "window_close_delay", "vent_level"],
    sun: ["sun_mode", "sun_level", "sun_tilt", "azimuth", "azimuth_range", "out_temp_entity", "out_temp_setpoint", "out_temp_hyst", "in_temp_entity", "in_temp_setpoint", "in_temp_hyst", "light_entity", "light_setpoint", "light_hyst", "keep_sun", "sun_start_delay", "sun_end_delay", "sun_month_from", "sun_month_to", "forecast_temp", "weather_conditions", "heat_protection", "heat_temp"],
    conditions: ["cond_mode", "cond_logic", "cond1_entity", "cond1_op", "cond1_value", "cond2_entity", "cond2_op", "cond2_value", "cond_level"],
    close_delay: ["delay_enabled","delay_mode","delay_entity","delay_people","delay_mapping","delay_match","delay_latest","delay_minutes","delay_period","delay_reopen","delay_level"],
    stages: ["close1_entity", "close1_from", "close2_enabled", "close2_level", "close2_tilt", "close2_lux", "close2_lux_entity", "close2_lux_minutes", "close2_entity", "close2_from", "close2_logic", "open2_enabled", "open1_level", "open2_lux", "open2_lux_entity", "open2_lux_minutes", "open2_entity", "open2_from", "open2_logic"],
    positions: ["privacy_level", "my_level", "frost_open_level", "frost_lock", "insect_enabled", "insect_from", "insect_to", "insect_temp_entity", "insect_min_temp", "insect_entity"],
    extra: ["lamp_entity", "lamp_brightness", "late_close", "open_notice_skip", "summer_no_close", "xmas", "xmas_level", "intermediate", "intermediate_level", "alarm_fire", "alarm_rain", "alarm_wind1", "alarm_wind2", "alarm_frost", "hail_action"],
    privacy: ["privacy_entity", "privacy_invert", "privacy_keep_height", "privacy_tilt", "privacy_sun", "privacy_sun_level", "privacy_sun_tilt", "privacy2_entity", "privacy2_level", "privacy2_tilt"],
    drive: ["lock_entity", "lock_catch_up", "verify_move", "verify_retries", "no_position", "my_button_entity", "open_keep_height", "close_keep_height", "sun_keep_height", "tilt_after_height"],
  };
  const subSteps = {};
  for (const [s, keys] of Object.entries(shutterSections)) subSteps[s] = { title: SECTION_TITLES[s][i], ...fieldBlock(SHUTTER, keys) };

  subSteps.presence_mapping = {
    title: ["Zustandszuordnung","State mapping"][i],
    description: ["{entity} · {count} verfügbare Optionen. Jeden Wert nur einmal wählen. Nicht gewählte und ignorierte Werte bleiben unbekannt. Bei fehlenden Optionen bleiben gespeicherte Zuordnungen erhalten.","{entity} · {count} available options. Assign each value once. Unselected and ignored values remain unknown. Missing options keep their saved mappings."][i],
    data: {home:["Anwesend","Home"][i],away:["Abwesend","Away"][i],ignore:["Ignorieren","Ignore"][i]},
  };
  const sel = (table) => ({ options: Object.fromEntries(Object.entries(table).map(([k, v]) => [k, v[i]])) });
  const entity = {};
  for (const [platform, items] of Object.entries(ENTITIES)) {
    entity[platform] = {};
    for (const [k, v] of Object.entries(items)) {
      entity[platform][k] = { name: v.name[i] };
      if (v.state) entity[platform][k].state = Object.fromEntries(Object.entries(v.state).map(([s, l]) => [s, l[i]]));
    }
  }
  const solarErr = ["Sonnenschutzregeln und Wertebereiche prüfen.","Check solar rules and limits."][i];
  const dayErr = ["Zeitfenster, Zuordnung und Fahrregeln prüfen.", "Check windows, mappings and movement rules."][i];
  const dmErr = ["Bitte im Format TT.MM. eingeben, z. B. 01.05.", "Please use DD.MM., e.g. 01.05."][i];

  return {
    title: "Shutter Captain",
    issues: CONNECT_ISSUES(i),
    config: {
      step: { user: { title: "Shutter Captain", description: ["Richtet die zentrale Rollladen-Automatik ein. Rollläden fügst du danach mit „Rollladen hinzufügen“ hinzu, Zeiten und Alarme stellst du unter „Konfigurieren“ ein – oder bequem im Seitenleisten-Panel „Shutter Captain“.", "Sets up the central shutter automation. Afterwards add shutters with 'Add shutter' and adjust times and alarms under 'Configure' – or in the 'Shutter Captain' sidebar panel."][i] } },
      abort: { single_instance_allowed: ["Shutter Captain ist bereits eingerichtet.", "Shutter Captain is already set up."][i] },
    },
    options: { step: optionSteps, error: { invalid_solar: solarErr, invalid_day: dayErr, invalid_day_month: dmErr } },
    config_subentries: {
      shutter: {
        initiate_flow: { user: ["Rollladen hinzufügen", "Add shutter"][i] },
        entry_type: ["Rollladen", "Shutter"][i],
        step: subSteps,
        error: { invalid_solar: solarErr, invalid_day: dayErr, invalid_delay: ["Bitte Entitäten und Zustandszuordnungen prüfen.", "Check the selected entities and state mappings."][i], presence_conflict: ["Bitte jede verfügbare Option nur einmal zuordnen.", "Assign each available option only once."][i], already_configured: ["Dieser Rollladen ist bereits eingerichtet.", "This cover is already configured."][i], invalid_day_month: dmErr },
        abort: { reconfigure_successful: ["Rollladen gespeichert.", "Shutter saved."][i] },
      },
    },
    selector: {
      mode: sel(SELECTORS.mode), up_mode: sel(SELECTORS.drive), down_mode: sel(SELECTORS.drive), window_action: sel(SELECTORS.window_action),
      lockout: sel(SELECTORS.lockout), sun_mode: sel(SELECTORS.sun_mode), manual_round: sel(SELECTORS.manual_round), manual_reset: sel(SELECTORS.manual_reset),
      awning_manual_round: sel(SELECTORS.manual_round), awning_manual_reset: sel(SELECTORS.manual_reset),
      area: sel(SELECTORS.area),
      accent: sel(SELECTORS.accent), panel_theme: sel(SELECTORS.panel_theme),
      device_type: sel(SELECTORS.device_type), window_profile: sel(SELECTORS.window_profile), cond_mode: sel(SELECTORS.cond_mode), cond_logic: sel(SELECTORS.cond_logic),
      cond1_op: sel(SELECTORS.cond_op), cond2_op: sel(SELECTORS.cond_op), garage_open_op: sel(SELECTORS.cond_op), garage_close_op: sel(SELECTORS.cond_op),
      delay_mode: sel(SELECTORS.delay_mode), delay_match: sel(SELECTORS.delay_match), delay_period: sel(SELECTORS.delay_period),
      warning_level: sel(SELECTORS.warning_level), hail_action: sel(SELECTORS.hail_action),
      close2_logic: sel(SELECTORS.cond_logic), open2_logic: sel(SELECTORS.cond_logic), garage_open_mode: sel(SELECTORS.garage_open_mode), garage_close_mode: sel(SELECTORS.garage_close_mode), weather_conditions: sel(SELECTORS.weather_conditions),
    },
    device: Object.fromEntries(Object.entries(DEVICES).map(([k, v]) => [k, { name: v[i] }])),
    entity,
    exceptions: { no_shutter_for_entity: { message: ["Für diese Entität ist kein Shutter-Captain-Rollladen eingerichtet.", "No Shutter Captain shutter is configured for this entity."][i] } },
    services: {
      command: {
        name: ["Gruppenbefehl", "Group command"][i],
        description: ["Öffnet, schließt, fährt in den Sonnenschutz oder setzt die Automatik für einen Bereich fort.", "Opens, closes, sets sun protection or resumes automation for an area."][i],
        fields: { action: { name: ["Aktion", "Action"][i], description: ["open, close, sun_protect, auto oder manual", "open, close, sun_protect, auto or manual"][i] }, area: { name: ["Bereich", "Area"][i], description: ["all, living, sleep oder children (nur Rollläden)", "all, living, sleep or children (shutters only)"][i] }, device_type: { name: ["Gerätetyp", "Device type"][i], description: ["shutter, awning, garage oder roof_window – Markisen, Garagentore und Dachfenster: immer alle des Typs", "shutter, awning, garage or roof_window – awnings, garage doors and roof windows: always all of the type"][i] } },
      },
      pause: {
        name: ["Automatik pausieren", "Pause automation"][i],
        description: ["Hält die Rollläden an ihrer Position, z. B. während einer Party.", "Holds the shutters in place, e.g. during a party."][i],
        fields: { entity_id: { name: ["Rollläden", "Covers"][i], description: ["Cover-Entitäten", "Cover entities"][i] }, minutes: { name: ["Minuten", "Minutes"][i], description: ["Leer = bis Fortsetzen", "Empty = until resumed"][i] } },
      },
      close_open: {
        name: ["Gemeldete Rollläden schließen", "Close reported shutters"][i],
        description: ["Schließt alle Rollläden aus der Meldung „noch offen“. Aussperrschutz und Sperren bleiben aktiv.", "Closes every shutter from the “still open” reminder. Lockout protection and locks still apply."][i],
      },
      vent: {
        name: ["Lüften", "Vent"][i],
        description: ["Fährt die Rollläden auf ihre Lüftungshöhe und hält sie dort bis zum nächsten Zeitereignis.", "Moves the shutters to their vent position and holds it until the next scheduled event."][i],
        fields: { entity_id: { name: ["Rollläden", "Covers"][i], description: ["Cover-Entitäten", "Cover entities"][i] } },
      },
      privacy: {
        name: ["Sichtschutz", "Privacy"][i],
        description: ["Fährt auf die Sichtschutz-Höhe und hält sie bis zum nächsten Zeitereignis.", "Moves to the privacy position and holds it until the next scheduled event."][i],
        fields: { entity_id: { name: ["Rollläden", "Covers"][i], description: ["Cover-Entitäten", "Cover entities"][i] }, override_lockout: { name: ["Aussperrschutz übergehen", "Override lockout"][i], description: ["Nur nach Rückfrage: auch bei offener Tür herunterfahren.", "Only after confirmation: also move down while the door is open."][i] } },
      },
      my_position: {
        name: ["My-Position", "My position"][i],
        description: ["Fährt auf die My-Position und hält sie bis zum nächsten Zeitereignis.", "Moves to the My position and holds it until the next scheduled event."][i],
        fields: { entity_id: { name: ["Rollläden", "Covers"][i], description: ["Cover-Entitäten", "Cover entities"][i] }, override_lockout: { name: ["Aussperrschutz übergehen", "Override lockout"][i], description: ["Nur nach Rückfrage: auch bei offener Tür herunterfahren.", "Only after confirmation: also move down while the door is open."][i] } },
      },
      resume: {
        name: ["Automatik fortsetzen", "Resume automation"][i],
        description: ["Beendet Handbetrieb/Pause und fährt sofort auf die Automatik-Position.", "Ends manual mode/pause and moves to the automation position."][i],
        fields: { entity_id: { name: ["Rollläden", "Covers"][i], description: ["Cover-Entitäten", "Cover entities"][i] } },
      },
    },
  };
}

mkdirSync(join(root, "translations"), { recursive: true });
const de = build(0), en = build(1);
writeFileSync(join(root, "translations", "de.json"), JSON.stringify(de, null, 2) + "\n");
writeFileSync(join(root, "translations", "en.json"), JSON.stringify(en, null, 2) + "\n");
console.log("translations written");
