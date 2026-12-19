<p align="center">
  <a href="../NATIVE_WORKAROUNDS.md">简体中文</a> · <a href="../en/NATIVE_WORKAROUNDS.md">English</a> · <a href="../zh-TW/NATIVE_WORKAROUNDS.md">繁體中文</a> · <a href="../ja/NATIVE_WORKAROUNDS.md">日本語</a> · <a href="../ko/NATIVE_WORKAROUNDS.md">한국어</a> · <a href="../es/NATIVE_WORKAROUNDS.md">Español</a> · <a href="../fr/NATIVE_WORKAROUNDS.md">Français</a> · <strong>Deutsch</strong>
</p>

# Nachverfolgung bekannter nativer UI-/Funktionsfehler und Auslaufregel

Unter **Einstellungen → Plugin → Native Kompatibilität & Korrekturen** stellt das Plugin zwei unabhängige Schalter bereit, um bekannte Fehler des offiziellen Antigravity-Clients vorübergehend zu umgehen, ohne offizielle Binärdateien zu verändern:

- **Bekannte native UI-Fehler beheben** (`nativeWorkarounds`, siehe [common/native-workarounds.js](../../common/native-workarounds.js))
- **Bekannte native Funktionsfehler beheben** (`nativeFunctionalWorkarounds`, siehe [common/native-workarounds.js](../../common/native-workarounds.js))

> Alle Korrekturen sind zur Laufzeit vollständig reversibel. Bei Auffälligkeiten empfiehlt es sich, zuerst auf die neueste Antigravity-Version zu aktualisieren oder den jeweiligen Schalter in den Einstellungen zu deaktivieren.

## Lebenszyklus und 3+1-Auslaufregel

Damit sich im Zuge offizieller Updates keine veralteten Workarounds ansammeln oder neue native Funktionen überdeckt werden, gilt für sämtliche Korrekturen nativer Fehler eine einheitliche Auslaufregel: **3 offizielle Antigravity-Versionen unter bedingter Kompatibilität, direkte Entfernung in der 4. Antigravity-Version** (gezählt werden ausschließlich **offizielle Antigravity-Releases**, nicht eigene Patch-Releases des Plugins):

| Phase | Auslöser | Verhalten des Plugins | Dauer |
| --- | --- | --- | --- |
| **1. Aktiv (Active)** | Der Fehler besteht in der zuletzt geprüften offiziellen Antigravity-Version weiterhin | Korrektur standardmäßig aktiv, per Schalter deaktivierbar | Bis zur bestätigten Korrektur im Original |
| **2. Bedingt kompatibel (Conditional)** | Eine offizielle Antigravity-Version (gezählt als Version 1) behebt den Fehler oder liefert eine gleichwertige native Funktion | Umstellung auf **Laufzeit-Feature-Detection**: Erkennt eine neue Version die native Korrektur/Funktion, weicht das Plugin automatisch zurück (`no-op`); der Fallback greift nur noch bei älteren Clients | **3 aufeinanderfolgende offizielle Antigravity-Versionen** (Version 1, 2 und 3 ab Erstbehebung) |
| **3. Entfernt (Removed)** | 3 offizielle Antigravity-Versionen in Folge ohne Regression | **Bei Anpassung an die 4. offizielle Antigravity-Version werden Logik, Stile und Einstellungsbeschreibungen entfernt**, der Eintrag wird in diesem Dokument archiviert und Nutzer älterer Clients werden auf ein Antigravity-Update hingewiesen | Dauerhaft entfernt |

> **Umgang mit Regressionen**: Tritt ein Fehler innerhalb des 3-Versionen-Fensters in einer neueren offiziellen Antigravity-Version erneut auf (Regression), wird der Auslaufzähler gestoppt und der Eintrag kehrt in **Phase 1 (Aktiv)** zurück.

---

## Versionsmatrix der bekannten Probleme

> Letzte Prüfung gegen das offizielle Desktop-Paket: **Antigravity `2.39.0`** (Prüfdatum: `2026-12-08`).

