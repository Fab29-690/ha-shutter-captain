# Shutter Captain 4.1

## Einrichtungsassistent

Administratoren öffnen den Assistenten in der Übersicht. Wähle einen Rollladen oder eine Jalousie und prüfe Positionen, Fahrzeiten, Kontakte und Sonnenschutz. Weitere Geräte kannst du nach dem Speichern einrichten. Für Änderungen an bestehenden Geräten wählst du den entsprechenden Eintrag erneut.

Erst die Bestätigung am Ende schreibt die Einstellungen. Feste Gruppenzeiten sind optional und gelten für **alle Geräte desselben Zeitprofils**. Gerät und Gruppe werden nacheinander gespeichert. Bei einem Fehler kann das Gerät bereits gespeichert sein. Prüfe dann vor einem weiteren Versuch beide Einstellungen. Nutze anschließend Analyse → Testlauf und kontrolliere die Kontaktzustände.

## Einstieg

Die Übersicht zeigt die verknüpften Fenster und Türen. Wähle unter **Weitere Kontakte auswählen** zusätzliche Sensoren für diesen Browser aus. Ein inaktiver Kippsensor allein belegt kein geschlossenes Fenster. Geräte ohne Automatik findest du unter **Rollläden**.

Als Administrator kannst du unter **Übersicht → Favoriten** die Module anpassen. Unter **Einstellungen → Sicherung & Startseite** wählst du die Startseite für diesen Browser. Die Startseite aus Version 4.0 bleibt erhalten. Das Goldschema bietet Hell, Dunkel und die Voreinstellung der Integration. Wandtablet nutzt Vollbild, sofern der Browser es zulässt.

Unter Räume lassen sich Kacheln nach vorne verschieben und eigene Raumbilder auswählen. Für 2D-Pläne Grundriss und Sortieren & Bilder öffnen, pro Etage ein Bild wählen, den Rollladen auswählen und die Markierung platzieren. Die Markierung lässt sich per Touch, Maus oder Pfeiltasten verschieben. Bilder bleiben im lokalen Browserspeicher. Ein anderer Browser braucht eine eigene Einrichtung.

## Regeln

Alle neuen Fahrregeln sind anfangs ausgeschaltet. Pro Rollladen gibt es eine tägliche Regel. Der Lernassistent wertet höchstens sieben Tage aus. Er gruppiert gemeldete Eingriffe in Viertelstunden und Fünf-Prozent-Schritte. Fremde Automatisierungen können wie manuelle Bewegungen aussehen. Erst die Bestätigung aktiviert eine Regel. Lernfunktion abschalten löscht die Beobachtungen. Eine bestätigte Regel lässt sich separat deaktivieren.

Sanftes Öffnen nutzt vier Stufen ab der normalen Morgenfahrt. Es setzt einen positionsfähigen Antrieb voraus. Bestehende zweite Öffnungsstufen haben Vorrang. Der adaptive Sonnenstand nutzt ein vereinfachtes Modell mit halber Fensterhöhe als Überstand. Wetterprognosen benötigen eine Wetterquelle mit Tagesvorhersage und Celsius. Die Urlaubsautomatik ergänzt variable Fahrzeiten morgens und abends. Vorhandene Zeitpläne bleiben aktiv.

Szenen unter **Automatik → Szenen** speichern. Für die Kinoautomatik unter **Automatik → Regeln** einen Player und eine Szene auswählen. Die Prüfung erfolgt im Minutentakt. Bei beendeter Wiedergabe wird die vorherige Position bei freier Fahrt wieder angefordert. Manuelle Bedienung und Schutzfunktionen haben Vorrang.

Testlauf berechnet die gewählte Minute ohne Fahrbefehl. Er nutzt aktuelle Sperren, Kontakte, Wetter und die gespeicherten Regeln. Er simuliert keine künftigen Sensormeldungen oder den gesamten Tagesverlauf. Bestehende HA-Automatisierungen laufen weiter. Eine reale Szenenausführung oder direkte Bedienung versetzt übernommene Antriebe in Handbetrieb.

## Statistik und Wartung

Die Auswertung beginnt mit Installation und umfasst heute sowie rollierende 7, 30 und 365 Tage. Gemeldete Bewegung ist für Fahrtdauer und Kosten erforderlich. Die Stromschätzung verwendet die eingestellte Motorleistung und den Strompreis. Nach acht Vollfahrten vergleicht die Wartung die letzten drei mit den vorherigen. Zielabweichungen erfordern die Fahrtprüfung. Für Push einen vorhandenen notify-Dienst wählen. Die monatliche Erinnerung kann unabhängig davon aktiviert werden.

## Captain Connect

Shutter Captain und Heating Captain starten unabhängig. Für den optionalen Austausch auf derselben Instanz unter Heating Captain → Raumanalyse Captain Connect freigeben. In Shutter Captain unter **Captain Connect → Verknüpfungen** die vorgeschlagene Zuordnung prüfen und speichern. Für solare Regelung Sonnenmodus und Sonnenautomatik einschalten. Heating Captain behält die Verantwortung für seine Sollwerte. Fehlt die Freigabe, läuft die normale lokale Automatik.

Heating Captain 1.3.1 ergänzt Heizlast, Außentemperatur und gemeinsamen Urlaub. Für Nachtdämmung je Rollladen die Nachtoption einschalten und in Heating Captain einen Außensensor hinterlegen. Für gemeinsamen Urlaub die Urlaubsautomatik und den Urlaubsschalter in Shutter Captain sowie Gemeinsamer Urlaub in Heating Captain aktivieren. Dann betrifft Abwesenheit alle dafür vorgesehenen Heizräume. Der Wärmebetrag ist ein vereinfachtes Modell, keine gemessene Einsparung.

## Analyse

Die Diagnose zeigt den gewählten Rollladen und seine Kontakte. **24 Stunden** zeigt geplante Fahrten. **Testlauf** prüft alle Rollläden, der **Simulator** berechnet den Sonnenschutz für ein einzelnes Gerät. Beide arbeiten ohne Fahrbefehle. Statistik, Protokoll, Wartung und Laufzeiten findest du ebenfalls unter Analyse.

## Sicherung

Automatische Sicherung speichert den letzten Stand vor Änderungen. JSON-Exporte enthalten Konfiguration, Szenen, Kopplungen und das Browserlayout. Bilder, Lernverlauf und Motorstatistik sind nicht enthalten. Wiederherstellung setzt dieselbe Installation und unveränderte Gerätekennungen voraus. Vor dem Löschen von Geräten zusätzlich eine Home-Assistant-Sicherung erstellen. Keine fremden Sicherungsdateien einspielen.
