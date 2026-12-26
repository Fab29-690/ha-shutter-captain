# Captain Connect für Shutter Captain

## Captain Connect 3.1

Seit 4.7.0 liefert der Adapter zusätzlich `get_snapshot_v31(area_id=None)`. Alle Captains nutzen dafür dasselbe Format: je Raum eine Liste `values` mit `field`, `value`, `unit`, `kind`, `quality`, `at` und `source`. Felder, Einheiten und Prüfregeln stehen in `captain_contract.py`. Diese Datei, `captain_exchange.py` und `frontend/captain-deviations.js` sind in allen Plugins gleich.

* Bietet ein Partner 3.1 an, liest Shutter Captain nur dieses Format. `get_manifest` und `get_snapshot` in 3.0 bleiben für ältere Partner bestehen und sind weiter unten beschrieben.
* Die Freigaben gelten unverändert und sind anfangs aus. Ein einzelner ungültiger Wert wird übersprungen, die übrigen bleiben nutzbar.
* **Einstellungen → Captain Connect → Abweichungen** zeigt unterschiedliche Angaben zu Raum, Etage, Fensterausrichtung, Thermostat, Fensterkontakt, Urlaub und Raumtemperatur. Bei Raum, Ausrichtung und Thermostat pausiert nur die gemeinsame Automatik des betroffenen Geräts. **Ist so gewollt** bestätigt den Unterschied für alle Plugins.

### Urlaub mit Rückkehr (ab 4.12.0)

3D Captain ab 1.40.0 kann im Block `house` das optionale Feld `until` senden: die Rückkehr in UTC. Hat Shutter Captain diesen Urlaub übernommen, sendet es `until` zurück und plant die Tage nach der Rückkehr als gewöhnliche Tage. Den Urlaub beendet nicht das Datum selbst, sondern der Hausmodus, den 3D Captain zur Rückkehr wählt. Ältere Versionen überlesen das Feld, die Version bleibt 3.1.

### Urlaub zu Hause und Verreist (ab 4.13.0)

Der Block `house` meldet als `mode` jetzt `vacation_home`, `vacation_away` oder `regular`. Bis 4.12.0 war es für beide Arten `vacation`. `fits` nennt entsprechend nur die eine passende Art. `building.vacation` und `vacation` in 3.0 sind nur wahr, wenn die Bewohner verreist sind. `captain_vacation` senkt die Heizung bei Urlaub zu Hause nicht ab.

Beim Übernehmen des Hausmodus gibt es die Aktionen `vacation:home`, `vacation:on` (verreist, Bedeutung unverändert) und `vacation:off` (schaltet beide Schalter aus). Eigene gespeicherte Zuordnungen bleiben gültig. Meldet Heating Captain Urlaub, während in Shutter Captain Urlaub zu Hause gilt, löst das keine Urlaubsfahrten aus. Format, Version 3.1 und die gemeinsamen Dateien sind unverändert, ältere Partner lesen die Angaben ohne Update.

## Solar protection 2.0

Die Version des Connect-Umschlags bleibt 3.0. Nur bei aktiver Gerätefreigabe und freigegebenen Details erweitert 2.0 die Liste `rooms[].capabilities["shutter.context"]`. Die vorhandenen Felder für Messwert, Schätzung, Befehl und Ziel bleiben getrennt. Ein Wärmegewinn im Winter kann über die vorhandene Heizkopplung angefordert werden. Aktive lokale Schutzregeln und Rückkehrvorgänge sperren konkurrierende Partnerbefehle.

| Consumer | Fields in the existing Connect 3.0 snapshot |
| --- | --- |
| Heating Captain | `solar_version` = 2, `heat`, `heat_request` (%), `heat_orientation`, `heat_half_range` (degrees), `solar_exposure` (geometric estimate). Room temperature requires the separate temperature grant and is published in `room.temperature`. |
| Light Captain | `sun` (glare), `glare_request`, `shading`, `actual` and independently granted `light.daylight`. Compare measured lux or the calibrated estimate over time before adjusting lights. |
| 3D Captain | `actual`, `requested`, `dispatched`, `automatic`, `solar_priority`, `solar_azimuth`, `solar_elevation`, `glare_orientation`, `glare_half_range` and heat geometry. |