| ID | Kategorie | Kurzbeschreibung | Schalter | Betroffene Originalversionen | Erste offizielle Version mit Korrektur/Unterstützung | Aktuelle Phase | Auslaufzähler (nach Antigravity-Versionen: 3er-Fenster → Entfernung in v4) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `UI-01` | UI | Obere Schaltflächen der macOS-Bild-/Medienvorschau werden von der Titelleisten-Ziehzone verdeckt und sind nicht anklickbar | Bekannte native UI-Fehler beheben | `≤ 2.39.0` | Noch nicht behoben | Aktiv | Noch kein Countdown |
| `UI-02` | UI | Nach dem Einklappen von Inline-Bestätigungs-/Rückfragekarten bleibt der Gesprächs-Viewport gelegentlich leer oder verrutscht | Bekannte native UI-Fehler beheben | `≤ 2.37.x` (ab `2.38.0+` deutlich gemildert) | `2.38.0` (virtuelle Liste erhielt End-Verankerung, weiter unter Beobachtung) | Bedingt kompatibel (nur bei Symptom aktiv) | `0 / 3` (Countdown startet nach bestätigter Stabilität im Praxisbetrieb) |
| `UI-03` | UI | Rechtsklick auf Seitenleisten-Gesprächszeilen und Projektköpfe öffnet das lokalisierbare DOM-Drei-Punkte-Menü | Bekannte native UI-Fehler beheben | `≤ 2.39.0` (ab 2.38+ wird das nicht lokalisierbare System-NSMenu ohne Projektbearbeitung genutzt) | Noch kein lokalisierbares DOM-Kontextmenü | Aktiv | Noch kein Countdown |
| `UI-04` | UI | Beim Überfahren des oberen Eingabefeld-Rands erscheint die schwebende Schaltfläche „Schnee ausblenden (hide snow)“ | Bekannte native UI-Fehler beheben | `≤ 2.39.0` | Schwebende Schaltfläche noch nicht entfernt (`2.38+` ergänzt Schneekanten-Rechtsklickmenü; `2.39.0` ergänzt Material-`close`-Icon und doppeltes Saison-Canvas) | Aktiv | Noch kein Countdown |
| `UI-05` | UI | Rundenabschluss-Aktionsleiste (Kopieren/Fork/Dauer usw.) erscheint verfrüht, solange Hintergrundaufgaben oder Subagents noch laufen | Bekannte native UI-Fehler beheben | `≤ 2.42.x` | Noch nicht behoben | Aktiv | Noch kein Countdown |
| `UI-06` | UI | Lokale Projekte und Gesprächs-Untertitel in der Seitenleiste wiederholen das redundante Label `This computer` | Bekannte native UI-Fehler beheben | `≤ 2.42.x` | Noch nicht behoben | Aktiv | Noch kein Countdown |
| `FN-01` | Funktion | Im Warteschlangenmodus bricht das Senden einer neuen Nachricht eine aktive Modellrückfrage (`ask_question`) ab und drängelt sich an der Warteschlange vorbei | Bekannte native Funktionsfehler beheben | `≤ 2.39.0` | Noch nicht behoben | Aktiv | Noch kein Countdown |

---

## Technische Einzelprüfungen und Übergangsregeln

### `UI-01`: Obere Schaltflächen der macOS-Medienvorschau durch Titelleisten-Ziehzone verdeckt

- **Fehlerbild**: Beim Öffnen des Bild-/Video-Vorschaumodals (`[data-testid="media-modal"]`) unter macOS liegt der obere Aktionsbereich (Kopieren, Herunterladen, Schließen) in der transparenten Electron-Titelleisten-Ziehzone; Klicks ziehen das Fenster, statt den Button auszulösen.
- **Versionsprüfung (`2.38.0`)**: **Besteht weiterhin**. `desktopWindow.enableDrag` ist unter macOS-Electron standardmäßig `true`; Einstellungsdialoge setzen zwar `WebkitAppRegion: "no-drag"`, nicht jedoch `media-modal`, `media-modal-header` und deren äußere Hülle.
- **Workaround des Plugins**: Setzt `-webkit-app-region: no-drag !important` für `[data-testid="media-modal"]` sowie die enthaltenen Schaltflächen.
- **Übergang zu bedingter Kompatibilität**: Sobald das offizielle `media-modal` oder sein äußerer Container explizit `-webkit-app-region: no-drag` deklariert, weicht das Plugin per Computed-Style-Prüfung automatisch zurück und startet den 3+1-Countdown.

