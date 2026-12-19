<p align="center">
  <a href="../UPDATES.md">简体中文</a> · <a href="../en/UPDATES.md">English</a> · <a href="../zh-TW/UPDATES.md">繁體中文</a> · <a href="../ja/UPDATES.md">日本語</a> · <a href="../ko/UPDATES.md">한국어</a> · <a href="../es/UPDATES.md">Español</a> · <a href="../fr/UPDATES.md">Français</a> · <strong>Deutsch</strong>
</p>

# Plugin-Update-Mechanismus

Nach einmaliger Installation über das plattformspezifische Skript (macOS, Linux oder Windows) lässt sich die Plugin-Version direkt unter **Einstellungen → Plugin → Plugin-Updates (Settings → Plugin → Plugin updates)** verwalten.

- **Plugin-Updates automatisch installieren**: Für verwaltete stabile Installationen standardmäßig aktiviert. Der Hintergrundhelfer prüft alle 24 Stunden auf neue Versionen (nach einer Erstinstallation zusätzlich kurz nach dem Start); der Zeitpunkt der letzten Prüfung bleibt über Neustarts erhalten und läuft nur, solange der Hintergrundhelfer aktiv ist.
- **Neu laden (Hot Reload)**: Lädt die aktuellen Render-Module neu, ohne offene Gemini-Sitzungen zu schließen; im Source-Sync-Modus werden zuvor automatisch lokale Repository-Änderungen synchronisiert. Unter Windows sorgen geordnetes Herunterfahren und Named-Pipe-Backoff-Wiederholungen dafür, dass Fenster nicht hängen bleiben.
- **Nach Updates suchen**: Fragt jederzeit sofort die neueste Version über GitHub ab – unabhängig vom 24-Stunden-Intervall und auch bei deaktivierten automatischen Updates. Bei Netzwerkproblemen, fehlenden stabilen Releases oder GitHub-API-Rate-Limits erscheint ein klarer Hinweis.
- **Update installieren (inklusive Hinweisdialog vor Versionssprüngen)**: Zeigt vorab plattformspezifische Hinweise für macOS / Windows / Linux und startet nach Bestätigung direkt die Installation. Zudem fängt das Plugin die native Antigravity-Schaltfläche „Zum Aktualisieren neu starten“ ab und gibt Hinweise zum korrekten Neustart; fehlen nach einem automatischen Update des offiziellen Clients beim Neustart die lokalen Debugging-Parameter, weisen Systembenachrichtigungen auf allen drei Plattformen darauf hin, Antigravity erneut über den angepassten Starter zu öffnen. Automatische Installationen warten, bis Plugin-Einstellungen/Editor geschlossen und die Computersteuerung im Leerlauf sind.
- Die Seite zeigt die aktuell installierte Version, die neueste stabile Version, den letzten Prüfzeitpunkt sowie Fortschritts- oder Fehlerdetails und überspringt automatisch Vorabversionen sowie Downgrades.

## Sicherheitsprüfung und Rollback

Der Updater arbeitet unabhängig vom nativen Antigravity-Update-Mechanismus und lädt Release-Pakete aus den GitHub Releases von **L245T/antigravity-plugin**. Bevor installierte Dateien ersetzt werden, prüft er strikt Archivgröße, SHA-256-Prüfsumme, Einzeldatei-Hashes nach dem Entpacken, Zielplattform, Versionsnummer sowie die Übereinstimmung des Manifests mit `common/distribution.json`; Pfad-Traversal, doppelte Pfade und Symlink-Ziele werden abgelehnt. Die Vertrauensgrenze bilden GitHub-HTTPS und die Repository-Eigentümerschaft (SHA-256 sichert die Integrität, ersetzt jedoch keine unabhängige Herausgeber-Codesignatur).

Ein Update ersetzt ausschließlich Dateien im eigenen Laufzeitverzeichnis des Plugins und lässt die offizielle Antigravity-Anwendung, Gesprächs-/Konfigurationsdateien sowie Plugin-Präferenzen unangetastet. Während des Neustarts des Hintergrundhelfers bleiben die native Ansicht und die eingebettete Gemini-Seite eingehängt. Nach erfolgreichem Abschluss werden temporäre Transaktionsverzeichnisse automatisch bereinigt; schlägt der Start des neuen Hintergrundhelfers fehl, rollt der eigenständige Updater automatisch auf die vorherige Version zurück und startet diese neu (wird selbst der Rollback durch einen Systemfehler unterbrochen, stellt das erneute Ausführen des Plattform-Installationsskripts den Zustand wieder her).

Ein Installationsbeleg erkennt, ob installierte Dateien nachträglich manuell verändert wurden. Lokale Entwicklungs-/angepasste Installationen sowie `-dev`- oder Vorabversionen unterstützen weiterhin **Nach Updates suchen**, pausieren aber das automatische Überschreiben, damit unveröffentlichte lokale Änderungen nicht verloren gehen. Das erneute Ausführen des Installationsskripts aktualisiert den Beleg. Ein Plugin-Update verändert niemals dein lokales Git-Repository.

## Plattform-Umsetzung

- **macOS**: Nutzt einen losgelösten Kindprozess-Updater in Kombination mit `launchctl bootout` / `bootstrap`, um den LaunchAgent `com.antigravity-plugin.helper` ohne Administratorrechte neu zu starten; Release-Pakete werden als Universal-Archiv `darwin-universal` (Apple Silicon `arm64` & Intel `x64`) ausgeliefert.
- **Linux**: Nutzt einen eigenständigen benutzerseitigen `systemd`-Update-Job, damit ein Neustart des Helfers die laufende Installation nicht abbricht.
- **Windows**: Nutzt einen losgelösten Hintergrundprozess und den Benutzer-Starter ohne Administratorrechte oder privilegierte Dienste.

Update-Konfiguration und Status liegen im Unterordner `updates/` des Plugin-Konfigurationsverzeichnisses. Release-Pakete enthalten keinerlei persönliche Konfigurationen, Gespräche, Zugangsdaten oder den Cua Driver. Stabile Versionsnummern steigen streng monoton und werden niemals wiederverwendet.

## Build-Pipeline für Maintainer

`scripts/build-update.cjs` erzeugt auf Basis von `common/distribution.json` die Update-Pakete für `linux-x64`, `win32-x64` und `darwin-universal` samt `plugin-update.json`-Manifest. Das native Desktop-Haustier wird über `scripts/build-pet-all-local.sh` für alle Zielarchitekturen (`darwin-universal`, `win32-x64`, `win32-arm64`, `linux-x64`, `linux-arm64`) zusammen mit `SHA256SUMS.txt` gebaut (macOS mit Apple Developer ID signiert und notarisiert; Windows-Skripte, Starter und Desktop-Haustier-Binärdateien mit Certum-Open-Source-Codesignatur). GitHub Actions (`.github/workflows/checks.yml`) führt bei Pushes und PRs kontinuierlich Konsistenz-, Unit- und Regressionstests aus, während signierte und notarisierte Release-Artefakte lokal paketiert und auf GitHub Releases veröffentlicht werden. Endnutzer benötigen für Updates weder Git noch Build-Werkzeuge.
