# Unwetterwarnung / Weather Warnings

[Deutsch](#deutsch) · [English](#english)

## Deutsch

Ein Windsensor am Haus meldet den Sturm erst, wenn er da ist. Der Wetterdienst warnt oft schon vorher. Shutter Captain kann auf diese amtliche Warnung reagieren: Markisen fahren ein und Dachfenster schließen, bevor das Wetter ankommt. Die Funktion ist aus, bis du sie einschaltest. Deine eigenen Sensoren arbeiten unabhängig davon weiter.

### Einrichten

1. **Warnungen nach Home Assistant holen.** Öffne in Home Assistant **Einstellungen → Geräte & Dienste → Integration hinzufügen**. In Deutschland wählst du **Deutscher Wetterdienst (DWD) Weather Warnings** und deinen Ort, in Österreich **GeoSphere Austria Warnings**. In anderen Ländern Europas hilft **MeteoAlarm**.
2. **In Shutter Captain einschalten.** Öffne **Einstellungen → Unwetter** und schalte **Auf amtliche Unwetterwarnungen reagieren** ein. Passende Sensoren werden vorgeschlagen.
3. **Stufe wählen.** Stufe 2 passt für die meisten. Stufe 1 löst oft schon bei Windböen aus.
4. **Vorlauf wählen.** 30 Minuten vor dem gemeldeten Beginn sind voreingestellt.
5. **Hagel je Rollladen.** Unter **Rollläden → Bearbeiten → Extras & Alarme → Bei Hagelwarnung** wählst du hoch, runter oder nichts. Hochfahren schont den Rollladen, Herunterfahren schützt das Glas. Im Zweifel gilt die Empfehlung des Herstellers.

### Was passiert bei einer Warnung?

| Gerät | Verhalten |
| --- | --- |
| Markise | Fährt einmal zu Beginn ein, auch im Handbetrieb. Bis zum Ende der Warnung fährt die Automatik sie nicht wieder aus. |
| Dachfenster | Schließt einmal zu Beginn, auch im Handbetrieb. Danach öffnest du es selbst wieder. |
| Rollladen | Reagiert nur auf Hagel und nur, wenn du es gewählt hast. Gilt auch nachts und im Handbetrieb. Danach geht es normal weiter. |
| Garagentor | Bleibt, wie es ist. |

- Fährst du nach Beginn der Warnung selbst, gilt dein Befehl. Eine stärkere Warnung oder eine andere Wetterart löst erneut aus.
- Feuer, Notfall und die Sensoren am Haus haben Vorrang vor der Hagelwarnung.
- Antwortet die Quelle nicht mehr, gilt eine Warnung bis zu ihrem Ende weiter, ohne bekanntes Ende noch zwei Stunden.
- **NINA** nennt die Art der Warnung nicht und lässt sich deshalb nicht verwenden.
- Ein eigener Schalter oder Hagelsensor geht auch. Ist er an, gilt das als Warnung vor allem.

Amtliche Warnungen gelten für eine ganze Region und kommen nicht vor jedem Gewitter. Ein Windsensor an der Markise bleibt sinnvoll.

## English

A wind sensor on the house reports the storm once it is there. The weather service often warns earlier. Shutter Captain can react to this official warning: awnings retract and roof windows close before the weather arrives. This is off until you switch it on. Your own sensors keep working independently.

### Setup

1. **Bring warnings into Home Assistant.** Open **Settings → Devices & services → Add integration**. In Germany choose **Deutscher Wetterdienst (DWD) Weather Warnings** and your place, in Austria **GeoSphere Austria Warnings**. **MeteoAlarm** covers other European countries.
2. **Switch it on in Shutter Captain.** Open **Settings → Storms** and enable **React to official weather warnings**. Matching sensors are suggested.
3. **Choose the level.** Level 2 suits most homes. Level 1 often reacts to mere gusts.
4. **Choose the lead time.** The default is 30 minutes before the announced start.
5. **Hail per shutter.** Under **Shutters → Edit → Extras & alarms → On a hail warning** choose raise, lower or nothing. Raising protects the shutter, lowering protects the glass. If in doubt, follow the manufacturer.

### What happens on a warning?

| Device | Behaviour |
| --- | --- |
| Awning | Retracts once at the start, also in manual mode. The automation does not extend it again until the warning ends. |
| Roof window | Closes once at the start, also in manual mode. You open it again yourself. |
| Shutter | Only reacts to hail, and only if you chose so. Also applies at night and in manual mode. Afterwards everything continues as usual. |
| Garage door | Stays as it is. |

- If you move something yourself after the warning began, your command wins. A stronger warning or another kind of weather triggers again.
- Fire, emergency and the sensors of the house come before the hail warning.
- If the source stops answering, a warning holds until its end, or for two more hours if no end is known.
- **NINA** does not tell the kind of warning and cannot be used.
- A helper or hail sensor of your own works, too. On counts as a warning of everything.

Official warnings cover a whole region and do not precede every thunderstorm. A wind sensor on the awning still makes sense.