### `UI-02`: Leerer oder verrutschter Viewport nach Einklappen von Inline-Bestätigungs-/Rückfragekarten

- **Fehlerbild**: Wenn eine Inline-Freigabe- oder Rückfragekarte am Gesprächsende bestätigt oder eingeklappt wird, schrumpft die Scroll-Höhe der virtuellen Liste abrupt; gelegentlich verbleibt der Viewport im leeren Bereich oder klebt nicht sauber am unteren Rand.
- **Versionsprüfung (`2.38.0`)**: **Deutlich entschärft, bleibt als ressourcenarmer Fallback unter Beobachtung**. Ab `2.38.0` bringt die virtuelle Liste `anchorTo === "end"` sowie `pendingScrollAnchor`-Ausgleich mit; `recoverScroll` des Plugins greift ausschließlich nach einem Klick auf Bestätigen und nur dann ein, wenn tatsächlich „keine sichtbaren Nachrichten im Viewport“ oder ein abrupter Höhenverlust am Ende gemessen werden – im Normalbetrieb wird nicht eingegriffen.
- **Auslaufbedingung**: Sobald bestätigt ist, dass leere Viewports ab `2.38.0` vollständig verschwunden sind, startet der 3-Versionen-Countdown mit Entfernung in Version 4.

### `UI-03`: Rechtsklick auf Seitenleisten-Gesprächszeilen und Projektköpfe auf lokalisierbares DOM-Drei-Punkte-Menü umleiten

- **Fehlerbild**: Ältere Versionen boten kein Rechtsklickmenü für Gesprächszeilen (`[data-testid="conversation-row-sidebar"]`) und Projektköpfe (`[data-testid="project-header"]`). Ab `2.38.0` ruft `window.electronNative.showContextMenu` zwar ein Kontextmenü auf, jedoch ein vom Electron-Hauptprozess gerendertes **natives englischsprachiges Systemmenü (AppKit NSMenu)** außerhalb des DOM; `window.electronNative` ist über `contextBridge` eingefroren, sodass weder eine Lokalisierung noch der vom Plugin im DOM-Menü ergänzte Eintrag „Projektsymbol/-farbe bearbeiten“ verfügbar ist.
- **Versionsprüfung (`2.38.0`)**: **Bleibt aktiv**. Ist „Bekannte native UI-Fehler beheben“ eingeschaltet, fängt das Plugin Rechtsklicks auf Gesprächszeilen, Projektköpfe und die obere Schneekante (`[data-testid="holiday-snow-ridge-hit"]`) ab und öffnet das vollständig lokalisierbare DOM-Drei-Punkte-Menü samt Projekt-Bearbeitung (bzw. das lokalisierte „Schnee ausblenden“). Beim Ausschalten kehrt sofort das native Systemmenü aus 2.38.0 zurück.
- **Auslaufbedingung**: Sobald der Client offiziell lokalisierte Rechtsklickmenüs oder ein erweiterbares DOM-Kontextmenü bietet, startet die 3+1-Auslaufphase.

### `UI-04`: Beim Überfahren erscheinende Schaltfläche „Schnee ausblenden (Hide snow)“ unterdrücken