Each field uses the existing value, timestamp, unit, kind and quality envelope. Both `heat` and `sun` can be true. They describe requests. `actual` is measured feedback. The primary orientation uses heat when configured, otherwise glare. No new presence data is shared through Connect. A new indoor temperature source requires confirmation of its registry identity and room. Missing fields are normal for legacy clients and devices.

### Local HA interface

The existing status sensor exposes `solar.rules.heat` and `solar.rules.glare` with `active`, `status`, `checks`, `values`, `target`, `orientation` and `half_range`. A check can be true, false or null. The enclosing `solar` object includes `requests`, `owner`, `target`, `block`, `priority`, `azimuth` and `elevation`. A blocked solar target is a proposal. The existing `desired_level` represents accepted automation intent. The event `shutter_captain_cover_moved` reports a sent command. The device's own `current_position` confirms travel. The existing diagnostic download adds up to 32 decisions per shutter, in memory only. Sensor values can include occupancy and should be reviewed before sharing diagnostics.

The modular policy in `solar.py` resolves field overrides and evaluates continuous delays. `solar_runtime.py` groups changes for 500 ms, tracks the next delay deadline, and uses the existing minute tick for stale inputs and movement intervals. HA sun snapshots are shared per hub. The controller revalidates the target against current inputs and safety guards after waiting in the radio queue. State is restored through Store v1. A changed rule restarts threshold tracking, an interrupted delay must be confirmed again and a different drive never inherits the previous return position.

## Bestandsaufnahme vor der Erweiterung

Im lokalen Stand 4.2.0 hält ein ShutterHub pro Config Entry die Controller und die über Home Assistant Store v1 gespeicherten Gerätepaarungen. Subentries enthalten die Rollladen-Entität und die Sonnenparameter je Fenster. Die drei Zeitprofile sind keine Home-Assistant-Räume. Das Panel liest die Räume aus der Entity Registry und als Rückfall aus der Device Registry. Die Zuordnung im Raumdialog schreibt mit Adminrechten in die Home-Assistant-Registries.

Die Integration veröffentlicht über runtime_data die Methoden captain_connections, captain_outlook und captain_vacation. operations.climate und studio.linked lesen captain_climate und captain_energy von Heating Captain. captain_rooms und captain_connections_status liefern Verzeichnis und Diagnose. Die Statusanzeige liest zusätzlich fremde Einstellungen. Die bisherigen Links verweisen auf Entitäts-IDs. WebSocket shutter_captain/operations ist auf Administratoren beschränkt. Schutz und manuelle Eingriffe werden vom lokalen Controller und der Befehlswarteschlange behandelt.

## Änderungen am Bestand

Die öffentlichen Altmethoden bleiben erhalten. Die Statusanzeige nutzt nur öffentliche Partnerdaten. Der Hub erhält einen zusätzlichen lesenden Adapter, eine eigene Freigabeliste im bestehenden Speicher und eine Ereignisbenachrichtigung ohne Befehle. Der Menüpunkt Captain Connect zeigt Partner, Rechte und Konflikte. Ein Backend für andere Projekte, externe Dienste und Änderungen an deren Installationen gehören nicht zu diesem Repository.

Vor der Erweiterung liefen 34 unittest-Tests erfolgreich. Der abschließende pytest-Lauf umfasst zusätzlich die eigenständigen Testfunktionen und die neuen Vertragstests.

## Bestandsanalyse zur Erweiterung der Beschattungsdaten

