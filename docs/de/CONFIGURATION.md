<p align="center">
  <a href="../CONFIGURATION.md">简体中文</a> · <a href="../en/CONFIGURATION.md">English</a> · <a href="../zh-TW/CONFIGURATION.md">繁體中文</a> · <a href="../ja/CONFIGURATION.md">日本語</a> · <a href="../ko/CONFIGURATION.md">한국어</a> · <a href="../es/CONFIGURATION.md">Español</a> · <a href="../fr/CONFIGURATION.md">Français</a> · <strong>Deutsch</strong>
</p>

# Konfigurations- und Nutzungsreferenz

Installationsanleitungen finden sich in der [Haupt-README](../../README.de.md), der [macOS-Anleitung](../../macos/README.de.md), der [Windows-Anleitung](../../windows/README.de.md) und der [Linux-Anleitung](../../linux/README.de.md).

## Einstellungen im Überblick

### Darstellung (Settings → Appearance)

- **App-Symbol**: Fest auf Antigravity, fest auf Gemini oder **Dynamisch** – Taskleisten-/Dock- und System-Tray-Symbol wechseln dann automatisch mit der aktiven Ansicht.
- **Sprache**:
  - **Oberflächensprache**: Auswahlmenü für Systemsprache sowie 8 feste Sprachen (`English`, `简体中文`, `繁體中文`, `日本語`, `한국어`, `Español`, `Français`, `Deutsch`). Die Lokalisierung läuft in der Render-Schicht und tritt automatisch zurück, sobald eine offizielle integrierte Lokalisierung erkannt wird; beim Wechsel zurück auf Englisch oder beim Deaktivieren des Plugins wird sofort der Originalzustand wiederhergestellt.
  - **Agent-Planungs- und Statussprache synchronisieren**: Standardmäßig aktiviert. Pflegt in `~/.gemini/GEMINI.md` einen Regelblock mit klaren Start-/Endmarkierungen, sodass Aufgabenpläne, Statuszusammenfassungen und Abschlüsse des Agents derselben Sprache folgen, ohne zusätzliche Werkzeug-Latenz in der ersten Runde. Beim Deaktivieren oder Zurückwechseln auf Englisch wird dieser Block automatisch entfernt, ohne eigene Regeln zu berühren.
  - **Denkschritte beim Aufklappen automatisch übersetzen**: Bei nicht-englischer Oberfläche standardmäßig aktiviert. Beim Aufklappen eines Denkabschnitts übersetzt der Hauptprozess absatzweise über Google Translate – mit zentraler Warteschlange, Parallelitätsbegrenzung, Absatzzusammenführung und 429/403-Abkühlzeit, ohne Gemini-Kontingent zu verbrauchen. Fertige Absätze bleiben in einem eigenen LRU-Cache ohne Flackern; jeder Absatz lässt sich per Klick auf den Übersetzungs-Umschalter im Original anzeigen.
  - **Neue Gesprächstitel automatisch übersetzen**: Standardmäßig deaktiviert, um die erste Runde nicht zu verzögern. Wenn aktiviert, werden englische Standardtitel bei mehrstufigen neuen Gesprächen in die aktuelle Sprache übernommen.
- **Lokale Nutzungsübersicht auf der Startseite**: Standardmäßig aktiviert; zeigt auf der Startseite zentriert 6 lokale Kennzahlen, Aktivitäts-Heatmap und Textlängen-Umrechnung (klappt bei Fensterhöhen unter 550 px automatisch ein, damit das Eingabefeld frei bleibt). Über **Nutzung anzeigen** in der Seitenleiste öffnet sich das 53-Wochen-Dashboard, dessen Modell-Status-Zeitachse neu verfügbare Modelle automatisch übernimmt.
- **Nativen Kontextindikator ersetzen**: Unterhalb der nativen Option **Darstellung → Erweitert → Gesprächslayout** (standardmäßig aktiviert). Liest die nativen Kontextdaten direkt aus und kalibriert Obergrenzen je nach Modell und Denkstufe; nach dem Deaktivieren übernimmt sofort wieder das Original-Element.
- **Seitenleiste**: Erweitert, Kompakt (nur Navigation und Projektsymbole) oder Bei Mauszeiger erweitern.
- **Bibliothek**: Blendet den Eintrag „Bibliothek“ in der Seitenleiste ein oder aus; beim Ausblenden bleiben Favoriten und manuell hinzugefügte Dateipfade erhalten.

