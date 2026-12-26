# Changelog

## 4.13.0

- **Time off is not always a trip**: the former switch *Vacation* is now two switches.
  - **Holiday at home** (new): you are off work but at home. Every day uses the times for days off. Nothing else changes: no simulated presence, no replayed moves, no lowered heating.
  - **Travelling** (the former *Vacation*): nobody is home. Times for days off, plus presence simulation, recorded moves and shared heating setback if you use them.
- Turning one on turns the other off. The former switch keeps its entity ID, its state and everything it does, so existing automations keep working. **If *Vacation* is on during the update although you are at home, switch to *Holiday at home* afterwards.**
- New optional entity for *Holiday at home* under **Settings → Shutters → Workdays, holidays, vacation**, for example a calendar. An entity you already chose there keeps counting as *Travelling*. If both are on, *Travelling* counts.
- The setup guide, the quick actions and the dashboard card explain and offer both. For the card there is the new option `show_vacation_home`.
- The status sensor has the new state `vacation_home`. `vacation` keeps its meaning. The summary sensor has the new attribute `vacation_home`.
- Captain Connect: Shutter Captain now reports `vacation_home` or `vacation_away` to the house mode instead of only `vacation`, and adopts both separately. Assignments you chose yourself stay as they are. `building.vacation` is only true while you are travelling, so the other Captains no longer lower the heating or treat the house as empty when you are just off work. The shared files are unchanged, and the other Captains do not need an update.

## 4.12.0

- **Vacation with return**: with 3D Captain 1.40.0 or newer the house mode shows when you come back, and you can enter or change day and time there. If Shutter Captain follows the house mode, vacation ends by itself at that time.
- Shutter Captain plans the days after your return as ordinary days again, so the next moves are announced at the right time.
- The return time is available as the attribute `vacation_until` of the summary sensor.
- Captain Connect: new field `until` in the house mode. The shared files are the same in all four plugins. Update all installed Captains together.

## 4.11.0

- **Weather warnings**: under **Settings → Storms** Shutter Captain can react to official warnings before your own sensors do. Awnings retract and roof windows close once when a warning begins, also in manual mode. Supported sources are Deutscher Wetterdienst (DWD), MeteoAlarm, GeoSphere Austria and a helper or hail sensor of your own. NINA does not tell the kind of warning and cannot be used. All of this is off until you switch it on.
- **Hail**: choose per shutter under **Extras & alarms** whether a hail warning raises it, lowers it or does nothing. Doing nothing is the default. This also applies at night and in manual mode. Your own open or close command wins.
- **Why is it in manual mode?** The shutter card in the panel and **Analysis** show since when and why, for example moved in Home Assistant, by a named automation, at the wall button or remote, or by a pause. The journal lists these moves.
- **Changed**: with **Close Delay**, the evening close now ends manual mode, as it does without a delay. The shutter waits for the delay and closes at the latest closing time. This applies if manual mode ends **At the next scheduled event**. If you want a shutter open overnight, tap **Manual**: that pause does not end by itself. If you move the shutter while the delay is already running, it stays where you put it.
- Fixed: **Manual** tapped before the morning opening or the evening close cancelled daily control for that day. **Automatic** now catches up on the missed move. This also applies to **Resume** for a whole group.
- Heights reported in the first moments after a restart or an outage no longer switch to manual mode at once. Shutter Captain waits up to 90 seconds for the value to settle. A height that stays different still counts as moved by hand.
- Captain Connect: no changes to the shared data. A hail warning appears in the alarms of the shutters that react to it. The other Captains do not need an update.

## 4.10.2

- Fixed: a shutter that came to rest slightly beside its target, for example at 4 % instead of 0 %, switched to manual mode when it was briefly unavailable or Home Assistant restarted. Shutter Captain now remembers the height before the outage. The same height afterwards is no manual move, and the automation keeps running. A different height still counts as moved by hand.

## 4.10.1