Der Ausgangsstand 4.3.0 veröffentlicht shutter.state und optional room.temperature. Der Hub verwaltet die Registry-Identitäten und den Abstand zwischen Funkbefehlen. shutter.py kennt Sollwerte, Kontaktzustände, Sperren, Nachprüfung und die Sonnenschutzregelung. Bei fehlender Rückmeldung kann seine interne Position aus Annahmen stammen. Das Ereignis shutter_captain_cover_moved bestätigt nur das Absenden. Für externe Leser ist daher eine eigene Trennung der Positionsarten nötig.

operations.py liest captain_climate für die vorhandene Heizkopplung, studio.py nutzt captain_energy für Nachtregelung und Statistik. captain_vacation bleibt eine Abfrage des lokalen Urlaubsschalters für gekoppelte Thermostate. const.py, config_flow.py und services.yaml behandeln living, sleep und children als Steuergruppen beziehungsweise Zeitprofile. Die vorhandenen Befehle sollen keine neue Bedeutung erhalten. Für gerätebezogene Rechte eignet sich der bestehende Connect-Speicher. websocket.py hat bereits einen adminbeschränkten Zugangsweg. Die Erweiterung soll die Status- und Simulationsansicht in operations.js sowie Freigaben und lokalen Grundriss in studio.js ergänzen. Die bestehenden Vertrags- und Warteschlangentests bilden die Regressionsbasis.

## Bedienung in 4.3.0

1. **Einstellungen → Captain Connect** öffnen und unter **Freigabe** einen registrierten Rollladen wählen. Alle Freigaben sind anfangs aus.
2. **Home Assistant** übernimmt den Raum der Entität, ersatzweise des Geräts. Eine abweichende Auswahl gilt nur für Connect 3.0 und wird mit dem Home-Assistant-Raum verglichen. Sie verändert weder die Registries noch Zeitprofile, Zonen, die bestehende Kopplung oder die Gruppensteuerung.
3. Status und Position freigeben. Ein in den Sonnenregeln konfigurierter Innenfühler kann separat freigegeben werden, wenn seine registrierte Raum-ID übereinstimmt. Nach Raumwechsel gegebenenfalls erneut öffnen. Der Freigabedialog erklärt, dass alle lokalen Partner mitlesen können. Die API hat keine Identitätsprüfung für einzelne Python-Aufrufer.
4. Zum Widerruf das Häkchen entfernen und speichern. **Aktualisieren** liest Partner, Räume, letzte Kommunikation und Fehler neu ein. Das Fenster zeigt den Stand der letzten Abfrage. Ereignisse lösen keine automatische Abfrage fremder Adapter aus.
5. Die Seite **Räume** übernimmt aus der Partnerantwort nur, welche Entitäten zu einem Raum gehören. Messwerte liest sie direkt aus Home Assistant. Licht schaltet sie über light.turn_on und light.turn_off, weil Captain Connect keine Schaltbefehle an Partner überträgt.

Für die Fensterseite im Rollladeneditor oder Einrichtungsassistenten einen Sonnenmodus mit Sonnenstand wählen. Gerade aus dem Fenster nach draußen blicken. Acht Himmelsrichtungen und exakte Winkel von 0 bis 359 Grad sind möglich. Ost mit ±45 Grad deckt 45 bis 135 Grad ab. Die Prüfung berücksichtigt den Übergang über Nord. Sonnenhöhe, Helligkeit, etwaige Temperaturgrenzen und Sperren bleiben wirksam. Reine Temperaturmodi nutzen diese Winkelgrenze nicht. Ein Gerät mit mehreren Fenstern hat eine gemeinsame Richtung.

## Öffentlicher Vertrag

[JSON Schema 2020-12](../contracts/3.0/connect.schema.json) und [Beispiele](../contracts/3.0/fixtures/) sind unabhängig von der Implementierung. Die Heizungsdaten sind synthetisch. Drittanbieter benötigen lediglich die beiden synchronen, nicht blockierenden Lesemethoden im Home-Assistant-Eventloop.

