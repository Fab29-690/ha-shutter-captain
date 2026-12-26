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

**Sicherheit und Neustart.** Automatische Wiederöffnung erfordert eine neue, eindeutige Heimkehr bei Sonnenhöhe unter 0°. Unbekannte Zustände gelten nicht als aktive Quelle. Eine Rückkehr aus „nicht verfügbar“ zählt nicht als Heimkehr. Ein manueller Eingriff beendet die Wiederöffnungsfreigabe. Die Zeit allein übersteuert weder Kontakt und Aussperrschutz noch Frost, Alarme, Notfall, Sichtschutz, Sperren oder Automatikschalter.

**Handbetrieb (ab 4.11.0).** Hast du den Rollladen vor der Schließzeit von Hand gefahren, hält ihn das nicht mehr die ganze Nacht offen. Der abendliche Schließimpuls beendet den Handbetrieb wie ohne Verzögerung. Der Rollladen wartet die Verzögerung ab und schließt danach, spätestens zur eingestellten Uhrzeit.

| Situation | Was passiert |
| --- | --- |
| **Handbetrieb endet** steht auf **Beim nächsten Zeitereignis** | Der Rollladen wartet mit und schließt. |
| **Handbetrieb endet** steht auf einer festen Dauer oder auf „nie“ | Deine Einstellung gilt weiter. Endet der Handbetrieb später, holt die Automatik das Schließen nach. |
| Du hast auf **Manuell** getippt (Pause) | Der Rollladen bleibt stehen, bis du auf **Automatik** tippst. |
| Du fährst den Rollladen von Hand, während die Verzögerung schon läuft | Er bleibt an diesem Abend, wie du ihn gestellt hast. |

**Tipp:** Soll ein Rollladen über Nacht offen bleiben, tippe auf **Manuell**. Nur von Hand hochfahren reicht vor der Schließzeit nicht mehr.

Ein Abend reicht von Mittag bis zum nächsten Mittag. Uhrzeiten vor 12 Uhr beziehen sich auf den Folgemorgen. Eine nicht existierende Uhrzeit wird auf die erste gültige Minute verschoben. Bei einer doppelt vorkommenden Uhrzeit zählt der erste Durchlauf. Ein gespeicherter Aufschub oder Nachlauf übersteht den Neustart. Eine verpasste Frist lässt sich bei freier Fahrt bis zu 90 Minuten nachholen, höchstens bis zum nächsten Mittag oder zur morgendlichen Öffnung. Danach entfällt der Auftrag. Ohne gespeicherten Schließimpuls entsteht beim Start keine neue Fahrt. Eine vor einem Neustart ausgeführte Schließung berechtigt danach nicht mehr zum Wiederöffnen.

Die Live-Anzeige in den Geräteeinstellungen und der Analyse zeigt die gespeicherte Regel. Zeiten bei Helligkeit oder Entitätsauslösung stehen erst beim Auslösen fest. **(+1)** bedeutet Folgetag. Bei einer Sperre prüfe zusätzlich den Fensterkontakt, Automatikschalter und die aktiven Schutzfunktionen. Schalte die Verzögerung aus und speichere, um wieder den normalen Schließablauf zu verwenden.

### Hausstatus als Anwesenheitsquelle ab 4.4.1

