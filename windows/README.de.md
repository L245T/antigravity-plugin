<p align="center">
  <a href="README.md">简体中文</a> · <a href="README.en.md">English</a> · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a> · <a href="README.es.md">Español</a> · <a href="README.fr.md">Français</a> · <strong>Deutsch</strong>
</p>

# Windows-Installations- und Nutzungsanleitung (x64 & ARM64)

Dies ist die Windows-Begleitkomponente für [Antigravity Plugin](../README.de.md); der Frontend-Code wird vollständig mit macOS und Linux geteilt. Die offizielle Anwendung, `app.asar`, Electron-Sicherheitsschalter, Kontodaten und Gesprächsdatenbanken bleiben schreibgeschützt.

**Aktueller Status**: Alle PowerShell-Installations- und Startskripte unter Windows, der Dual-Architektur-GUI-Starter (`x64` / `arm64`) sowie das native C++20-D3D11-Desktop-Haustier tragen eine **Certum-Open-Source-Codesignatur**. Reguläre Installation, Verknüpfungen, Start und Deinstallation sind unter Windows 11 verifiziert; für erweiterte Funktionen wie Computersteuerung wird weiterhin Praxis-Feedback aus der Community gesammelt.

## Systemvoraussetzungen

- Windows 11 (`x64` oder `ARM64`).
- Aktuelle offizielle Antigravity-Windows-Version von der [offiziellen Google-Downloadseite](https://antigravity.google/download).
- Vorinstallierte Windows PowerShell 5.1 oder neuer.
- Reguläre interaktive Benutzersitzung; Administratorrechte sind nicht erforderlich.

Da frühere offizielle Windows-Builds teilweise unsigniert (`NotSigned`) ausgeliefert wurden, erlaubt das Installationsskript unsignierte Builds, prüft bei vorhandener digitaler Signatur jedoch strikt auf Gültigkeit und Zugehörigkeit zu Google LLC. Lade den Client ausschließlich über offizielle Quellen herunter. Das Installationsprogramm überprüft außerdem die Laufzeitvoraussetzungen und meldet eine Inkompatibilität, falls künftige offizielle Versionen benötigte Schnittstellen deaktivieren – die Originalanwendung wird niemals verändert.

## Installation und Start

Im Wurzelverzeichnis des Repositories ausführen:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\windows\install.ps1 -Launch
```

Automatische inkrementelle Synchronisierung mit dem lokalen Repository aktivieren (nach Code-Updates reicht ein Neustart über das Startmenü, ohne das Installationsskript erneut auszuführen):

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\windows\install.ps1 -SourceSync -Launch
```

Alternativ installiert `.\windows\start.ps1 -Launch` die Laufzeit beim ersten Aufruf selbstständig; unveränderte Dateien werden übersprungen und neuere In-App-Updates niemals herabgestuft. Liegt der offizielle Client in einem eigenen Verzeichnis:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\windows\install.ps1 -AppExe 'D:\Apps\Antigravity\Antigravity.exe' -Launch
```

`-ExecutionPolicy Bypass` gilt hier nur für den laufenden Prozess und ändert keine systemweite Richtlinie. Standardmäßig erstellt das Skript Verknüpfungen namens `Antigravity (customized)` im Startmenü und auf dem Desktop (mit `-NoDesktopShortcut` lässt sich das Desktop-Symbol überspringen).

Starte Antigravity nach der Installation über `Antigravity (customized)`. Der Starter aktiviert automatisch Render-Debugging auf einem zufälligen lokalen Loopback-Port (kompatibel sowohl mit `http://127.0.0.1:<port>` ab 2.40+ als auch mit älterem `https://`). War zuvor die Originalverknüpfung geöffnet, schließe Antigravity einmal vollständig und starte es über die angepasste Verknüpfung neu. Läuft die App bereits, fokussiert der Starter lediglich das bestehende Fenster, ohne laufende Entwürfe durch einen Neustart zu verlieren.

## Zentrale Einstellungsbereiche

- **Einstellungen → Darstellung**: App- und Infoleistensymbol-Modus; 8 Oberflächensprachen (System, English, 简体中文, 繁體中文, 日本語, 한국어, Español, Français, Deutsch), Synchronisierung der Agent-Planungssprache (CRLF-kompatibel) und Rate-Limit-geschützte absatzweise Übersetzung aufgeklappter Denkschritte; lokale Nutzungsübersicht auf der Startseite sowie Übernahme des nativen Kontextindikators.
- **Einstellungen → Plugin**: Plugin-Updates, Ein-Klick-Neuladen und Hauptschalter; Gemini-Integration (mit Experimental-Hinweis und Hintergrund-Vorladen); Oberflächenerweiterungen; **Energiesparen** (Weichzeichner-Reduktion im Akkubetrieb, 2,2-Hz-Schrittraster und Auslassungspunkte, reduzierte Abfragefrequenz); Schalter für native Kompatibilität und Korrekturen.
- **Einstellungen → Desktop-Haustier**: Eigenständiges natives Desktop-Haustier auf Basis von C++20 + D3D11 + DirectComposition (inklusive WARP-Software-Fallback und High-DPI-Anpassung) mit Auswahlmenüs für die vier Formen und den Energiemodus. Standardmäßig aktiviert; fehlt die Binärdatei, erscheint beim Start ein Einrichtungsdialog.
- **Einstellungen → Computersteuerung**: Lädt bei Bedarf den geprüften Cua Driver `0.77.0` und konfiguriert den Zugriffsumfang; Details siehe [docs/de/COMPUTER_USE.md](../docs/de/COMPUTER_USE.md).
- **Einstellungen → Tastenkürzel**: Eigene Tastenkombination für den Ansichtswechsel (Standard `Ctrl+Alt+G`), zurücksetzbar oder deaktivierbar.

## Native Fenster- und Infoleistensymbole

Der Starter öffnet beim Start kurzzeitig einen Hauptprozess-Inspector auf einem zufälligen `127.0.0.1`-Port, bindet einen schlanken Icon-Controller ein und schließt den Port sofort wieder (mit Zeitüberschreitungs-Absicherung). Der Controller akzeptiert ausschließlich eine feste Positivliste von Symbolwerten und ruft die native Electron-Icon-API auf, sodass das ursprüngliche Tray-Verhalten und Menü erhalten bleiben. Die eingebettete Gemini-Seite ist von diesem Kanal vollständig isoliert.

Hinweis: Windows cacht gelegentlich Symbole von Verknüpfungen, die an die Taskleiste angeheftet sind. Starte die Anwendung am besten direkt über `Antigravity (customized)` und prüfe das Ergebnis in der Taskleiste.

## Hinweise zum Autostart

- Der Run-Eintrag `AntigravityLocalCustomizations` in der Benutzerregistrierung startet bei der Anmeldung lediglich den ruhenden Hintergrundhelfer und öffnet nicht automatisch das Antigravity-Hauptfenster.
- Die Option „Bei Anmeldung starten“ in den Einstellungen verwaltet separat die Verknüpfung `Antigravity Customizations.lnk` im Benutzer-Autostartordner, ohne andere Autostart-Einträge zu beeinflussen.

## Lokale Dateipfade

```text
%LOCALAPPDATA%\antigravity-plugin\          Plugin-Laufzeit und Symbolressourcen
%APPDATA%\antigravity-plugin\app.json       Anwendungseinstellungen
%APPDATA%\antigravity-plugin\projects.json  Benutzerdefinierte Projektsymbole und -farben
%APPDATA%\antigravity-plugin\session.json   Zuletzt genutzte Ansicht
%APPDATA%\antigravity-plugin\installation.json
%APPDATA%\antigravity-plugin\bootstrap-state.json
%APPDATA%\antigravity-plugin\windows-icon-request.json
%APPDATA%\antigravity-plugin\windows-native-status.json
%APPDATA%\antigravity-plugin\helper.log
%APPDATA%\antigravity-plugin\launcher.log
```

Die offizielle Konfiguration verbleibt unter `%APPDATA%\Antigravity`. Die eingebettete Gemini-Sitzung ist von der nativen Anmeldung und dem Systembrowser getrennt; die Anmeldung erfolgt bei Bedarf direkt in der Ansicht.

## Aktualisieren und Deaktivieren

Führe nach dem Aktualisieren des Quellcodes im Repository-Verzeichnis erneut `.\windows\install.ps1` aus (ein laufendes Hauptfenster wird dabei nicht zwangsweise geschlossen). Deaktivieren und Wiederherstellen:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$env:LOCALAPPDATA\antigravity-plugin\windows\disable.ps1"
```

Dabei werden die originalen Icons wiederhergestellt, die vom Plugin angelegten Verknüpfungen sowie der Run-Eintrag des Helfers entfernt und der Hintergrundhelfer beendet. Nach dem regulären Starten von Antigravity läuft wieder die unveränderte Originalversion; persönliche Einstellungen und Anmeldungen bleiben lokal erhalten.

## Verifizierungsgrenzen

- Gemeinsame Logik, Windows-Pfad-/Statusadapter, lokales Loopback-Inspector-Attach/-Detach und PowerShell-Syntaxprüfungen sind durch automatisierte CI-Regressionstests abgedeckt.
- Computersteuerung (Computer Use) unterstützt bereits das Entpacken des Windows-x64-Treibers sowie die UI-Automation-Brücke, gilt jedoch bei Anwendungen mit Administratorrechten, High-DPI-Mehrmonitor-Setups sowie Sperrbildschirm-/Remotedesktop-Sitzungen weiterhin als experimentell und sammelt Praxis-Feedback.