```python
for entry in hass.config_entries.async_loaded_entries("shutter_captain"):
    adapter = getattr(entry.runtime_data, "captain_connect", None)
    if adapter is None:
        continue
    info = adapter.get_manifest()
    if info["connect_version"] == "3.0" and "shutter.state" in info["capabilities"]:
        snapshot = adapter.get_snapshot(area_id="kitchen")
```

Der Aufrufer prüft vor der Auswertung Version, Quelle, Freigabe und Alter. Ein Partnerfehler muss lokal abgefangen werden. Keine Adapterreferenz über Reloads hinweg speichern. Ohne Parameter oder mit None liefert get_snapshot alle freigegebenen Räume. Eine unbekannte oder nicht freigegebene ID liefert eine leere Liste. Keine Suche nach Raumnamen. plugin_id ist die Domain, config_entry_id die Instanz. Räume enthalten area_id, optional belegte floor_id und ein Verzeichnis von Capability zu einer Liste von Quellen. Die lokale Raumwahl steht am Raum, die ursprüngliche Zuordnung in source.area_id. entity_registry_id und device_id identifizieren die Herkunft zusätzlich zur entity_id.

| Capability | Daten und Einheiten |
| --- | --- |
| shutter.state | state als open, closed, opening oder closing. position in Prozent geöffneter Höhe aus current_position. Keine Hochrechnung aus open oder closed. |
| room.temperature | temperature als °C, °F oder K entsprechend der Quelle. Bei climate zählt die aktuelle Temperatur. Ein mehrfach zugeordneter Sensor erscheint pro Raum einmal. |
| shutter.context | sid, Gerätetyp, Gruppe, Zeitprofile, Zone, Fenster-ID, Kontaktentitäten, Meldung, Sollwert, letzter Versand, Schätzung, Lamellen, Sonnenstand, Automatik, Handbetrieb, Pause, Sperren, Alarme, Urlaub, Grund und nächste geplante Fahrt. |
| light.daylight | Zugeordneter Helligkeitssensor, gemessene Beleuchtungsstärke in lx, Lichtdurchlass in Prozent und geschätztes Tageslicht in lx. |

Unter **Freigabe** zusätzlich die gewünschten Ausgaben, Partner, Automatik oder Admin-Positionsbefehle wählen. Alle neuen Schalter sind pro Gerät zunächst aus. Die Grundfreigabe ist Voraussetzung. Der Entzug setzt die zusätzlichen Schalter zurück. Eine konfigurierte Zone und die 3D-Fenster-ID sind lokale Kennungen. Zeitprofile wie living, sleep und children bleiben bestehen. Die Gruppe dient zur Bedienung, die HA-Etage stammt vom ausgewählten Raum.

**Positionsmodell.** 0 % ist geschlossen, 100 % ist offen. actual enthält nur die gemeldete Höhe. estimate führt angenommene Werte getrennt. requested ist das aktuelle Automatikziel, dispatched der zuletzt an HA übergebene Fahrwert seit dem Start. shutter_captain_cover_moved dokumentiert einen Auftrag. Für die Animation in 3D Captain sind movement und neue Positionsmeldungen maßgeblich. Eine interpolierte Zwischenposition bleibt eine Schätzung. Das Feld color liefert alarm, blocked, manual, shade oder normal. next_at und next_direction betreffen den Zeitplan. Spontane Alarme und Wetterreaktionen sind nicht vorhersagbar. Eine Hagelwarnung steht ab 4.11.0 nur bei den Rollläden unter den Alarmen, die darauf reagieren.

