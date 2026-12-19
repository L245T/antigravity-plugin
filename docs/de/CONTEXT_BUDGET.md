<p align="center">
  <a href="../CONTEXT_BUDGET.md">简体中文</a> · <a href="../en/CONTEXT_BUDGET.md">English</a> · <a href="../zh-TW/CONTEXT_BUDGET.md">繁體中文</a> · <a href="../ja/CONTEXT_BUDGET.md">日本語</a> · <a href="../ko/CONTEXT_BUDGET.md">한국어</a> · <a href="../es/CONTEXT_BUDGET.md">Español</a> · <a href="../fr/CONTEXT_BUDGET.md">Français</a> · <strong>Deutsch</strong>
</p>

# Kontextfenster und Token-Budget

Unten links neben dem Eingabefeld sitzen zwei Echtzeit-Indikatoren: der Kontextauslastungs-Ring (`<70%` grau, `70%–89%` gelb, `≥90%` rot) sowie direkt daneben die `tok/s`-Durchsatzanzeige. Bei einem neuen, leeren Gespräch bleiben beide ausgeblendet und erscheinen, sobald Daten vorliegen.

- **Mauszeiger über dem Ring**: Zeigt kompakt den aktuellen Prozentwert und die verbrauchte Token-Zahl.
- **Klick auf den Ring**: Öffnet die Detailansicht mit Aufschlüsselung nach Systemanweisungen/Werkzeugen, Gesprächsverbrauch, verbleibendem Spielraum, Cache-Trefferquote, Sprungmarken zu komprimierten Runden (`#N`) sowie einer Schaltfläche, die `/compact` direkt in das Eingabefeld einfügt (ohne automatisch abzusenden).
- **Klick auf die Geschwindigkeitsanzeige**: Berechnet alle 3 Sekunden die aktuelle Ausgabegeschwindigkeit der letzten aktiven Runde (filtert Verlaufs-Scrollen und Timer-Schwankungen heraus) und öffnet ein horizontal scrollbares Durchsatzdiagramm über alle Runden der Sitzung inklusive real gerouteter Backend-Modell-ID (z. B. `gemini-4-neon-r`) und Zeitstempeln.
- **Rundennummer pro Antwort**: Neben dem Zeitstempel in der Fußzeile jeder Assistentenantwort erscheint die exakte Rundennummer (z. B. `#75`); funktioniert auch in virtualisierten langen Gesprächen und bleibt unabhängig vom Schalter zur Übernahme des Kontextindikators sichtbar.

<table width="100%">
  <tr>
    <td width="50%" align="center" valign="top"><img src="../images/context-window.png" width="290" alt="Detailansicht des Kontextfensters" /><br /><sub>Kontextfenster-Details</sub></td>
    <td width="50%" align="center" valign="top"><img src="../images/session-stats.png" width="290" alt="Sitzungsstatistik und Echtzeit-Durchsatzdiagramm" /><br /><sub>Sitzungsstatistik und Echtzeit-Rate</sub></td>
  </tr>
</table>

## Übernahme nativer Daten und Obergrenzen-Kalibrierung

Unter **Einstellungen → Darstellung → Erweitert → Gesprächslayout** findet sich direkt unterhalb des nativen „Kontext- und Kontingentindikators“ der Schalter **Nativen Kontextindikator ersetzen** (standardmäßig aktiviert):

- **Aktiviert**: Liest die Echtzeitdaten direkt aus den nativen Quellen `ContextWindowUsage`, `TrajectoriesContextProvider` und Redux `clientModelConfigs` aus, kalibriert Obergrenzen automatisch nach Modell und Denkstufe (kompatibel mit alten und neuen Bezeichnungen wie `Gemini Neon`, `Gemini Helium`, `Carbon`, `Hydrogen`) und blendet das doppelte Originalsymbol aus. Gleichzeitig übernimmt die **Modell-Status-Zeitachse** im 53-Wochen-Nutzungs-Dashboard neu verfügbare Modelle dynamisch.
- **Deaktiviert**: Blendet den Plugin-Ring sofort aus und gibt den Platz an das native Element `context-usage-indicator` zurück (die `#N`-Rundennummern in den Antwort-Fußzeilen bleiben erhalten).
- Offizielle Feature-Flags oder Kontokonfigurationen werden dabei nicht verändert.

Wenn native Echtzeitdaten nicht verfügbar sind, gelten für die Fallback-Schätzung folgende Regeln:

- Aus dem Modellnamen abgeleitete Kapazitäten sowie System-Prompt-/Werkzeug-Overhead sind reine Näherungswerte.
- Gecachte Token werden nicht doppelt gezählt.
- Fehlende Anweisungsstatistiken werden explizit als nicht verfügbar markiert und nicht als 0 ausgegeben.

Bei Modellen mit bekannter Komprimierungsschwelle berechnet der Ring den Fortschritt gegen diese Schwelle, während das Detailfenster sowohl den Abstand bis zur Komprimierung als auch die geschätzte Gesamtkapazität anzeigt; andere Modelle nutzen direkt die Gesamtkapazität:

- **Gemini Argon / Carbon / Hydrogen**: Geschätzte Komprimierungsschwelle **512.000 Token** (vgl. [offizielle Antigravity-Angabe](https://x.com/_mohansolo/status/2122119826575646918)).
- **Gemini 3.8 Flash, Claude Opus / Sonnet 5.5 sowie einzelne Orchestrator-Modelle**: Anhand früherer Katalogbeobachtungen auf **256.000 Token** geschätzt.
- **Gemini Neon**: Offiziell angegebene Kapazität **[1 Million (1M) Token](https://blog.google/innovation-and-ai/models-and-research/gemini-models/introducing-gemini-4-neon/)**; solange keine eigene Komprimierungsschwelle dokumentiert ist, zeigt die Fallback-Ansicht 1M an.

## Technische Umsetzung

- `common/transcript-reader.cjs`: Liest lokale Gesprächstranskripte schreibgeschützt und begrenzt (inklusive automatischem Fallback-Parser für über 32 MB große Gespräche, damit die Ratenanzeige nicht ausfällt) und liest per integriertem `node:sqlite` schreibgeschützt `gen_metadata` (reale geroutete Modell-ID, `time_to_first_token`, `streaming_duration`) aus `~/.gemini/antigravity/conversations/<uuid>.db`. Unveränderte Dateien kommen aus dem Cache; die Oberfläche wird niemals aktiv gescrollt.
- `common/context-budget.cjs`: Führt globale Gesprächsstatistiken sowie eine Zwei-Anker-Kalibrierung und ignoriert ältere Runden-Telemetrie automatisch.
- `common/context-budget.js`: Rendert den Ring und das Detail-Popover mit `Esc`-Unterstützung und automatischer Anpassung an die Viewport-Grenzen.
- Bei deaktiviertem oder ausgelastetem Plugin lehnt der Hintergrunddienst Transkript-Lesevorgänge ab; beim Entladen werden sämtliche DOM-Elemente und Listener vollständig entfernt.

## Testabdeckung

Regressionstests decken den Erhalt globaler Zähler, das Verwerfen alter Telemetrie, das automatische Ausblenden bei leeren Gesprächen, das Zurückweichen an den nativen Indikator, die Platzierung in der Eingabeleiste, die Detaildarstellung, Markierungen komprimierter Runden sowie die Viewport-angepasste Positionierung ab.
