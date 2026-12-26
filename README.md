# Shutter Captain

[![Home Assistant Marketplace](https://img.shields.io/badge/Home%20Assistant-Marketplace-41BDF5.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=Fab29-690&repository=ha-shutter-captain&category=integration)
[![Validate](https://github.com/Fab29-690/ha-shutter-captain/actions/workflows/validate.yml/badge.svg)](https://github.com/Fab29-690/ha-shutter-captain/actions/workflows/validate.yml)

**Automatic control of shutters, blinds, awnings, garage doors and roof windows for Home Assistant** – time profiles, sunrise/sunset,
golden hour, sun protection by sun position and temperature, window contacts with lockout
protection, alarms (fire, rain, wind, frost), holidays and vacations – all configured in a
dedicated sidebar panel.

Inspired by the excellent ioBroker adapter *shuttercontrol*, rebuilt natively for Home Assistant.

🇩🇪 [Deutsche Anleitung](README.de.md)

**[Heat and glare protection 2.0](docs/SOLAR.md#english)** · Keep a west window open on a hot morning by setting its sun sector. Give heat and glare separate targets. When both are active, 20 % wins over 60 %. Existing installations retain their previous policy until you select 2.0.

**4.5.0 · Resident state & daily control** · To open only once daylight and wake-up coincide, use **Settings → Shutters → Resident state & daily control** and choose **AND**. A brightness trigger is remembered until permission arrives. Disabled by default. [Setup, inheritance and the Issue #2 example](docs/DAY-CONTROL.md#english)

**New in 4.4.0** · With [Close Delay](docs/CLOSE-DELAY.md#english), a shutter can stay open while the Christmas lights are on and someone is home. Set a closing deadline and optionally reopen on arrival. Both options are off by default and work without Captain Connect.

The setup guide explains every step and walks you through a test movement, schedules, contacts and shading. [Setup guide (German)](docs/CAPTAIN-4.md)

[![Shutter Captain in action](https://raw.githubusercontent.com/Fab29-690/ha-shutter-captain/main/docs/video/teaser.gif)](https://github.com/Fab29-690/ha-shutter-captain/blob/main/docs/video/shutter-captain-en.mp4)

▶️ **[Watch the explainer video (2:03, English)](https://github.com/Fab29-690/ha-shutter-captain/blob/main/docs/video/shutter-captain-en.mp4)** · [German version](https://github.com/Fab29-690/ha-shutter-captain/blob/main/docs/video/shutter-captain.mp4)

![Overview](https://raw.githubusercontent.com/Fab29-690/ha-shutter-captain/main/docs/images/overview.png)

## Features

| | |
|---|---|
| **Time profiles** | Three areas (living, sleeping, children) with workday and weekend times. Fixed time, sunrise/sunset or golden hour, always limited by an earliest/latest opening and a latest closing time. Friday closes with weekend time, Sunday with workday time. |
| **Per shutter** | Open and close independently by area, area *with* auto switch, sunrise/sunset, sun elevation, golden hour, brightness sensor or manual only. Own open/closed positions. |
| **Sun protection** | By sun position (window orientation ± range), outside temperature, inside temperature and/or light sensor, AND-combined, with hysteresis. Ends below a configurable sun elevation. Keep-until-evening, end delay and heat protection. **Slat tilt** for venetian blinds. |
| **Window & door** | Open/tilt contact, vent positions, move on open/close, *lockout protection* (which direction may move while the door is open), close-then-vent, catch up after closing, delays. |
| **Alarms** | Fire (latched – escape routes stay open until released), rain, wind 1/2, frost – per shutter selectable, with priorities. Frost also by temperature, with a **frost opening position** and a **frost lock** (no automatic moves when frozen). |
| **Weather warnings** | Optional: on an official warning (DWD, MeteoAlarm, GeoSphere Austria) awnings retract and roof windows close before the storm arrives. On hail, choose per shutter whether it goes up or down. [How to set it up](docs/STORM-WARNING.md#english) |
| **Stages** | Closing stage 1 by entity, closing stage 2 (night) by brightness, time and/or entity with AND/OR – only after a full close. **Opening stage 2**: in the morning first a partial position, fully open later. |
| **Positions** | **Privacy** and **My position** per shutter as buttons, services and in panel and card. **Privacy by entity** (e.g. bathroom light) with a second stage and an own position while the sun is in front of the window. **Insect protection**: once a day briefly fully up and back. |
| **Drive** | **Lock entity** (window cleaning, actuator lock) with catch-up afterwards, **move check** with retries, drives **without position feedback** (Somfy RTS) and their **My button**, **height unchanged** per state (only the slats move) and **slats only once the height is reached** (KNX). |
| **Device types** | Shutters/blinds, awnings, garage doors/gates and **roof windows** (rain/wind closing, auto close, vent) – each with its own settings and symbol. |
| **Calendar** | Workday sensor (holidays), workday tomorrow, holiday at home and travelling as separate switches/entities, school holidays per area, summer period (don't close), Christmas position, late close, intermediate position. |
| **Manual detection** | Moving a shutter by hand pauses its automation. Moving it to a known position keeps automation active (with rounding). Ends at the next scheduled event, after a timeout or only on resume – your choice. Panel and Analysis show since when and why. |
| **Group commands** | Open / close / sun protection / resume for all or per area – as buttons, services and in the panel. |
| **Group devices** | One device per area plus *All shutters*, each with a cover named like the device – so Alexa, Google and Assist know it as "Living area". Average position, open/close/stop/position/tilt for every member at once. |

### Beyond the ioBroker adapter

- **Sidebar panel** in the *Captain design* (dark with amber accents, or light / like Home Assistant): weather, sun and
  forecast tiles, room tiles with animated window, state, *why* it is where it is, next open/close and sun compass,
  group control, scenes and a notice bell.
- **Edit all shutters in one table**, duplicate, delete – and **bulk edit**: select several shutters and change a setting for all of them at once.
- **Pause** a shutter for 1 h / 3 h / until resumed (service `shutter_captain.pause`), e.g. for a party.
- **Native slat tilt** instead of two entries per blind.
- **Explainable**: every shutter exposes a `reason` attribute ("window open – lockout blocks the move").
- **Brightness control with guard**: darkness only closes in the evening and brightness only opens in the morning, after a minimum duration – passing clouds don't close the house.
- Manual mode can expire automatically.
- **Plausibility hints** in the panel point out settings that contradict each other or can never have an effect. Confirm the ones you want that way.
- **"Still open" reminder** at night: which shutters are open and why, with a *Close now* button on the phone.
- **Customise the overview** under Settings → Customise overview: move cards with the mouse, drag them to size, hide them, choose shape and colour.
- **Your own views** (overview, favorites, rooms, menu) are stored per user in Home Assistant and look the same on all devices.
- Diagnostics download, German and English translations, light and dark theme.

## Installation

### Marketplace (Home Assistant 2026.11 and newer – recommended)

Since Home Assistant 2026.11 the community store is built in as the **Marketplace** – there is
nothing to install first.

[![Open in the Marketplace](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=Fab29-690&repository=ha-shutter-captain&category=integration)

1. *Settings → Marketplace*, search for **Shutter Captain** and open it
   (or use the button above).
2. Click *Install*. If Home Assistant asks for a restart, restart it
   (*Settings → System → Repairs*).
3. *Settings → Devices & services → Add integration → Shutter Captain*.

The first time you open the Marketplace, Home Assistant asks you to accept a short notice about
community projects. No GitHub account is needed.

### HACS (Home Assistant 2026.10 and older)

1. Open HACS in the sidebar, search for **Shutter Captain** and click *Download*.
2. Restart Home Assistant.
3. *Settings → Devices & services → Add integration → Shutter Captain*.

> **Coming from Shutter Pilot 1.x?** This only applies if you installed the earlier version of *this*
> project as a custom repository (`Fab29-690/ha-shutter-pilot`, domain `shutter_pilot`). It has nothing
> to do with the unrelated *Shutter Pilot* integration by fschubi in the default catalog – if you use
> that one, leave it alone.
> The integration was renamed (new domain `shutter_captain`): remove the old *Shutter Pilot* custom
> repository in the Marketplace (or HACS) and its entry under *Devices & services*, install Shutter Captain and set it up again.

### Manual

Copy `custom_components/shutter_captain` into your `config/custom_components` folder and restart.

## Setup

1. Open **Shutter Captain** in the sidebar. The setup guide starts on your first visit.
2. Pick a shutter and answer the questions: Does it move correctly? When should it move? Is there a window contact? Does the sun bother you? The suggested answers are a good start.
3. Check the summary and save. Set up more shutters the same way.

Open the guide again under *Shutters → Setup guide*. Click a shutter there to see every setting. Area times, a workday sensor
([Workday integration](https://www.home-assistant.io/integrations/workday/)), alarms and a brightness sensor are under *Settings*.
Awnings, garage doors and roof windows have their own pages in the menu. The guide takes you there.

Everything can also be done in *Settings → Devices & services → Shutter Captain* (Configure = global settings, *Add shutter* / ⋮ *Reconfigure* = per shutter).

> **Positions** follow Home Assistant: `100 %` = fully open, `0 %` = closed.

![Editor](https://raw.githubusercontent.com/Fab29-690/ha-shutter-captain/main/docs/images/editor.png)

### Presence and Close Delay

**New in 4.4.1** · Add one or more `input_select` or `select` entities under **Presence sources**. For example, assign **Zuhause** and **Gäste** to Home and **Urlaub** and **Abwesend** to Away for `input_select.hausstatus`. New and ignored options remain unknown. No template binary sensor is required. [Issue #1 setup guide](docs/CLOSE-DELAY.md#english)

Open **Shutters → Edit → Close Delay**. For example, keep a shutter at its current height while the garden lights are on and someone is home. Select **Entity AND presence**, choose the light and people, set **Latest closing time** to 22:30 and allow a five-minute delay. If everyone leaves at 22:28 the deadline still applies at 22:30. Choose **Christmas only** to reuse your Christmas dates.

Close Delay and reopening are both off by default. Optional reopening needs a new arrival after sunset, confirmed automatic closure and a valid hold condition before the deadline. The editor and Analysis show the live state and times. Safety locks take priority. See [settings, timing and restart behaviour](docs/CLOSE-DELAY.md).

## Dashboard card

The card is loaded automatically – no resource needed. *Edit dashboard → Add card → Shutter Captain*.
In its editor pick the shutters and groups (or *all shutters*), arrange them with the mouse and set the
look: design (like the panel, dark, light or classic), layout (grid, list, compact), shape, accent/background/text colour, font, background image
(upload or URL, with darkening), status chips and the holiday at home / travelling / automatic / manual buttons. The card
adapts to its width – from phone to large screen.

![Card editor](https://raw.githubusercontent.com/Fab29-690/ha-shutter-captain/main/docs/images/card-editor.png)

![Card](https://raw.githubusercontent.com/Fab29-690/ha-shutter-captain/main/docs/images/card.png)

Under *Settings → Weather & forecast*, choose the current weather entity and an optional forecast entity. Leave the second field blank to use the same source for both.

Under *Settings → Appearance* pick the panel design (dark, light or like Home Assistant) and the accent colour. Layout *Compact* shows each shutter as a small
chip (tap opens the controls).

```yaml
type: custom:shutter-captain-card
title: Living area
entities: [cover.living_area, cover.kitchen]   # or all_shutters: true
layout: grid          # grid | list | chips
shape: soft           # rounded | soft | square
color: teal
font: rounded
show_vacation_home: true   # off work, at home
show_vacation: true        # travelling
```

## Entities

Hub device *Shutter Captain*

| Entity | Purpose |
|---|---|
| `switch.*_holiday_at_home` | Off work but at home: weekend times, nothing else changes |
| `switch.*_vacation` (*Travelling*) | Nobody is home: weekend times, plus presence simulation and heating setback if enabled |
| `switch.*_school_holidays` | Use weekend times |
| `switch.*_auto_living_area` … | Area auto switch (for "… (auto switch)" modes) |
| `button.*_all_open` / `_close` / `_sun_protection`, per area | Group commands |
| `button.*_all_resume_automation` | Leave manual mode everywhere |
| `sensor.*_status` | Workday/day off/holiday at home/travelling/alarm, with sun and area times as attributes |
| `sensor.*_next_opening` … per area | Next open/close |

Per shutter: `sensor.<name>_automation_status` (with `reason`, `next_open`, `manual_until`, …),
next opening/closing, switches *Open automatically*, *Close automatically*, *Sun protection*,
button *Resume automation*.

## Event

Every automatic move fires `shutter_captain_cover_moved` with `entity_id`, `name`, `position`,
`previous_position`, `reason` and `area` – handy for notifications or a log book:

```yaml
triggers:
  - trigger: event
    event_type: shutter_captain_cover_moved
    event_data: { reason: alarm_wind1 }
```

## Services

```yaml
action: shutter_captain.command        # open | close | sun_protect | auto
data: { action: close, area: living }  # all | living | sleep | children

action: shutter_captain.pause
data: { entity_id: cover.living_room, minutes: 120 }   # omit minutes = until resumed

action: shutter_captain.resume
data: { entity_id: cover.living_room }

action: shutter_captain.vent          # move to the vent position
data: { entity_id: cover.living_room }

action: shutter_captain.close_open    # close what the "still open" reminder reported

action: shutter_captain.privacy       # privacy position (or: shutter_captain.my_position)
data: { entity_id: cover.living_room }  # override_lockout: true only after asking the user
```

## Coming from ioBroker shuttercontrol

| ioBroker | Shutter Captain |
|---|---|
| `control.closeAll` / `openLiving` / `sunProtectSleep` … | Buttons on the hub device, service `shutter_captain.command` |
| `control.autoAll` | Button *All: resume automation* |
| `control.Holiday` / `schoolfree` | Switches *Holiday at home*, *Travelling* / *School holidays* |
| `control.autoLiving` … | Switches *Auto living area* … |
| `shutters.autoUp/autoDown/autoSun.<name>` | Per-shutter switches |
| `shutters.autoState.<name>` | `sensor.<name>_automation_status` |
| Feiertage adapter | Workday integration |
| Two entries for height + slats | One shutter with *slat tilt in sun protection* |

## Support

Issues and ideas: [GitHub issues](https://github.com/Fab29-690/ha-shutter-captain/issues).
Please attach the diagnostics download (*Devices & services → Shutter Captain → ⋮ → Download diagnostics*).

## Support this project

Shutter Captain is and will remain free. Every feature is fully available to everyone – no paid
version, no locked functions, nothing you have to pay for.

If it makes your home a little more comfortable and you'd like to say thanks, you can support its
development with a completely voluntary donation:

[![Donate with PayPal](https://img.shields.io/badge/PayPal-Support%20this%20project-00457C?logo=paypal&logoColor=white)](https://www.paypal.com/donate/?hosted_button_id=MJXKHUFM5M7ZQ)

A ⭐ on GitHub, a bug report or an idea in the issues helps just as much. Thank you!

## License

Copyright (C) 2026 Fab29-690

Shutter Captain is free software: you can redistribute it and/or modify it under the terms of the
[GNU General Public License v3.0](LICENSE) as published by the Free Software Foundation.
It is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY.

Versions up to and including 3.2.0 were released under the MIT License.