**Licht.** tilt ist die HA-Lamellenstellung in Prozent. Nur mit kalibriertem Weg ab 0° liefert tilt_angle einen geschätzten Winkel. Die Tageslichtschätzung multipliziert Sensor-Lux mit Lichtdurchlass und gemeldetem Öffnungsanteil. Sie setzt einen repräsentativen Helligkeitsfühler voraus und modelliert weder Reflexionen noch Lamellenoptik. Fehlende Eingangswerte ergeben null. Für Zuordnung, Lamellen, Begründung und Sonnenstand zusätzlich shutter.context freigeben. Die Berechnung und Ausgabe von Kunstlicht bleibt Aufgabe des Lichtpartners.

Jeder Wert enthält value, unit, kind, observed_at und quality. kind unterscheidet measured, calculated, estimated und requested. Von Home Assistant als angenommen markierte Zustände gelten als geschätzt. Als Beobachtungszeit gilt der letzte HA-Bericht, ersatzweise die letzte Aktualisierung. Dies ist kein garantierter Hardware-Messzeitpunkt. Unbekannte oder nicht verfügbare Werte ergeben null mit unavailable. Nach einer Stunde oder bei mehr als 60 Sekunden Vorlauf gilt ein Messwert als stale. Ein Partnersnapshot darf höchstens fünf Minuten alt sein. Alle Protokollzeiten verwenden UTC mit Zeitzone. Fehler zeigen nur definierte Fehlerkategorien. Die Partnerdiagnose überträgt keine fremden Rohdaten an den Browser. Nach einem Neustart liefert reason den letzten bekannten Grund, bis ein neuer entsteht. Eigene Entscheidungen von Shutter Captain nutzen ihn nicht.

## Partnerdaten und Entscheidungen

Je freigegebenem Eingang wird genau ein geladener, kompatibler Eintrag erwartet. Der Adapter muss die Fähigkeit ankündigen, die gefilterte Antwort muss Raum und Etage bestätigen. Für die Regelung gelten höchstens fünf Minuten alte Messwerte und Empfehlungen, höchstens eine Stunde alte Geometrien. Ein neuer Zeitstempel auf dem Umschlag aktualisiert keine veralteten Messwerte. Fehlende, mehrdeutige oder widersprüchliche Zuordnungen sind unter **Zuordnung und Anforderungen** sichtbar.

| Synthetisches Vertragsbeispiel | Eingänge für diesen Stand |
| --- | --- |
| [Heating Captain](../contracts/3.0/fixtures/heating_captain.json) | room.temperature benötigt temperature und target in °C vom bereits gekoppelten Thermostat im selben Raum. heating.demand bietet demand und cooling in Prozent, eco, mode und outdoor in °C. building.mode liefert vacation. shutter.recommendation kann shade, gain, night oder hold und eine Öffnung in Prozent vorschlagen. |
| [3D Captain](../contracts/3.0/fixtures/captain_3d.json) | window.geometry mit bestätigter window_id, x/y in Prozent des Plans, z, width, height und overhang in Metern, area in m², azimuth und building_azimuth in Grad, obstruction in Prozent. room.geometry kann floor_area und einen Raumumriss aus 3 bis 128 Prozent-Koordinatenpaaren liefern. |
| [Light Captain](../contracts/3.0/fixtures/light_captain.json) | lighting.state enthält lux und scene für daylight, cinema, sleep, privacy, presence oder normal. Erst ein eigener Vorschlag über shutter.recommendation mit open, close, shade oder hold kommt als Anforderung infrage. |

Im Grundriss wechselt **3D Captain** auf die freigegebenen Raumumrisse und Fensterpunkte nach Etage. **Lokaler Grundriss** führt zurück. Das lokale Bild und seine Markierungen bleiben erhalten. Die Sonnenberechnung addiert Fensterwinkel und Gebäudedrehung. Aus Sonnenhöhe, Einfallsrichtung, Überstand und Fensterhöhe folgt eine geschätzte Schattenhöhe. Die zusätzliche Verdeckung reduziert den besonnten Anteil. Die Fläche stammt aus area oder Breite mal Höhe. Ein vollständiges 3D-Modell wird hier nicht aufgebaut.