- **Fehlerbild**: Bei aktiven saisonalen Effekten erscheint beim Überfahren des oberen Eingabefeld-Rands automatisch die schwebende Schaltfläche „Hide snow“, die leicht versehentlich ausgelöst wird oder Inhalte verdeckt.
- **Versionsprüfung (`2.39.0`)**: **Besteht weiterhin**. In `2.39.0` enthält der schwebende Button (`[data-testid="holiday-frost-dismiss-button"]`) ein Material-Icon (`textContent` zusammengesetzt `"hide snowclose"`, `aria-label="Hide Seasonal Touches"`), ergänzt um das Frost-Canvas `[data-testid="holiday-frost-overlay"]`. Das Plugin erkennt die Schaltfläche direkt über `data-testid` mit gefiltertem Icon-Text und drosselt beide Canvas-Ebenen (Schnee und Frost) im Akku-/Hintergrundbetrieb.
- **Workaround des Plugins**: Blendet die schwebende Hover-Schaltfläche standardmäßig aus und zeigt sie erst nach einem Rechtsklick auf die Schneekante über dem Eingabefeld an.
- **Auslaufbedingung**: Entfernt das offizielle Produkt die Hover-Schaltfläche zugunsten von Rechtsklickmenü oder Einstellungsschalter, startet der 3+1-Auslauf.

### `FN-01`: Senden im Warteschlangenmodus bei aktiver Modellrückfrage bricht Rückfrage ab und drängelt vor

- **Fehlerbild**: Steht „Nachrichten in Warteschlange (Queued messages)“ auf **Warteschlange (Queue / `WHEN_IDLE`)**, während das Modell per `ask_question` auf eine Auswahl wartet, bricht das Absenden einer neuen Nachricht im Originalclient die laufende Rückfrage ab und erzwingt das sofortige Senden an bereits wartenden Nachrichten vorbei.
- **Versionsprüfung (`2.38.0`)**: **Besteht weiterhin**. In der Sendefunktion `U6c` von `2.38.0` ist weiterhin fest verdrahtet, dass ein vorhandenes `cancelActiveQuestionBeforeSend` bedingungslos ausgeführt und `deliveryStrategy` auf `NEXT_INVOCATION` überschrieben wird.
- **Workaround des Plugins**: Setzt vor dem Senden einen reversiblen dynamischen Guard auf `cancelActiveQuestionBeforeSend`: Im Warteschlangenmodus ohne `Alt+Enter` und ohne Klick auf „Sofort senden“ in der Warteschlangenkarte wird `undefined` zurückgegeben, sodass die laufende Rückfrage erhalten bleibt und die neue Nachricht regulär eingereiht wird.
- **Übergang zu bedingter Kompatibilität**: Sobald `U6c` offiziell die `WHEN_IDLE`-Warteschlangenstrategie respektiert, schaltet der Patch auf Laufzeit-Verhaltenserkennung um (automatisches Zurückweichen) und startet den 3+1-Countdown.

---

## Checkliste vor jedem Release

Vor jeder Veröffentlichung eines Plugin-Updates für eine neue Antigravity-Version sind Code und Dokument wie folgt abzugleichen:

1. Den Status der obigen Einträge im aktuellen offiziellen Antigravity-Frontend-Bundle prüfen und die neue geprüfte Version samt Datum eintragen.
2. Wurde ein Eintrag im Original behoben:
   - Auf Laufzeit-Feature-Detection umstellen (automatisches Zurückweichen in neuen Versionen, Fallback für ältere), Status auf **Bedingt kompatibel** setzen und das 3-Versionen-Fenster beginnen.
3. Nur wenn **eine neue offizielle Antigravity-Version** erschienen und als regressionsfrei bestätigt ist, wird der Zähler von Einträgen in **Bedingt kompatibel** hochgezählt (`1/3` → `2/3` → `3/3`); eigene Minor-/Hotfix-Releases des Plugins zählen nicht mit.
4. Bleibt ein Eintrag auch in der **4. offiziellen Antigravity-Version** regressionsfrei:
   - Den zugehörigen Workaround aus `common/native-workarounds.js` entfernen;
   - Zugehörige Einträge in `common/app-settings.js` und `common/locales.json` (alle 8 Sprachen) bereinigen;
   - `tests/native-workarounds.test.cjs` aktualisieren und die Entfernung unten im Abschnitt „Archiv entfernter Workarounds“ festhalten.

## Archiv entfernter Workarounds

(Derzeit noch keine dauerhaft entfernten Einträge; `UI-03` war der erste Kandidat, für den der 3+1-Lebenszyklus ausgearbeitet wurde.)
