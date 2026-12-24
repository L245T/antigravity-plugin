<p align="center">
  <img src="assets/logos/antigravity.svg" width="72" alt="Antigravity Plugin" />
</p>

<h1 align="center">Antigravity Plugin</h1>

<p align="center">
  Lokale Erweiterung für den Google-Antigravity-Desktop-Client – ergänzt praktische Alltagsfunktionen, ohne das offizielle Installationspaket, Signaturen oder lokale Datenbanken zu verändern.
</p>

<p align="center">
  <a href="README.md">简体中文</a> · <a href="README.en.md">English</a> · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a> · <a href="README.es.md">Español</a> · <a href="README.fr.md">Français</a> · <strong>Deutsch</strong>
</p>

<p align="center">
  <a href="CHANGELOG.md"><img src="https://img.shields.io/badge/version-2.1.0-2563eb?style=flat-square" alt="Version 2.1.0" /></a>
  <a href="https://github.com/L245T/antigravity-plugin/actions/workflows/checks.yml"><img src="https://github.com/L245T/antigravity-plugin/actions/workflows/checks.yml/badge.svg?branch=main" alt="Checks" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-0BSD-16a34a?style=flat-square" alt="License 0BSD" /></a>
  <a href="NOTICE.md"><img src="https://img.shields.io/badge/unofficial-Google%20Antigravity-64748b?style=flat-square" alt="Unofficial" /></a>
</p>

<p align="center">
  <a href="#installation">Installation</a> ·
  <a href="#funktionen">Funktionen</a> ·
  <a href="#desktop-haustier">Desktop-Haustier</a> ·
  <a href="#funktionsweise-und-grenzen">Funktionsweise</a> ·
  <a href="#dokumentation">Dokumentation</a>
</p>

---

Antigravity funktioniert im Kern bereits gut, bei intensiver täglicher Nutzung fehlen jedoch einige praktische Werkzeuge: eine mehrsprachige Oberfläche, eine Live-Anzeige für Kontextauslastung und Ausgabegeschwindigkeit in langen Sitzungen, eine Akkuschonung gegen stromintensive Weichzeichner- und Animations-Effekte sowie ein schneller Überblick darüber, welches von mehreren offenen Fenstern gerade auf eine Freigabe wartet.

Dieses Projekt bindet diese Erweiterungen zur Laufzeit über den lokalen Loopback-Debugging-Kanal (`127.0.0.1`) ein. Die offizielle `app.asar`, Electron-Sicherheitsschalter und Gesprächsdatenbanken bleiben vollständig unberührt; ein zentraler Schalter in den Einstellungen stellt jederzeit den Originalzustand wieder her.