Die Heizregelung nutzt bei Sonneneinfall ab 1 K über Soll Beschattung, im Eco-Modus ab 0,5 K. Die Rückschaltschwelle liegt bei 0,25 K. Bei Heizbedarf oder Kälte begünstigt sie ab 0,6 K unter Soll solare Gewinne bis auf 0,2 K unter Soll. Kühlbedarf, widersprüchliche Wünsche und die lokale Hitzeschutzregel haben Vorrang vor einem Öffnungswunsch des Lichtpartners. Bei abweichenden Zielhöhen wird kein gemeinsamer Auftrag ausgeführt. Aktivierte Wetterprognosen berücksichtigen die nächsten drei Stunden. Nachtdämmung und gemeinsamer Urlaub benötigen die entsprechenden lokalen Optionen.

Der Simulator unter **Captain Connect** variiert Uhrzeit, Innen- und Außentemperatur sowie Lux auf einer Kopie. Freigaben, Kontakte, Gerätezustände, vorhandene Prognosen und Partnerempfehlungen stammen aus der aktuellen Installation. Der Test sendet keine Befehle. Das Entscheidungsprotokoll hält bis zu 100 Einträge im Arbeitsspeicher, die Ansicht zeigt die letzten 25.

### Geschützte Positionsanforderung

Ein Admin-Client kann über die vorhandene WebSocket-API eine Höhe anfordern. Die sid kommt aus connect_status oder shutter.context. [Schema für data](../contracts/3.0/position.schema.json)

```json
{"id":42,"type":"shutter_captain/operations","entry_id":"local","action":"connect_position","data":{"sid":"a","entity_id":"cover.a","area_id":"kitchen","level":45}}
```

Der Dienst verlangt die eigene Admin-Freigabe pro Rollladen. Für automatische Vorschläge gilt die gesonderte Automatikfreigabe. Beide Wege benötigen aktiven Sonnenschutz, die jeweilige Fahrtrichtung, eine aktuelle Positionsrückmeldung und einen zulässigen Fahrbereich. Lokale Regeln, Handbetrieb, Pause, Fensterkontakte, Aussperr- und Geräteschutz, Notfälle, Alarme, Frost und Sperren werden vor der Fahrt und nach der Funkwartezeit überprüft. Bei geänderter Entscheidung wird der Auftrag verworfen. Es gibt keine automatische Wiederholung dieses Partnerauftrags. ok bestätigt die Annahme oder eine bereits erreichte Zielposition innerhalb der Toleranz. Den tatsächlichen Zustand muss der Client erneut abfragen.

## Transport und Grenzen

