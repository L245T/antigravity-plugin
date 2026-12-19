<p align="center">
  <a href="../COMPUTER_USE.md">简体中文</a> · <a href="../en/COMPUTER_USE.md">English</a> · <a href="../zh-TW/COMPUTER_USE.md">繁體中文</a> · <a href="../ja/COMPUTER_USE.md">日本語</a> · <a href="../ko/COMPUTER_USE.md">한국어</a> · <a href="../es/COMPUTER_USE.md">Español</a> · <a href="../fr/COMPUTER_USE.md">Français</a> · <strong>Deutsch</strong>
</p>

# Computersteuerung (Computer Use)

Stellt dem **nativen Antigravity-Agent** über den aktiv gepflegten [Cua Driver](https://github.com/trycua/cua/tree/main/libs/cua-driver) Werkzeuge zur Desktop-Steuerung bereit. Der Agent nutzt direkt das aktuell ausgewählte Modell; der Treiber selbst benötigt keinen separaten Modell-API-Key. Die eingebettete Gemini-Webseite läuft weiterhin in einer isolierten Websitzung und erhält keinen Zugriff auf diese Desktop-Werkzeuge.

## Schnellstart

1. Öffne **Einstellungen → Computersteuerung (Settings → Computer use)**, eine eigene Seite im Einstellungsmenü. Die Einstellungsnavigation zeigt Symbole; die Gruppe „Projekte“ ist einklappbar und übernimmt die konfigurierten Projektsymbole.
2. Schalte oben **Computersteuerung** ein. Dabei wird ein zuvor gespeicherter Zugriffsumfang wiederverwendet; bei der Ersteinrichtung ist standardmäßig **Gesamter Desktop** vorgewählt. Soll der Zugriff stattdessen auf eine feste App-Positivliste beschränkt werden, wechsle nach dem Aktivieren auf **Ausgewählte Apps** und klicke auf **Zugriffsänderungen anwenden**.
3. Ein zentrierter Fortschrittsdialog zeigt den aktuellen Schritt, Statusindikatoren, einzelne Prüfungen und die tatsächliche Downloadgröße (MB). Mit **Im Hintergrund fortfahren** oder `Esc` lässt sich der Dialog ausblenden, während die Einrichtung im Hintergrund weiterläuft; **Einrichtung abbrechen** stoppt und macht den laufenden Vorgang rückgängig. Der Assistent lädt automatisch den geprüften Treiber herunter, verifiziert die SHA-256-Prüfsumme, installiert bei Bedarf die GNOME-Desktop-Erweiterung, schreibt die plugin-eigene MCP-Konfiguration samt Skill-Dateien, prüft den Protokoll-Handshake und weist Antigravity an, gezielt nur diesen Server zu aktualisieren.
4. Erteile die vom Betriebssystem angeforderten Berechtigungen:
   - **macOS**: Gewähre Antigravity unter **Systemeinstellungen → Datenschutz & Sicherheit** die Berechtigungen **Bedienungshilfen** und **Bildschirmaufnahme & Systemaudioaufnahme**. Der Abschnitt **macOS-Systemberechtigungen** auf der Einstellungsseite bietet dafür direkte Schaltflächen (**Systemeinstellungen öffnen**). Klicke anschließend in den **Verbindungsdetails** auf **Status aktualisieren** oder **Screenshot testen**, um die Freigabe zu prüfen.
   - **Linux (GNOME/Wayland)**: Zum Laden der Desktop-Erweiterung muss die **Linux-Benutzersitzung einmal ab- und wieder angemeldet** werden. Speichere deine Arbeit, melde dich über das Systemmenü ab und wieder an, öffne Antigravity erneut und klicke in den **Verbindungsdetails** auf **Status aktualisieren**. Bloßes Sperren/Entsperren, Schließen der App oder Abmelden vom Google-Konto lädt die Erweiterung nicht. Der Assistent meldet dich niemals automatisch ab und startet deine Apps nicht neu.
5. Starte ein neues **Antigravity-Gespräch** und beschreibe das gewünschte Ergebnis (bestehende Gespräche können noch die vorherige Werkzeugliste verwenden).

Beispiel zum Testen: „Öffne den Taschenrechner, berechne 6 × 7 und bestätige das angezeigte Ergebnis.“ Der Agent sollte in der Anwendung tatsächlich **42 sehen** und nicht nur einen erfolgreichen Werkzeugaufruf melden.

**Verbindungsdetails** sind standardmäßig eingeklappt und zeigen rechts neben der Überschrift den Gesamtstatus. Aufgeklappt stehen Treiber-Update-Prüfung, Einzeldiagnosen und die Schaltfläche zum Entfernen bereit. Die Checkliste zeigt zeilenweise Ergebnisse (grüner Haken = bestanden, orangefarbener Punkt = ausstehend) für Treiberinstallation, MCP-Registrierung, Agent-Skill, MCP-Protokoll-Handshake, Erkennung durch den nativen Antigravity-Server sowie den Status der Desktop-Erweiterung. Im Modus **Gesamter Desktop** läuft die Screenshot-Prüfung automatisch einmalig an, sobald der Systemzugriff bereit ist; schlägt sie fehl, bleibt sie auf „ausstehend“ ohne Hintergrund-Wiederholung und lässt sich jederzeit manuell über **Screenshot testen** wiederholen. Der zurückgegebene Screenshot wird unmittelbar nach der Prüfung im Arbeitsspeicher verworfen; das Plugin meldet nur das Ergebnis und simuliert weder Maus- noch Tastatureingaben. Im Modus **Ausgewählte Apps** wird kein Vollbild-Screenshot getestet, und ein erfolgreicher MCP-Handshake allein markiert die Screenshot-Prüfung nicht als bestanden.

Falls ein Upstream-Update von Antigravity das automatische Aktualisieren des MCP-Status verhindert, lässt sich der Server manuell unter **Anpassen → Installiert → MCP-Server** (bzw. dem entsprechenden Einstellungsbereich) aktualisieren oder bei passender Gelegenheit durch einen Neustart von Antigravity neu einlesen.

Startet der Hintergrunddienst unter Linux vor der grafischen Anmeldung, übernimmt er ausschließlich die notwendigen Display-Variablen aus der Benutzer-`systemd`-Sitzung, damit der Treiber Wayland/X11 zuverlässig erkennt und die GNOME-Erweiterung sauber prüft. Bei unbekannter Sitzung bleibt der Status ausstehend, und der manuelle Screenshot-Test meldet einen Erkennungsfehler, statt stillschweigend nur auf MCP zurückzufallen.

## Nach Cua-Driver-Updates suchen

Ein Klick auf das Aktualisieren-Symbol neben der Treiberversion in den **Verbindungsdetails** fragt die Upstream-Version ab. Während der Abfrage dreht sich das Symbol; anschließend zeigt ein Dialog die aktuell geprüfte Version, die neueste Upstream-Version, Versionshinweise oder einen Netzwerkfehler. Die Prüfung liest die offiziellen GitHub Releases von `trycua/cua` und berücksichtigt ausschließlich reguläre numerische Tags im Format `cua-driver-rs-vX.Y.Z` – andere Komponenten, Entwürfe, Nightly-Builds und Vorabversionen mit Suffix werden ausgeschlossen. Ist ein numerisches Release auf GitHub als Prerelease markiert, weist der Dialog explizit darauf hin. Erfolgreiche Ergebnisse werden 1 Minute zwischengespeichert.

Diese Prüfung installiert oder startet niemals automatisch eine neue Version. Der Einrichtungsprozess verwendet ausschließlich die per SHA-256 fest hinterlegte geprüfte Version; Unterstützung für neuere Treiber erscheint zusammen mit einem Plugin-Update.

## Zugriffsumfang wählen

| Modus | Zugriffsumfang |
| --- | --- |
| **Gesamter Desktop** | Erkennt Anwendungen und Fenster, erfasst den gesamten Desktop sowie einzelne Fenster, führt Mausbewegungen/-klicks/-ziehen sowie Tastatureingaben aus und startet Apps. Der Treiber läuft im regulären `standard`-Berechtigungsmodus mit normalen Schutz- und Freigabeprüfungen. |
| **Ausgewählte Apps** | Beschränkt den Zugriff ausschließlich auf ausführbare Dateien der Positivliste sowie deren Fenster und Startvorgänge. Nutzt den `bounded`-Modus des Treibers mit Capability-Manifest und schließt globale App-Auflistung sowie Vollbild-Screenshots aus. Eine Auswahl erkannter Programme erleichtert das Hinzufügen; absolute Pfade lassen sich ebenfalls manuell eintragen. |

Nach einer Änderung des Zugriffsumfangs muss **Zugriffsänderungen anwenden** angeklickt werden. Zuvor wird die alte Verbindung widerrufen und anschließend mit dem neuen Umfang neu gestartet. **Gesamter Desktop** umgeht keine Freigaberegeln – die nativen Genehmigungsrichtlinien von Antigravity bleiben weiterhin aktiv.

In beiden Modi stellt die Brücke ausschließlich ein geprüftes Set aus GUI-Werkzeugen bereit (bei Treiber `0.77.0`: 17 Werkzeuge für **Gesamter Desktop**, 14 Werkzeuge für **Ausgewählte Apps**) und schließt direkte Shell-Ausführung, beliebige Skripte, Dateisystem-Werkzeuge, das Beenden von Prozessen sowie das Anhängen an Browserprofile ausdrücklich aus. Über die grafische Oberfläche gesteuerte Anwendungen können dennoch Dateien, Konten oder Zustände angemeldeter Programme verändern, und sichtbare Bildschirminhalte können an das aktive Antigravity-Modell übertragen werden. Diese Grenzen gelten ausschließlich für diesen Treiber und schränken weder das eigenständige Terminal von Antigravity noch andere Systemprozesse ein.

## Aktivieren, Deaktivieren und Statuswechsel

Der Schalter oben spiegelt unmittelbar den tatsächlichen Verbindungsstatus wider. Das Ausschalten (**OFF**) widerruft den Desktop-Zugriff und trennt den nativen Agent, behält jedoch den installierten Treiber und den gewählten Zugriffsumfang bei. Das Einschalten (**ON**) verbindet bzw. richtet mit der gespeicherten Konfiguration neu ein (erstmalig standardmäßig **Gesamter Desktop**) und verwendet den bereits installierten geprüften Treiber weiter. Änderungen am Umfang während aktiver Verbindung werden über **Zugriffsänderungen anwenden** übernommen.

Der obere Schalter dient als zentrale Verbindungssteuerung – auch wenn der Fortschrittsdialog in den Hintergrund gelegt wurde, lässt sich die Einrichtung darüber abbrechen. Zusätzlich bietet der Dialog selbst die Schaltfläche **Einrichtung abbrechen**. Die rote Schaltfläche **Computer use entfernen** löscht nach einer Sicherheitsabfrage alle vom Plugin verwalteten Komponenten.

Stimmt die Auswahl aus Umfang und App-Liste mit der gespeicherten Konfiguration überein, ist **Zugriffsänderungen anwenden** ausgegraut und wird erst bei tatsächlichen Änderungen aktiv. Eine bloße Umsortierung oder doppelte Einträge gelten nicht als Änderung.

Im deaktivierten Zustand zeigt die Seite nur den oberen Schalter und eine kurze Erklärung; Zugriffsumfang, Diagnose, Versionsprüfung, Deinstallation und Beispiel bleiben ausgeblendet und kehren beim erneuten Aktivieren mit den gespeicherten Werten zurück. Schlägt das Aktivieren fehl, bleibt die Fehlermeldung sichtbar und verschwindet nicht stillschweigend.

Selbst bei systemweit aktivierter Option „Bewegung reduzieren“ bleibt der Ladeindikator für laufende Aufgaben animiert, um Hintergrundaktivität anzuzeigen; alle übrigen System-Animationspräferenzen werden respektiert.

## Trennen und Einrichtung abbrechen

Das Ausschalten bricht eine laufende Einrichtung ab, widerruft die Sitzungsfreigabe und entfernt ausschließlich den plugin-eigenen MCP-Eintrag, ohne andere MCP-Server zu beeinflussen. Der Brückenprozess prüft alle 300 ms auf Widerruf, beendet sich zunächst regulär und notfalls erzwungen (bereits ausgelöste Einzelaktionen lassen sich nicht rückgängig machen). Treiberdateien, Zugriffsumfang und der mitgelieferte Skill bleiben erhalten, um ein späteres Wiederverbinden zu beschleunigen.

Die Deaktivierungsskripte der jeweiligen Plattformen (z. B. `./macos/disable.sh`, `./linux/disable.sh`) trennen die Computersteuerung ebenfalls. Im Modus **Ausgewählte Apps** gilt eine Capability-Sitzung 8 Stunden und läuft nach 30 Minuten Leerlauf ab – ein erneutes Verbinden erstellt eine neue Sitzung. **Gesamter Desktop** folgt dem regulären Sitzungslebenszyklus des Treibers.

## Entfernen und neu installieren

Öffne **Einstellungen → Computersteuerung → Verbindungsdetails → Computer use entfernen** (rote Schaltfläche) und bestätige den Dialog; Abbrechen oder `Esc` belässt alles unverändert. Beim Entfernen werden die Verbindung widerrufen, ausschließlich der plugin-eigene MCP-Eintrag gelöscht sowie der verwaltete Treiber, der Konfigurationsstatus und der unveränderte generierte Skill bereinigt. Ein erneutes Einschalten oben lädt den Treiber frisch herunter und richtet ihn wieder ein.

Andere MCP-Server, Gesprächsverläufe, Antigravity-/Gemini-Daten, weitere Cua-Installationen auf dem System sowie die geteilte **WinRects-GNOME-Erweiterung** unter Linux bleiben unangetastet. Wurde die Skill-Datei manuell bearbeitet, bleibt sie erhalten und ein Hinweis bittet darum, sie selbst umzubenennen oder zu löschen. Ist das Treiberverzeichnis nicht eindeutig zuzuordnen oder fehlt ein gültiger Installationsbeleg, bricht die Bereinigung ab, um keine fremden Dateien zu löschen.

## macOS

Der Assistent lädt und verifiziert automatisch das offizielle macOS-Universal-Archiv (Apple Silicon `arm64` & Intel `x64`) des Cua Drivers (`cua-driver-rs-0.77.0-darwin-universal-binary.tar.gz`) und startet die MCP-Brücke im Direktmodus (`cua-driver mcp --direct`), ohne dass `CuaDriver.app` oder eine Desktop-Erweiterung nötig sind.

Vor der ersten Nutzung müssen unter **Systemeinstellungen → Datenschutz & Sicherheit** zwei Freigaben für Antigravity erteilt werden:

- **Bedienungshilfen (Accessibility)**: Erlaubt Antigravity Klicks, Eingaben und Interaktionen mit Desktop-Fenstern.
- **Bildschirmaufnahme & Systemaudioaufnahme (Screen Recording)**: Erlaubt Antigravity das Erfassen von Desktop- und Fensterinhalten.

Unter macOS bietet **Einstellungen → Computersteuerung** dafür den Block **macOS-Systemberechtigungen** mit direkter Schaltfläche **Systemeinstellungen öffnen**. Nach der Freigabe lassen sich über **Status aktualisieren** oder **Screenshot testen** in den **Verbindungsdetails** alle 7 Prüfungen verifizieren.

## Linux

Der Assistent installiert das offizielle `x86-64`- oder `ARM64`-Treiberpaket und benötigt eine aktive grafische Sitzung sowie AT-SPI-Unterstützung (je nach Distribution sind `at-spi2-core` und `libxi6` erforderlich). Der Vorgang nutzt kein `sudo`, verändert nicht `PATH` und installiert weder das veraltete `cua-agent`-Paket noch Vision-Modellpakete.

GNOME/Mutter unter Wayland nutzt die integrierte WinRects-Shell-Erweiterung und erfordert ggf. eine System-Portal-Freigabe; der Installer behält neuere Versionen der geteilten Erweiterung sowie andere aktive Erweiterungen bei. Solange GNOME die Erweiterung nicht geladen hat, zeigt die Seite einen kompakten Aktivierungshinweis mit klaren Ab-/Anmeldeschritten. Die Unterstützung von X11, GNOME, KDE und anderen Compositors unterscheidet sich je nach Umgebung; Details siehe [Upstream-Plattformunterstützung](https://cua.ai/docs/cua-driver/concepts/platform-support).

Hinweis: Ein erfolgreicher MCP-Protokoll-Handshake bestätigt lediglich Protokoll und Werkzeugliste – er bedeutet **nicht automatisch**, dass das Betriebssystem Screenshots/Eingaben freigegeben hat oder eine Aufgabe gelingt. Beide Zustände werden auf der Seite getrennt ausgewiesen.

## Windows (experimentell)

Der Assistent nutzt das offizielle Windows-x64-ZIP-Paket zusammen mit der in Antigravity enthaltenen Laufzeit; es werden weder separates Node.js oder Python noch Administratorrechte oder geplante Aufgaben benötigt. Das Archiv enthält Hilfskomponenten für UI Automation. Starte Antigravity über **Antigravity (customized)** in einer interaktiven Desktop-Sitzung und halte Zielanwendungen sichtbar; Programme mit Administratorrechten können Eingaben normaler Benutzerprozesse ablehnen.

Unter Windows sind bislang Adapter, Konfiguration, Archivstruktur und PowerShell-Syntax durch Tests abgedeckt; vollständige GUI-Praxistests warten weiterhin auf Community-Feedback.

## Installation, Datenschutz und Kompatibilität

- **Geprüfte Treiberversion**: **0.77.0**, strikt per SHA-256 gegen das offizielle Release-Archiv verifiziert. Sind sowohl Computersteuerung als auch automatische Plugin-Updates aktiviert und wird ein älterer verwalteter Treiber erkannt, aktualisiert der Hintergrundhelfer beim Start automatisch auf die aktuell geprüfte Version und übernimmt den bestehenden Zugriffsumfang.
- **Keine Ausführung fremder Remote-Installationsskripte**: Der Treiber ist eine eigenständige Upstream-Abhängigkeit unter MIT-Lizenz und wird nicht unter der 0BSD-Lizenz dieses Plugins neu lizenziert. Das Repository verteilt weder Treiber-Binärdateien noch private Konfigurationen. Die SHA-256-Prüfung sichert Dateiintegrität, ersetzt aber keine Sigstore-Signaturprüfung.
- **Telemetrie deaktiviert**: Alle vom Plugin gestarteten Treiberaufrufe setzen zwingend `CUA_DRIVER_RS_TELEMETRY_ENABLED=0` und `CUA_TELEMETRY_ENABLED=0`, ohne unabhängig installierte Cua-Komponenten zu beeinflussen.
- **Lokaler Speicherort**: Die Dateien liegen im Unterordner `computer-use/` des Plugin-Konfigurationsverzeichnisses (unter macOS `~/Library/Application Support/antigravity-plugin/computer-use/`), darunter `state.json`, `capabilities.json` und `driver-0.77.0/`. Sie können lokale Anwendungspfade enthalten und sollten nicht geteilt oder eingecheckt werden.
- **Zusammenführung von MCP und Skill**: Der Assistent führt `~/.gemini/config/mcp_config.json` sicher zusammen und installiert den mitgelieferten Skill unter `~/.gemini/config/skills/antigravity-plugin-computer-use/`. Unabhängige MCP-Einträge und lokal bearbeitete Skills bleiben erhalten; bei ungültigem JSON, Symlinks, Namenskonflikten oder parallelen Änderungen bricht die Einrichtung automatisch ab.
- **Aktualisierung des nativen MCP-Status**: Über eine begrenzte interne Antigravity-Zustandsschnittstelle wird gezielt nur dieser Plugin-Server aktualisiert; ändert sich die native Redux-Struktur, greift eine Kompatibilitätserkennung oder der Hinweis zur manuellen Aktualisierung.

## Verifizierter Umfang

- **macOS**: Auf Apple-Silicon-Macs im Live-Betrieb getestet – eigenständige Einstellungsseite, macOS-Berechtigungs-Direktlinks, Download und Prüfung des Universal-Treibers, `--direct`-MCP-Handshake, native Antigravity-MCP-Server-Erkennung, Screenshot-Selbsttest, Deaktivieren, Entfernen und Neuinstallation haben alle 7 Prüfungen bestanden.
- **Linux**: Im Praxisbetrieb getestet für Einstellungsseite, Gruppen-Einklappen, Gesamter Desktop / Ausgewählte Apps, native Werkzeugerkennung, Protokoll-Handshake, Deaktivieren, Entfernen/Neuinstallation sowie GNOME/Wayland-Desktop-Aufgaben.
- **Windows**: Weiterhin experimentell.

## Weiterführende Links

- [Google Antigravity MCP-Dokumentation](https://antigravity.google/docs/mcp)
- [Cua-Leitfaden für Antigravity / Gemini](https://cua.ai/docs/cua-driver/guides/gemini)
- [Cua-Berechtigungsmodell](https://cua.ai/docs/cua-driver/guides/permissions)
- [Cua Driver 0.77.0 Release-Seite](https://github.com/trycua/cua/releases/tag/cua-driver-rs-v0.77.0)
