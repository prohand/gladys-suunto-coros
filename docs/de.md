# Suunto / COROS

Trainings, Schlaf und Aktivität Ihrer Suunto- und COROS-Sportuhren in Gladys.

Die Integration liest Ihr Suunto-Konto, Ihr COROS-Konto oder beide aus der Cloud des Herstellers. Jedes Konto wird zu einem Gladys-Gerät mit Ihrer letzten Einheit, Ihren 7-Tage-Summen und Ihren Tagesdaten. Erstellen Sie Diagramme, starten Sie bei jeder neuen Einheit eine Szene oder zeigen Sie eine Übersicht im Dashboard an.

## Installation

1. Öffnen Sie in Gladys **Integrationen** und dann den Store der externen Integrationen.
2. Suchen Sie **Suunto / COROS** und klicken Sie auf **Installieren**.
3. Warten Sie, bis der Container gestartet ist: Die Integration erscheint in der Liste.

## Konfiguration

Öffnen Sie den Reiter **Konfiguration** der Integration. Füllen Sie nur die Marke aus, die Sie nutzen.

### Suunto

Suunto nutzt seine offizielle API, die **Suunto Cloud API**, für die Sie eine eigene Anwendung brauchen:

1. Erstellen Sie ein Konto in der [Suunto API Zone](https://apizone.suunto.com/how-to-start), abonnieren Sie die **Developer API** und legen Sie eine Anwendung an (Name, Client-Secret, Weiterleitungs-URI).
2. Geben Sie in Gladys die **Client-ID**, das **Client-Secret** und den **Abonnementschlüssel** (API-Zone-Profil → Abonnements) ein und **speichern** Sie.
3. Klicken Sie neben „Suunto-Konto“ auf **Verbinden** und melden Sie sich mit Ihrem Suunto-App-Konto an.
4. Lehnt Suunto die Weiterleitungs-URI ab, klicken Sie auf **Verbindung testen**: Die Meldung zeigt die genaue URI, die Sie in Ihrer API-Zone-Anwendung eintragen müssen. Tragen Sie sie ein und klicken Sie erneut auf **Verbinden**.

Die Developer API begrenzt die Anzahl der Aufrufe pro Woche. Die Integration liest die Suunto-Einheiten daher höchstens alle 2 Stunden und die Tagesdaten (Schritte, Schlaf, Ressourcen) höchstens alle 6 Stunden.

### COROS

COROS bietet keine öffentliche API für Privatpersonen: Die Integration meldet sich mit Ihrer COROS-E-Mail und Ihrem Passwort beim **Training Hub** an, wie die Website training.coros.com.

1. Geben Sie Ihre COROS-**E-Mail** und Ihr **Passwort** ein.
2. Wählen Sie die **Region** Ihres Kontos (Europa, Amerika und übrige Welt, China). Eine Sitzung einer Region wird von den anderen abgelehnt.
3. Speichern Sie.

COROS erlaubt eine Training-Hub-Sitzung pro Konto: Eine Anmeldung auf der Training-Hub-Website beendet die Sitzung der Integration, die sich bei der nächsten Aktualisierung selbst neu anmeldet (und Sie von der Website abmeldet). Die COROS-App ist nicht betroffen. Lehnt COROS das Passwort ab, sendet die Integration es erst nach einer Änderung der Konfiguration erneut, damit Ihr Konto nicht gesperrt wird.

### Aktualisierungsintervall

Wie oft die Konten gelesen werden, in Sekunden: standardmäßig eine Stunde, mindestens 15 Minuten. Die Schaltfläche **Verbindung testen** synchronisiert sofort und fasst jedes Konto zusammen.

## Geräte

Jedes verbundene Konto erscheint im Reiter **Erkennung** als „Suunto (Ihr Benutzername)“ oder „COROS (Ihr Spitzname)“. Fügen Sie es hinzu, um seinen Verlauf zu behalten.

| Funktion                                                                                             | Suunto | COROS |
| ---------------------------------------------------------------------------------------------------- | :----: | :---: |
| Letzte Einheit: Sportart, Distanz (km), Dauer (min), Kalorien (kcal), durchschnittliche Herzfrequenz |   ✔    |   ✔   |
| Letzte 7 Tage: Anzahl der Einheiten, Distanz (km), Trainingszeit (h)                                 |   ✔    |   ✔   |
| Schritte und aktive Kalorien heute                                                                   |   ✔    |       |
| Schlaf der letzten Nacht (h) und Schlafqualität (%)                                                  |   ✔    |       |
| Ressourcen (Körperenergie, %)                                                                        |   ✔    |       |
| Nächtliche HRV (ms): letzte Nacht und Durchschnitt der letzten 7 Nächte                              |        |   ✔   |

Ein Wert, den die Cloud nicht liefert (eine Uhr ohne HRV-Messung, Daten außerhalb Ihres Suunto-Abonnements), bleibt einfach leer.

## Szenen und Dashboards

### Auslöser

- **Neue Trainingseinheit**: Eine auf der Uhr aufgezeichnete Einheit ist in der Cloud angekommen. Filter: das Uhr-Konto und die Sportarten (Laufen, Traillauf, Radfahren, Schwimmen…). Szenenvariablen: Marke, Sportart, Name der Einheit, Distanz (km), Dauer (min), Kalorien, durchschnittliche Herzfrequenz, Startzeit. Nur Einheiten, die jünger als 7 Tage sind, werden gemeldet; die allererste Synchronisierung lernt den Verlauf, ohne etwas zu melden.
- **Konto getrennt**: Suunto oder COROS hat die Anmeldung abgelehnt (Autorisierung widerrufen, Passwort geändert). Filter: die Marke und das Uhr-Konto. Variablen: Marke und Grund. Wird einmal ausgelöst, bis die Verbindung wieder funktioniert.

Beispiel: „Wenn eine neue Laufeinheit ankommt, schicke mir eine Nachricht: Glückwunsch zu diesen {{triggerEvent.data.distance_km}} km!“.

### Aktionen

- **Uhrdaten synchronisieren**: liest Suunto oder COROS sofort (ein Konto oder alle, wenn das Feld leer ist). Ergebnisse: Anzahl neuer Einheiten, Sportart und Distanz der letzten Einheit.
- **Letzte Einheit abrufen**: die letzte Einheit eines Kontos und seine 7-Tage-Summen, für die nächsten Aktionen der Szene (Sportart, Name, Distanz, Dauer, Kalorien, Herzfrequenz, Startzeit, Einheiten und Distanz über 7 Tage sowie „Einheit gefunden“).

### Widget

**Trainingsübersicht**: Wählen Sie ein Uhr-Konto (standardmäßig das erste). Das Widget zeigt Distanz und Anzahl der Einheiten über 7 Tage, Schritte und Schlaf (Suunto) oder Trainingszeit und HRV (COROS), die letzten 5 Einheiten, den Verbindungsstatus und die Uhrzeit der letzten Synchronisierung, mit einer Schaltfläche **Jetzt synchronisieren**.

## Datenschutz

Die Suunto-Tokens und die COROS-Sitzung bleiben in Ihrem Gladys (Konfiguration der Integration und Volume `/data`). Das COROS-Passwort geht nur an COROS, gehasht wie auf der Training-Hub-Website. Die Integration kommuniziert nur mit den Servern von Suunto und COROS.

## Hilfe

Eine Frage oder ein Problem? Fragen Sie im [Gladys-Community-Forum](https://community.gladysassistant.com) oder eröffnen Sie ein Issue im [GitHub-Repository](https://github.com/prohand/gladys-suunto-coros/issues).
