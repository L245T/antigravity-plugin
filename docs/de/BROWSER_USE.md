<p align="center">
  <a href="../BROWSER_USE.md">简体中文</a> · <a href="../en/BROWSER_USE.md">English</a> · <a href="../zh-TW/BROWSER_USE.md">繁體中文</a> · <a href="../ja/BROWSER_USE.md">日本語</a> · <a href="../ko/BROWSER_USE.md">한국어</a> · <a href="../es/BROWSER_USE.md">Español</a> · <a href="../fr/BROWSER_USE.md">Français</a> · <strong>Deutsch</strong>
</p>

# Externer Browser (External Browser)

Verbindet deinen regulären Chromium-Browser inklusive bestehender Anmeldungen direkt über das offizielle Google-Werkzeug Chrome DevTools MCP – ganz ohne Browser-Erweiterung und ohne manuelle Paketinstallation. Für den integrierten Browser oder andere native Backends siehe die offizielle [Antigravity-Browser-Dokumentation](https://antigravity.google/docs/browser).

## Verbindung einrichten

1. Öffne **Einstellungen → Browser → Externer Browser (Settings → Browser → External browser)** und aktiviere den Schalter.
2. Wähle den gewünschten Browser aus:
   - **macOS / Linux**: Klicke auf **Browser verbinden (Connect browser)**; das Plugin öffnet direkt die Remote-Debugging-Einstellungsseite des Browsers.
   - **Windows**: Kopiere die auf der Einstellungsseite angezeigte Adresse, füge sie in die Adresszeile des Browsers ein und öffne die Seite für **Remote-Debugging (Remote debugging)**.
3. Aktiviere im Browser **Remote-Debugging zulassen (Allow remote debugging)**. Kehre unter Windows zu Antigravity zurück und klicke auf **Browser verbinden**. Bestätige anschließend die Freigabeabfrage im Browser. Sind mehrere Profile, Fenster oder PWA-Fenster geöffnet, kann der Freigabedialog in einem anderen Fenster erscheinen – prüfe diese gegebenenfalls nacheinander. Sobald die Verbindung steht, aktualisiert sich der Status auf der Einstellungsseite automatisch.

Anschließend kannst du Antigravity im Gespräch direkt mit dem verbundenen Browser arbeiten lassen: Seiten aufrufen, klicken, Formulare ausfüllen, DOM-Strukturen untersuchen, Screenshots erstellen sowie Konsole und Netzwerkanfragen prüfen. Die Freigabe gilt für die verbundene Browser-Instanz und nicht getrennt für einzelne Tabs.

Die erste Verbindung kann einen Moment dauern, während die offizielle Komponente den aktuellen Tab initialisiert; dabei zeigt die Oberfläche eine Fortschrittsanzeige. Wurde der Freigabedialog versehentlich geschlossen, reicht ein weiterer Klick auf **Browser verbinden**. Fehlt die Option für Remote-Debugging im Browser, aktualisiere zunächst den Browser (Chromium-Derivate unterscheiden sich im Funktionsumfang beim Remote-Debugging). Benutzerdefinierte Profilverzeichnisse werden derzeit nicht automatisch durchsucht. Das Plugin startet deinen Browser niemals neu, ändert keine Browsereinstellungen, kopiert keine Profile und öffnet im Hintergrund nicht eigenmächtig Debugging-Ports.

## Steuerungsoptionen

- **Browser**: Wechselt den Zielbrowser und beendet die vorherige Werkzeugsitzung automatisch.
- **Aktivieren / Deaktivieren**: Beim Deaktivieren werden der Werkzeugprozess beendet und der zugehörige MCP-Eintrag entfernt; die Seite zeigt dann nur noch den Schalter.

Der gewählte Browser wird lokal gemerkt. Sofern der Browser es zulässt, wird eine bestehende Remote-Debugging-Freigabe wiederverwendet; bei Bedarf fragt der Browser erneut nach einer Bestätigung. Die nativen MCP-Genehmigungsregeln von Antigravity gelten unverändert. Werkzeuge des externen Browsers stehen ausschließlich dem nativen Antigravity-Agent zur Verfügung und sind für die eingebettete Gemini-Webseite nicht zugänglich.

### Hinweisbanner zur Browser-Automatisierung

Das Banner „Wird von automatisierter Testsoftware gesteuert“ am oberen Rand des Browsers stammt vom Browser selbst und kann vom Plugin weder verändert noch ausgeblendet werden. Dem Agent steht das Werkzeug **release_browser** zur Verfügung, um die Steuerung nach Abschluss aktiv freizugeben. Als Absicherung trennt das Plugin die Verbindung zusätzlich automatisch **nach 60 Sekunden ohne Browser-Aktivität** (auch nach einem Verbindungstest) und wartet dabei laufende Aktionen ab. Ein Neuladen der Einstellungsseite oder das Abfragen von Werkzeugen hält die Verbindung nicht offen und stellt sie nicht automatisch wieder her; geöffnete Fenster und Tabs bleiben erhalten. Bei einer neuen Browser-Aufgabe wird die Verbindung bei Bedarf automatisch neu aufgebaut. Der Status **Bei Bedarf bereit (Ready when needed)** zeigt an, dass die Konfiguration geprüft und die Steuerung derzeit freigegeben ist. Bleibt das Banner nach dem Trennen sichtbar, lässt es sich zurücksetzen, indem **Remote-Debugging zulassen** auf der Remote-Debugging-Seite kurz aus- und wieder eingeschaltet wird. Verwende keine Startparameter zum Unterdrücken des Hinweisbanners.

## Kompatibilität

Das Plugin nutzt direkt das offizielle, unveränderte `chrome-devtools-mcp` (aktuell fest geprüfte Version **1.12.0**). Ist die in Antigravity enthaltene Version älter, lädt das Plugin beim Verbinden automatisch diese feste Version von npm, verifiziert die SHA-512-Integrität und entpackt sie privat in das Plugin-Konfigurationsverzeichnis – ohne npm-Befehl, Browser-Erweiterung oder Profilkopie. Reicht die integrierte Version aus, wird sie direkt verwendet. Offiziell unterstützt werden Chrome und Chrome for Testing; werden Brave, Edge, Chromium, Vivaldi oder Opera erkannt, erscheinen sie ebenfalls in der Liste und nutzen dasselbe DevTools-Protokoll (die genaue Kompatibilität hängt vom jeweiligen Browser ab). Unter macOS werden `/Applications` und `~/Applications` automatisch nach unterstützten Browsern durchsucht.

Der native Befehl `/browser` verwendet weiterhin die eigene Browser-Konfiguration von Antigravity. Diese Funktion stellt die offiziellen DevTools-Werkzeuge über eine eigene MCP-Registrierung bereit und kapert den nativen Befehl nicht.

## Bereinigung älterer Erweiterungen

Das Plugin installiert oder benötigt die frühere Antigravity-Browser-Erweiterung nicht mehr. Nutzer älterer Versionen können diese Erweiterung direkt über die Erweiterungsverwaltung des Browsers deinstallieren, ohne Profile, Anmeldungen oder Verlauf zu beeinträchtigen.

## Upstream-Dokumentation

- [Chrome DevTools MCP](https://github.com/ChromeDevTools/chrome-devtools-mcp)
- [Konfigurationshinweise zur Browserverbindung](https://github.com/ChromeDevTools/chrome-devtools-mcp/blob/main/docs/configuration.md)
- [Offizielle Dokumentation zum nativen `/browser`-Befehl](https://antigravity.google/docs/commands/browser)
