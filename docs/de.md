# Harvia

Steuern Sie Ihre Harvia-Saunen (Xenio-WiFi-Steuerungen) über die MyHarvia-Cloud in Gladys.

## Installation

1. Öffnen Sie in Gladys **Integrationen** und dann den Store der externen Integrationen.
2. Suchen Sie **Harvia** und klicken Sie auf **Installieren**.
3. Warten Sie, bis der Container startet: Die Integration erscheint in der Liste.

## Konfiguration

Öffnen Sie den Tab **Konfiguration** und geben Sie E-Mail und Passwort Ihres MyHarvia-Kontos ein (das der MyHarvia-App). Stellen Sie optional das Aktualisierungsintervall ein (mindestens 60 Sekunden). Klicken Sie auf **Verbindung testen** und speichern Sie. Die Integration nutzt nur die MyHarvia-Cloud: Die Sauna braucht Internetzugang, eine lokale Verbindung gibt es nicht.

## Verwendung

Öffnen Sie **Geräte → Erkennung**: Jede Sauna Ihres Kontos erscheint mit Ein/Aus-Schalter, Licht, Kabinentemperatur, Zieltemperatur (40–110 °C), einem Sensor „Zieltemperatur erreicht“ und einem Türsensor. Fügen Sie sie Ihren Dashboards und Szenen hinzu. Die Werte werden im gewählten Intervall aktualisiert; ein Befehl geht sofort an die Cloud.

## Szenen und Dashboards

- **Auslöser**: _Sauna gestartet_, _Sauna bereit_ (Zieltemperatur erreicht) und _Sauna ausgeschaltet_, mit Saunafilter und den Variablen `temperature` und `target_temperature`.
- **Aktionen**: _Sauna starten_ (optional Zieltemperatur und Dauer) und _Sauna ausschalten_.
- **Widget**: _Saunas_ zeigt Kabinentemperatur und Status jeder Sauna, mit Start-/Stopp-Taste.

## Hilfe

Eine Frage oder ein Problem? Fragen Sie im [Gladys-Community-Forum](https://community.gladysassistant.com) oder eröffnen Sie ein Issue im [GitHub-Repository](https://github.com/gboulvin/gladys-harvia/issues). Diese Integration ist inoffiziell und nicht mit Harvia verbunden.
