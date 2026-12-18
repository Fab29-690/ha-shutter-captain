# Presence & Close Delay · Implementierungsbericht

Dieser Bericht beschreibt die Schließverzögerung in 4.4.0 für [GitHub Issue #1](https://github.com/Fab29-690/ha-shutter-captain/issues/1) auf Basis von 4.3.0 mit Captain Connect 3.0. [Bedienung und Konfiguration](CLOSE-DELAY.md)

## Änderungen gegenüber 4.3.0

Alle Komponentenpfade in dieser Tabelle liegen unter `custom_components/shutter_captain/`.

| Dateien | Aufgabe |
| --- | --- |
| [close_delay.py](../custom_components/shutter_captain/close_delay.py) | Neue reine Python-Logik für Zustände, Eingabeprüfung, Kalender, Frist und Entscheidung ohne HA-Import |
| [evening.py](../custom_components/shutter_captain/evening.py) | Neue Methoden des vorhandenen Controllers für den Abendzustand, Zustandswechsel, Rückmeldung und Timer |
| [shutter.py](../custom_components/shutter_captain/shutter.py), [hub.py](../custom_components/shutter_captain/hub.py) | Reguläre Auslöser, Fahrbefehle, Geräte- und Sicherheitsereignisse, Listener, Wiederaufnahme und Speicherung |
| [studio.py](../custom_components/shutter_captain/studio.py), [coordination.py](../custom_components/shutter_captain/coordination.py), [operations.py](../custom_components/shutter_captain/operations.py) | Koordination mit Komfortregeln und Captain Connect, zusätzliche Analysewerte |
| [const.py](../custom_components/shutter_captain/const.py), [config_flow.py](../custom_components/shutter_captain/config_flow.py), [websocket.py](../custom_components/shutter_captain/websocket.py), [manifest.json](../custom_components/shutter_captain/manifest.json) | Gemeinsames Feldschema, HA-Dialog, Panel- und Importvalidierung, lokale Version |
| [frontend/shutter-captain-panel.js](../custom_components/shutter_captain/frontend/shutter-captain-panel.js), [frontend/operations.js](../custom_components/shutter_captain/frontend/operations.js) | Geräteeinstellungen, Live-Status und Analyse mit vorhandenen Farbvariablen |
| [translations/de.json](../custom_components/shutter_captain/translations/de.json), [translations/en.json](../custom_components/shutter_captain/translations/en.json) | Generierte deutsche und englische Bezeichnungen |

Weitere Änderungen betreffen [den Übersetzungsgenerator](../scripts/build-translations.mjs), [Python-Tests](../tests/test_close_delay.py), [Paneltest](../tests/panel-smoke.html), [README](../README.md), [deutsches README](../README.de.md), [Konfigurationsübersicht](CAPTAIN-4.md), [Konfigurationsanleitung](CLOSE-DELAY.md), diesen Bericht und das [Changelog](../CHANGELOG.md).

## Architektur und Kompatibilität

Der Hub berechnet weiterhin die regulären Zeiten einschließlich Staffelung und Zufallsversatz. Der Controller merkt sich den ersten Schließimpuls des Abends, die absolute Frist, den Nachlauf und die Stufen. Ein abbrechbarer HA-Zeitpunkt pro wartendem Rollladen ergänzt die vorhandene Minutenprüfung. Die Zustandslistener sind auf die ausgewählten Quellen begrenzt und werden beim Entladen abgemeldet.

Die Schließverzögerung hält ein geplantes Ziel separat vom aktuellen Automatikziel. Die Fahrt läuft über `_apply()`, `_move()`, `_send_position()` und `async_cover_call()`. Nach Funkwartezeit prüft der Controller die Entscheidung, den aktuellen Zustand, die Frist und die Schutzbedingungen erneut. Erst nach akzeptiertem Versand schreibt er das Automatikziel. Der vorhandene Prüfpfad führt für diesen Auftrag keine selbstständigen Wiederholungsfahrten aus. Der Neustart stellt nur gespeicherte und zur Konfiguration passende Abläufe wieder her.

Beide neuen Schalter sind standardmäßig aus. Die Daten im bisherigen Store v1 werden optional erweitert. Alte Daten benötigen keine Konvertierung. Es gibt keine zusätzliche Abhängigkeit. Markisen, Dachfenster und Garagen verwenden weiter ihre eigenen Regeln.

## Prüfergebnisse

| Prüfung | Ergebnis |
| --- | --- |
| Python 3.12.16 mit pytest | 173 Tests und 9 Untertests bestanden, davon 73 neue Testfälle gegenüber dem Ausgangslauf |
| Ruff über custom_components und tests | Fehlerfrei |
| Syntaxprüfung aller neun Frontend-Module mit Node | Fehlerfrei |
| Übersetzungsgenerator erneut ausgeführt und Dateiinhalte verglichen | Identisch |
| Google Chrome mit simuliertem HA | 252 Ansichtsprüfungen, acht Startseiten, keine Fehler. Editor und Analyse zusätzlich in DE und EN, hell und dunkel, bei 320, 768 und 1280 Pixeln geprüft |
| Git-Diff auf Leerraumfehler | Fehlerfrei |

Die Tests decken unter anderem fehlende Rückmeldungen, unbekannte Präsenz, blockierte Türen, manuelle Eingriffe, konkurrierende und wartende Befehle, Stufe 2, Fristen über Mitternacht, beide Berliner Zeitumstellungen, gespeicherte Nachläufe und das Entfernen der Timer ab.

## Grenzen und Abnahme

- Die Frist begrenzt einen begonnenen Aufschub. Bei einer Sperre kann die Fahrt später erfolgen oder entfallen. Die Nachholfrist beträgt 90 Minuten, begrenzt durch die nächste morgendliche Öffnung oder den nächsten Mittag.
- Die Dunkelheitsprüfung verwendet eine Sonnenhöhe unter 0°. Die optionale Heimkehrfunktion benötigt eine exakte, rechtzeitige Positionsmeldung. Ein Neustart hebt die vorherige Öffnungsberechtigung auf. Antriebe ohne verlässliche Rückmeldung, mit reiner Lamellenfahrt oder ohne passende Positionsunterstützung können nicht alle Aktionen ausführen.
- Die lokalen Tests simulieren Home Assistant und die Funkstrecke. Sie prüfen keinen realen Motorlauf, keine konkreten Tracker und keinen echten HA-Neustart. Die externen Prüfungen mit Python 3.13 und Hassfest laufen separat auf GitHub.
- Für die Abnahme zuerst einen einzelnen Rollladen bei geschlossenem Kontakt mit einem Testschalter prüfen. Den Schalter nach dem regulären Termin ausschalten, den Nachlauf kontrollieren und dann eine manuelle Fahrt vor einer Heimkehr testen. Die Frist darf eine offene Terrassentür nicht übersteuern.
