# Schließverzögerung / Close Delay

[Deutsch](#deutsch) · [English](#english) · [Issue #1](https://github.com/Fab29-690/ha-shutter-captain/issues/1)

## Deutsch

Unter **Rollläden → Bearbeiten → Schließverzögerung** lässt sich ein einzelner Rollladen ab seiner normalen Schließzeit auf der aktuellen Höhe halten. Die Funktion öffnet einen schon teilweise beschatteten Rollladen beim Start des Aufschubs nicht weiter. Sie ist auch im Home-Assistant-Konfigurationsdialog des Rollladens verfügbar.

1. Wähle den normalen Schließauslöser und aktiviere die Verzögerung.
2. Wähle **Entität aktiv**, **Anwesenheit**, **Entität UND Anwesenheit** oder **Entität ODER Anwesenheit**. Bei UND müssen beide Bedingungen erfüllt sein. Bei ODER genügt eine. Bei mehreren Anwesenheitsquellen muss je nach Einstellung mindestens eine oder jede Quelle Anwesenheit melden.
3. Lege die späteste Uhrzeit und den Nachlauf fest. Ein Nachlauf beginnt nur nach einer tatsächlich aktiven Haltebedingung. Erneute Aktivität setzt ihn zurück. Die Frist beendet auch einen laufenden Nachlauf.
4. Wähle bei Bedarf **Nur Weihnachtszeit** oder **Nur Sommer**. Der Zeitraum richtet sich nach dem Abenddatum und den globalen Kalenderdaten. **Im Sommer nicht schließen** behält Vorrang.
5. Aktiviere bei Bedarf **Bei Heimkehr wieder öffnen** und stelle die gewünschte Öffnung in Prozent ein. Der Rollladen muss sie exakt anfahren können. Wähle einen Wert zwischen der Schließposition und der erlaubten Öffnung.

**Beispiel mit Weihnachtsbeleuchtung.** Bei Sonnenuntergang um 16:30 Uhr ist das Licht an und eine Person zu Hause. Mit UND bleibt der Rollladen oben. Geht die letzte Person um 20:00 Uhr, fährt er bei fünf Minuten Nachlauf um 20:05 Uhr. Kehrt jemand um 21:00 Uhr bei eingeschaltetem Licht zurück, kann er nach bestätigter automatischer Schließung erneut öffnen. Um 22:30 Uhr endet der Aufschub auch bei eingeschaltetem Licht.

**Sicherheit und Neustart.** Automatische Wiederöffnung erfordert eine neue, eindeutige Heimkehr bei Sonnenhöhe unter 0°. Unbekannte Zustände gelten nicht als aktive Quelle. Eine Rückkehr aus „nicht verfügbar“ zählt nicht als Heimkehr. Ein manueller Eingriff beendet die Wiederöffnungsfreigabe. Die Zeit allein übersteuert weder Kontakt und Aussperrschutz noch Frost, Alarme, Notfall, Sichtschutz, Sperren, Handbetrieb oder Automatikschalter.

Ein Abend reicht von Mittag bis zum nächsten Mittag. Uhrzeiten vor 12 Uhr beziehen sich auf den Folgemorgen. Eine nicht existierende Uhrzeit wird auf die erste gültige Minute verschoben. Bei einer doppelt vorkommenden Uhrzeit zählt der erste Durchlauf. Ein gespeicherter Aufschub oder Nachlauf übersteht den Neustart. Eine verpasste Frist lässt sich bei freier Fahrt bis zu 90 Minuten nachholen, höchstens bis zum nächsten Mittag oder zur morgendlichen Öffnung. Danach entfällt der Auftrag. Ohne gespeicherten Schließimpuls entsteht beim Start keine neue Fahrt. Eine vor einem Neustart ausgeführte Schließung berechtigt danach nicht mehr zum Wiederöffnen.

Die Live-Anzeige in den Geräteeinstellungen und der Analyse zeigt die gespeicherte Regel. Zeiten bei Helligkeit oder Entitätsauslösung stehen erst beim Auslösen fest. **(+1)** bedeutet Folgetag. Bei einer Sperre prüfe zusätzlich den Fensterkontakt, Automatikschalter und die aktiven Schutzfunktionen. Schalte die Verzögerung aus und speichere, um wieder den normalen Schließablauf zu verwenden.

## English

In **Shutters → Edit → Close Delay**, configure the regular close first. Enable the hold and choose sources. The same fields are available in the Home Assistant shutter subentry. These settings require no partner integration or YAML. The editor and Analysis show the saved live status. **(+1)** denotes the next day.

| Field | Default | Behaviour |
| --- | --- | --- |
| `delay_enabled` | false | Enable for this shutter. Awnings, garages and roof windows are excluded. |
| `delay_mode` | entity | entity, presence, and, or. AND needs both signals, OR needs either. |
| `delay_entity` | empty | Choose an entity for entity, AND or OR. Active values are on, home, true, 1, open, opened and playing. |
| `delay_people` | empty | Choose one or more person, device_tracker, binary_sensor, input_boolean, group or zone entities for presence, AND or OR. A zone is occupied when its count exceeds zero. |
| `delay_match` | any | any requires at least one active source. all requires every source. Missing, unknown and unavailable sources provide no affirmative signal. |
| `delay_latest` | 22:30 | Local limit on the hold. A regular trigger arriving after that limit proceeds immediately if safe. |
| `delay_minutes` | 0 | 0–240 elapsed minutes after a hold ends. Renewed activity resets the countdown. Initially inactive conditions cause no extra wait. |
| `delay_period` | always | always, xmas or summer. Uses the evening date and existing seasonal settings. The summer no-close rule takes priority. |
| `delay_reopen` | false | Require an actual away-to-home transition that makes the overall presence condition true, a valid hold and solar elevation below 0° before the deadline. Entity-only mode cannot reopen. |
| `delay_level` | 100 | Opening percentage from 0 closed to 100 open. Must exceed the current height beyond tolerance and stay within the configured maximum. |

### Timing and recovery

- A scheduled close, brightness event, stage-one entity or late close starts an evening. The shutter keeps its current position during the hold. The limit caps a triggered hold and does not create an independent daily closing schedule. Time and stagger offsets are retained. For event-based closing the actual time becomes known at the trigger.
- An evening runs from local noon to the following noon. A deadline before noon belongs to the following morning. In a spring gap use the first valid minute. During a repeated hour use the first occurrence. Elapsed delays use absolute seconds.
- Stage two waits for the delayed first stage and motor travel. A late or intermediate full close during a hold upgrades the pending target. A later full close ends arrival eligibility. The original close target still respects partial, conditional and seasonal positions. Window restoration cannot replay a postponed close during the hold. Studio comfort decisions and Captain Connect requests defer while the delayed action owns the drive.
- All delayed moves require closed contacts and an idle, available drive. Emergency, alarm, frost, privacy, locks, test mode, manual override and automation switches take priority. A missed close is rechecked on the existing minute tick for up to 90 minutes past the deadline or later initial trigger, bounded by the next noon and morning opening. A cancelled evening is not restarted by repeated triggers. No historical close is inferred on a fresh startup.
- A saved hold or countdown resumes after reload. Changes to the cover, triggering mode or delay settings invalidate that saved cycle. There is no migration of old installations. After an interruption previous motion ownership cannot be proven, so a saved closure cannot authorize reopening.
- Reopening requires exact, non-assumed position feedback within the motor wait interval for a close issued by this cycle. A shutter already down at the trigger, interrupted feedback, later movement or manual intervention cannot authorize it. A blocked arrival is not queued for later. The hold starts again after a successful reopening.
- The device status attribute `close_delay` contains `status`, `hold`, `presence`, `entity`, `regular`, `latest` and `release`. Times use ISO 8601 with local offset. An accepted command does not prove motor travel. Read the actual cover position for confirmation.
