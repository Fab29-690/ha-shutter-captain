# Shutter Captain 4.5.0

## Optionale Erweiterung für Rollläden

[Hitze- und Blendschutz 2.0](SOLAR.md#deutsch) wird im Geräteeditor und unter Einstellungen → Rollläden eingerichtet. Die Hinweise zum bisherigen Sonnenmodus gelten weiterhin für die bisherige Steuerung. Beim Wechsel auf 2.0 bleiben die bisherigen Werte für eine Rückkehr gespeichert. Der Assistent behält vorhandene 2.0-Regeln bei.

[Heat and glare protection 2.0](SOLAR.md#english) is an opt-in alternative in the shutter editor. The wizard preserves the selected rules.

## Einrichtungsassistent

Beim ersten Öffnen startet der Assistent für Administratoren von selbst. Später findest du ihn unter **Rollläden → Assistent** und unter **Einstellungen → Allgemein → Einrichtungsassistent**. Er stellt vier Fragen:

1. **Fährt er richtig?** Mit Öffnen, Stopp und Schließen prüfst du Antrieb und Richtung. Der Assistent erkennt, ob der Antrieb Zwischenhöhen anfährt und seine Position meldet.
2. **Wann soll er fahren?** Die drei Zeitpläne zeigen ihre tatsächlichen Zeiten. Eigene Uhrzeiten gelten für **alle Geräte desselben Zeitplans**.
3. **Gibt es einen Fensterkontakt?** Kontakte aus demselben Raum stehen oben. Für Fenster und Terrassentüren gibt es fertige Verhalten.
4. **Stört dich hier die Sonne?** Für Hitze und Blendung richtet der Assistent den Schutz 2.0 ein. Antriebe ohne Zwischenhöhen oder ohne Positionsmeldung erhalten die einfache Beschattung nach Sonnenrichtung. Bestehende Regeln bleiben erhalten, bis du etwas anderes wählst.

Seltene Optionen stehen unter **Mehr Möglichkeiten**. Eine Testfahrt bewegt den Rollladen sofort. Alles andere schreibt erst die Bestätigung am Ende. Gerät und Zeitplan werden nacheinander gespeichert. Bei einem Fehler kann das Gerät bereits gespeichert sein. Prüfe dann beide Einstellungen, bevor du es erneut versuchst.

Markisen, Tore und Dachfenster öffnet der Assistent im passenden Editor. Captain Connect bietet er nur an, wenn ein weiterer Captain installiert ist. Freigaben erteilst du weiterhin selbst.

### Setup guide

The guide starts on the first visit. Later, open it under **Shutters → Setup guide**. It asks whether the shutter moves correctly, when it should move, whether there is a window contact and whether the sun is a problem. A test movement happens at once. Everything else is saved only after the final confirmation. Custom times apply to **every device on the same schedule**. Drives that stop at partial heights and report their position get protection 2.0, others get simple shading by sun direction. Awnings, gates and roof windows open in their own editor. Captain Connect is only offered if another Captain is installed.

## Sonnenschutz ohne morgendliche Öffnung

Lass **Öffnen nach** auf **Aus** und wähle unter **Sonnenschutz** einen Auslöser. Sobald der Antrieb die eingestellte offene Position meldet, kann die Beschattung auch ohne morgendliche Fahrt starten. Das funktioniert eigenständig und mit Captain Connect. Ein geschlossener oder nur teilweise geöffneter Rollladen bleibt in seiner Position.

Für diesen Betrieb braucht der Antrieb eine Positionsrückmeldung. Eingerichtete Fensterkontakte müssen geschlossen sein. Handbetrieb, Sperren und die abendliche Schließzeit haben Vorrang. Nach Ende der Beschattung gelten die eingestellte Rückkehrverzögerung und die Option **Im Sonnenschutz halten bis abends**.

## Einstieg

Die kompakte Karte beim Rollladenzähler zählt offene und gekippte Kontakte zusammen. Unbekannte Zustände stehen separat in der Liste. Geschlossene Kontakte erscheinen nur in der Gesamtzahl. Wähle unter **Kontakte wählen** zusätzliche Sensoren aus. Ein inaktiver Kippsensor allein belegt kein geschlossenes Fenster. Geräte ohne Automatik findest du unter **Rollläden**.

Als Administrator stellst du dir unter **Übersicht → Favoriten → Anpassen** die Seite selbst zusammen. Als Kacheln stehen alle Geräte, Gruppen, weitere Cover und Anzeigen wie Protokoll, Wetter oder nächste Fahrten zur Wahl. Zieh sie am Griff oder nutze die Pfeile. Die **Schnellwahl** enthält Knöpfe für Befehle, Schalter und eigene Szenen und steht auch in der Übersicht.

Unter **Einstellungen → Sicherung & Startseite** wählst du die Startseite für diesen Browser. Die Startseite aus Version 4.0 bleibt erhalten. Unter **Einstellungen → Menü** blendest du Menüpunkte aus. Der Pfeilknopf oben links schließt das ganze Menü und öffnet es wieder. Das Goldschema bietet Hell, Dunkel und die Voreinstellung der Integration. Wandtablet nutzt Vollbild, sofern der Browser es zulässt.

Unter **Räume** steht jeder Raum mit seinen Geräten. **Öffnen**, **Schließen** und **Sonnenschutz** gelten für alle Rollläden des Raums. Rollläden mit „Nur manuell“ bleiben stehen. Geräte ohne Raum stehen am Ende und lassen sich dort zuordnen. Teilt Heating Captain oder Light Captain seine Daten über Captain Connect, erscheinen Raumtemperatur und Licht. Ohne Partner fehlen diese Kacheln.

Mit **Anpassen** legst du je Raum fest, welche Kacheln erscheinen, sortierst sie per Griff oder Pfeil und fügst weitere Entitäten hinzu. Räume lassen sich ausblenden, sortieren und mit einem Bild versehen.

Für 2D-Pläne Grundriss und Sortieren & Bilder öffnen, pro Etage ein Bild wählen, den Rollladen auswählen und die Markierung platzieren. Die Markierung lässt sich per Touch, Maus oder Pfeiltasten verschieben. Bilder bleiben im lokalen Browserspeicher. Ein anderer Browser braucht eine eigene Einrichtung.

### Gleiche Ansicht auf allen Geräten

Favoriten, Schnellwahl, Räume, Menüpunkte, gewählte Kontakte und bestätigte Hinweise speichert Home Assistant pro Benutzer. Das erste Gerät, das du nach dem Update öffnest, gibt seine bisherige Auswahl weiter. Hat ein anderes Gerät bereits eine abweichende Auswahl, behält es sie. Dort schaltest du unter **Einstellungen → Menü** die gemeinsame Ansicht ein, wenn du sie auch auf diesem Gerät willst. Seine frühere Auswahl bleibt gespeichert, und du kannst sie für alle Geräte übernehmen. Abschalten geht an derselben Stelle, etwa für ein Wandtablet. Bilder, Grundrisse, Startseite, Design und das geschlossene Menü bleiben im Browser.

## Übersicht gestalten

Unter **Einstellungen → Übersicht gestalten** siehst du deine echte Übersicht zum Bearbeiten. Rollläden fahren dabei nicht.

1. **Verschieben:** Karte mit der Maus an den neuen Platz ziehen. Am Touchscreen ziehst du am runden Griff.
2. **Größe:** Am rechten Rand, am unteren Rand oder an der Ecke ziehen. Eine Karte wird nie niedriger als ihr Inhalt.
3. **Form und Farbe:** Karte anklicken. Oben erscheinen Breite, Form, Hintergrund und Akzentfarbe.
4. **Anzeigen und ausblenden:** Mit × ausblenden, unten unter **Karten hinzufügen** wieder holen. Dort gibt es auch einzelne Geräte und Gruppen.

Jede Änderung ist sofort gespeichert. **Rückgängig** nimmt sie zurück, **Standard** stellt die normale Übersicht wieder her. Auf schmalen Bildschirmen stehen die Karten breiter oder untereinander. Alarme erscheinen immer.

## Meldung „noch offen“

Unter **Einstellungen → Rollläden → Meldung „noch offen“** einschalten, Zeitraum und Handys wählen. Shutter Captain meldet jeden Rollladen einmal pro Nacht, wenn er im Zeitraum offen steht, und nennt den Grund. **Jetzt schließen** fährt nur Rollläden, die fahren dürfen: Offene Türen, Sperren und Frost halten sie weiter an. Sind alle geschlossen oder endet der Zeitraum, verschwindet die Meldung vom Handy. Ohne gewähltes Handy erscheint sie in Home Assistant.

Nicht gemeldet werden Rollläden, die absichtlich offen sind: Sichtschutz, Lüftungsposition, Schließverzögerung, Sommerregel und Alarm. Einzelne Rollläden nimmst du in ihren Einstellungen unter **Extras & Alarme** aus. Für eigene Automationen gibt es die Aktion `shutter_captain.close_open`.

## Regeln

Alle neuen Fahrregeln sind anfangs ausgeschaltet. Pro Rollladen gibt es eine tägliche Regel. Der Lernassistent wertet höchstens sieben Tage aus. Er gruppiert gemeldete Eingriffe in Viertelstunden und Fünf-Prozent-Schritte. Fremde Automatisierungen können wie manuelle Bewegungen aussehen. Erst die Bestätigung aktiviert eine Regel. Lernfunktion abschalten löscht die Beobachtungen. Eine bestätigte Regel lässt sich separat deaktivieren.

Sanftes Öffnen nutzt vier Stufen ab der normalen Morgenfahrt. Es setzt einen positionsfähigen Antrieb voraus. Bestehende zweite Öffnungsstufen haben Vorrang. Der adaptive Sonnenstand nutzt ein vereinfachtes Modell mit halber Fensterhöhe als Überstand. Wetterprognosen benötigen eine Wetterquelle mit Tagesvorhersage und Celsius. Die Urlaubsautomatik ergänzt variable Fahrzeiten morgens und abends, solange **Verreist** eingeschaltet ist. Vorhandene Zeitpläne bleiben aktiv.

Szenen unter **Automatik → Szenen** speichern. Für die Kinoautomatik unter **Automatik → Regeln** einen Player und eine Szene auswählen. Die Prüfung erfolgt im Minutentakt. Bei beendeter Wiedergabe wird die vorherige Position bei freier Fahrt wieder angefordert. Manuelle Bedienung und Schutzfunktionen haben Vorrang.

Testlauf berechnet die gewählte Minute ohne Fahrbefehl. Er nutzt aktuelle Sperren, Kontakte, Wetter und die gespeicherten Regeln. Er simuliert keine künftigen Sensormeldungen oder den gesamten Tagesverlauf. Bestehende HA-Automatisierungen laufen weiter. Eine reale Szenenausführung oder direkte Bedienung versetzt übernommene Antriebe in Handbetrieb.

## Urlaub zu Hause und Verreist (ab 4.13.0)

| | Urlaub zu Hause | Verreist |
| --- | --- | --- |
| Gemeint ist | Du hast frei und bist da | Niemand ist zu Hause |
| Zeiten für freie Tage | ja | ja |
| Variable Fahrzeiten, wiederholte Fahrten, Zufallsversatz „nur, wenn verreist“ | nein | ja, wenn eingeschaltet |
| Gemeinsamer Urlaub mit Heating Captain (Absenkung) | nein | ja, wenn auf beiden Seiten eingeschaltet |
| Hausmodus in Captain Connect | `vacation_home` | `vacation_away` |

Es ist immer nur einer der beiden Schalter an. Der frühere Schalter **Urlaub** heißt jetzt **Verreist** und behält Entität, Zustand und Wirkung. Zu beiden lässt sich unter **Einstellungen → Rollläden → Arbeitstage, Feiertage, Urlaub** eine Entität wählen. Sind beide Entitäten an, gilt **Verreist**.

## Statistik und Wartung

Die Auswertung beginnt mit Installation und umfasst heute sowie rollierende 7, 30 und 365 Tage. Gemeldete Bewegung ist für Fahrtdauer und Kosten erforderlich. Die Stromschätzung verwendet die eingestellte Motorleistung und den Strompreis. Nach acht Vollfahrten vergleicht die Wartung die letzten drei mit den vorherigen. Zielabweichungen erfordern die Fahrtprüfung. Für Push einen vorhandenen notify-Dienst wählen. Die monatliche Erinnerung kann unabhängig davon aktiviert werden.

## Captain Connect

Shutter Captain und Heating Captain starten unabhängig. Für den optionalen Austausch auf derselben Instanz unter Heating Captain → Einstellungen → Captain Connect die Verbindung freigeben. In Shutter Captain unter **Einstellungen → Captain Connect** die vorgeschlagene Zuordnung prüfen und speichern. Für solare Regelung Sonnenmodus und Sonnenautomatik einschalten. Heating Captain behält die Verantwortung für seine Sollwerte. Fehlt die Freigabe, läuft die normale lokale Automatik.

Heating Captain 1.3.1 ergänzt Heizlast, Außentemperatur und gemeinsamen Urlaub. Für Nachtdämmung je Rollladen die Nachtoption einschalten und in Heating Captain einen Außensensor hinterlegen. Für gemeinsamen Urlaub die Urlaubsautomatik und den Schalter **Verreist** in Shutter Captain sowie Gemeinsamer Urlaub in Heating Captain aktivieren. Dann betrifft Abwesenheit alle dafür vorgesehenen Heizräume. Der Wärmebetrag ist ein vereinfachtes Modell, keine gemessene Einsparung.

## Analyse

Unter **Analyse → Je Rollladen** zeigt jede Karte die geplanten Öffnungs- und Schließzeiten der nächsten 24 Stunden, die aktuelle Position, den Kontakt und den letzten Grund. **Bedingungen & Einstellungen** zeigt Grenzwerte, Sperren und Zusatzregeln. Das Zahnrad öffnet den passenden Geräteeditor. Die Zeiten enthalten Staffelung und Zufallsversatz. Sensorfahrten hängen vom tatsächlichen Messwert ab. **24 Stunden** zeigt geplante Fahrten. **Testlauf** prüft alle Rollläden, der **Simulator** berechnet den Sonnenschutz für ein einzelnes Gerät. Beide arbeiten ohne Fahrbefehle. Statistik, Protokoll, Wartung und Laufzeiten findest du ebenfalls unter Analyse.

## Sicherung

Automatische Sicherung speichert den letzten Stand vor Änderungen. JSON-Exporte enthalten Konfiguration, Szenen, Kopplungen und das Browserlayout. Bilder, Lernverlauf und Motorstatistik sind nicht enthalten. Wiederherstellung setzt dieselbe Installation und unveränderte Gerätekennungen voraus. Vor dem Löschen von Geräten zusätzlich eine Home-Assistant-Sicherung erstellen. Keine fremden Sicherungsdateien einspielen.

## Optionale Erweiterungen für Captain Connect

Alle fünf Schalter sind anfangs aus. Beide Integrationen funktionieren weiterhin einzeln. Eine gespeicherte Zuordnung bleibt beim Abschalten einer Zusatzfunktion erhalten.

1. Aktiviere in **Heating Captain → Einstellungen → Captain Connect** die lokale Freigabe. Unter **Shutter Captain → Einstellungen → Captain Connect** kannst du **Raumzuordnung vorschlagen** einschalten und speichern. Bei einem eindeutigen Treffer im selben Home-Assistant-Bereich prüfst du beide Geräte und bestätigst die Kopplung. Bei mehreren Treffern wählst du selbst. Entfernen kannst du eine Zuordnung über die leere Thermostatauswahl.
2. **Stundenprognose gemeinsam nutzen** benötigt eine Wetter-Entität mit stündlicher Vorhersage. Die nächsten drei Stunden beeinflussen bei aktiver Sonnenautomatik die Entscheidung vor dem Fenster. Ab 28 °C Prognose kann der Rollladen bereits bei erreichter Solltemperatur beschatten. Bis 5 °C kann er bei Wärmebedarf Sonne zulassen. Der Hitzeschutz hat Vorrang. Daten älter als eine Stunde werden ignoriert.
3. **Vorausschauendes Heizen** unter Captain Connect setzt die gemeinsame Prognose voraus. Bei einem geöffneten Rollladen und erwarteter Sonne vor dem Fenster innerhalb von 90 Minuten darf der Sollwert um maximal 0,5 °C sinken. Das gilt bei höchstens 0,3 °C unter Soll und prognostizierten Tiefstwerten über 5 °C. Raumgrenzen, Abwesenheit, Vorheizen, Lüftung und manuelle Vorgaben haben Vorrang. Der Zeitplan bleibt unverändert.
4. **Sonnenwärme je Raum lernen** nutzt die gemeldete Wetterlage und die Temperatur bei inaktiver Heizung. Dafür sind eine Wetter-Entität und eine Meldung des Heizstatus oder der Ventilstellung erforderlich. Ab drei durchgängigen Intervallen von je 30 Minuten begrenzt der Median der letzten 24 Messungen die Absenkung. Der Lernwert pro gekoppeltem Thermostat ist eine Schätzung. Beim Abschalten pausiert das Lernen und die bisherigen Werte bleiben lokal erhalten.
5. **Gemeinsames Energiedashboard** zeigt unter Captain Connect die geschätzten Heizkosten des gesamten Hauses neben addierten Fenster-Minuten für Beschattung, Sonnengewinn und Nachtdämmung. Für Kosten sind Verbrauchsdaten und Preis erforderlich. Die Zeiten sind keine gemessene Energieeinsparung.


## 4.4.0 · Schließverzögerung / Close Delay

[Konfiguration und Ablauf](CLOSE-DELAY.md) · [Configuration and timing](CLOSE-DELAY.md#english)

Der Gerätestatus und die Analyse enthalten bei eingeschalteter Funktion das Attribut `close_delay`. Die neue Option gehört zum jeweiligen Rollladen. Sie benötigt weder Captain Connect noch eine separate Automation.

## 4.4.1 · Hausstatus

Unter **Rollläden → Bearbeiten → Schließverzögerung** einen Modus mit Anwesenheit wählen. Bei **Anwesenheit erkennen über** können mehrere Auswahllisten mit Personen und Sensoren kombiniert werden. Der Editor zeigt für jede Liste den aktuellen Zustand und die Auswertung der noch nicht gespeicherten Zuordnung. Erst **Speichern** übernimmt die Regel. [Beispiel mit input_select.hausstatus](CLOSE-DELAY.md#deutsch)

## 4.5.0 · Bewohnerstatus & Tagessteuerung / Resident state & daily control

Unter **Einstellungen → Rollläden → Bewohnerstatus & Tagessteuerung** den Helfer auswählen, Wach und Schlafend zuordnen und Öffnen und Schließen getrennt aktivieren. Für bestehende Helligkeitsregeln **UND** wählen. Prüfe unter **Rollläden → Bearbeiten → Tagessteuerung** die wirksame Quelle. Die Schließverzögerung greift erst nach der Freigabe. [Anleitung auf Deutsch](DAY-CONTROL.md#deutsch)

In **Settings → Shutters → Resident state & daily control**, add a helper, map Awake and Asleep, then enable each direction separately. Choose **AND** to keep your brightness triggers. Check the effective source under **Shutters → Edit → Daily control**. Close Delay starts after daily permission. [English guide](DAY-CONTROL.md#english)