Für das [Beispiel aus Issue #1](https://github.com/Fab29-690/ha-shutter-captain/issues/1#issuecomment-7851209361) brauchst du keinen zusätzlichen Template-Binärsensor. Die vorhandene Automation setzt weiterhin den Hausstatus. Shutter Captain liest ihn nur.

1. Wähle **Anwesenheit** oder für die Weihnachtsbeleuchtung **Entität UND Anwesenheit**. Im zweiten Fall wähle bei **Entität zum Offenhalten** die Beleuchtung.
2. Füge bei **Anwesenheit erkennen über** die Entität `input_select.hausstatus` hinzu. Auch mehrere `input_select` und `select` sind möglich. Ihre Optionen kommen aus dem Attribut `options`.
3. Ordne im Panel jeder Option eine Bedeutung zu. Im Home-Assistant-Konfigurationsdialog folgt nach der Schließverzögerung ein Schritt pro Liste. Derselbe Wert darf dort nur in einer Gruppe stehen.

| Beispieloption | Zuordnung |
| --- | --- |
| Zuhause | Anwesend |
| Gäste | Anwesend |
| Urlaub | Abwesend |
| Abwesend | Abwesend |

4. Prüfe den aktuellen Zustand und die erkannte Anwesenheit. Die Vorschau folgt der Eingabe. Die Automatik übernimmt die Regel nach **Speichern**. Wähle bei weiteren Quellen **Mindestens eine Quelle** oder **Alle Quellen**.

Die Namen sind frei wählbar. Jede Liste hat pro Rollladen eine eigene Zuordnung. **Ignorieren**, neue Optionen und nicht verfügbare Quellen liefern keinen Nachweis für Anwesenheit oder Abwesenheit. Entfernte Optionen bleiben gespeichert und sind im Editor gekennzeichnet. Bei gleicher Schreibweise gilt die Zuordnung wieder, sobald die Option zurückkehrt.

Ist die Gesamtbedingung wegen einer Auswahlliste unklar, wartet eine anstehende Schließung auf Klarheit oder die Frist. Eine eindeutige Entscheidung hat Vorrang, etwa ausgeschaltetes Licht bei UND. Die Schutzfunktionen bleiben auch zur Frist aktiv. **Zuhause → Gäste** und **Urlaub → Abwesend** lösen keine weitere Aktion aus. Nur ein bestätigter Wechsel von abwesend zu anwesend kann eine Heimkehr auslösen. Dies gilt auch für das Gesamtergebnis mehrerer Quellen.

Die Home-Assistant-Diagnose enthält unter `shutters → presence` die Werte, Zuordnungen, fehlenden Optionen und den letzten Wechsel seit dem Start. Prüfe die Datei vor dem Teilen auf persönliche Bezeichnungen.

## English

In **Shutters → Edit → Close Delay**, configure the regular close first. Enable the hold and choose sources. The same fields are available in the Home Assistant shutter subentry. These settings require no partner integration or YAML. The editor and Analysis show the saved live status. **(+1)** denotes the next day.

| Field | Default | Behaviour |
| --- | --- | --- |
| `delay_enabled` | false | Enable for this shutter. Awnings, garages and roof windows are excluded. |
| `delay_mode` | entity | entity, presence, and, or. AND needs both signals, OR needs either. |
| `delay_entity` | empty | Choose an entity for entity, AND or OR. Active values are on, home, true, 1, open, opened and playing. |
| `delay_people` | empty | Combine people, trackers, binary sensors, input booleans, groups, zones and multiple input_select or select entities. A positive zone count means occupied. |
| `delay_mapping` | empty | Per shutter, each entity ID maps exact raw option names to one of home, away or ignore. |
| `delay_match` | any | any requires at least one active source. all requires every source. Missing, unknown and unavailable sources provide no affirmative signal. |
| `delay_latest` | 22:30 | Local limit on the hold. A regular trigger arriving after that limit proceeds immediately if safe. |
| `delay_minutes` | 0 | 0–240 elapsed minutes after a hold ends. Renewed activity resets the countdown. Initially inactive conditions cause no extra wait. |
| `delay_period` | always | always, xmas or summer. Uses the evening date and existing seasonal settings. The summer no-close rule takes priority. |
| `delay_reopen` | false | Require an actual away-to-home transition that makes the overall presence condition true, a valid hold and solar elevation below 0° before the deadline. Entity-only mode cannot reopen. |
| `delay_level` | 100 | Opening percentage from 0 closed to 100 open. Must exceed the current height beyond tolerance and stay within the configured maximum. |

### Household status example (issue #1)

Choose **Entity AND presence**, select the Christmas lights as the entity and add `input_select.hausstatus` under **Presence sources**. Assign **Zuhause** and **Gäste** to Home, **Urlaub** and **Abwesend** to Away. These are examples. No template binary sensor is required. The panel reads each dropdown's options and previews your selection live. Save to apply. The Home Assistant configuration flow offers one assignment step per dropdown.

New, ignored or unavailable options mean unknown. Removed mappings remain saved for the same option name. If a dropdown leaves the result undecided, closing waits for a decision or the deadline. A definite result such as lights off in AND mode takes precedence. An unknown-to-home transition cannot trigger reopening. Home-to-home and away-to-away transitions do not count as arrivals or departures. Downloaded diagnostics include the mappings and last transition since startup. Check for private labels before sharing.

### Manual mode (since 4.11.0)

The evening close ends manual mode as it does without a delay. A shutter you moved by hand earlier waits for the delay and then closes, at the latest closing time at the latest.

| Situation | Result |
| --- | --- |
| Manual mode ends **At the next scheduled event** | The shutter waits for the delay and closes. |
| Manual mode ends after a fixed time or never | Your setting still applies. When manual mode ends later, the automation catches up on the close. |
| You tapped **Manual** (pause) | The shutter stays until you tap **Automatic**. |
| You move the shutter while the delay is already running | It stays where you put it that evening. |

**Tip:** To leave a shutter open overnight, tap **Manual**. Moving it by hand before the closing time is no longer enough.

### Timing and recovery

- A scheduled close, brightness event, stage-one entity or late close starts an evening. The shutter keeps its current position during the hold. The limit caps a triggered hold and does not create an independent daily closing schedule. Time and stagger offsets are retained. For event-based closing the actual time becomes known at the trigger.
- An evening runs from local noon to the following noon. A deadline before noon belongs to the following morning. In a spring gap use the first valid minute. During a repeated hour use the first occurrence. Elapsed delays use absolute seconds.
- Stage two waits for the delayed first stage and motor travel. A late or intermediate full close during a hold upgrades the pending target. A later full close ends arrival eligibility. The original close target still respects partial, conditional and seasonal positions. Window restoration cannot replay a postponed close during the hold. Studio comfort decisions and Captain Connect requests defer while the delayed action owns the drive.
- All delayed moves require closed contacts and an idle, available drive. Emergency, alarm, frost, privacy, locks, test mode and automation switches take priority. A missed close is rechecked on the existing minute tick for up to 90 minutes past the deadline or later initial trigger, bounded by the next noon and morning opening. A cancelled evening is not restarted by repeated triggers. No historical close is inferred on a fresh startup.
- A saved hold or countdown resumes after reload. Changes to the cover, triggering mode or delay settings invalidate that saved cycle. There is no migration of old installations. After an interruption previous motion ownership cannot be proven, so a saved closure cannot authorize reopening.
- Reopening requires exact, non-assumed position feedback within the motor wait interval for a close issued by this cycle. A shutter already down at the trigger, interrupted feedback, later movement or manual intervention cannot authorize it. A blocked arrival is not queued for later. The hold starts again after a successful reopening.
- The device status attribute `close_delay` contains `status`, `hold`, `presence`, `entity`, `regular`, `latest` and `release`. Times use ISO 8601 with local offset. An accepted command does not prove motor travel. Read the actual cover position for confirmation.