* Der Event Bus meldet captain_connect_updated mit schema_version, source, timestamp, area_ids, changed_capabilities und optional einer eindeutigen correlation_id. Änderungen an Zustand, Qualität, Quelle, Etage oder Freigabe werden für eine Sekunde zusammengefasst. Gleiche Werte mit neuer Zeit allein erzeugen kein Ereignis. Eine zusätzliche Prüfung alle fünf Minuten erkennt veraltete Messwerte. Beim Entladen werden Listener und Timer entfernt und zuvor gemeldete Daten zurückgezogen.
* Eingehende Ereignisse geladener Partner aktualisieren nur die letzte Kommunikation, getrennt nach Domain. Weder ein Befehl noch ein Antwortereignis folgen. Die Zeitangabe ist flüchtig. Bei mehreren Einträgen derselben Domain kann sie für mehrere Instanzen gelten.
* shutter_captain/operations prüft Adminrechte und den geladenen eigenen Config Entry. connect_status liefert die Diagnose. connect_share prüft sid, source, override, share und temperature gegen die aktuellen Registries. Der optionale Schlüssel policy enthält die zusätzlichen Geräteeinstellungen. connect_simulate erwartet sid, time (HH:mm), inside, outside und lux. Nur connect_position kann unter den neuen WebSocket-Aktionen eine Fahrt auslösen. Es gibt keinen neuen Server, keinen Broker und keine zusätzliche Laufzeitabhängigkeit.
* Erkannt werden installierte Custom Components und Config Entries mit dem Namensmuster *_captain oder captain_*. Bekannte Domains werden auch bei Abwesenheit angezeigt. Für 3D Captain wird vorläufig captain_3d angenommen. Die Ermittlung nutzt den [HA-Loader](https://github.com/home-assistant/core/blob/dev/homeassistant/loader.py), die [Config Entries](https://github.com/home-assistant/core/blob/dev/homeassistant/config_entries.py) und die [Etagenverwaltung](https://github.com/home-assistant/core/blob/dev/homeassistant/helpers/floor_registry.py).
* 3.0 erlaubt die Diagnose per Snapshot. Für 2.x und abweichende 3.x-Versionen erscheint eingeschränkte Kompatibilität, für andere Hauptversionen Inkompatibilität. Ohne Adapter bleibt die bekannte öffentliche Heizschnittstelle nutzbar. Fehlende Versionen werden nicht geraten. Lokale Schutzlogik, manuelle Eingriffe und bestehende Befehlsvalidierung bleiben unabhängig. Der öffentliche Python-Adapter bleibt lesend.

## Migration und Rücknahme

Im bestehenden Store v1 wird connect_v3 mit version 1 und rules je Subentry ergänzt. Die optionale policy pro Regel enthält die Schalter und Kalibrierungen. history speichert Zeitpunkt und Grund der letzten Partnerfahrt für die Mindesthaltezeit von 1 bis 120 Minuten, standardmäßig 10 Minuten. Fehlt der Abschnitt oder ist die Version unbekannt, bleiben neue Freigaben aus. Alte pairs und Heizfunktionen werden nicht in Freigaben umgewandelt. Der bestehende verzögerte Speichervorgang und das Speichern beim Entladen bleiben erhalten. Die Freigaben sind nicht Teil des transportablen Studio-Exports. Bei einer Rückkehr zu einer älteren Version können sie entfallen. Kein Upgrade des Config-Entry-Schemas erforderlich.

Gerätetausch, geänderte Identität, Umbenennung der Entitäts-ID und ein anderer HA-Raum unterbrechen die Freigabe, solange die gespeicherte Identität nicht passt. Die neue Zuordnung muss geprüft und bestätigt werden. Ein geänderter Anzeigename allein hat keine Wirkung. Bei fehlender Registry-ID kann der Antrieb weiter eigenständig arbeiten.

## Verifikation und offene Punkte

* Lokal mit Python 3.12 und pytest einschließlich jsonschema wurden 100 Tests sowie neun Untertests bestanden. Für die CI ist Python 3.13 vorgesehen. Ruff, JavaScript-Syntax und der Übersetzungsgenerator wurden geprüft.
* tests/panel-smoke.html mit simuliertem HA bestand 252 Ansichtsprüfungen und acht Startseiten in Google Chrome. Deutsch und Englisch, Hell und Dunkel sowie 320, 768 und 1280 Pixel sind abgedeckt. Zusätzlich wurden Freigabedialog, Raumkonflikte, Fensterwinkel, Simulator und der zentrale Grundriss geprüft.
* Nachstellen mit den Entwicklungsabhängigkeiten pytest, jsonschema und ruff über python -m pytest -q und ruff check custom_components tests. Für den Browsertest die HTML-Datei und die Frontend-Module unter demselben lokalen HTTP-Ursprung bereitstellen. Die Integration selbst benötigt diesen Testserver nicht.
* Ausstehend sind ein echter HA-Neustart, physische Geräte, ein realer 3.0-Partner sowie HACS und Hassfest. Nur dieses Repository wurde angepasst. Die Registrierung und Freigabe eines anderen Captain-Adapters obliegt dem jeweiligen Projekt.