> Unabhängiges Open-Source-Projekt ohne Zugehörigkeit zu oder Unterstützung durch Google (siehe [NOTICE.md](NOTICE.md)). Voraussetzung ist eine separate Installation des offiziellen [Google-Antigravity-Desktop-Clients](https://antigravity.google/download).

<table width="100%">
  <tr>
    <td width="50%" align="center" valign="middle"><img src="docs/images/home-overview.png" width="460" alt="Lokale Nutzungsübersicht auf der Startseite und Eingabeleiste" /><br /><sub>Lokale Nutzungsübersicht auf der Startseite und Eingabeleiste</sub></td>
    <td width="50%" align="center" valign="middle"><img src="docs/images/settings-plugin.png" width="460" alt="Übersichtsseite Einstellungen → Plugin" /><br /><sub>Eigene Seite „Einstellungen → Plugin“</sub></td>
  </tr>
</table>

## Installation

Unter macOS und Windows nutzt das Plugin direkt die in Antigravity enthaltene Electron-Node-Laufzeit – eine separate Node.js-Installation ist nicht nötig. Unter Linux ist lokal Node.js 22+ erforderlich. Vollständige Anleitungen und Optionen finden sich unter [macOS](macos/README.de.md) · [Windows](windows/README.de.md) · [Linux](linux/README.de.md).

<details>
<summary>Befehle zur Installation und Deaktivierung für macOS / Windows 11 / Linux einblenden</summary>

<br />

### macOS (Apple Silicon & Intel)

```bash
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
chmod +x macos/install.sh macos/disable.sh macos/start.sh
./macos/install.sh --launch
```

Starte Antigravity nach der Installation über `Antigravity (Customized).app` (das direkte Öffnen der originalen `Antigravity.app` aktiviert keinen lokalen Debugging-Port, sodass das Plugin nicht eingebunden wird). Wenn du dem lokalen Quellcode-Repository folgst, übergib bei der Installation `--source-sync`; nach einem `git pull` werden Änderungen beim nächsten Start oder über „Neu laden“ automatisch synchronisiert. Zum Deaktivieren `./macos/disable.sh` ausführen. Details siehe [macos/README.de.md](macos/README.de.md).

### Windows 11 (x64 & ARM64)

```powershell
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\windows\install.ps1 -Launch
```

Nach der Installation über `Antigravity (customized)` im Startmenü oder auf dem Desktop starten; für automatische Synchronisierung mit dem lokalen Repository `-SourceSync` ergänzen. Zum Deaktivieren `%LOCALAPPDATA%\antigravity-plugin\windows\disable.ps1` ausführen. Details siehe [windows/README.de.md](windows/README.de.md).

### Linux (x86-64 & ARM64)

```bash
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
./linux/install.sh
```

Zum Deaktivieren `./linux/disable.sh` ausführen. Details siehe [linux/README.de.md](linux/README.de.md).

</details>

## Desktop-Haustier

Das Desktop-Haustier läuft als vollständig eigenständiger nativer Prozess (macOS: Swift + Metal, Windows: C++20 + D3D11, Linux: C++20 + X11/EGL/GLES3) und belastet den Render-Thread des Hauptfensters nicht. Die vier folgenden Animationen wurden direkt Bild für Bild aus der nativen Metal-Engine aufgezeichnet:

<table width="100%">
  <tr>
    <td width="25%" align="center" valign="top">
      <img src="docs/images/pet-prism-live.png" width="150" alt="Prisma-Rendering auf nativer Metal-Engine" /><br />
      <strong>Prisma (Prism)</strong><br />
      <sub>Denkzustand + vierspitzige Subagent-Satelliten</sub>
    </td>
    <td width="25%" align="center" valign="top">
      <img src="docs/images/pet-gemini-live.png" width="150" alt="Gemini-Spark-Rendering auf nativer Metal-Engine" /><br />
      <strong>Gemini Spark</strong><br />
      <sub>Schnelle Ausgabe (&gt;60 tok/s), Drehung im Uhrzeigersinn</sub>
    </td>
    <td width="25%" align="center" valign="top">
      <img src="docs/images/pet-ferro-live.png" width="150" alt="Ferro-Rendering auf nativer Metal-Engine" /><br />
      <strong>Ferro</strong><br />
      <sub>Ferrofluid-Wellen während der Ausgabe</sub>
    </td>
    <td width="25%" align="center" valign="top">
      <img src="docs/images/pet-mobius-live.png" width="150" alt="Möbius-Rendering auf nativer Metal-Engine" /><br />
      <strong>Möbius (Mobius)</strong><br />
      <sub>Schwebende Rotation mit pulsierendem Kern</sub>
    </td>
  </tr>
</table>

- **Status im Blick, weniger Fensterwechsel**: Im Leerlauf ruht das Haustier am Bildschirmrand im Ruhemodus mit `0 Draw/s`; beim Denken, schnellen Streamen, Warten auf Freigabe, Abschluss oder Fehler wechseln Animation und Hinweisblase automatisch. Bei dauerhaften Hinweisen zu Freigabe, Abschluss oder Fehler genügt ein **einfacher Klick auf das Haustier**, um das zugehörige Fenster in den Vordergrund zu holen und den Hinweis zu schließen; ein **Doppelklick** fokussiert jederzeit die aktive Sitzung.
- **Subagent-Satelliten**: Während Subagents laufen, lösen sich kleine vierspitzige Sterne vom Hauptkörper und umkreisen ihn (bis zu 10 Stück mit individueller Neigung und Geschwindigkeit); nach Abschluss kehren sie mit einer Rückprallbewegung zurück.
- **Automatischer 2D-Wechsel im Akkubetrieb**: Am Netzteil läuft die 3D-Darstellung, im Akkubetrieb wechselt das Haustier automatisch auf 8fps-2D-Pixelgrafik und weicht Vollbild-Videos oder Präsentationen aus. Aussehen und Energiemodus lassen sich unter **Einstellungen → Desktop-Haustier** manuell festlegen.
- **Ersteinrichtung**: Standardmäßig aktiviert. Fehlt die native Programmdatei auf dem System, erscheint nach dem Start einmalig ein Installationsdialog, über den sich die signierte Binärdatei für die jeweilige Architektur mit einem Klick laden lässt.

## Funktionen

### 8 Oberflächensprachen und Übersetzung von Denkschritten

- Unter **Einstellungen → Darstellung → Sprache** stehen die Systemsprache sowie 8 feste Sprachen zur Auswahl: `English`, `简体中文`, `繁體中文`, `日本語`, `한국어`, `Español`, `Français` und `Deutsch`.
- Die Oberflächenübersetzung speichert Originaltexte in der Render-Schicht über `WeakMap` und stellt sie beim Wechsel zurück auf Englisch oder beim Deaktivieren sofort wieder her; erkennt das Plugin eine offizielle integrierte Lokalisierung, tritt es automatisch zurück.
- Optional pflegt das Plugin in `~/.gemini/GEMINI.md` einen klar markierten Regelblock, sodass Pläne und Schrittzusammenfassungen des Agents derselben Sprache folgen (wird beim Deaktivieren sauber entfernt, ohne eigene Regeln anzutasten).
- Aufgeklappte Denkschritte lassen sich absatzweise über Google Translate übersetzen, ohne Gemini-Kontingent zu verbrauchen. Der Hauptprozess verwaltet eine Warteschlange mit Parallelitätsbegrenzung, Absatzzusammenführung und Backoff bei 429/403-Antworten, um Rate-Limits bei langen Denkketten zu vermeiden; jeder Abschnitt lässt sich per Klick zwischen Übersetzung und Original umschalten.

### Kontextfenster, Ausgabegeschwindigkeit und lokale Nutzung

- **Eingabeleisten-HUD**: Links neben dem Eingabefeld sitzen ein Kontextauslastungs-Ring (`70%` gelb, `90%` rot; Klick öffnet die Aufschlüsselung und füllt auf Wunsch `/compact` ein) sowie eine 3-Sekunden-`tok/s`-Anzeige (mit Fallback-Parser für lange Gespräche über 32 MB; Klick zeigt den Durchsatzverlauf pro Runde als Liniendiagramm).
- **Kompakte Modellnamen bei schmalen Fenstern**: Unabhängig von alten oder neuen Namen wie `Gemini Neon` oder `Gemini Helium` kürzt das Plugin bei wenig Platz zuerst das Herstellerpräfix und behält Modellbezeichnung samt Stufe bei – statt zu `Gem... High` abzuschneiden.
- **Modellauswahl und Denkaufwand-Regler**: Die ursprüngliche Modellreihenfolge und die Position des Aktualisieren-Buttons bleiben erhalten; ergänzt werden Hersteller-Icons, Gruppentrennlinien und ein zweigeteilter **Orchestrator + Executor**-Regler für die Denkstufe.
- **Lokales Nutzungs-Dashboard**: Auf der Startseite erscheint eine kompakte Übersichtskarte (klappt bei Fensterhöhen unter 550 px automatisch ein); über **Nutzung anzeigen** in der Seitenleiste öffnet sich das vollständige 53-Wochen-Dashboard, dessen Modell-Status-Zeitachse neu verfügbare Modelle automatisch übernimmt. Details siehe [docs/de/CONTEXT_BUDGET.md](docs/de/CONTEXT_BUDGET.md).

<table width="100%">
  <tr>
    <td width="33.3%" align="center" valign="top"><img src="docs/images/model-picker.png" width="240" alt="Modellauswahl und Denkaufwand-Regler" /><br /><sub>Modellauswahl und Denkaufwand</sub></td>
    <td width="33.3%" align="center" valign="top"><img src="docs/images/context-window.png" width="240" alt="Detailkarte zum Kontextfenster" /><br /><sub>Kontextfenster-Details</sub></td>
    <td width="33.3%" align="center" valign="top"><img src="docs/images/session-stats.png" width="240" alt="Sitzungsstatistik und Echtzeit-Durchsatzdiagramm" /><br /><sub>Sitzungsstatistik und Echtzeit-Rate</sub></td>
  </tr>
</table>

### Energiesparmodus im Akkubetrieb

Sobald ein Notebook vom Netzteil getrennt wird, greifen unter **Einstellungen → Plugin → Energiesparen** (standardmäßig aktiv) automatisch drei Maßnahmen:

1. Aufwendige `backdrop-filter`-Weichzeichner auf der gesamten Oberfläche werden durch native, deckende Kartenfarben ersetzt, um das GPU-Compositing zu entlasten.
2. 60fps-Glanzläufe und endlose Pulsanimationen werden gestoppt; das 2×2-Aktivitätsraster und der Statustext „Arbeitet“ in Seitenleiste und Schrittliste werden auf eine **reine CSS-Schrittanimation mit 2,2 Hz und abgestuften Auslassungspunkten** umgestellt, sodass Energie gespart wird, die Oberfläche aber erkennbar lebendig bleibt.
3. Die Drosselung des Schnee-Canvas (30fps bzw. Pause bei Fokusverlust) wird mitgenutzt, und die Abfrageintervalle für das ruhende Desktop-Haustier sowie Hintergrundprüfungen werden verlängert.

### Gemini-Integration (experimentell)

- Nach der Aktivierung unter **Einstellungen → Plugin → Gemini-Integration** (als experimentell markiert, da Änderungen an der Gemini-Website Anpassungen erfordern können) synchronisiert die linke Seitenleiste den Gemini-Gesprächsverlauf – inklusive lokalem, geschütztem Cache für sofortige Anzeige, verschiebbarer Trennlinie, endlosem Nachladen sowie Rechtsklick-Aktionen zum Anheften, Umbenennen und Löschen. Konten mit entsprechender Freigabe erhalten automatisch den Eintrag **Gemini Agent**.
- Die zweispaltige integrierte Ansicht und die Vollbild-Gemini-Ansicht oben rechts teilen sich dasselbe vorgewärmte Hintergrundfenster und eine isolierte Web-Anmeldung, sodass der Wechsel nahezu verzögerungsfrei erfolgt und helles/dunkles Design automatisch mit Antigravity synchronisiert wird.

### Google Flow 2K-Bilderstellung

- Nach der Aktivierung unter **Einstellungen → Plugin → Erweiterungen** registriert das Plugin automatisch den lokalen MCP-Server `antigravity-plugin-google-flow` samt Skill und nutzt die geteilte Web-Anmeldung, um über Google Flow (Nano Banana) 2K-Originalbilder verlustfrei lokal zu speichern und das native Antigravity-Bildkontingent zu schonen.

### Computersteuerung, Externer Browser, Bibliothek und native Korrekturen

- **Computersteuerung (Computer Use)**: Lädt unter **Einstellungen → Computersteuerung** per Klick den SHA-256-geprüften Cua Driver `0.85.0` herunter, wahlweise für **Gesamter Desktop** oder eine **Ausgewählte Apps**-Positivliste. Details siehe [docs/de/COMPUTER_USE.md](docs/de/COMPUTER_USE.md).
- **Externer Browser**: Unterstützt sowohl die Playwright-Erweiterung (mit farbigen Tab-Gruppen pro Aufgabe) als auch Remote-Debugging (CDP) und greift direkt auf den regulär angemeldeten Browser zu. Details siehe [docs/de/BROWSER_USE.md](docs/de/BROWSER_USE.md).
- **Offline-Bibliothek (Library)**: Bündelt im Gespräch erzeugte und hochgeladene Dateien in der Seitenleiste mit lokaler Offline-Vorschau für Bilder, PDF, Office-Dokumente, Markdown, Audio/Video und gängige 3D-Modelle. Details siehe [docs/de/LIBRARY.md](docs/de/LIBRARY.md).
- **Temporäre Korrekturen bekannter nativer Fehler**: Unter **Einstellungen → Plugin → Native Kompatibilität & Korrekturen** lassen sich reversible Patches einzeln schalten (z. B. für die verdeckte Medienvorschau-Titelleiste unter macOS, nicht lokalisierbare native Kontextmenüs, versehentliches Einblenden von „Schnee ausblenden“ beim Überfahren oder verfrühte Aktionsleisten bei noch laufenden Hintergrundaufgaben). Alle Einträge folgen einer Auslaufregel: 3 offizielle Antigravity-Versionen unter Beobachtung, Entfernung in der 4. Version. Details siehe [docs/de/NATIVE_WORKAROUNDS.md](docs/de/NATIVE_WORKAROUNDS.md).

## Funktionsweise und Grenzen

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/architecture-v2-dark.en.svg" />
    <source media="(prefers-color-scheme: light)" srcset="docs/images/architecture-v2-light.en.svg" />
    <img src="docs/images/architecture-v2-light.en.svg" alt="Zweiprozess-Architektur und Vertrauensgrenzen" width="100%" />
  </picture>
</p>

- **Keine Änderung an offiziellen Paketen**: Offizielle Binärdateien, `app.asar`, Electron Fuses, digitale Signaturen und Gesprächsdatenbanken bleiben schreibgeschützt im Originalzustand.
- **Kein Netzwerk-Proxy**: Anmeldungen, Gespräche und Kontingentabfragen laufen weiterhin direkt zwischen Antigravity und Google; das Plugin schaltet weder Proxy noch Traffic-Relay dazwischen.
- **Nur lokales Loopback**: Der Hintergrunddienst läuft per `ELECTRON_RUN_AS_NODE=1`, verbindet sich ausschließlich mit einem Debugging-Port auf `127.0.0.1` und bindet Schnittstellen nur an das geprüfte Hauptfenster. Die eingebettete Gemini-WebView und Vorschau-iframes bleiben in ihrer Sandbox isoliert.
- **Jederzeit rückbaubar**: Über den Hauptschalter **Plugin aktivieren** in den Einstellungen oder das plattformspezifische `disable`-Skript lassen sich Hintergrunddienst und Oberfläche sauber entfernen und die originalen Icons wiederherstellen. Details zum Datenschutz siehe [docs/de/PRIVACY.md](docs/de/PRIVACY.md).

## Plattformen und Signaturstatus

| Plattform | Anleitung | Status |
| --- | --- | --- |
| macOS (Apple Silicon / Intel) | [macos/README.de.md](macos/README.de.md) | Hauptentwicklungsplattform, vollständig auf echter Hardware verifiziert; Universal-Desktop-Haustier und `.app`-Starter sind mit Apple Developer ID signiert und notarisiert |
| Windows 11 (x64 / ARM64) | [windows/README.de.md](windows/README.de.md) | Alle `.ps1`-Skripte, Dual-Architektur-Starter und das native Desktop-Haustier tragen eine Certum-Open-Source-Codesignatur; zu erweiterten Desktop-Funktionen wird laufend Praxis-Feedback gesammelt |
| Linux (x86-64 / ARM64) | [linux/README.de.md](linux/README.de.md) | Gemeinsame Funktionen und natives Desktop-Haustier für beide Architekturen bereit, durch automatisierte Tests und CI abgedeckt |

> Aktuelle stabile Version: `v2.1.0`. Vollständige lokale Unit-Tests ausführen: `node --test tests/*.test.cjs`.

## Dokumentation

- Plattform-Installation: [macOS](macos/README.de.md) · [Windows](windows/README.de.md) · [Linux](linux/README.de.md)
- Konfiguration und Funktionen: [Konfigurationsreferenz](docs/de/CONFIGURATION.md) · [Kontextfenster & Token-Budget](docs/de/CONTEXT_BUDGET.md) · [Offline-Bibliothek](docs/de/LIBRARY.md)
- Automatisierungs-Erweiterungen: [Computersteuerung (Computer Use)](docs/de/COMPUTER_USE.md) · [Externer Browser](docs/de/BROWSER_USE.md)
- Kompatibilität und Sicherheit: [Native Fehlerkorrekturen & Auslaufregel](docs/de/NATIVE_WORKAROUNDS.md) · [Host-Kompatibilität](docs/HOST_COMPATIBILITY.md) · [Datenschutz & Datengrenzen](docs/de/PRIVACY.md) · [Plugin-Update-Mechanismus](docs/de/UPDATES.md)
- Mitwirken: [Entwicklerdokumentation](docs/DEVELOPMENT.md) · [Beitragsleitfaden](CONTRIBUTING.md)

## Danksagung und Lizenz

- Dank an [Riccardo-Vecchi/antigravity-plugin](https://github.com/Riccardo-Vecchi/antigravity-plugin), aus dessen plattformübergreifendem, nicht-invasivem Ansatz dieses Projekt ursprünglich hervorging, bevor es eigenständig zu Version 2.0 weiterentwickelt und neu strukturiert wurde.
- Dank an [WhiteBr1ck/agy-powertools](https://github.com/WhiteBr1ck/agy-powertools) und [0DNANCY/agy-claude-style](https://github.com/0DNANCY/agy-claude-style) für Impulse beim lokalen Nutzungs-Dashboard, dem Kontext-HUD und der Lokalisierung.
- Dank an die Open-Source-Maintainer von Playwright, Cua Driver sowie den jeweiligen Grafik-Stacks der Plattformen.

Der Code dieses Repositories steht unter der [0BSD](LICENSE)-Lizenz. Marken und offizielle Software von Google, Antigravity und Gemini gehören Google; Einzelheiten siehe [NOTICE.md](NOTICE.md).
