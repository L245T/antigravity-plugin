<p align="center">
  <a href="../PRIVACY.md">简体中文</a> · <a href="../en/PRIVACY.md">English</a> · <a href="../zh-TW/PRIVACY.md">繁體中文</a> · <a href="../ja/PRIVACY.md">日本語</a> · <a href="../ko/PRIVACY.md">한국어</a> · <a href="../es/PRIVACY.md">Español</a> · <a href="../fr/PRIVACY.md">Français</a> · <strong>Deutsch</strong>
</p>

# Datenschutz und Datengrenzen

Dieses Repository enthält ausschließlich Integrationscode des Plugins, generische Testbeispiele sowie Dokumentations-Screenshots – keinerlei Google-/Microsoft-Zugangsdaten, Cookies, Gesprächsverläufe, lokale Projektpfade oder private Benutzerkonfigurationen.

Lokale Diagnoseprotokolle, temporäre Build-Artefakte und persönliche Einstellungen sind über `.gitignore` ausgeschlossen. Die Installationsskripte der Plattformen kopieren ausschließlich die in `common/distribution.json` explizit aufgeführten Dateien und niemals das gesamte Repository.

## Optionale Computersteuerung (Computer use)

Die optionale Integration des Cua Drivers speichert ausschließlich lokal den gewählten Zugriffsumfang, ausgewählte ausführbare Pfade, das Capability-Manifest sowie den zugehörigen MCP-Konfigurationseintrag. Beim Deaktivieren wird der MCP-Eintrag entfernt, während die lokalen Optionen erhalten bleiben; diese Dateien werden weder hochgeladen noch veröffentlicht.

- Im Modus **Gesamter Desktop** läuft der Treiber mit regulären `standard`-Berechtigungen. Während einer Aufgabe erfasste Bildschirminhalte, Fensterinformationen und Screenshots werden an das aktive Antigravity-Modell übermittelt – achte daher auf vertrauliche Inhalte auf dem Bildschirm.
- Im Modus **Ausgewählte Apps** läuft der Treiber im `bounded`-Modus mit strikter App-Positivliste.
- Das Plugin deaktiviert für alle gestarteten Treiberprozesse verbindlich die Telemetrie (`CUA_DRIVER_RS_TELEMETRY_ENABLED=0`, `CUA_TELEMETRY_ENABLED=0`), legt keine globalen Freigabe-Ausnahmen an und filtert direkte Shell-/Dateisystem-Werkzeuge sowie das Anhängen an Browserprofile heraus.
- Der **Screenshot-Selbsttest** nimmt lokal im Treiberprozess genau ein Bild auf, verwirft es sofort im Arbeitsspeicher und meldet lediglich „bestanden“ oder „ausstehend“ – das Bild wird niemals an ein Modell gesendet oder auf die Festplatte geschrieben.
- **Nach Cua-Driver-Updates suchen** greift ausschließlich auf die öffentliche GitHub Releases API von `trycua/cua` zu und überträgt keine Zugangsdaten, Screenshots oder lokalen Pfade.

## Externer Browser (External browser)

Der externe Browser verbindet sich über das offizielle `chrome-devtools-mcp` mit dem in den Einstellungen gewählten Browser. Ist die integrierte Version älter, lädt das Plugin die fest geprüfte Version mit SHA-512-Prüfung von npm und entpackt sie privat in das Plugin-Konfigurationsverzeichnis – ohne Browser-Erweiterung. Das Plugin liest lediglich die Datei `DevToolsActivePort` des Zielbrowsers und verbindet sich lokal über Loopback; Cookies, Passwörter, Browserverlauf oder Profile werden niemals kopiert, und Nutzungsstatistiken, Update-Prüfungen sowie CrUX-Anfragen der offiziellen Komponente bleiben standardmäßig deaktiviert. Die Freigabe liegt vollständig beim Remote-Debugging-Schalter des Browsers; beim Deaktivieren oder Browserwechsel wird der vorherige Werkzeugprozess sofort beendet und der eigene MCP-Eintrag entfernt. Die eingebettete Gemini-Webseite hat keinen Zugriff auf diese Werkzeuge.

## Plugin-Update-Prüfung, Oberflächensprache und Denk-Übersetzung

- **Plugin-Updates**: Automatische und manuelle Update-Prüfungen greifen ausschließlich auf die öffentliche GitHub Releases API und das Release-Asset-CDN dieses Repositories (`L245T/antigravity-plugin`) mit einem generischen User-Agent zu; Gesprächs-, Konto-, Projekt- oder Computersteuerungs-Daten werden nicht übertragen.
- **8 Oberflächensprachen und Planungssprachen-Synchronisierung**: Sprachpräferenzen bleiben in der lokalen Konfigurationsdatei. Die Lokalisierung der nativen Oberfläche geschieht vollständig lokal in der Render-Schicht und lässt sich jederzeit mit einem Klick auf Englisch zurücksetzen. Nur wenn **Agent-Planungs- und Statussprache synchronisieren** bei nicht-englischer Sprache aktiviert ist, schreibt das Plugin einen eindeutig abgegrenzten Regelblock in `~/.gemini/GEMINI.md` und entfernt ihn beim Ausschalten oder Zurückwechseln auf Englisch automatisch, ohne andere globale Regeln zu berühren.
- **Absatzweise Übersetzung von Denkschritten (optional)**: Nur bei aktiviertem Schalter und aktivem Aufklappen eines Denkabschnitts übermittelt der Übersetzungsdienst im Hauptprozess die jeweiligen Denkabsätze über eine begrenzte Warteschlange an die öffentliche Google-Translate-Schnittstelle – ohne Zugangsdaten, Cookies, Codekontext oder Sitzungsmetadaten und ohne Verbrauch von Gemini-Modellkontingent. Übersetzungen liegen ausschließlich im prozessinternen LRU-Arbeitsspeicher-Cache.

## Desktop-Haustier, Bibliothek, Modellpräferenzen und Protokolle

- **Natives Desktop-Haustier**: Der eigenständige Prozess empfängt über lokale Standard-Ein-/Ausgabe lediglich kompakte Statuswerte (Leerlauf/Denken/Ausgaberate/Satellitenanzahl/Hinweisblase) und greift weder auf das Netzwerk noch auf Dateisystem-Nutzdaten oder Zugangsdaten zu. Ein Download des SHA-256-geprüften, signierten Release-Archivs aus den GitHub Releases dieses Repositories erfolgt nur nach aktiver Benutzerbestätigung bei der Erstführung oder beim manuellen Installieren.
- **Bibliothek**: Durchsucht schreibgeschützt und bei Bedarf lokale Artefaktverzeichnisse, `.user_uploaded`-Anhänge sowie begrenzte Transkript-Referenzen; Originaldateien werden weder kopiert noch an Online-Dienste übertragen. Dauerhaft in `library.json` gespeichert werden lediglich Favoriten und manuell hinzugefügte Pfade.
- **Modellpräferenzen**: Die pro Modell gespeicherte Denkstufe liegt lokal in `models.json`.
- **Hintergrundprotokolle**: Protokolle des Hintergrunddienstes erfassen ausschließlich definierte Ereignis- und Betriebssystem-Fehlercodes – keine rohen Fehlermeldungen, Stacktraces, lokalen Pfade, URLs oder Dokument-/Anfrageinhalte.
- **Externe Links aus Gemini**: Externe Links werden im Standardbrowser des Systems geöffnet, ohne Cookies oder Anmeldezustände der eingebetteten WebView weiterzugeben und ohne Linkadressen zu protokollieren.
