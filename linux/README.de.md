<p align="center">
  <a href="README.md">简体中文</a> · <a href="README.en.md">English</a> · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a> · <a href="README.es.md">Español</a> · <a href="README.fr.md">Français</a> · <strong>Deutsch</strong>
</p>

# Linux-Installations- und Nutzungsanleitung (x86-64 & ARM64)

Für den schnellen Einstieg siehe die [Haupt-README](../README.de.md), für alle Optionen die [Konfigurationsreferenz](../docs/de/CONFIGURATION.md).

## Getestete Umgebung und Abhängigkeiten

- Offizielles Antigravity-AppImage für Linux (`x86-64` / `ARM64`).
- Getestete Desktop-Referenz: Zorin OS (GNOME Shell 46, Wayland, Zorin Taskbar und AppIndicator).
- Node.js **22+** (benötigt integriertes `fetch` und `WebSocket`).
- Python 3 (mit PyGObject/Gio), benutzerseitige `systemd`-Sitzung, `update-desktop-database`, `gtk-update-icon-cache`; das native Desktop-Haustier nutzt X11 + EGL/GLES3 + Cairo/Pango.

Das Plugin verbindet sich über einen lokalen Loopback-Debugging-Port mit der Render-Schicht und ergänzt die lokalen Debugging-Parameter explizit im erkannten Anwendungsstarter sowie im selbstverwalteten Autostart-Eintrag. Tray-Symbole werden je nach Desktop-Umgebung automatisch erkannt; eine Unterstützung sämtlicher Linux-Tray-Implementierungen wird nicht zugesichert.

## Installation

Installiere zunächst das aktuelle offizielle Antigravity-AppImage. Die automatische Erkennung prüft zuerst `.desktop`-Starter in den XDG-Benutzer- und Systemverzeichnissen (für systemweite Starter wird ausschließlich eine Benutzer-Überschreibung angelegt, ohne Systemverzeichnisse zu verändern). Wird nichts gefunden, durchsucht das Skript `~/.local/opt`, `~/.local/bin`, `~/Applications`, `~/AppImages` sowie das Downloads-Verzeichnis (ein Starter wird nur angelegt, wenn genau ein AppImage gefunden wird; bei mehreren Versionen wird nicht geraten).

Für explizite Pfade `systemctl --user edit antigravity-plugin.service` ausführen und Folgendes eintragen:

```ini
[Service]
Environment="AGPA_APPIMAGE=/absolute/path/Antigravity.AppImage"
Environment="AGPA_DESKTOP_FILE=/absolute/path/antigravity.desktop"
```

Nach dem Speichern mit `systemctl --user restart antigravity-plugin.service` übernehmen. Fehlen die Debugging-Parameter im Starter, ergänzt das Plugin automatisch `--remote-debugging-address=127.0.0.1 --remote-debugging-port=0` und entfernt sie beim Deaktivieren wieder.

> Hinweis: Nach einem automatischen Update des offiziellen AppImage können beim unmittelbaren Neustart die lokalen Debugging-Parameter fehlen. Erscheint die Desktop-Benachrichtigung des Plugins, speichere deine Arbeit, wähle im Menü **Beenden (Quit)** und starte Antigravity erneut über das Anwendungsmenü, um die Verbindung wiederherzustellen.

Repository klonen und installieren:

```bash
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
./linux/install.sh
```

Wenn lokale Änderungen aus dem Repository bei jedem Start automatisch synchronisiert werden sollen:

```bash
./linux/install.sh --source-sync
~/.local/share/antigravity-plugin/linux/start.sh
```

Auch das direkte Ausführen von `./linux/start.sh` aus dem Repository übernimmt beim ersten Mal die Erstinstallation, überspringt unveränderte Dateien und stuft neuere In-App-Updates nicht herab. Die Installation benötigt weder `root`-Rechte noch zusätzliche npm-Abhängigkeiten. Dienststatus prüfen:

```bash
systemctl --user status antigravity-plugin.service
journalctl --user -u antigravity-plugin.service -n 30 --no-pager
```

