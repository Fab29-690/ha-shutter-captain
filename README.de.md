# Shutter Captain – Rollladensteuerung für Home Assistant

Automatische Steuerung von Rollläden, Jalousien, Markisen, Garagentoren und Dachfenstern: Zeitprofile, Sonnenauf- und
-untergang, Golden Hour, Sonnenschutz nach Sonnenstand und Temperatur, Fensterkontakte mit
Aussperrschutz, Alarme (Feuer, Regen, Wind, Frost), Feiertage und Urlaub – alles in einem
eigenen Panel in der Seitenleiste einstellbar.

Inspiriert vom ioBroker-Adapter *shuttercontrol*, nativ für Home Assistant neu gebaut.

**[Hitze- und Blendschutz 2.0](docs/SOLAR.md#deutsch)** · Ein heißer Morgen soll das Westfenster offen lassen? Wähle im Rollladen-Editor den Sonnenbereich für jede Regel getrennt. Bei 20 % Hitzeschutz und 60 % Blendschutz fährt der Rollladen auf 20 %. Bestehende Geräte behalten ihre Einstellungen bis zum Wechsel auf 2.0.

**4.5.0 · Bewohnerstatus & Tagessteuerung** · Sollen die Rollläden erst öffnen, wenn es hell ist und jemand aufgestanden ist? Unter **Einstellungen → Rollläden → Bewohnerstatus & Tagessteuerung** kannst du beide Bedingungen mit **UND** verbinden. Die erste Meldung bleibt vorgemerkt. Die Funktion ist standardmäßig aus. [Einrichtung, Vererbung und Beispiel aus Issue #2](docs/DAY-CONTROL.md#deutsch)

**Neu in 4.4.0** · Mit der [Schließverzögerung](docs/CLOSE-DELAY.md#deutsch) bleibt der Rollladen zum Beispiel offen, solange die Weihnachtsbeleuchtung an und jemand zu Hause ist. Du bestimmst die späteste Schließzeit und kannst das Wiederöffnen bei Heimkehr aktivieren. Beide Funktionen sind standardmäßig aus und funktionieren ohne Captain Connect.

Der Einrichtungsassistent erklärt jeden Schritt und führt durch Testfahrt, Fahrzeiten, Kontakte und Sonnenschutz. [Einrichtung und Grenzen](docs/CAPTAIN-4.md)

[![Shutter Captain in Aktion](https://raw.githubusercontent.com/Fab29-690/ha-shutter-captain/main/docs/video/teaser-de.gif)](https://github.com/Fab29-690/ha-shutter-captain/blob/main/docs/video/shutter-captain.mp4)

▶️ **[Erklärvideo ansehen (2:03, Deutsch)](https://github.com/Fab29-690/ha-shutter-captain/blob/main/docs/video/shutter-captain.mp4)** · [Englische Fassung](https://github.com/Fab29-690/ha-shutter-captain/blob/main/docs/video/shutter-captain-en.mp4)

![Übersicht](https://raw.githubusercontent.com/Fab29-690/ha-shutter-captain/main/docs/images/overview.png)

## Funktionen

- **Drei Bereiche** (Wohnen, Schlafen, Kinder) mit Zeiten für Arbeitswoche und Wochenende/Feiertag.
  Pro Bereich: *nur Zeit*, *Sonnenauf-/-untergang* oder *Golden Hour* – immer begrenzt durch
  früheste/späteste Öffnung und spätestes Schließen. Freitag schließt mit Wochenendzeit, Sonntag mit Wochenzeit.
- **Pro Rollladen** getrennt für Öffnen und Schließen: Bereich, Bereich mit Automatik-Schalter,
  Sonnenauf-/-untergang, Sonnenhöhe, Golden Hour, Helligkeitssensor oder nur manuell.
- **Sonnenschutz** nach Sonnenstand (Fensterausrichtung ± Bereich), Außen-/Innentemperatur und
  Lichtsensor (UND-verknüpft, mit Hysterese), Ende unter Sonnenhöhe, *halten bis abends*,
  Verzögerung, Hitzeschutz und **Lamellenwinkel** für Jalousien.
- **Fenster & Tür**: offen/gekippt, Lüftungshöhen, Fahren bei Öffnen/Schließen, **Aussperrschutz**,
  erst schließen und dann auf Lüftungshöhe, Nachfahren nach dem Schließen, Verzögerungen.
- **Alarme**: Feuer (bleibt verriegelt, bis „Alle öffnen/schließen“ gedrückt wird), Regen, Wind 1/2, Frost.
  Frost auch per Temperatur – mit **Frost-Öffnungshöhe** und **Frostsperre** (festgefroren: keine automatische Fahrt).
- **Unwetterwarnung** (optional): Bei einer amtlichen Warnung (DWD, MeteoAlarm, GeoSphere Austria) fahren Markisen ein und
  Dachfenster schließen, bevor das Wetter da ist. Bei Hagel wählst du je Rollladen hoch oder runter.
  [So richtest du es ein](docs/STORM-WARNING.md#deutsch)
- **Stufen**: Schließstufe 1 per Entität, Schließstufe 2 (Nacht) per Helligkeit, Uhrzeit und/oder Entität
  mit UND/ODER – nur nach vollständigem Schließen. **Öffnungsstufe 2**: morgens erst Teilhöhe, später ganz.
- **Sichtschutz** und **My-Position** je Rollladen als Knopf, Dienst und in Panel und Karte;
  **Sichtschutz per Entität** (z. B. Licht im Bad) mit zweiter Stufe und eigener Stellung, wenn die Sonne
  vor dem Fenster steht; **Insektenschutz**: einmal am Tag kurz ganz hoch und zurück.
- **Antrieb**: **Sperr-Entität** (Fenster putzen, Aktor-Sperre) mit Nachholen danach, **Fahrtprüfung** mit
  Wiederholung, Antriebe **ohne Positionsrückmeldung** (Somfy RTS) samt **My-Knopf**, **Höhe unverändert**
  je Zustand (nur die Lamellen fahren) und **Lamellen erst nach erreichter Höhe** (KNX).
- **Gerätetypen**: Rollläden/Jalousien, Markisen, Garagentore/Tore und **Dachfenster** (schließen bei
  Regen/Wind, automatisch nach X Minuten und abends, Lüften) – jeweils mit eigenen Einstellungen und Symbol.
- **Plausibilitäts-Hinweise** im Panel bei widersprüchlichen oder wirkungslosen Einstellungen. Gewolltes lässt sich bestätigen.
- **Meldung „noch offen“** am Abend: welche Rollläden offen sind und warum, mit Knopf **Jetzt schließen** auf dem Handy.
- **Übersicht frei gestalten** unter Einstellungen → Übersicht gestalten: Karten mit der Maus verschieben, in der Größe ziehen, ausblenden, Form und Farbe wählen.
- **Eigene Ansichten** (Übersicht, Favoriten, Räume, Menü) liegen pro Benutzer in Home Assistant und sind auf allen Geräten gleich.
- **Kalender**: Workday-Sensor (Feiertage), Arbeitstag morgen, Urlaub zu Hause und Verreist getrennt, Schulferien je Bereich,
  Sommer (nicht schließen), Weihnachtshöhe, spät schließen, Zwischenposition.
- **Handbetrieb-Erkennung** mit Rundung auf bekannte Höhen; endet beim nächsten Zeitereignis,
  nach einer Dauer oder erst bei „Fortsetzen“. Panel und Analyse zeigen, seit wann und warum.

### Weitere Funktionen

- **Notfall-Eingang** (z. B. Rauchmelder): höchste Priorität, alle Rollläden auf Notfallposition, Markisen fahren ein.
- **Schließstufen**: Stufe 1 auch per Entität (z. B. Licht an), Stufe 2 für die Nacht mit eigener Höhe,
  Lamellenwinkel, Lux-Schwelle und Uhrzeit.
- **Zeitfenster für die Helligkeitssteuerung** (öffnet ab / schließt ab).
- **Reiter „Steuern“**: alle Rollläden, Markisen, Garagentore und Tore aus Home Assistant an einem Ort.
- **Mindestabstand zwischen allen Fahrbefehlen** – schont den Duty-Cycle von Homematic IP.
- **Sonnenschutz erst nach X Minuten** anhaltender Sonne, **Wettervorhersage** (Höchsttemperatur) und
  **Wetterlage** als Bedingung, **Monate** für den Sonnenschutz.
- **Hauptschalter** „Automatik (gesamt)“, **Anwesenheitssimulation** (zufällige Zeiten), **Lichtaktion**
  beim Schließen, **Lüften-Knopf**, **Lamellenwinkel** für Offen/Geschlossen, **Markisen-Modus**.
- **Eigene Bedingungen** (z. B. „abends nur halb schließen, wenn es heiß ist und jemand zu Hause ist“).
- Ereignis `shutter_captain_cover_moved` bei jeder automatischen Fahrt.

### Verbesserungen gegenüber ioBroker

- **Seitenleisten-Panel** im *Captain-Design* (dunkel mit Bernstein-Akzenten, wahlweise hell oder wie Home Assistant):
  Wetter-, Sonnen- und Vorhersage-Kacheln, Raum-Kacheln mit animiertem Fenster, Status, **Begründung**
  („Fenster offen – Aussperrschutz verhindert Fahrt“), nächsten Zeiten und Sonnenkompass, Gruppensteuerung,
  Szenen und Hinweis-Glocke.
- **Alle Rollläden in einer Tabelle bearbeiten**, duplizieren, löschen – und **Mehrfachbearbeitung**:
  mehrere Rollläden auswählen und eine Einstellung für alle gleichzeitig ändern.
- **Pause** für 1 h / 3 h / bis Fortsetzen (z. B. bei einer Party).
- **Lamellen nativ** statt zwei Einträge pro Jalousie.
- **Helligkeitssteuerung mit Schutz**: Dunkelheit schließt nur abends, Helligkeit öffnet nur
  morgens – jeweils erst nach einer Mindestdauer. Eine Gewitterwolke mittags schließt nicht das ganze Haus.

## Installation

**Marketplace (Home Assistant 2026.11 und neuer – empfohlen):**

Seit Home Assistant 2026.11 ist der Community-Store als **Marketplace** fest eingebaut – vorher muss
nichts installiert werden.

[![Im Marketplace öffnen](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=Fab29-690&repository=ha-shutter-captain&category=integration)

1. *Einstellungen → Marketplace*, nach **Shutter Captain** suchen und öffnen
   (oder den Button oben verwenden).
2. *Installieren* klicken. Fragt Home Assistant nach einem Neustart, neu starten
   (*Einstellungen → System → Reparaturen*).
3. *Einstellungen → Geräte & Dienste → Integration hinzufügen → Shutter Captain*.

Beim ersten Öffnen des Marketplace fragt Home Assistant einmal nach der Bestätigung eines kurzen
Hinweises zu Community-Projekten. Ein GitHub-Konto ist nicht nötig.

**HACS (Home Assistant 2026.10 und älter):**

1. HACS in der Seitenleiste öffnen, nach **Shutter Captain** suchen und *Herunterladen* klicken.
2. Home Assistant neu starten.
3. *Einstellungen → Geräte & Dienste → Integration hinzufügen → Shutter Captain*.

> **Umstieg von Shutter Pilot 1.x?** Das betrifft nur, wer die frühere Version *dieses* Projekts als
> benutzerdefiniertes Repository installiert hat (`Fab29-690/ha-shutter-pilot`, Domain `shutter_pilot`).
> Mit der gleichnamigen, davon unabhängigen Integration *Shutter Pilot* von fschubi aus dem Marketplace hat
> das nichts zu tun – wer diese nutzt, lässt sie einfach installiert.
> Die Integration wurde umbenannt (neue Domain `shutter_captain`): das alte benutzerdefinierte Repository
> *Shutter Pilot* im Marketplace (bzw. in HACS) und den Eintrag unter *Geräte & Dienste* entfernen, Shutter Captain installieren
> und neu einrichten.

**Manuell:** `custom_components/shutter_captain` nach `config/custom_components` kopieren und neu starten.

## Einrichtung

1. In der Seitenleiste **Shutter Captain** öffnen. Beim ersten Mal startet der Einrichtungsassistent.
2. Rollladen auswählen und den Fragen folgen: Fährt er richtig? Wann soll er fahren? Gibt es einen Fensterkontakt? Stört die Sonne? Die vorgeschlagenen Antworten passen für den Anfang.
3. Zusammenfassung prüfen und speichern. Weitere Rollläden richtest du genauso ein.

Später öffnest du den Assistenten unter *Rollläden → Assistent*. Alle Einstellungen stehen im Editor, wenn du dort einen Rollladen anklickst. Zeiten der Bereiche, Feiertage, Alarme und Helligkeitssensor findest du unter *Einstellungen*.
Markisen, Garagentore und Dachfenster haben eigene Seiten im Menü. Der Assistent führt dorthin.

> **Positionen** wie in Home Assistant: `100 %` = ganz offen, `0 %` = geschlossen.

### Anwesenheit und Schließverzögerung

**Neu in 4.4.1** · Wähle unter **Anwesenheit erkennen über** eine oder mehrere Auswahllisten vom Typ `input_select` oder `select`. Für `input_select.hausstatus` kannst du beispielsweise **Zuhause** und **Gäste** als anwesend sowie **Urlaub** und **Abwesend** als abwesend markieren. Neue und ignorierte Optionen bleiben unbekannt. Du brauchst keinen zusätzlichen Template-Binärsensor. [Anleitung zu Issue #1](docs/CLOSE-DELAY.md#deutsch)

Öffne **Rollläden → Bearbeiten → Schließverzögerung**. Wenn du zum Beispiel die Gartenbeleuchtung sehen möchtest, wähle **Entität UND Anwesenheit**, die Beleuchtung und die gewünschten Personen. Mit fünf Minuten Nachlauf und einer Frist um 22:30 Uhr fährt der Rollladen auch dann um 22:30 Uhr, wenn die letzte Person erst um 22:28 Uhr geht. Über **Nur Weihnachtszeit** gelten deine vorhandenen Weihnachtsdaten.

Die Verzögerung und das Wiederöffnen sind standardmäßig aus. Für das Wiederöffnen müssen eine bestätigte automatische Schließung, eine neue Heimkehr nach Sonnenuntergang und die Haltebedingung vor Fristablauf zusammenkommen. Geräteeinstellungen und Analyse zeigen Zeiten und aktuellen Status. Schutzfunktionen behalten Vorrang. [Konfiguration, Fristen und Neustart](docs/CLOSE-DELAY.md#deutsch).

## Gruppen

Shutter Captain legt automatisch Gruppen-Geräte an (jeweils mit einem gleichnamigen Rollladen, den Alexa,
Google und Assist unter diesem Namen finden): **Wohnbereich**, **Schlafbereich**, **Kinderbereich**
(jeweils alle Rollläden, die das Zeitprofil des Bereichs nutzen) und **Alle Rollläden**. Sie zeigen die
mittlere Position und fahren alle Mitglieder gemeinsam (auf, zu, stopp, Position, Lamellen).
Wird eine Gruppe auf eine konfigurierte Höhe gefahren (z. B. ganz auf/zu), bleibt die Automatik aktiv;
bei anderen Positionen gehen die Rollläden in den Handbetrieb.

## Dashboard-Karte

Die Karte wird automatisch geladen – keine Ressource nötig. *Dashboard bearbeiten → Karte hinzufügen →
Shutter Captain*. Im Editor wählst du die Rollläden und Gruppen (oder „Alle Rollläden“), ordnest sie per
Maus an und stellst das Aussehen ein: Design (wie Panel, dunkel, hell oder klassisch), Darstellung (Raster, Liste, Kompakt), Form, Akzent-, Hintergrund-
und Schriftfarbe, Schriftart, Hintergrundbild (hochladen oder Adresse, mit Abdunkeln), Status-Chips und
die Schalter Urlaub zu Hause / Verreist / Automatik / Manuell. Die Karte passt sich ihrer Breite an – vom Handy bis zum
großen Bildschirm.

![Karten-Editor](https://raw.githubusercontent.com/Fab29-690/ha-shutter-captain/main/docs/images/card-editor.png)

![Karte](https://raw.githubusercontent.com/Fab29-690/ha-shutter-captain/main/docs/images/card.png)

Unter *Einstellungen → Wetter & Wettervorhersage* wählst du die Wetter-Entität für die aktuellen Werte und optional eine eigene Vorhersage-Entität. Bleibt das zweite Feld leer, wird die erste Quelle für beides verwendet.

Unter *Einstellungen → Darstellung* wählst du das Design des Panels (dunkel, hell oder wie Home Assistant) und die Akzentfarbe. Darstellung *Kompakt* zeigt jeden
Rollladen als kleinen Chip (antippen öffnet die Steuerung).

### Zwei Karten

- **Shutter Captain** – die ganze Übersicht (startet mit allen Rollläden), ideal als volle Karte.
- **Shutter Captain – Rollladen** – ein einzelner Rollladen oder eine Gruppe, passend für Abschnitte.

Wird ein Rollladen von Hand heruntergefahren, während seine Tür offen ist (Aussperrschutz), fragt die Karte vorher nach.

## Dienste

```yaml
action: shutter_captain.command          # open | close | sun_protect | auto
data: { action: close, area: living }  # all | living | sleep | children

action: shutter_captain.pause
data: { entity_id: cover.wohnzimmer, minutes: 120 }

action: shutter_captain.resume
data: { entity_id: cover.wohnzimmer }

action: shutter_captain.close_open      # schließt, was die Meldung „noch offen“ nennt

action: shutter_captain.privacy         # Sichtschutz (oder: shutter_captain.my_position)
data: { entity_id: cover.wohnzimmer }   # override_lockout: true nur nach Rückfrage
```

## Projekt unterstützen

Shutter Captain ist und bleibt kostenlos. Alle Funktionen stehen allen uneingeschränkt zur
Verfügung – keine Bezahlversion, keine gesperrten Funktionen.

Wenn dir die Integration den Alltag ein wenig angenehmer macht und du Danke sagen möchtest, kannst
du die Weiterentwicklung mit einer völlig freiwilligen Spende unterstützen:

[![Mit PayPal unterstützen](https://img.shields.io/badge/PayPal-Projekt%20unterst%C3%BCtzen-00457C?logo=paypal&logoColor=white)](https://www.paypal.com/donate/?hosted_button_id=MJXKHUFM5M7ZQ)

Ein ⭐ auf GitHub, ein Fehlerbericht oder eine Idee in den Issues hilft genauso. Danke!

## Lizenz

Copyright (C) 2026 Fab29-690

Shutter Captain ist freie Software unter der [GNU General Public License v3.0](LICENSE). Du darfst
sie nutzen, weitergeben und verändern – veränderte Versionen müssen aber ebenfalls unter der GPL-3.0
mit offenem Quellcode veröffentlicht werden. Es gibt keine Gewährleistung.

Versionen bis einschließlich 3.2.0 wurden unter der MIT-Lizenz veröffentlicht.
