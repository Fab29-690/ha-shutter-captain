# Shutter Captain 4.4.1 · Lokaler Prüfbericht

Stand vor Freigabe. Die Erweiterung betrifft die Anwesenheit bei der Schließverzögerung von Rollläden. [Anforderung aus Issue #1](https://github.com/Fab29-690/ha-shutter-captain/issues/1#issuecomment-7851209361) · [Einrichtung](CLOSE-DELAY.md#deutsch)

## Funktionsumfang und Architektur

Pro Rollladen können mehrere Auswahllisten mit den bisher unterstützten Anwesenheitsquellen zusammenarbeiten. Die Zuordnung in `delay_mapping` verwendet die Entitäts-ID und den exakten Optionswert als Schlüssel. Jeder Eintrag enthält genau einen Wert aus `home`, `away` und `ignore`. Für die bestehende Hausstatus-Automation ist kein zusätzlicher Template-Binärsensor erforderlich.

Die aktuelle Liste stammt aus `attributes.options`. Neue oder ignorierte Werte sowie fehlende Quellen gelten als unbekannt. Die Auswertung berücksichtigt eindeutige Ergebnisse für mindestens eine oder alle Quellen und die UND-/ODER-Verknüpfung. Wenn eine unbekannte Auswahl die Entscheidung offenlässt, wartet der Rollladen bis zur Klärung oder Frist. Die Frist hebt keine Schutzsperre auf.

Die bestehenden Zustandsereignisse, der Abendzyklus und der bisherige Versand mit erneuter Schutzprüfung bleiben zuständig. Es gibt keine zusätzlichen periodischen Abfragen oder Bibliotheken. Für die Heimkehr müssen sowohl die einzelne Quelle als auch das Gesamtergebnis bestätigt von abwesend auf anwesend wechseln. Gleiche Anwesenheit bei geändertem Optionsnamen erzeugt keine neue Heimkehr.

## Geänderte Dateien

Die ersten sieben Zeilen beziehen sich auf `custom_components/shutter_captain/`.

| Dateien | Aufgabe |
| --- | --- |
| `close_delay.py`, `evening.py` | Zuordnung, Bedingungen, Ereignisse, Schutz vor falscher Heimkehr, Diagnose und Debug-Protokoll |
| `config_flow.py`, `websocket.py` | Native Konfiguration, Speichern im Panel und Prüfung beim Wiederherstellen |
| `hub.py`, `diagnostics.py` | Übernahme der lokalen Vorfassung und Diagnose je Quelle |
| `const.py`, `manifest.json` | Feldschema und Version 4.4.1 |
| `frontend/shutter-captain-panel.js` | Live-Vorschau, Auswahl, Hinweise, helle und dunkle Darstellung |
| `translations/de.json` | Deutsche Texte |
| `translations/en.json` | Englische Texte |
| `scripts/build-translations.mjs` | Quellen der generierten Übersetzungen |
| `tests/test_close_delay.py`, `tests/panel-smoke.html` | Entscheidungs-, Controller- und Oberflächentests |
| `README.md`, `README.de.md`, `CHANGELOG.md` | Einstieg und Änderungsverlauf |
| `docs/CAPTAIN-4.md`, `docs/CLOSE-DELAY.md`, `docs/PRESENCE-4.4.1.md` | Konfiguration, Beispiel und Prüfbericht |

## Rückwärtskompatibilität und Grenzen

Die Zuordnungen liegen dauerhaft im Konfigurationseintrag des jeweiligen Rollladens. Das bestehende Speicherformat für Abendzyklen bleibt erhalten. Bei 4.4.0 ohne Zuordnung bleibt der bisherige Schlüssel zum Wiederherstellen des Abendablaufs unverändert. Änderungen an der Regel verwerfen die zugehörige alte Fahrt. Ein Neustart erzeugt keine Heimkehr und hebt die Berechtigung zum Wiederöffnen einer früheren Schließung auf.

Die nur lokal entwickelte Vorfassung mit `delay_absent` kann bei genau einem Helfer und vollständig verfügbaren bisherigen Abwesenheitsoptionen beim Laden übernommen werden. Fehlen diese Daten, bleiben die ursprünglichen Einstellungen erhalten. Dann die Optionen nach Wiederverfügbarkeit prüfen und speichern. Entfernte Werte behalten ihre Zuordnung für eine spätere gleichnamige Option. Bei geänderter Bedeutung die Zuordnung anpassen.

Die bisherige Schließautomatik für Garagen, Dachfenster und Markisen bleibt unberührt. Die Diagnose enthält persönliche Entitätsnamen und Zustände. Vor Weitergabe prüfen. Der letzte beobachtete Übergang ist eine Laufzeitinformation und kein dauerhaftes Anwesenheitsprotokoll.

## Prüfergebnisse

- 197 Python-Tests und 9 Untertests bestanden. Abgedeckt sind unter anderem widersprüchliche Eingaben, mehrere Quellen, Optionswechsel, Fristen, manuelle Eingriffe, konkurrierende Fahrten und Wiederherstellung.
- Chrome mit simuliertem Home Assistant prüfte 252 Ansichten und acht Startseiten ohne Fehler. Der Editor wurde auf Deutsch und Englisch, hell und dunkel, bei 320, 768 und 1280 Pixeln geprüft.
- Ruff, JavaScript-Syntax, JSON-Dateien, reproduzierbare Übersetzungen und Git-Leerraumprüfung bestanden.
- Auf einer laufenden Home-Assistant-Installation wurden nach dem Neustart 15 Zustandswechsel mit zwei temporären Auswahllisten und einem Testeintrag ohne Motor geprüft. Alle Ergebnisse für einzelne Quellen und die Kombinationen ANY und ALL stimmten. Neue und entfernte Optionen wurden erkannt. Nach dem Aufräumen entsprachen alle sechs Gerätekonfigurationen und die globalen Einstellungen dem Ausgangsstand.
- Offen bleiben der native Konfigurationsdialog, ein Neustart mit aktiver Zuordnung und echte Motorfahrten. Die externen Prüfungen von HACS und Hassfest wurden für diesen lokalen Stand nicht ausgeführt.

## Empfohlener Praxistest

1. Einen frei einsehbaren Rollladen mit zuverlässiger Positionsrückmeldung auswählen. Ausgangseinstellungen sichern und den Fahrbereich freihalten. Zunächst ohne Wiederöffnung testen.
2. Einen Testhelfer mit den vier Beispielwerten anlegen. Im Panel die Zuordnungen speichern und im nativen Konfigurationsdialog kontrollieren. Für den ersten Versuch nur diese Quelle verwenden.
3. Zur regulären Schließzeit mit **Zuhause** beginnen. **Gäste** sollte die Höhe beibehalten. Eine neue Option ergänzen und auswählen. Die Vorschau sollte unbekannt melden. **Urlaub** sollte nach eingestelltem Nachlauf schließen. **Abwesend** darf keine zweite Fahrt auslösen.
4. Bei Dunkelheit vor der Frist mit aktivierter Wiederöffnung und bestätigter automatischer Schließung auf **Zuhause** wechseln. Danach separat mit manuell geschlossenem Rollladen wiederholen. Nur der erste Versuch darf wieder öffnen.
5. In einem weiteren Durchlauf eine zweite Liste und eine Person hinzufügen. Mindestens eine und alle Quellen vergleichen. Während der Wartezeit Home Assistant kontrolliert neu starten. Gespeicherte Zuordnungen, Frist und ausbleibende künstliche Heimkehr prüfen.
6. Nach dem Test die Ausgangseinstellungen wiederherstellen und ausschließlich die eigens dafür angelegten Testhelfer entfernen.