### Plugin (Settings → Plugin)

<p align="center">
  <img src="../images/settings-plugin.png" width="760" alt="Übersichtsseite Einstellungen → Plugin" />
</p>

- **Plugin-Updates**: Steuert automatische Prüfung und Installation, manuelle Prüfung, **Ein-Klick-Neuladen** (behält Gemini-Fenster und Status bei) sowie den Hauptschalter **Plugin aktivieren**.
- **Gemini-Integration (experimentell)**: Die Karte weist ausdrücklich auf den experimentellen Status und mögliche Anpassungen bei Änderungen an der Gemini-Website hin:
  - **Gemini-Integration aktivieren**: Bindet **Gemini-Chats** und **Gemini Agent** (je nach Kontofreigabe automatisch erkannt) in der linken Seitenleiste ein.
  - **Gemini beim Start im Hintergrund vorladen**: Standardmäßig aktiviert; wärmt die eingebettete Seite nach dem Start im Hintergrund vor, um die Wartezeit beim ersten Öffnen zu verkürzen.
  - **Gemini-Chats in der Seitenleiste**: Standardmäßig dynamisch ohne feste Obergrenze, alternativ auf die letzten 5/10/20/30 Einträge begrenzbar oder deaktivierbar. Die letzten 50 Titel und Links werden lokal mit `0o600`-Berechtigung zwischengespeichert und sofort angezeigt; unterstützt Höhenanpassung per Ziehen, Nachladen beim Scrollen, manuelle/sichere Hintergrundaktualisierung sowie Anheften, Umbenennen und Löschen per Rechtsklick.
  - **Gemini-Arbeitsbereichsstil anpassen**: Standardmäßig aktiviert; öffnet die integrierte Zwei-Spalten-Ansicht (behält die linke Seitenleiste und die obere Schaltfläche bei, blendet doppelte innere Seitenleiste und Download-Hinweise aus) und synchronisiert helles/dunkles Design in Echtzeit.
  - **Google Flow 2K-Bilderstellung**: Registriert nach Aktivierung automatisch den lokalen MCP-Server `antigravity-plugin-google-flow` samt Skill und nutzt bevorzugt das Web-Kontingent von Google Flow, um 2K-Bilder lokal zu speichern.
- **Oberflächenerweiterungen**: Stilistische Verfeinerung des rechten Erweiterungsbereichs, Anpassung der Akzentfarbe an das native `var(--primary)` im hellen/dunklen Modus sowie leuchtender Rahmen-Effekt.
- **Energiesparen**:
  - **Energiesparmodus im Akkubetrieb**: Standardmäßig aktiviert. Erkennt den Akkubetrieb über native Betriebssystem-Schnittstellen (macOS `pmset` / Linux `power_supply` / Windows `PowerStatus`) und schaltet automatisch um:
    1. Reduziert aufwendige `backdrop-filter`-Weichzeichner auf der gesamten Oberfläche auf native, deckende Kartenfarben.
    2. Stoppt 60fps-Glanzläufe und Pulsanimationen und ersetzt das 2×2-Aktivitätsraster sowie den Statustext „Arbeitet“ in Seitenleiste und Schrittliste durch eine **reine CSS-Schrittanimation mit 2,2 Hz und abgestuften Auslassungspunkten**, um Strom zu sparen, ohne dass die Oberfläche eingefroren wirkt.
    3. Nutzt die Schnee-Drosselung (30fps bzw. Stillstand bei Fokusverlust), blendet leuchtende Rahmen im Akkubetrieb weich aus und verlängert Abfrageintervalle des ruhenden Desktop-Haustiers sowie periodischer Hintergrundprüfungen.
