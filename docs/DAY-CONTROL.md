# Shutter Captain 4.5.0 · Bewohnerstatus & Tagessteuerung / Resident state & daily control

[Deutsch](#deutsch) · [English](#english) · [GitHub Issue #2](https://github.com/Fab29-690/ha-shutter-captain/issues/2)

## Deutsch

**Anwesenheit** sagt, ob jemand zu Hause ist. **Bewohnerstatus** beschreibt, ob jemand wach ist oder schläft. Die **Tagessteuerung** entscheidet über die erste reguläre Öffnung und Schließung. Die bisherige **Schließverzögerung** kann die freigegebene Schließung weiter aufhalten. Alle Funktionen sind separat wählbar. Die Tagessteuerung ist nach dem Update aus. Sie gilt für Rollläden und Jalousien und funktioniert ohne Captain Connect.

### Helligkeit und Aufstehen kombinieren · Issue #2

1. Verwende eine vorhandene Entität, die beim Aufstehen auf `on` und bei Nachtruhe auf `off` wechselt. Alternativ lege in Home Assistant unter **Einstellungen → Geräte & Dienste → Helfer** einen Schalter an, z. B. `input_boolean.aufgestanden`. Der Helfer muss von dir oder einer Automation geschaltet werden.
2. Lass am Rollladen die Öffnungs- und Schließautomatik mit **Helligkeit** aktiv. Prüfe den Helligkeitssensor, seine Schwellen und die bestehenden Zeitgrenzen für die Helligkeitsauswertung. Eine zweite Öffnungsposition allein als Behelf kannst du entfernen.
3. Öffne im Shutter-Captain-Panel **Einstellungen → Rollläden → Bewohnerstatus & Tagessteuerung**. Für einen ersten Versuch an nur einem Rollladen lass Global aus und wähle stattdessen **Rollläden → Bearbeiten → Tagessteuerung → Eigene Regeln**.
4. Füge die Entität hinzu. Ordne `on` **Wach** und `off` **Schlafend** zu. Stelle beide Richtungen auf **UND**. Wähle morgens 06:00–10:00 mit fünf Minuten Verzögerung und abends 18:00–23:30 ohne Verzögerung. Lass die Mindestdauer für diesen Test auf null.
5. Mit **Überspringen** bleibt die Fahrt bei fehlender Freigabe aus. Soll der Rollladen abends spätestens um 23:30 Uhr schließen dürfen, wähle dort **Freigabe erzwingen**. Prüfe vor dem Speichern die wirksame Regel und danach die **Analyse** beim Rollladen.

| Uhrzeit | Ereignis | Erwartetes Ergebnis |
| --- | --- | --- |
| 05:45 | Die bestehende Automatik meldet mindestens 200 lx | Die Anforderung bleibt vorgemerkt. |
| 06:00 | Das Zeitfenster beginnt | Der Rollladen wartet auf Wach. |
| 07:15 | Der Helfer wechselt auf `on` | Die fünf Minuten beginnen. |
| 07:20 | Der Bewohner ist weiter wach | Die Öffnung beginnt, gegebenenfalls mit Stufe 1. |
| 17:30 | Die Automatik meldet höchstens 50 lx | Der Rollladen bleibt offen. |
| 22:15 | Der Helfer wechselt auf `off` | Die Schließung ist freigegeben. |

Die Werte sind Beispiele. Entscheidend ist die Meldung der bestehenden Helligkeitsautomatik einschließlich ihrer Zeitgrenzen, Haltezeit und Sonnenhöhe. Eine zweite Schwellenüberschreitung ist nicht nötig. Stehst du zuerst auf, wartet **UND** auf die Helligkeitsmeldung.

### Quellen, Bereiche und Ausnahmen

- **Global** liefert die Vorgabe. **Wohnen**, **Schlafen** und **Kinder** können sie übernehmen, eigene Regeln verwenden oder die Tagessteuerung abschalten. Das sind die Zeitprofilbereiche von Shutter Captain. Räume aus Home Assistant bleiben für die Gerätezuordnung erhalten.
- **Bereich übernehmen** folgt dem eingestellten Bereich. Bei automatischer Auswahl zählt zuerst das Schließprofil, dann das Öffnungsprofil. Ohne Bereich gilt Global. **Direkt global** überspringt den Bereich. **Eigene Regeln** ersetzt die gesamte geerbte Regel. **Deaktiviert** schaltet die Tagessteuerung hier ausdrücklich aus. Bei Mehrfachbearbeitung wird die bearbeitete Regel auf alle ausgewählten Rollläden übertragen.
- Für `binary_sensor`, `input_boolean` oder `switch` sind beide Zuordnungsrichtungen möglich. `input_select` und `select` liefern die Liste aus `options`. Für `sensor` gib die exakten Rohwerte einschließlich Großschreibung ein. Mehrere Werte dürfen dieselbe Bedeutung haben.
- Beispiel für `input_select.bewohnerstatus` mit **Wach** für Aufgestanden, Zuhause und Gäste, **Schlafend** für Schlafen und Nachtruhe, **Ignorieren** für Urlaub und Abwesend. Das ist eine frei gewählte Zuordnung. Wenn „Zuhause“ auch nachts gilt, verwende einen eigenen Schlafstatus.
- **Mindestens eine Quelle** genügt, sobald eine Quelle den Zielzustand meldet. Bei **Alle Quellen** müssen alle den Zielzustand melden. Die Auswahl gilt für beide Richtungen. Morgens ist das Ziel Wach, abends Schlafend. Ignorierte, entfernte, neue, unbekannte oder nicht verfügbare Werte geben allein keine Fahrt frei. Ist das Gesamtergebnis offen, gilt unter **Erweiterte Einstellungen** die gewählte Regel. **Weiter warten** wartet auf einen eindeutigen Status, **Regulären Auslöser verwenden** akzeptiert eine vorhandene reguläre Meldung, **Überspringen** beendet die betroffene Anforderung. Bei ODER kann der reguläre Auslöser selbst freigeben, sofern der Zyklus nicht übersprungen wurde.

### Zeiten, Prioritäten und Diagnose

**UND** merkt sich eine reguläre Anforderung aus Zeitprofil, Sonne oder Helligkeit. **ODER** akzeptiert auch jede der beiden Bedingungen allein. **Nur Bewohnerstatus** benötigt keinen regulären Auslöser. Lass den Automatikschalter und eine automatische Betriebsart der Richtung eingeschaltet. **Deaktiviert** lässt die bisherige Automatik unverändert.

Die Mindestdauer prüft die ununterbrochene Bewohnerfreigabe. Die Verzögerung beginnt erst nach Freigabe im Zeitfenster. Beide Werte erlauben 0–240 Minuten. Entfällt eine benötigte Freigabe, beginnt die Prüfung erneut. Morgen- und Abendfenster müssen getrennt sein. Abends ist z. B. 20:00–01:00 möglich. In der Home-Assistant-Zeitzone gilt bei der Zeitumstellung die erste gültige Minute bzw. die erste Wiederholung.

- **Überspringen** beendet einen noch offenen Vorgang am Fensterende, auch bei laufender Verzögerung.
- **Weiter warten** lässt die Bedingungen bis zum Beginn des Gegenfensters gelten.
- **Freigabe erzwingen** ersetzt ab der Frist die noch fehlenden Tagesbedingungen einschließlich Verzögerung. Das kann auch ohne Helligkeitsmeldung geschehen. Eine Schutzsperre kann die Fahrt bis zum Beginn des Gegenfensters verhindern. Ein bereits übersprungener oder abgebrochener Vorgang bleibt beendet.

Handbetrieb, Pause, Abschalten der Automatik, Sicherheitsalarme, Fensterkontakte, Frost, Sperren, Sichtschutz und eigene Bedingungen haben Vorrang. Handbetrieb mit der Einstellung **Beim nächsten Zeitereignis** endet, sobald die Tagessteuerung die Fahrt freigibt. Eine Pause bleibt bestehen. Tippst du vor der Fahrt auf **Manuell** und später auf **Automatik**, holt der Rollladen die inzwischen freigegebene Fahrt nach. Ein offener Kontakt hält die Tagesfahrt zurück. Meldet sich ein Kontakt nicht, wird trotzdem geöffnet, aber nicht geschlossen. Der Hitzeschutz kann weiterhin eingreifen. Die zweite Öffnungsstufe folgt erst auf die freigegebene erste Stufe. Die [Schließverzögerung](CLOSE-DELAY.md#deutsch) prüft nach der Tagesfreigabe ihre eigene Frist. Eine bereits verstrichene Frist erzeugt keine weitere Wartezeit. Eine spätere automatische Wiederöffnung setzt weiterhin eine bestätigte automatische Schließung und eine echte Heimkehr voraus.

**Live-Status** zeigt den Entwurf, **Analyse** und das Sensorattribut `day_control` den gespeicherten Zustand mit Auslöser, Freigabe, Wartegrund und Frist. Zeitangaben im Attribut sind Unix-Sekunden. Beim ersten Laden im laufenden Fenster wird ein vorhandener Wach- oder Schlafwert allein nicht als neuer Wechsel gewertet. Passende gespeicherte Vorgänge werden nach Neustart erneut geprüft. Bei geänderten Tagesregeln werden alte Freigaben verworfen. Ein Wechsel während eines Ausfalls lässt sich nicht zuverlässig rekonstruieren. Prüfe Diagnosedaten vor dem Teilen auf Entitätsnamen und Angaben zum Tagesablauf.

## English

**Presence** describes who is home. **Resident state** describes who is awake or asleep. **Daily control** gates the first regular opening and closing. **Close Delay** can hold a permitted close for longer. Each feature is optional. Daily control defaults to off, works independently of Captain Connect and applies to shutters and blinds.

### Brightness and wake-up · Issue #2

1. Use an existing entity or a Home Assistant toggle helper such as `input_boolean.aufgestanden`. Switch it on when getting up and off at bedtime, manually or by automation.
2. Keep brightness automation active for both directions. Check the brightness sensor, thresholds, monitoring times and hold time. Remove the second opening position if it was only a workaround.
3. Open **Settings → Shutters → Resident state & daily control** in the panel. To test one shutter first, leave Global disabled and use **Shutters → Edit → Daily control → Custom rules**.
4. Add the entity, assign `on` to **Awake** and `off` to **Asleep**. Select **AND** for both directions. Try 06:00–10:00 with a five-minute opening delay and 18:00–23:30 with no closing delay. Set minimum durations to zero.
5. Choose **Skip** to require both conditions. To allow closing at 23:30 even without permission, choose **Force release** for closing. Check the effective rule, save and inspect **Analysis**.

If brightness automation triggers at 200 lx at 05:45, the shutter stays closed at 06:00 while people sleep. Wake-up at 07:15 starts the delay. The first opening stage can run at 07:20. A 50 lx closing trigger at 17:30 is remembered until bedtime at 22:15. No second crossing is needed. If you wake first, AND waits for brightness. The existing brightness schedule, duration and solar elevation checks still determine whether the trigger is generated.

### Sources and inheritance

**Global** supplies the defaults. **Living**, **Sleeping** and **Children** can inherit, override or disable them. These are control groups, separate from physical Home Assistant rooms. **Inherit area** uses the shutter's group. Automatic group selection checks the closing profile first, then opening. Without a group it falls back to Global. **Use global directly** bypasses the group. **Custom rules** replaces the whole inherited rule. **Disabled** overrides an inherited activation. Bulk editing applies a changed rule to all selected shutters.

Map either polarity of `binary_sensor`, `switch` or `input_boolean`. The editor reads `options` from `input_select` and `select`. Enter exact case-sensitive values for `sensor`. Several values may share a role. For example, assign Up and Guests to Awake, Sleeping and Bedtime to Asleep, and Away and Vacation to Ignore.

**Any source** requires one matching source. **All sources** requires every source to match. The choice applies to both directions, targeting awake in the morning and asleep in the evening. Missing, ignored, removed, new and unavailable values provide no affirmative match. When the result is unknown, under **Advanced settings** choose **Keep waiting**, **Use regular trigger** as a fallback, or **Skip** to end that request. OR still accepts a regular trigger independently unless the cycle was skipped.

### Timing, safeguards and recovery

**AND** remembers a regular schedule, solar or brightness trigger. **OR** accepts either input on its own. **Residents only** works without a regular trigger. Keep the direction in an automatic mode with its automation switch enabled. **Disabled** preserves the original behavior.

Minimum duration measures continuous permission. The delay starts when all required conditions hold inside the window. Both accept 0–240 minutes. Losing a required permission resets the countdown. Keep morning and evening windows separate. Closing can cross midnight, e.g. 20:00–01:00. Times use the Home Assistant zone, the first valid minute in a DST gap and the first occurrence of a repeated hour.

- **Skip** ends an unfinished cycle at the deadline, including an ongoing delay.
- **Keep waiting** allows release until the opposite window starts.
- **Force release** waives remaining daily conditions and delays, including a missing brightness trigger. Safety checks still apply until the next window starts. A cancelled or skipped cycle stays finished.

Manual control, pause, automation switches, alarms, frost, contact and actuator locks, privacy and custom conditions take priority. Manual mode set to end **At the next scheduled event** ends as soon as daily control releases the move. A pause stays. If you tap **Manual** before the move and **Automatic** later, the shutter catches up on the move that was released meanwhile. An open contact blocks daily movement. If a contact does not answer, the shutter still opens but does not close. Heat protection remains available. Stage two follows a permitted first stage. [Close Delay](CLOSE-DELAY.md#english) checks its own deadline after daily permission. An elapsed deadline adds no extra wait. Reopening still requires a confirmed automatic close and a genuine arrival.

**Live status** previews the draft. **Analysis** and the existing sensor's `day_control` attribute report saved triggers, permission, blocking reasons and times in Unix seconds. Loading an existing state mid-window does not create a wake or sleep transition. Matching stored cycles are rechecked on restart. Changed daily rules invalidate old grants. Transitions during downtime cannot be reconstructed reliably. Review diagnostics for entity names and household routines before sharing.