- Fixed: with **daily control**, manual mode did not end at the next scheduled event, so the shutter stayed closed all morning or open all evening (refs #5). It now ends when daily control releases the move. A pause and a manual mode with a fixed duration stay as they are.
- Fixed: resuming the automation after such a missed move went back to the previous target, for example to closed in the morning. It now goes to the position the missed move wanted.
- **Daily control** opens in the morning even if the door or window contact does not answer. It still does not close then, and an open door still holds the move back.
- Captain Connect no longer announces a next move that manual mode or a finished daily control holds back.

## 4.10.0

- **Customise the overview** under **Settings → Customise overview**: drag cards to a new place, drag their edge or corner to resize them, hide them with ×. Click a card to choose its shape, background and accent colour, also your own colours. The text colour follows the background. **Shape and colours for all** gives every card the same look.
- Put single shutters, awnings, garage doors and groups directly on the overview. **Undo** takes steps back, **Standard** restores the usual overview. The arrangement applies per user on all devices, like favorites and menu, and is part of the JSON export. Alarms always appear.
- **House mode**: with 3D Captain 1.32.0 or newer the overview shows the mode for the whole house. A tap opens the choice and shows which mode heating, light and shutters are in, with **Adopt** and **Leave it**. A small hint appears when a Captain differs from the house. Without 3D Captain nothing appears.
- Shutter Captain can adopt the house mode. Under **Captain Connect → House mode** you decide what each mode does: switch vacation on, switch it off or change nothing. Own modes from 3D Captain appear in the list, too. Following is off until you switch it on, and what you change by hand stays, also at the next house mode.
- Captain Connect: Shutter Captain reports whether vacation mode is on to the house mode. This needs at least one shutter that shares its details. If vacation mode does not suit the house mode, the difference appears under **Captain Connect → Differences**. **Leave it** applies to this choice.
- **Daylight for Light Captain**: a shutter can open when Light Captain asks for daylight, for example with a wake-up light. Release it per shutter under **Automation**. It only moves by day and between your morning and evening move, and manual mode, shading, open doors and locks come first.
- **TV mode**: the playback scene can also start when Light Captain reports TV in the room. Only shutters of the scene in that room move.
- **Recorded moves on vacation**: Shutter Captain can record when your shutters move on ordinary days and repeat these times on vacation, shifted by a few minutes. Without a record the varied times stay.
- Captain Connect sends the time of the next planned move for shutters that share their details. A move that will not take place by your own settings is not reported, for example with the group automation off, with "do not close in summer" or while a condition holds it back.
- Captain Connect: the shared files are the same in all four plugins. Update all installed Captains together.
- After the update the overview looks as before until you change it, apart from the house mode with 3D Captain. New functions that move shutters are off. Existing settings, schedules and shared data are unchanged.

## 4.9.0

- Fixed: the **Shutters** page stayed empty as soon as one shutter used an own condition with an entity.
- The setup guide now opens on the first visit, on whatever page you start. **Start setup** on the empty overview and **Setup guide** on the Shutters page open it, too. The full editor stays available under **All settings**.
- Every step explains itself in plain words, recommends a choice and gives a tip. The schedules show their actual times. Rare options moved to **More options**, and the review sums up in sentences what the shutter will do.
- Try the shutter from the guide with Open, Stop and Close. The guide detects whether a drive stops at partial heights and reports its position, and only offers what fits.
- The contact step lists window and door contacts, those in the same room first, and suggests a behaviour for windows or patio doors. New contacts on windows no longer open the shutter by default.
- New shutters get heat and glare protection 2.0 from the guide, if the drive supports it. Existing sun settings stay until you choose something else.
- The optional switches **Allow heat protection** and **Allow glare protection** are visible right away for newly configured rules. Existing disabled switches keep their state.
- Homes with only awnings, garage doors or roof windows are no longer told to add a shutter first. The guide leads to the matching editor and asks for the type when Home Assistant does not know it.
- After saving, the guide shows the next movement and optional next steps. Captain Connect only appears if another Captain is installed. Nothing is shared without your consent.
- New **"Still open" reminder** under **Settings → Shutters**: from a set time it reports every shutter that is still open, with the reason. Phones with the Home Assistant app get a **Close now** button. It stops at an open door, a lock or frost. The reminder is off until you switch it on, and single shutters can be left out.
- New action `shutter_captain.close_open` closes the reported shutters, for example from an automation.
- Favorites, quick actions, rooms, menu entries, chosen contacts and confirmed hints are now stored in Home Assistant per user, so all your devices show the same. The first device you open passes on its current choice. A device with a different choice of its own keeps it until you switch on **Same views on all my devices** there under **Settings → Menu**. Pictures, floor plans, start page and design stay in the browser.
- More setting hints: a door that leaves its shutter open in the evening, only one direction set to manual, late close before the end of the intermediate position, a missing temperature sensor for sun protection, and a sun position that is not below the open position. Confirm a hint with **This is intended**.
- Assigning a room works again with newer Home Assistant versions that refuse a room of its own for an unnamed entity. The room dialog then offers the entire device. Existing assignments stay until you change them.
- The last reason survives a restart, in the panel, the `reason` attribute and Captain Connect. Automatic decisions are unchanged.
- The daily rules in the shutter editor no longer run off the screen at 320 px width.

## 4.8.0

- Build your own **Favorites** page: pick any device, group, other cover or display, drag the tiles into order, set one to three columns and make single tiles wide. The former modules and their order carry over.
- **Quick actions** replace the four fixed scene buttons on the overview and also appear on the Favorites page. Choose and sort commands for all shutters or one schedule, switches and own scenes. The four standard buttons stay until you change them.
- Device tiles on the Favorites page now work like those on the overview, so they no longer ask before every move. Closing in front of an open door still asks.
- The **Rooms** page now shows every room with its devices. Open, close or shade all shutters of a room at once. Shutters set to manual only stay put. Shutters without a room are listed at the end and can be assigned there. The floor plan remains as a second view.
- Rooms show the room temperature from Heating Captain and switch the lights known to Light Captain. Without a partner these parts stay hidden.
- Choose the rooms and tiles to show, sort them, and add any other entity under **Rooms → Customise**. The choice applies per user and browser. Pictures chosen per shutter appear in its room. The former comfort, compact and list views are gone.
- Choose which menu entries the panel shows under **Settings → Menu**. Overview and Settings always stay visible. The choice applies per user and browser.
- Hide the whole menu with the new button in the header, and open it again when needed. The panel remembers the state.
- Captain Connect and the heating status moved from the menu to **Settings**.
- Captain Connect 3.1 from 4.7.0 and 4.7.1 now builds on 4.6.3.
- Partners that still use Connect 3.0: a house mode without a room is no longer reported as a conflict, missing single values are no longer shown as offline, and recommendations from partners that report `ready` are accepted.

## 4.7.1

- 3D Captain and Light Captain now speak Captain Connect 3.1, too. The release status of their old 3.0 interface no longer hides their 3.1 values.

## 4.7.0

- Captain Connect 3.1: one shared format for all plugins. Shutter Captain now understands the extended heating data that was rejected as invalid before. 3.0 stays available for plugins that have not been converted yet.
- New section Captain Connect → Differences: shows when a room, floor, window orientation, thermostat, window contact, vacation mode or room temperature differs from another plugin or Home Assistant. Stored settings also appear in Home Assistant Repairs.
- While the room, orientation or thermostat differs, only joint automation for that device pauses. Local automation keeps running. "This is intended" confirms a difference for all plugins.
- A single invalid partner value is skipped instead of rejecting the whole partner.
- No grant changes. New values are only shared under the existing switches.

## 4.6.3

- Warn in the shutter editor when an own condition points to a missing entity, and when this blocks sun protection ([Issue #3](https://github.com/Fab29-690/ha-shutter-captain/issues/3)).
- Added a button to reset leftover legacy sun settings after switching to solar protection 2.0. Nothing is reset automatically.
- State that own conditions also apply to 2.0, and explain how to enable the heat and glare switches.
- A paired heating partner stays active in the analysis under 2.0 when the legacy shading mode is off.
- Captain Connect reads scalar partner readings, heating targets and room illuminance, and accepts partners that report `ready`. `fab3d` supplies the geometry when `captain_3d` is not loaded.

## 4.6.1

- Added a direct setup button for solar protection 2.0 and a clearer control mode selector in the shutter editor.
- Show guidance when the solar configuration schema is missing. Refresh cached solar modules on upgrade.
- Test both setup paths and verify that the heat and glare controls are reachable.

## 4.6.0

- [Heat and glare protection 2.0](docs/SOLAR.md) addresses [Issue #3](https://github.com/Fab29-690/ha-shutter-captain/issues/3) with independent switches, directional heat protection, optional light checks and configurable positions.
- Added per-field inheritance, a two-ring compass, optional weather and forecast checks, live diagnostics, queue revalidation and restart-aware return positions.
- Added optional HA switches and extended the existing Captain Connect context. Previous automatic sun settings remain effective until 2.0 is selected.

## 4.5.0

### Added

- [Resident state & daily control](docs/DAY-CONTROL.md) for shutters and blinds, addressing [Issue #2](https://github.com/Fab29-690/ha-shutter-captain/issues/2). Map binary, select and sensor states to awake or asleep and combine multiple sources with ANY or ALL.
- Separate AND, OR and resident-only opening and closing rules with local time windows, overnight closing, minimum durations, delays and deadline policies.
- Live permission, pending action, source and timing details in the editor, analysis and existing sensor attributes.
- Dedicated **Settings → Weather & forecast** tab for current conditions and forecasts. Existing selections are preserved.

### Improved

- Global rules can be inherited, overridden or disabled by control area and shutter, including bulk editing.
- Scheduled, brightness and solar triggers survive a wait for permission. After release the existing Close Delay and arrival logic still apply. The new rules default to off.

## 4.4.1

### Added

- [Issue #1](https://github.com/Fab29-690/ha-shutter-captain/issues/1) · Use multiple Home Assistant `input_select` and `select` entities for Close Delay and arrival reopening without template binary sensors.
- Discover options automatically and assign each value to Home, Away or Ignore per entity and shutter. Preview live states in the editor.

### Improved

- Detect conflicting assignments and highlight new or removed options. Unknown values cannot trigger an arrival or establish absence. The closing deadline and safety checks still apply.
- Added per-source diagnostics and a [household status example](docs/CLOSE-DELAY.md#english).

## 4.4.0

- [Presence and Close Delay](docs/CLOSE-DELAY.md) for shutters, based on [issue #1](https://github.com/Fab29-690/ha-shutter-captain/issues/1). Choose entity, presence, AND or OR, any or all sources, existing seasons, a grace period and a local deadline.
- Optional arrival reopening requires a confirmed automatic close and a fresh transition after sunset. Both feature switches default to off.
- Persist pending evenings and countdowns across restarts. Recheck safety at dispatch, coordinate late and staged closes and retain the existing target during a hold.
- Added German and English configuration, live status and analysis. Corrected the late-close help text about lockout protection.

### Included changes from 4.2 and 4.3

- Added Home Assistant room detection and assignment, per-shutter analysis and a compact window and door summary.

- Captain Connect 3.0 adds a read-only adapter, opt-in shutter and indoor temperature sharing, room overrides, status events and partner diagnostics. Existing heating links remain independent.
- Added optional shutter.context and light.daylight readings, calibrated slat estimates and separate measured, estimated, requested and dispatched positions.
- Added per-shutter permissions for thermal, geometry and lighting advice, a shared floor plan view, a simulator and a decision log in German and English.
- Added protected admin position requests, dispatch-time checks, conflict detection and restart-safe minimum hold times. New control permissions default to off.
- Choose one of eight compass directions for each shutter or enter a precise angle. The editor and setup guide keep existing angles.
- Fixed a room selector collision during setup, invalid legacy partner readings and missing sun data shown as NaN.
- [Protocol, migration and local test results](docs/CAPTAIN-CONNECT.md)

## 4.1.0

- Einrichtungsassistent für Rollläden und Jalousien mit Überprüfung der gespeicherten Werte.
- Neue Erklärvideos auf Deutsch und Englisch.
- Die Übersicht zeigt verknüpfte Fenster und Türen mit optionalen weiteren Kontakten pro Browser.
- Rollläden und Jalousien ohne Automatik stehen unter Rollläden.
- Favoriten, Räume, Automatik, Analyse, Captain Connect und Sicherung ersetzen Zentrale und Cockpit. Bestehende Startseiten bleiben erhalten.
- Beschriftete Navigation auf kleinen Displays und umbrechende Schaltflächen in den Einstellungen.

## 4.0.0

- Responsive Zentrale für Handy, Tablet und Desktop mit Favoriten, 2D-Grundrissen, Raumfotos und Wandansicht.
- Statistik, Laufzeitprüfung, Wartung, Meldungen, Sicherung und Testlauf.
- Lernvorschläge, Sonnenwinkel, Wetterprognose, sanftes Öffnen, Urlaub und Medienszenen sind optional.
- Captain Connect 2.0 mit freiwilliger Heizkopplung, Nachtprogramm und Energiemodell.
- [Einrichtung und Grenzen](docs/CAPTAIN-4.md)

## 3.5.0

- Das Cockpit für Administratoren bietet Hausansicht, Diagnose, 24-Stunden-Plan und einen Sonnenschutz-Simulator für den heutigen Tag. Sperren, Kontakte, Wetter und Zusatzbedingungen entsprechen dem aktuellen Stand. Die Simulation sendet keine Fahrbefehle.
- Bis zu 30 lokale Szenen. Ausführen aktiviert Handbetrieb für die übernommenen Rollläden. Das Protokoll speichert die letzten 250 Befehle und Prüfereignisse. Laufzeiten erfordern Bewegungsmeldungen des Antriebs.
- Captain Connect benötigt Heating Captain ab 1.3.0 auf derselben Home-Assistant-Instanz. Dort in der Raumanalyse freigeben, hier jedem gewünschten Rollladen ein Thermostat zuordnen und die Sonnenautomatik aktivieren. Direkte Sonne kann unter 15 °C Außentemperatur zur Erwärmung genutzt werden. Bei Kühlung oder Übertemperatur wird verschattet. Hitzeschutz hat Vorrang.

## 3.4.1

- Check door protection at dispatch, including queued group commands and missing position feedback.
- Cancel pending position retries when paused.

## 3.4.0

New look for the sidebar panel – everything works as before, it is only arranged differently.

- **Captain design**: dark surfaces with amber accents, a sidebar with *Overview · Shutters · Awnings ·
  Garage doors · Roof windows · Settings* and a header with the main switch (*Automation on/off*),
  a notice bell (alarms, emergency, frost lock, awning/roof-window guard) and the language.
- **Design selectable** under *Settings → Appearance → Panel design*: *Dark* (default), *Light* or
  *Automatic – like Home Assistant* (follows the Home Assistant light/dark mode). Stored for every
  device; the change is previewed while editing.
- **Overview tiles**: weather with temperature, sunrise and sunset · *X of Y shutters closed* ·
  *Automations* (main switch and area switches – a click opens the times of the day, the area switches
  and vacation / school holidays) · 3-day forecast (from the forecast or weather entity; without one:
  today and tomorrow as before).
- **Rooms**: device tiles with window picture, state badge, big percentage, slider and round
  up/stop/down buttons; gear = edit, ⋮ = pause, sun protection, vent, privacy, My position.
  Garage doors and roof windows get one large *Open / Close* button (*Stop* while moving).
  *Tiles | List* switch (remembered per browser), device type and room as drop-downs.
- **Bottom row**: *Group control* (open, stop, close, sun protection, automation for the chosen room or
  device type, with the number closed and the average position), *Scenes* (Morning = open,
  Sun protection, Evening = close, Vacation switch), *Sun position* (arc with sunrise, sunset and
  elevation) and *Weather & notices* (wind, rain, humidity and all active warnings).
- The sidebar shows the version and whether Shutter Captain is set up (*System online*).
- **Dashboard card in the Captain design** as well: dark (or light) card with amber accents, framed window
  pictures, state badges, round buttons and amber sliders. New editor option *Design*: *Like panel*
  (default – follows *Panel design*), *Dark*, *Light* or *Classic* (the previous look). Your own
  background, text colour and background image still take precedence.
- Docs: new explainer video (2:03, German and English) and teaser GIFs in the Captain design, new
  screenshots of panel, editor and card.

## 3.3.2

- **Closing the door no longer moves a shutter that was opened by hand.** With *catch up after
  closing* (e.g. profile *terrace door*) the shutter only returns when something was actually
  postponed while the door was open – a move held back by the lockout, or the shutter moved because
  the door opened. Before, it always went to the last automation target, so a shutter opened by hand
  in the morning (opening mode *off*) closed again as soon as the door was shut.
- **Opened or closed by hand to the configured position** now also becomes the automation target
  until the next scheduled event (automation stays active as before). The sun-protection position
  is left out – shading still decides that one itself.

## 3.3.1

- **Entity fields now have a real drop-down** (e.g. *Cover* when adding a shutter): click the field to
  see all matching entities, type to search by name or entity ID, pick with mouse or arrow keys. The
  browser suggestion list used before did not show up in Firefox, Safari and the companion apps, so
  the entity had to be typed by hand.
- **Covers without automation** (control view and device lists) have a new *Set up automation*
  button that opens *Add shutter* with this cover and its name already filled in.

## 3.3.0

Two new sections in the shutter editor: *Privacy by entity* and *Drive, lock & slats*. Everything is
off until you set it – existing shutters behave as before.

- **Privacy by entity** (e.g. bathroom light or occupancy, optionally inverted): while it is on the
  shutter stays at the privacy position with its own slat angle (or *height unchanged*: only the
  slats turn). It has priority over opening, sun protection and opening stages; the evening close
  still closes (the more closed height wins, the slats keep the privacy angle). When it ends the
  shutter goes where the automation wants it *now* – so a morning opening held back is caught up and
  an evening close made during privacy stays. Switched on after a manual move, it still moves and
  afterwards returns to the manual position. A short dropout of the entity changes nothing.
  - **Second privacy stage**: own entity, position and slat angle with priority over the first
    stage (e.g. light on: slats only, bathing: fully closed); also works on its own.
  - **Own position while the sun is in front of the window** (window orientation ± range).
  - The privacy button now also uses the privacy slat angle. Services and group commands move as
    asked.
- **Lock entity** per shutter or awning (e.g. *window cleaning* or a KNX actuator lock): while it is
  on, no automatic command is sent. Manual control, buttons and services still work; emergency,
  fire alarm and the awning wind/rain/frost protection still move. A held-back move is **caught up
  once** when the lock ends and the window is closed (can be switched off), also after a restart.
- **Move check**: after the travel time Shutter Captain checks whether the position was reached and
  sends the command again (1–5 retries) – against lost radio commands. Gives up with a log warning.
- **Drives without position feedback** (Somfy RTS and similar): Shutter Captain remembers the
  position it sent last; manual detection is off for such drives. A **My button** of the drive
  (button, script or scene) is used for the My position and – for drives without positions or
  feedback – for targets up to 15 % from the My position (e.g. sun protection).
- **Height unchanged** per state (open, closed, sun protection): only the slats move – for venetian
  blinds that stay down all day. Schedule, brightness, sun protection, group commands and returns
  after window or lock respect it.
- **Slats only once the height is reached** (many KNX actuators reset the angle after a height move);
  sent after 3 minutes at the latest.
- New shutter state **Locked**, new reasons in the panel and plausibility hints (height unchanged
  without slat angle, privacy that moves nothing, move check without position feedback).

## 3.2.3

- README: the outdated "HACS Default" badge is replaced by a Marketplace badge; the intro now also
  names garage doors and roof windows.
- German README: the old "New in 2.5/2.6" sections are merged into "Weitere Funktionen", and the
  unrelated Shutter Pilot integration is referred to as being in the Marketplace.
- `PUBLISHING.md` (personal notes) is no longer part of the repository.
- No code changes compared to 3.2.2.

## 3.2.2

- The panel shows the installed version next to its name in the header bar.
- README: installation now describes the built-in Marketplace (Home Assistant 2026.11 and newer);
  the HACS steps are kept for Home Assistant 2026.10 and older.

## 3.2.1

- **License changed to GPL-3.0** (previously MIT). Using Shutter Captain stays free and unchanged;
  anyone who distributes a modified version must publish it under the GPL-3.0 as well.
  Versions up to and including 3.2.0 remain available under the MIT License.
- No code changes compared to 3.2.0.

## 3.2.0

- **Frost by temperature**: a temperature sensor (Settings → Alarms) can drive the frost alarm
  ("frost protection when colder than") and a **frost lock** ("frost lock when colder than"), each
  with 1 °C hysteresis; -50 = off. The frost trigger entity keeps working as before.
- **Frost opening position** per shutter: while frost is active the automation only opens up to this
  position (-1 = off); when the frost is over the shutter opens fully.
- **Frost lock** per shutter: below the lock temperature the shutter is not moved automatically at
  all (schedule, sun, stages, window, wind/rain alarms). Manual control, explicit commands, the fire
  alarm and the emergency input still work.
- **Second closing stage aligned**: triggers brightness, time and entity can now be combined with
  **AND** (all configured triggers must apply, default) or **OR**; stage 2 only follows a *full*
  close (not the intermediate / partial position). The time is a real trigger now and also works
  after midnight (e.g. stage 1 at 21:00, stage 2 at 01:00).
- **Second opening stage**: in the morning first only to a partial position, fully open later –
  by brightness (with minimum duration), time and/or entity (AND/OR). Without a trigger the shutter
  opens fully at once. Sun protection starts once it is fully open.
- **Insect protection**: once a day briefly fully up and back to the previous position, slats
  included – time window (default 11–16), optional temperature sensor with minimum (default 15 °C)
  and a condition entity. Skipped when the shutter was fully up that day; waits while the window is
  open, a lock, alarm or frost is active or the automation is off. Stored, so no second run after a
  restart (and a shutter caught at the top by a restart goes back).
- **Privacy position** (default 30 %) and **My position** (default 50 %) per shutter and awning:
  buttons, services `shutter_captain.privacy` / `shutter_captain.my_position`, menu entries in the
  panel and buttons in the dashboard card (option *Privacy / My position buttons*). Held until the
  next scheduled event, like venting. The lockout protection applies; panel and card ask first and
  only then move down in front of an open door.
- **New device type roof window**: closes on rain and wind (also in manual mode and with the main
  switch off), cannot be opened by command or vent button while it rains, closes after X minutes
  open and at an evening time, vent button with its own vent position. Own edit tab, own settings
  tab, own filter in the overview, own symbol in panel and card. Never moved by shutter schedules or
  groups.
- **Plausibility hints** in the panel editor, the device list and the settings, e.g. lockout allows
  closing with the door open, opening is off so sun protection never applies, a stage without
  trigger, overlapping brightness time windows, frost settings without a frost source.
- Fixed: the status chips of the dashboard card showed "Open"/"Closed" without the number of
  shutters (label clash with the garage door states).

## 3.1.2

- README: optional "Support this project" section with a PayPal link. Shutter Captain stays free –
  all features remain fully available.

## 3.1.1

- README: animated preview and a 65-second explainer video; new screenshots.
- README: the "Coming from Shutter Pilot 1.x?" note now says it only concerns the earlier custom
  repository of this project, not the unrelated *Shutter Pilot* integration in the default catalog.

## 3.1.0

- **Garage doors: emergency opener** (e.g. one or more smoke detectors, optionally also the fire
  alarm and the emergency input). Highest priority – overrides everything: the door always opens
  fully as escape route, also in manual mode, with the main switch off or blocked by conditions,
  and is reopened if someone closes it. No automatic closing while it is active.
- **Opening and closing height** for garage doors (doors that report a position).
- **Open / close by condition** (entity, is on/off/greater/less/equal): either *move when met* or
  *only allowed while met*.
- **Open when someone comes home** (one or more persons).
- **Light when opening** (also by hand or remote): on for X minutes, and optionally off when the
  door closes after an adjustable delay.
- **Vent** for garage doors with an own vent height; the "close after X minutes" timer waits while
  venting.
- **Door switch (impulse)** per garage door: switch, button or relay that moves the door instead of
  the cover services (e.g. a Shelly with auto-off).
- **Settings fully separated by device type**: tabs *Shutters · Awnings · Garage doors ·
  Appearance*. The former *General* settings (astro, days, alarms, behaviour) now belong to the
  shutters only. Awnings get their own sun elevation, travel/wait time, position tolerance, manual
  mode settings and their own emergency (retract on own entities, optionally also on the shutter
  fire alarm / emergency input – on by default, as before); the shutter alarms no longer move
  awnings. Garage doors get their own position tolerance.
- **Overview per device type**: with *Awnings* or *Garage doors* selected, the areas (living /
  sleeping / children) and the shutter sun protection button disappear (garage doors: also the sun
  card). Instead an **Automatic | Manual** card switches all awnings or all garage doors at once,
  with a switch per device. Awning tiles no longer show the shutter up/down switches and times.
- Group command service: new action `manual` and new field `device_type` (shutter, awning,
  garage) – awnings and garage doors are always addressed as a whole type.
- New field type for several entities (persons, smoke detectors) in panel and options flow.

## 3.0.0

- **Shutters, awnings and garage doors are handled separately.**
  - New device type *Garage door / gate* with its own settings: close automatically after X minutes
    open, close at a fixed evening time, close when everyone has left (presence entity). Garage
    doors are never moved by schedules, sun, groups, resume or the emergency input.
  - Awnings get their own settings: wind sensor (switch or km/h), rain sensor, temperature,
    retract on frost, extend only from a minimum temperature, retract at an evening time. They
    extend in sun protection and retract otherwise.
  - Group devices and area commands only contain shutters.
- **One overview** with a type filter (All · Groups · Shutters · Awnings · Garage doors). Covers
  that Shutter Captain does not automate are shown below as simple control tiles. The separate
  *Control* tab is gone.
- Panel tabs **Edit shutters · Edit awnings · Edit garage doors**; new devices get sensible
  defaults per type, and the form only shows what fits the type.
- **Settings split** into General · Shutters · Awnings · Garage doors.
- Own pictures, icons and labels per type in panel and dashboard card (awning fabric "extended /
  retracted", garage door panels "open / closed").

## 2.8.0

- **Door/window profiles** replace the three overlapping window fields: *Terrace door* (up when
  opened, never down while open, back to automation after closing), *Vent window* (vent position
  when opened/tilted, at night first closed then vent position), *Protection only* (no reaction,
  never down while open) and *Custom* (the single fields as before). Contradicting combinations
  like "open on door opening, but close while open" can no longer be set with a profile.
  Existing shutters keep *Custom* until changed.
- Every shutter tile in panel and dashboard card shows an **Automatic | Manual** switch.

## 2.7.0

- **Safety fix – lockout protection can no longer be bypassed.** A central check right before every
  cover command stops any automatic downward move while the door/window is open (schedule, alarms,
  late close, group devices, stages). Only the emergency input may override it.
- A window/door contact that is unavailable (e.g. right after a restart) now counts as *not closed*,
  and its reappearance is no longer treated as a door event (no movement on restart).
- *Late close* no longer ignores the lockout protection.
- Closing a shutter by hand in card or panel while its door is open asks for confirmation first
  (tile ↓, slider, header ↓, group tiles, *Control* tab). Cancel = only the other shutters move.
- New switch **Automatic** per shutter: off = manual (the automation leaves it alone), on = back to
  automatic. Also as a chip on every card tile.
- New card **Shutter Captain – shutter** for a single shutter or group, sized for dashboard sections.
  The full **Shutter Captain** card now starts with all shutters.

## 2.6.0

- **Emergency input** (Settings → Alarms): e.g. a smoke detector. Highest priority – overrides
  alarms, manual mode, pause and the main switch; every shutter goes to the emergency position
  (default fully open), awnings retract. When it ends, alarms are re-applied, otherwise the
  shutters return to their automation position. Red banner in the panel.
- **Closing stages** per shutter (new form section):
  - Stage 1 can also be triggered by an entity (e.g. a light turning on), not before a set time.
  - Stage 2 (night) moves to its own position and slat angle – by its own brightness threshold
    (X minutes below, own or global sensor), an entity and/or not before a time. Only after
    stage 1, with automation on, no lock and the window closed. It is Shutter Captain's own move,
    so it never counts as manual.
- **Brightness time windows**: "Brightness opens from" and "Brightness closes from" replace the
  fixed noon border (separate thresholds for opening and closing already existed).
- **New panel tab "Control"**: every cover in Home Assistant – groups, shutters and blinds,
  awnings, garage doors and gates – with open/stop/close, slider, filter and search. Garage doors
  and gates ask before moving.
- Separate *forecast entity* (Appearance) for weather providers without forecasts; an unknown
  forecast no longer blocks sun protection.

## 2.5.0

- **Minimum gap between all cover commands** (Settings → Behaviour, default 1 s): one queue for every
  shutter, group and area – never several radio commands at once (Homematic IP duty cycle).
- **Sun protection start delay**: shading starts only after the sun has been shining for X minutes.
- **Weather forecast / weather condition**: sun protection only if today's forecast reaches X °C
  and/or the current weather is one of the chosen conditions (weather entity under Appearance).
- **Main switch** *Automation (all)*: switches every automatic move off (alarms keep working);
  also a chip in the panel.
- **Presence simulation**: scheduled times shift randomly by up to ±X minutes per day and shutter,
  optionally only on vacation.
- **Light action**: a light/switch per shutter turns on with automatic closing (dimmable) and off
  when opening.
- **Vent button** per shutter (button entity, panel menu, service `shutter_captain.vent`).
- **Slat tilt for open and closed** in addition to sun protection.
- **Event `shutter_captain_cover_moved`** for every automatic move (entity, position, previous
  position, reason, area).
- **Own conditions** (up to two entities, AND/OR, on/off/greater/less/equal): sun protection only
  when met, close only partly in the evening (e.g. hot and someone home), don't close or don't open.
- **Sun protection months** (e.g. April–September, also across the new year).
- **Awning mode**: wind, rain and fire alarms retract the awning (closed position).

## 2.4.0

- The card is configured where it is used again: *Edit dashboard → Add card → Shutter Captain*.
  Its visual editor picks shutters and groups (or *all shutters*), reorders them with the mouse and
  holds all look options (layout, shape, accent/background/text colour, font, background image with
  darkening, status chips, header controls, times, automation switches, slider, vacation/automatic/
  manual buttons).
- Removed the *Dashboard cards* tab from the panel and the stored card designs. Cards that pointed to
  a design (`card: …`) show a hint – open *Edit* and choose the shutters again.

## 2.3.0

- Dashboard cards are now designed in the panel (new tab *Dashboard cards*) instead of the card
  editor: drag shutters and groups into the card and arrange them with the mouse, pick layout,
  shape (round/soft/square), accent, background colour, text colour, font and a background image
  (upload or URL, adjustable darkening), and switch every part on or off. Live preview.
- *Add to dashboard* puts the card on any dashboard/view; *Copy YAML* gives `card: <id>`.
  Dashboards reference the design, so changes in the panel appear everywhere at once.
- Card option *All Shutter Captain shutters*: always contains every shutter, including new ones;
  one-click preset *Card for all shutters* with vacation/automatic/manual buttons.
- New status chips (e.g. "3 open", "1 window open", "2 manual") and mode buttons
  *Vacation*, *Automatic* (resume all) and *Manual* (pause all) – each can be shown or hidden.
- The card adapts to its own width (container queries): several columns when wide, one column
  on narrow dashboards, a compact view in very small columns.

## 2.2.0

- Panel and card: the window shows the real time of day (dawn, day, dusk, night with stars) and,
  with a weather entity, clouds, rain or snow.
- Panel and card: a moving shutter is visible – the slats run in the travel direction and an arrow
  shows up or down.
- Card: new compact layout – one chip per shutter (window, name, state, position); tap opens the controls.
- New settings page *Appearance*: accent colour for panel and card (Amber, Indigo, Teal, Ocean,
  Forest, Rose or your Home Assistant theme) and the weather entity.

## 2.1.0

- New dashboard card *Shutter Captain* with a visual editor: tick shutters and group devices,
  sort them, grid or list layout, header controls for all, next times, automation switches and
  slider can be switched on/off. Loaded automatically, no dashboard resource needed. German/English.
- Fix: a shutter set to *Move on window change: Open* (without *Catch up after window closes*)
  went down again as soon as the door was closed. It now stays where it is, as configured; the
  panel shows "Window closed – stays put".

## 2.0.0

- **Breaking: renamed to Shutter Captain.** New domain `shutter_captain` (folder
  `custom_components/shutter_captain`), services `shutter_captain.command` / `.pause` / `.resume`,
  entity IDs `…shutter_captain_…`. The old name clashed with another integration in the HACS store.
  Coming from 1.x: remove *Shutter Pilot*, install *Shutter Captain* and set it up again.
- README: install via HACS search first, custom repository as fallback.
- New group devices *Living area*, *Sleeping area*, *Children's area* (each with the shutters that
  use that area's time profile) and *All shutters*. Each is a device with one cover named like the
  device, so voice assistants (Alexa, Google, Assist) find it by the plain name and it can be put in
  a room. Shows the average position; open, close, stop, set position and slat tilt for all members.
- New per-shutter setting *Area (group)*: put a shutter into the living, sleeping or children's
  group regardless of its schedule (default *Automatic* = from *Open/Close by*). Also used by the
  area buttons and the panel filter.
- The *Children's area* group always exists (unavailable until a shutter is assigned), so all
  three area devices are there from the start.
- Panel: language selector (Auto / Deutsch / English) in the toolbar; it switches the whole panel
  including the editor labels and is remembered per browser.
- Panel: compact toolbar on phones; the panel file URL now changes with every file change, so
  browsers no longer show an outdated panel after an update.
- Fix: error in the log when the integration was reloaded after Home Assistant had started.

## 1.0.0

- First release: time profiles for three areas, astro and golden hour, sun protection by sun
  position/temperature/light with hysteresis and slat tilt, window contacts with lockout
  protection and vent positions, alarms (fire, rain, wind 1/2, frost), workday/vacation/school
  holidays, summer and Christmas periods, late close, intermediate position, manual detection.
- Sidebar panel with live overview, editor for all shutters (including bulk edit) and global settings.
- Services `command`, `pause`, `resume`; diagnostics; German and English.
