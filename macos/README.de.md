<p align="center">
  <a href="README.md">简体中文</a> · <a href="README.en.md">English</a> · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a> · <a href="README.es.md">Español</a> · <a href="README.fr.md">Français</a> · <strong>Deutsch</strong>
</p>

# macOS-Installations- und Nutzungsanleitung

Anleitung für [Antigravity Plugin](../README.de.md) auf Macs mit Apple Silicon (`arm64`) und Intel (`x64`).

## Voraussetzungen

- Der offizielle **Google Antigravity**-macOS-Client ist installiert (standardmäßig unter `/Applications/Antigravity.app` oder `~/Applications/Antigravity.app`).
- Eine separate Node.js-Installation ist nicht erforderlich – der Hintergrundprozess nutzt direkt die in Antigravity eingebettete Electron-Node-Laufzeit (`ELECTRON_RUN_AS_NODE=1`).
- Die offizielle `Antigravity.app`, `app.asar`, Codesignatur und Gesprächsdatenbanken bleiben durchgehend schreibgeschützt.

## Installation

```bash
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
chmod +x macos/install.sh macos/disable.sh macos/start.sh macos/build-app.sh
./macos/install.sh --launch
```

Häufige Optionen:

- `--app-path "/path/to/Antigravity.app"`: Gibt einen abweichenden Pfad zum offiziellen Client an.
- `--source-sync`: Bindet `~/Applications/Antigravity (Customized).app` an das aktuelle lokale Repository. Nach einem `git pull` oder lokalen Änderungen genügt ein Neustart der App oder ein Klick auf „Neu laden“ für eine automatische inkrementelle Synchronisierung, ohne `install.sh` erneut auszuführen.
- `--no-app-wrapper` / `--no-launchd`: Überspringt das Erstellen des `.app`-Wrappers bzw. des LaunchAgents im Hintergrund.

### Eigenständige `.app` / `.dmg` selbst paketieren

`Antigravity (Customized).app` enthält die Laufzeitdateien sowie `macos/bootstrap.cjs`. Beim ersten Start oder bei Dateiänderungen synchronisiert der Wrapper automatisch nach `~/Library/Application Support/antigravity-plugin/runtime` – inklusive Downgrade-Schutz, damit neuere in der App installierte Updates nicht überschrieben werden:

```bash
./macos/build-app.sh --output ./dist --dmg
# Mit Apple Developer ID signieren:
./macos/build-app.sh --output ./dist --sign "Developer ID Application: Your Name (TEAMID)" --dmg
```

## Täglicher Start

Nach der Installation lässt sich **Antigravity (Customized)** auf einem der folgenden Wege öffnen:

- Spotlight (`Cmd+Space`) und `Antigravity (Customized)` eingeben
- Im Finder `~/Applications/Antigravity (Customized).app` öffnen
- Im Terminal `./macos/start.sh` ausführen

> Das direkte Starten der originalen `/Applications/Antigravity.app` übergibt keinen lokalen Debugging-Parameter (`--remote-debugging-port=0`), sodass das Plugin nicht eingebunden wird. Läuft die Original-App bereits, beende sie vollständig per `Cmd+Q` und starte anschließend `Antigravity (Customized)`.

## macOS-spezifische Hinweise

- **8 Oberflächensprachen und Denk-Übersetzung**: Unterstützt die Systemsprache sowie 8 feste Sprachen, ergänzt um die Synchronisierung der Agent-Planungssprache und eine Rate-Limit-geschützte absatzweise Google-Translate-Übersetzung beim Aufklappen von Denkschritten.
- **Natives 3D/2D-Desktop-Haustier**: Eigenständige Universal-Binärdatei (`arm64` & `x64`) auf Basis von Swift + Metal 4×MSAA, mit Apple Developer ID signiert und notarisiert. Unterstützt die vier Formen Prisma, Gemini Spark, Ferro und Möbius, vierspitzige Subagent-Satelliten, automatischen Wechsel auf 8fps-2D-Pixelgrafik im Akkubetrieb sowie direkten Fensterfokus per Klick auf Hinweisblasen. Standardmäßig aktiviert; fehlt die Datei, erscheint nach dem Start ein Einrichtungsdialog.
- **Systemweiter Energiesparmodus im Akkubetrieb**: Separater Schalter unter **Einstellungen → Plugin → Energiesparen**. Erkennt über `pmset` den Akkubetrieb, ersetzt Weichzeichner durch deckende Kartenfarben, tauscht 60fps-Glanzläufe gegen ein 2,2-Hz-Schrittraster mit abgestuften Auslassungspunkten und drosselt Schnee-Canvas sowie Hintergrundabfragen.
- **Dynamisches Dock- und Menüleisten-Symbol**: Verbindet sich beim Start kurzzeitig über einen lokalen temporären Inspector (`--inspect=127.0.0.1:0`, unmittelbar danach wieder geschlossen), um das farbige Dock-Symbol und das monochrome Template-Symbol in der Menüleiste zu synchronisieren.
- **Gemini-Integration (experimentell)**: Verwaltung unter **Einstellungen → Plugin → Gemini-Integration**. Die eingebettete Gemini-Seite wird standardmäßig im Hintergrund vorgewärmt; beim Wechsel in die Vollbildansicht wechselt die Schaltfläche oben rechts automatisch zu **Antigravity**.
- **Hintergrunddienst und Autostart**: Verwaltet über reguläre Benutzer-LaunchAgents:
  - `~/Library/LaunchAgents/com.antigravity-plugin.helper.plist`
  - `~/Library/LaunchAgents/com.antigravity-plugin.autostart.plist`
- **Computersteuerung (Computer Use)**: Lädt und prüft automatisch das offizielle macOS-Universal-Archiv `cua-driver-rs-0.77.0-darwin-universal-binary.tar.gz` im Direktmodus. Die Einstellungsseite enthält direkte Sprungtasten für **Bedienungshilfen** und **Bildschirmaufnahme & Systemaudioaufnahme** in den Systemeinstellungen. Details siehe [docs/de/COMPUTER_USE.md](../docs/de/COMPUTER_USE.md).
- **Externer Browser**: Erkennt automatisch Chrome, Brave, Edge, Vivaldi, Opera und Chromium in `/Applications` und `~/Applications` und unterstützt sowohl die Playwright-Erweiterung als auch Remote-Debugging. Details siehe [docs/de/BROWSER_USE.md](../docs/de/BROWSER_USE.md).
- **Plugin-Updates**: Prüft und installiert `darwin-universal`-Pakete aus `L245T/antigravity-plugin` inklusive sicherem Rollback; Details siehe [docs/de/UPDATES.md](../docs/de/UPDATES.md).

## Lokale Datenverzeichnisse

- Plugin-Konfiguration und Status: `~/Library/Application Support/antigravity-plugin/`
- Plugin-Laufzeit: `~/Library/Application Support/antigravity-plugin/runtime/`
- Offizielle Antigravity-Daten (schreibgeschützt): `~/Library/Application Support/Antigravity/`

## Deaktivieren und Wiederherstellen

```bash
./macos/disable.sh
```

Das Skript stoppt den Hintergrunddienst, entfernt die LaunchAgents und stellt die originalen Icons wieder her. Persönliche Einstellungen und die Gemini-Anmeldung bleiben erhalten.
