<p align="center">
  <a href="../LIBRARY.md">简体中文</a> · <a href="../en/LIBRARY.md">English</a> · <a href="../zh-TW/LIBRARY.md">繁體中文</a> · <a href="../ja/LIBRARY.md">日本語</a> · <a href="../ko/LIBRARY.md">한국어</a> · <a href="../es/LIBRARY.md">Español</a> · <a href="../fr/LIBRARY.md">Français</a> · <strong>Deutsch</strong>
</p>

# Offline-Bibliothek (Library)

Öffne **Bibliothek (Library)** in der Seitenleiste direkt unterhalb von **Automatisierungen (Automations)**. Die Standardansicht ist **Generiert (Generated)**; **Hochgeladen (Uploaded)** zeigt Gesprächsanhänge sowie manuell hinzugefügte Dateien; **Alle (All)** führt beide zusammen. Suche, Dateityp-Filter und **Favoriten (Favorites)** wirken pro Ansicht getrennt; sortiert werden kann nach Datum, Name oder Größe. Jede Karte kennzeichnet die Quelle, doppelte Pfade erscheinen nur einmal. Über **Dateien hinzufügen (Add files)** lassen sich unterstützte lokale Dateien direkt registrieren, ohne sie zu kopieren; **Aus Bibliothek entfernen (Remove from Library)** löscht lediglich den Index-Eintrag und niemals die Originaldatei.

## Indexierungsbereich

Die Bibliothek durchsucht ausschließlich gespeicherte Dateien in den lokalen Gesprächs-Artefaktverzeichnissen von Antigravity sowie unterstützte Ausgabedateien, die in Assistenten-Transkripten durch Schreibwerkzeuge oder Dateilinks referenziert werden. Das Benutzerverzeichnis, Browserprofile oder ganze Projektbäume werden nicht gescannt. Unterstützte lokale Anhänge in den `.user_uploaded`-Ordnern der einzelnen Gespräche erscheinen unter **Hochgeladen**. Versteckte Metadaten, interne Protokolle, temporäre Ordner und Symlinks werden ausgeschlossen. Anhänge, die nur noch remote liegen, lokal verschoben wurden oder außerhalb des offiziellen Upload-Ordners gespeichert sind, lassen sich über **Dateien hinzufügen** manuell ergänzen.

Klicke auf **Bibliothek aktualisieren (Refresh Library)**, um neue oder geänderte Dateien einzulesen. Um den Ressourcenverbrauch zu begrenzen, gelten Obergrenzen für sehr große Transkripte und Verzeichnisscans; bleibt ein Scan unvollständig, weist die Oberfläche darauf hin und bietet das manuelle Hinzufügen an.

Zum Ausblenden der Bibliothek deaktiviere **Einstellungen → Darstellung → Bibliothek → Library aktivieren**. Dadurch werden der Seitenleisten-Eintrag entfernt, offene Vorschauen geschlossen und die Indexierung gestoppt; Favoriten und manuell hinzugefügte Pfade bleiben erhalten, Originaldateien werden nicht gelöscht.

## Lokale Vorschaufunktionen

Dateikarten laden ihre Vorschau erst beim Eintritt in den sichtbaren Bereich: Rasterbilder (auch über 512 KB), die erste Seite von PDF-Dateien sowie in sich geschlossene 3D-Modelle erhalten Vorschaubilder; Dokumente und HTML zeigen Textauszüge. HTML-Karten-Vorschauen führen niemals Skripte aus und laden keine Online-Ressourcen. Nicht unterstützte oder zu große Dateien behalten ihr Dateityp-Symbol. Das System verwendet einen einzigen Sandbox-Renderer mit begrenztem Speicher-Cache für Vorschaubilder; beim Schließen oder Deaktivieren der Bibliothek wird der Renderer sofort freigegeben, Vorschaubilder werden niemals auf die Festplatte geschrieben.

| Format | Integrierte Vorschau |
| --- | --- |
| DOCX | Schreibgeschützte Seitenansicht für reguläres Layout, Bilder und Tabellen (komplexe Word-Funktionen können leicht abweichen) |
| XLSX | Tabellenblatt-Reiter und gespeicherte Zellwerte, bis zu 1.000 Zeilen × 100 Spalten pro Blatt (keine Formel-Neuberechnung oder Diagramme) |
| PPTX | Folientexte und eingebettete Bilder (keine pixelgenaue Darstellung und keine Animationen) |
| Markdown, Klartext, TeX | Formatiertes Markdown oder Quelltextansicht (ohne TeX-Kompilierung) |
| Bilder, Audio und Video | Lokale Ansicht und Wiedergabe über die integrierten Chromium-Codecs |
| PDF | Offline-Rendering mit PDF.js, inklusive Seitennavigation und Textauswahl |
| GLB, eigenständiges glTF, STL, OBJ, PLY | Interaktives 3D-Drehen, Zoomen und Verschieben (keine externen Texturen, externen Puffer oder Kompressions-Decoder-Erweiterungen) |
| HTML | Isolierte interaktive Sandbox-Vorschau; externe Ressourcen sind standardmäßig blockiert, ein Klick auf **Online-Ressourcen zulassen** gibt HTTPS-Ressourcen einmalig für die aktuelle Vorschau frei |
| ODT, ODS, ODP, RTF | Werden in der Liste aufgeführt, lassen sich im Dateimanager anzeigen und in der jeweiligen Standard-Desktop-Anwendung öffnen |

Dateien über 25 MiB werden weiterhin gelistet, jedoch nicht im integrierten Betrachter geladen. Mit **Im Ordner anzeigen (Show in folder)** lässt sich die Originaldatei im Dateimanager öffnen; bei generierten Dateien mit bekannter Herkunft steht zusätzlich **Unterhaltung öffnen (Open conversation)** zur Verfügung.

Bei PDF, Markdown, Audio und Video leitet **In Antigravity öffnen (Open in Antigravity)** die Datei direkt an die native Seitenleiste weiter, sofern im zugehörigen Quellgespräch bereits ein entsprechender Dateilink existiert.

Wird in einer unterstützten Dokumentvorschau Text markiert und **Auswahl besprechen (Discuss selection)** angeklickt, fügt das Plugin Dateipfad und markierten Auszug an den aktuellen Entwurf im nativen Eingabefeld an, ohne bestehenden Text zu überschreiben oder automatisch abzusenden.

## Rein lokale Verarbeitung

Alle Vorschau-Engines sind offline im Plugin gebündelt und werden bei Bedarf lokal geladen; Dokumente werden niemals an Online-Konvertierungsdienste hochgeladen. Der Betrachter läuft in einem Sandbox-iframe mit opakem Ursprung (opaque origin) und hat keinen Zugriff auf Node.js, native Anwendungs-APIs oder Agent-Werkzeuge. Eine HTML-Vorschau lässt HTTPS-Anfragen erst nach einem Klick auf **Online-Ressourcen zulassen** zu; beim Schließen der Vorschau wird diese Freigabe automatisch zurückgesetzt.

Nur Favoriten und manuell hinzugefügte Pfade werden dauerhaft in der privaten Plugin-Datei `library.json` gespeichert; Verzeichnisindizes und Transkript-Referenzen verbleiben ausschließlich im Arbeitsspeicher. Seitenleisten-Modus und Bibliotheks-Schalter liegen in der privaten Datei `workspace.json`. Offizielle Gesprächsdateien und Originaldokumente bleiben durchgehend schreibgeschützt.