Starte Antigravity nach der Installation über den Anwendungsstarter (lief die Anwendung zuvor ohne Debugging-Parameter, beende sie einmal vollständig und öffne sie neu).

## Zentrale Einstellungsbereiche

- **Einstellungen → Darstellung**: App- und Tray-Symbol-Modus; 8 Oberflächensprachen (System sowie 8 feste Sprachen), Synchronisierung der Agent-Planungssprache und Rate-Limit-geschützte absatzweise Übersetzung aufgeklappter Denkschritte; lokale Nutzungsübersicht auf der Startseite und Übernahme des nativen Kontextindikators.
- **Einstellungen → Plugin**: Plugin-Updates, Neu laden und Hauptschalter; Gemini-Integration (experimentell) mit Hintergrund-Vorladen; Oberflächenerweiterungen; **Energiesparen** (Weichzeichner-Reduktion im Akkubetrieb, 2,2-Hz-Schrittraster und Auslassungspunkte, reduzierte Abfragefrequenz); Schalter für native Kompatibilität und Korrekturen.
- **Einstellungen → Desktop-Haustier**: Eigenständiges natives Desktop-Haustier auf Basis von C++20 + X11/EGL/GLES3 + Cairo/Pango mit mehrsprachigem Kontextmenü, Vollbild-Ausweichen, Auswahlmenüs für die vier Formen und den Energiemodus sowie 8fps-2D-Pixelmodus im Akkubetrieb.
- **Einstellungen → Computersteuerung**: Lädt bei Bedarf den offiziellen Linux-`x86-64`/`ARM64`-Cua Driver `0.85.0`; Details siehe [docs/de/COMPUTER_USE.md](../docs/de/COMPUTER_USE.md).
- **Einstellungen → Tastenkürzel**: Eigene Tastenkombination für den Ansichtswechsel (Standard `Ctrl+Alt+G`).

## Funktionsweise dynamischer Symbole

Das Plugin behält die ursprüngliche Anwendungsidentität und stabile Symbolpfade bei und sichert die Originalsymbole für eine spätere Wiederherstellung. Um Probleme mit dem GNOME-Icon-Cache zu umgehen, wechselt der Hintergrundhelfer kurzzeitig zu einem leeren temporären Thema, das vom aktuellen Thema erbt, und sofort wieder zurück – so wird der Cache ohne Shell-Neustart aktualisiert. Tray-Symbole nutzen `custom-icons` von Zorin/GNOME AppIndicator gezielt für die Antigravity-Indikator-ID, ohne andere Anwendungsindikatoren zu berühren.

## Lokale Dateipfade

```text
~/.local/share/antigravity-plugin/       Plugin-Laufzeit und Symbolressourcen
~/.config/antigravity-plugin/projects.json
~/.config/antigravity-plugin/app.json
~/.config/antigravity-plugin/session.json  Zuletzt genutzte Ansicht
~/.config/antigravity-plugin/icon-originals/
~/.config/antigravity-plugin/asset-originals/
~/.config/antigravity-plugin/tray-settings-original.json
~/.config/antigravity-plugin/installation.json
~/.config/antigravity-plugin/bootstrap-state.json
~/.config/systemd/user/antigravity-plugin.service
~/.config/autostart/antigravity-plugin.desktop  Nur bei aktiviertem Autostart vorhanden
~/.config/Antigravity/Partitions/agpa-gemini/   Isolierte Gemini-Websitzung
```

Das offizielle AppImage, Projektdateien und Gesprächsdatenbanken werden nicht verändert. Lösche `icon-originals/` nicht manuell, damit die Originalsymbole jederzeit exakt wiederhergestellt werden können.

## Aktualisieren und Deaktivieren

Nach dem Ziehen neuer Änderungen genügt ein erneutes Ausführen von `./linux/install.sh`. Deaktivieren und Originalsymbole wiederherstellen:

```bash
./linux/disable.sh
```

Dabei werden der Hintergrunddienst gestoppt und der Autostart-Eintrag entfernt; Einstellungen, Symbol-Backups und die Gemini-Anmeldung bleiben erhalten. Speichere vor dem Deaktivieren ungesendete Gemini-Entwürfe.
