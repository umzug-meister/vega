# ADR 0009: Notiz-Analyse per Gemini im Auftragseditor

- **Status:** Akzeptiert
- **Datum:** 2026-12-21

## Entscheidung

Die lange, unstrukturierte Kundennotiz eines Auftrags kann im Admin-Auftragseditor
per Gemini (Vertex AI) analysiert werden. Ein Button „Analysieren" neben dem
Notizfeld sendet den Notiztext zusammen mit dem bereits erfassten Auftragsstand,
dem Möbelkatalog und dem Leistungs-/Packmaterialkatalog an Gemini.

Gemini liefert ausschließlich Vorschläge (Deltas), niemals Preise:

1. Weitere Be-/Entladestellen (`secondaryFrom`/`secondaryTo`), die über die
   bereits erfassten Adressen hinausgehen.
2. Möbel, semantisch auf den Möbelkatalog gemappt (Katalog-ID + Menge), damit
   das Volumen berechnet werden kann; nicht mappbare Stücke als `unmatched`
   mit grober Volumenschätzung.
3. Weitere Leistungen: Ab-/Aufbau (`demontage`/`montage`), Einpackservice
   (`packservice`), die Ab-/Aufbau-Liste (Schränke/Betten/Küche) sowie
   Katalog-Leistungen und -Packmaterial.

Die Ergebnisse werden in einer Vorschau angezeigt und erst nach Bestätigung in
den Auftrag übernommen; vorhandene Daten werden nicht automatisch überschrieben.
Zusätzlich schlägt die Analyse eine gekürzte Notiz vor (`shortenedNote`): alles
Erkannte wird entfernt, nicht Erkanntes bleibt unverändert erhalten. Die Kürzung
wird zusammen mit den übrigen Änderungen bestätigt.

## Folgen

- Preise, Validierung und Volumen bleiben autoritativ im Backend; Gemini liefert
  nur Katalog-IDs, Mengen und Schätzungen.
- Gleiche Konfiguration und Limits wie die Postfach-Analyse (`GEMINI_ENABLED`,
  `GEMINI_LOCATION`, `GEMINI_MODEL`, `GOOGLE_CLOUD_PROJECT`); ohne Aktivierung
  liefert der Endpunkt `503 GEMINI_NOT_CONFIGURED`.
- Gleiches Rate-Limit (10 Analysen/Stunde, eine gleichzeitig je Mitarbeiter).
- Der Notiztext und der Auftragsstand werden nur zur Laufzeit an Gemini gesendet;
  Prompts und Antworten werden nicht geloggt. Keine Kontakt-, Gesundheits- oder
  Sozialdaten werden aus der Notiz extrahiert.
- Nicht mappbare Möbel bleiben im gekürzten Notiztext erhalten, damit nichts
  verloren geht. Fehlen sie im Vorschlag von Gemini, hängt das Backend sie mit
  Anzahl an. Ihre Volumenschätzung dient nur der Anzeige.
