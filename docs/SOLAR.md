# Hitze- und Blendschutz 2.0 · Heat and glare protection

[Deutsch](#deutsch) · [English](#english) · [Konfigurationsreferenz / Configuration reference](#configuration)

## Deutsch

**Hitzeschutz** soll den Wärmeeintrag begrenzen. **Blendschutz** hilft etwa am Bildschirm, auch an einem kalten Vormittag. Beide Regeln können allein oder zusammen laufen. Die Prozentzahl gibt die Öffnung an. Bei 0 % ist der Rollladen geschlossen, bei 100 % offen.

### Ein Westfenster einrichten

1. Im Panel unter **Rollläden** den Rollladen bearbeiten und **Hitze- und Blendschutz 2.0** aufklappen. **Sonnenschutz 2.0** wählen. Bestehende Geräte verwenden zunächst ihre bisherigen Regeln. Der Wechsel ersetzt für dieses Gerät die bisherige automatische Sonnenregel. Die alten Felder bleiben für eine Rückkehr gespeichert. Wer sie nicht mehr braucht, wählt **Alte Sonnenschutzwerte zurücksetzen** und speichert. Bedingungen werden dabei nur entfernt, wenn alle ihre Entitäten fehlen.
2. **Hitzeschutz** einschalten, 20 % einstellen und unter **Sensoren** einen Außensensor mit 30 °C Mindesttemperatur wählen. Alternativ ist eine Wetterentität mit Temperatur möglich. Ein zusätzlicher Innensensor mit 24 °C verhindert das Schließen, solange der Raum kühl ist. Jede gewählte Bedingung muss erfüllt sein.
3. Unter **Sonnenrichtung** West und 90° Öffnungswinkel wählen. Der Bereich reicht von 225° bis 315°. Die Höhe beispielsweise auf 10° bis 65° begrenzen. Bei 35 °C und 95° Azimut bleibt der Hitzeschutz aus. Bei 270° Azimut und 25° Höhe kann er aktiv werden.
4. **Blendschutz** beispielsweise für 250° bis 300°, 5° bis 35° Höhe und 60 % konfigurieren. Die Helligkeits- und Anwesenheitsfelder dürfen leer bleiben. Dann genügt der Sonnenstand. Ein Bewegungsmelder oder eine Person kann die Regel zusätzlich begrenzen.
5. Unter **Erweitert** die Fahrpause und beide Verzögerungen prüfen. Den Rückkehrmodus für jede Regel wählen. Speichern kann eine echte Fahrt auslösen. **Analyse → Sonnenschutz testen** simuliert die Bedingungen ohne Fahrt und ohne Wartezeiten. Der Editor zeigt die gespeicherte Live-Entscheidung neben dem Entwurf.

Beispiel mit beiden Regeln bei erfüllten Zeitbedingungen und freiem Fahrweg

| Situation | Anforderung Hitze | Anforderung Blendung | Öffnung |
| --- | --- | --- | --- |
| Morgens im Schatten | – | – | bisher 85 % |
| Sonne vor dem Fenster, draußen kühl | – | 60 % | 60 % |
| Die Temperatur steigt | 20 % | 60 % | 20 % |
| Die Temperatur sinkt unter die Hysterese | – | 60 % | 60 % |
| Sonne verlässt das Fenster | – | – | zurück auf 85 % bei „Vorherige Position“ |

Der äußere Ring des Kompasses zeigt Hitze, der innere Blendung. Den Anfang oder das Ende auswählen und die gewünschte Richtung antippen. Das wechselt die betreffende Regel auf direkte Grenzwerte. Alternativ die Zahlen oder eine der acht Himmelsrichtungen mit voller Winkelbreite eingeben. Die Linie mit dem Punkt zeigt die Sonne. Die beiden anderen Linien zeigen die Mitte der Fensterbereiche. Blasse Ringe gehören zu ausgeschalteten Regeln. Der Sonnenstand beschreibt die Geometrie. Ein tatsächlicher Schatten durch Bäume oder Nachbarhäuser erfordert zusätzliche Messwerte.

| Fenster | Mitte | Öffnungswinkel | Azimut von / bis | Beispiel |
| --- | --- | --- | --- | --- |
| Ost | 90° | 80° | 50° – 130° | Frühstück |
| Süd | 180° | 100° | 130° – 230° | Mittag |
| West | 270° | 90° | 225° – 315° | Nachmittag |
| Nord | 0° | 90° | 315° – 45° | Über Nord hinweg |

### Vererbung und Betrieb

Unter **Einstellungen → Rollläden → Sonnenschutz 2.0** globale Werte und Abweichungen für Wohnen, Schlafen oder Kinder setzen. Eine globale Aktivierung gilt für alle erbenden Rollläden. Für einen ersten Versuch die Funktion nur am einzelnen Gerät aktivieren. Die Steuergruppe entspricht der bestehenden Bereichszuordnung. Automatisch zählt zuerst das Schließprofil, dann das Öffnungsprofil. Die Zuordnung zu einem physischen HA-Raum bleibt unverändert.

Der Pfeil am Feld zeigt die Quelle. **Individuell** setzt genau dieses Feld zurück. **Alle Abweichungen löschen** setzt auch die Betriebsart zurück. Ein leeres Sensorfeld schaltet die geerbte Prüfung ausdrücklich ab. Kopieren übernimmt die wirksamen 2.0-Werte als eigene Einstellungen. Bei der Mehrfachbearbeitung zeigt der Editor das erste Gerät. Geänderte Felder gelten für die gesamte Auswahl. Kopieren und vollständiges Zurücksetzen betreffen den ganzen Regelsatz.

Eine eingestellte Temperaturquelle ist für den Hitzeschutz erforderlich. Innen allein ist ebenfalls möglich. Für jede Regel sind Lux, direkte Einstrahlung, Bewölkung, erlaubte Wetterzustände und Prognosen optional. Wetterzustände als HA-Werte wie `sunny,partlycloudy` angeben. Die Tageshöchsttemperatur verwendet die unter **Wetter & Prognose** gewählte globale Vorhersage. Für die Strahlungsprognose einen Sensor mit der erwarteten Leistung pro Quadratmeter wählen. Prognosebedingungen werden nur bei aktivierter Prognose ausgewertet.

Bei 30 °C mit 1 °C Hysterese beginnt die Anforderung ab 30 °C und endet unter 29 °C. Bei 20 000 lx mit 2 000 lx Hysterese endet sie unter 18 000 lx. Verzögerungen laufen nur bei durchgehend bestätigten Bedingungen. Unklare Daten lösen allein weder eine Fahrt noch die Rückkehr aus. Bei selten meldenden Sensoren das maximale Alter prüfen. Nach einem Entitätswechsel die Zuordnung im Editor aktualisieren.

### Prioritäten und Rückkehr

- Der kleinere Zielwert gewinnt. Bei Gleichstand führt Hitze. Endet nur eine Anforderung, gilt das verbleibende Ziel. Für die Rückkehr zählt die zuletzt maßgebliche Regel.
- Die vorherige Position wird beim ersten Schutz gespeichert. Bei einer gleichzeitigen morgendlichen Öffnung ist deren reguläres Ziel die Rückkehrposition. Weitere Möglichkeiten sind 100 %, ein eigener Wert, Halten oder die reguläre Tagesöffnung. Eine zwischenzeitliche Abendschließung verwirft die Rückkehr.
- Alarme, Frost, Notfall, offene oder unklare Kontakte, Sperren, Sichtschutz und Handbetrieb können eine Fahrt verhindern. Eine erkannte manuelle Änderung während der Beschattung hebt die gespeicherte Rückkehr auf. Ein bereits laufender Motor lässt sich über eine nachgelagerte Freigabeprüfung nicht anhalten.
- Der vorhandene Sonnenschutzschalter gilt für beide Regeln. Zusätzlich gibt es in HA für jede eingeschaltete Regel die Schalter **Hitzeschutz freigeben** und **Blendschutz freigeben**. Diese Freigaben bleiben über Neustarts erhalten.
- Seit 4.9.0 sind neue Freigabeschalter sofort sichtbar. Vorher angelegte bleiben deaktiviert, bis du sie einschaltest: **Einstellungen → Geräte & Dienste → Shutter Captain** öffnen, das Gerät des Rollladens wählen, den deaktivierten Schalter anklicken und in seinen Einstellungen **Aktiviert** einschalten. Home Assistant legt ihn nach etwa 30 Sekunden an. Ein Schalter erscheint nur für eine eingeschaltete Regel.
- **Eigene Bedingungen** gelten auch für 2.0. Bei „Sonnenschutz nur wenn erfüllt“ zählt eine gelöschte Entität als nicht erfüllt und kann beide Regeln blockieren. Der Editor warnt davor.
- 2.0 benötigt eine gemeldete Position und für Zwischenwerte einen positionierbaren Antrieb. Die bisherige Steuerung bleibt für reine Auf/Zu-Geräte, My-Tasten, reine Lamellenregeln und Markisen verfügbar. Das Panel für Garagentore und Dachfenster bleibt unverändert.

## English

**Heat protection** limits solar heat gains using an outdoor or indoor temperature source. **Glare protection** can shade a cold room without a temperature or presence sensor. In the shutter editor open **Heat and glare protection 2.0** and select **Solar protection 2.0**. Set each rule's enable switch, opening percentage, window direction, elevation range and return behaviour. Saving can cause movement. Use the analysis simulator to test conditions without movement or delays. Live status reflects saved settings.

For a west window choose 270° with a full opening angle of 90° (225–315°). A hot morning at 95° cannot trigger heat protection. Try 30 °C and 20 % for heat, 60 % for glare. When both request shade, 20 % wins. If heat ends first, glare retains 60 %. The final rule controls the return. Equal targets favour heat. Zero is closed and 100 is open. Other examples are east at 90° ±40°, south at 180° ±50° and north from 315° through 0° to 45°. Tap a boundary on the compass or enter the numbers. Heat is the outer ring, glare the inner ring. The dot shows the sun. Sun angles alone cannot detect shadows from nearby buildings.

Use **Settings → Shutters → Solar protection 2.0** for global and control group defaults. Global activation affects all inheriting shutters. Automatic group selection prefers the closing profile, then the opening profile. Physical HA rooms are independent. An arrow shows the source of each value. Use **Custom** to reset one field or **Clear all overrides** to inherit again. A blank sensor disables that check. Copying saves the effective 2.0 configuration. Bulk editing displays the first shutter and applies only edited fields, except for full copy and reset.

All selected checks must pass. Optional filters include illuminance, irradiance, cloud cover and weather states such as `sunny,partlycloudy`. Forecast checks require an explicit switch. Temperature uses today's high from the global forecast provider. Irradiance uses a separate forecast sensor. A 30 °C threshold with a 1 °C band releases below 29 °C. A 20,000 lx threshold with a 2,000 lx band releases below 18,000 lx. Invalid or stale readings cannot by themselves start or end protection. Review sensor age limits and update renamed entities.

The first active rule stores the previous position. A simultaneous scheduled opening supplies its intended open position. Return options are previous, fully open, custom, hold and normal daytime automation. Closing for the night or a detected manual adjustment supersedes a pending return. Safety, contacts, privacy and manual control take precedence. The common sun switch remains available. **Allow heat protection** and **Allow glare protection** switches are visible right away since 4.9.0. Switches created earlier stay disabled in the HA entity registry until you enable them: open **Settings → Devices & services → Shutter Captain**, select the shutter's device, click the disabled switch and turn on **Enabled** in its settings. Home Assistant adds it after about 30 seconds. A switch exists only for a rule that is turned on.

**Own conditions** also apply to 2.0. With "Sun protection only when met", a deleted entity counts as not met and can block both rules. The editor warns about this. **Reset legacy sun settings** clears values only the old control used, and conditions only if all their entities are missing. Save afterwards.

Use a cover reporting its position and supporting exact intermediate targets. Legacy settings remain available for tilt-only operation, My buttons and awnings. Existing installations retain their previous policy until 2.0 is selected.

## Configuration

The HA object selector and WebSocket API accept the same sparse JSON structure. Use `solar_global`, `solar_living`, `solar_sleep`, `solar_children` or `solar_shutter`. Example for a west-facing shutter

```json
{
  "version": 2,
  "mode": "v2",
  "heat": {
    "enabled": true, "outdoor": "sensor.outside", "outside": 30,
    "direction": "window", "facing": 270, "width": 90,
    "low": 10, "high": 65, "target": 20, "release": "previous"
  },
  "glare": {
    "enabled": true, "direction": "bounds", "start": 250, "end": 300,
    "low": 5, "high": 35, "target": 60, "release": "previous"
  }
}
```

| Keys | Meaning and defaults |
| --- | --- |
| `mode` | `inherit`, `legacy` or `v2`. Factory policy is legacy. |
| `enabled`, `target` | Off by default. Heat 20 %, glare 60 %. |
| `direction`, `facing`, `width` | `window` at 180° with a full width of 100°. `all` allows all azimuths. |
| `start`, `end`, `low`, `high` | `bounds` uses clockwise inclusive limits (130–230°). Elevation 5–90°. 0–360° is a full circle. |
| `outdoor`, `outside`, `indoor`, `inside`, `temp_band` | Heat only. Empty IDs, 30 °C outside, 24 °C inside, 1 °C band. |
| `presence` | Glare only. Person, tracker, binary sensor, switch, input boolean or zone. |
| `lux`, `brightness`, `lux_band` | Illuminance sensor, 20000 lx and 2000 lx band. |
| `radiation`, `irradiance`, `clouds`, `cloud_limit` | Minimum 250 W/m² and maximum 60 % clouds when selected. |
| `weather`, `conditions` | HA weather entity and comma-separated allowed conditions. |
| `forecast`, `forecast_temp`, `forecast_min`, `forecast_radiation`, `forecast_flux` | Off by default. Optional daily high ≥28 °C and forecast irradiance ≥250 W/m². |
| `on_delay`, `off_delay`, `interval`, `max_age` | Minutes. Defaults 0, 5, 5, 120. Sun data expires after 15 minutes. |
| `release`, `custom` | `previous` (default), `open`, `custom` (100 %), `hold`, `auto`. |

Use °C, lx, W/m² and percent for unitless helpers. Explicit Fahrenheit values are converted. The server exposes the full schema under `solar_schema` in `get_config`. [Technical details and partner grants](CAPTAIN-CONNECT.md#solar-protection-20)