- **Native Kompatibilität & Korrekturen**:
  - **Bekannte native UI-Fehler beheben**: Standardmäßig aktiviert; behebt u. a. die durch die Titelleisten-Ziehzone verdeckte Medienvorschau unter macOS, Darstellungsfehler nach dem Einklappen von Bestätigungskarten, lokalisierbare Seitenleisten-Kontextmenüs, versehentliches Einblenden von „Schnee ausblenden“ beim Überfahren, verfrühte Runden-Aktionsleisten bei laufenden Hintergrundaufgaben sowie redundante `This computer`-Beschriftungen bei lokalen Projekten.
  - **Bekannte native Funktionsfehler beheben**: Standardmäßig aktiviert; verhindert, dass im Warteschlangenmodus eine neue Nachricht eine aktive Modellrückfrage abbricht und sich an der Warteschlange vorbeidrängelt.
  - Die vollständige Versionsmatrix aller Einträge und die 3+1-Auslaufregel finden sich unter [NATIVE_WORKAROUNDS.md](NATIVE_WORKAROUNDS.md).

### Desktop-Haustier (Settings → Desktop Pet)

- **Desktop-Haustier aktivieren**: Standardmäßig aktiviert. Ist das native Programm beim ersten Start noch nicht lokal installiert, erscheint ein Einrichtungsdialog; jederzeit lassen sich auf der Seite auch **Installieren / Reparieren** oder **Streicheln** auslösen.
- **Aussehen & Energie**: Auswahlmenüs mit Symbolen für die vier Formen (**Prisma / Gemini Spark / Ferro / Möbius**) und den Energiemodus (**System folgen / Netzteil 3D / Akku 2D-Pixel**).
- **Interaktion**: Bei dauerhaften Hinweisblasen (Warten auf Bestätigung, Abschluss, Fehler) holt ein **einfacher Klick auf das Haustier** das zugehörige Hauptfenster nach vorn und löscht den Hinweis. Ein **Doppelklick** fokussiert Antigravity und springt zur aktiven Sitzung. Rechtsklick-Ziehen dreht das Modell; das Rechtsklick-Menü wechselt Form, Blickwinkel, Größe und Modus.

### Startverhalten (Settings → Application → Startup)

- **Startansicht**: Antigravity, Gemini oder **Letzte Ansicht merken** (fensterübergreifend geteilt und über Neustarts hinweg gespeichert).
- **Bei Anmeldung starten**: Konfiguriert den automatischen Start bei Desktop-Anmeldung (macOS via LaunchAgent, Linux via `~/.config/autostart/`, Windows via Verknüpfung im Benutzer-Autostartordner).

### Tastenkürzel (Settings → Shortcuts)

Eigene Tastenkombination zum Wechseln zwischen Antigravity und Gemini innerhalb des Fensters (Standard `Ctrl+Alt+G`). Unterstützt `Ctrl+Alt`- oder `Ctrl+Shift`-Kombinationen, Zurücksetzen oder Deaktivieren; wirkt sofort und registriert keine systemweiten globalen Hotkeys.

## Modellmenü, Denkaufwand-Regler und Freigabefarben

- **Modellauswahl**: Behält die originale Sortierung und die Position des Aktualisieren-Buttons bei; ergänzt Hersteller-Icons, Gruppentrennlinien, mehrsprachige Kurzbeschreibungen sowie einen federnden, zweigeteilten **Orchestrator + Executor**-Denkaufwand-Regler (merkt sich die Denkstufe pro Modell in der privaten `models.json`).
- **Layout der unteren Eingabeleiste und kompakte Modellnamen**: Links vom Eingabefeld liegen `+`, Multi-Agent-Schaltfläche, Kontext-Ring und 3-Sekunden-`tok/s`-Anzeige; rechts folgen Modellauswahl, rahmenlose farbcodierte Freigabestufe (Blau = Prüfung anfordern, Grün = Standard, Bernstein = Automatisch, Rot = Turbo), Spracheingabe und Senden. Bei schmalen Fenstern kürzt das Plugin einheitlich zuerst das Herstellerpräfix und behält Modellnamen samt Stufe (z. B. `Gemini Neon High` → `Neon High`).

## Aktivieren, Pausieren und vollständiges Deaktivieren

Wird unter **Einstellungen → Plugin → Plugin-Updates** der Schalter **Plugin aktivieren** ausgeschaltet und bestätigt, trennt das Plugin Computersteuerung und externen Browser, beendet das Desktop-Haustier, entfernt alle eingeblendeten UI-Elemente und stellt die originalen Icons wieder her. Alle Einstellungen, Sitzungen und Entwürfe bleiben erhalten; das Plugin lässt sich an derselben Stelle jederzeit wieder aktivieren (Desktop- und Browser-Berechtigungen werden dabei nicht stillschweigend reaktiviert, sondern müssen erneut manuell freigegeben werden).

Hintergrunddienst vollständig stoppen:

- macOS: `./macos/disable.sh`
- Linux: `./linux/disable.sh`
- Windows: siehe [windows/README.de.md#aktualisieren-und-deaktivieren](../../windows/README.de.md#aktualisieren-und-deaktivieren)

## Gemini-Sitzung und zwei Ansichtsmodi

Gemini läuft in einer isolierten, persistenten WebView-Sitzung: Externe Links öffnen sich im Standardbrowser des Systems, Google-Anmeldeweiterleitungen bleiben innerhalb der eingebetteten Sitzung; Cookies des Systembrowsers oder native Antigravity-Zugangsdaten werden nicht importiert oder wiederverwendet.

- **Zweispaltige Integration**: Ein Klick auf einen Gemini-Chat oder `+` in der linken Seitenleiste behält die Antigravity-Seitenleiste bei und lädt rechts die reguläre Gemini-Seite; die Schaltfläche oben rechts bleibt **Gemini**.
- **Native Vollbild-Gemini-Ansicht**: Ein Klick auf **Gemini** oben rechts wechselt in die Vollbildansicht (mit nativer Gemini-Seitenleiste und synchronisiertem hellem/dunklem Design); die Schaltfläche oben rechts wechselt zu **Antigravity** für die direkte Rückkehr. Beide Ansichten bleiben eingehängt, sodass beim Wechseln keine Entwürfe verloren gehen.

WebView-Sandbox und Kontextisolation bleiben aktiv; die Gemini-Seite hat keinen Zugriff auf Node.js, Antigravity-Preload-Schnittstellen oder die Plugin-Einstellungsbrücke.

## Lokale Datenverzeichnisse und Repository-Struktur

- macOS: `~/Library/Application Support/antigravity-plugin/` (Laufzeit unter `runtime/`)
- Linux: `~/.config/antigravity-plugin/` und `~/.local/share/antigravity-plugin/`
- Windows: `%APPDATA%\antigravity-plugin\` und `%LOCALAPPDATA%\antigravity-plugin\`

Zentrale Verzeichnisse im Repository:

- `common/`: Plattformübergreifende Render-Injektion, Einstellungsseiten, 8-Sprachen-Wörterbuch, Rate-Limit-geschützter Übersetzungsdienst, Einstellungen und Hintergrunddienst.
- `native/pet/`: Quellcode des Desktop-Haustiers für macOS (Swift/Metal), Windows (C++20/D3D11) und Linux (C++20/X11/EGL/GLES3) samt gemeinsamem Statusprotokoll.
- `native/launcher-windows/`: Quellcode des grafischen Windows-Starters (`x64` / `arm64`).
- `macos/`, `linux/`, `windows/`: Plattformspezifische Starter, Symbol-Synchronisierung, Autostart sowie Installations- und Deaktivierungsskripte.
- `tests/`: Node-Unit-Tests und Playwright-Browser-Regressionstests; `common/distribution.json` listet die tatsächlich verteilten Dateien auf.

## Computersteuerung und Hinweise

- Konfiguration und Berechtigungen für die Computersteuerung siehe [COMPUTER_USE.md](COMPUTER_USE.md).
- Marken- und Asset-Hinweise siehe [NOTICE.md](../../NOTICE.md) und [assets/SOURCES.md](../../assets/SOURCES.md).
