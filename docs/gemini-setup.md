# Gemini-Einrichtung (Postfach- und Notiz-Analyse)

Die Analyse einer Mail läuft über **Vertex AI (Gemini), Region `global`** (Modelle sind im Projekt nur dort verfügbar; keine EU-Datenresidenz, AVV ist freigegeben).
Gemini liefert nur einen Auftragsentwurf; Preise berechnet das Backend. Ein ausdrücklich
genanntes Gesamtvolumen des Umzugsguts wird für die menschliche Prüfung direkt in
den Entwurf übernommen, unabhängig von Möbelliste und Kartons. Fehlt es, berechnet
das Backend das Volumen aus Katalog und Kartonvolumina.
Die Funktion ist standardmäßig aus (`GEMINI_ENABLED` nicht gesetzt).
Bildanhänge (JPEG, PNG, GIF, WebP) werden in der Mailvorschau über den
geschützten Anhang-Endpunkt angezeigt; andere Anhänge bleiben als Links verfügbar.
Externe Bilder im Mail-HTML werden weiterhin nicht geladen.

## 1. Google-Cloud-Projekt vorbereiten

1. Projekt wählen oder anlegen (kann das GCS-Projekt sein) und Abrechnung aktivieren.
2. API aktivieren: `gcloud services enable aiplatform.googleapis.com --project <PROJECT>`.
3. Service Account anlegen (oder den bestehenden verwenden) und ihm die Rolle
   **Vertex AI User** (`roles/aiplatform.user`) geben:

   ```sh
   gcloud iam service-accounts create vega-gemini --project <PROJECT>
   gcloud projects add-iam-policy-binding <PROJECT> \
     --member serviceAccount:vega-gemini@<PROJECT>.iam.gserviceaccount.com \
     --role roles/aiplatform.user
   ```

4. Schlüssel nur serverseitig ablegen (wie in `gcs-bucket-setup.md`); niemals ins
   Repository, in Builds oder Logs.

## 2. Runtime-Variablen (serverseitig)

| Variable                         | Wert                                                                 |
| -------------------------------- | -------------------------------------------------------------------- |
| `GEMINI_ENABLED`                 | `true` schaltet die Analyse ein; erfordert `GOOGLE_CLOUD_PROJECT`    |
| `GOOGLE_CLOUD_PROJECT`           | Projekt-ID                                                           |
| `GOOGLE_APPLICATION_CREDENTIALS` | Pfad zur Service-Account-JSON (oder Application Default Credentials) |
| `GEMINI_LOCATION`                | Optional, Standard `global` (keine EU-Datenresidenz) oder Region     |
| `GEMINI_MODEL`                   | Optional, Standard `gemini-3.5-flash-lite`                           |

Zusätzlich nötig: `HOSTINGER_MAIL_API_TOKEN` und `HOSTINGER_MAILBOX_RESOURCE_ID`
(Postfach liest `INBOX` derselben Mailbox, die auch sendet). Nach Änderungen den
Server neu starten.

## 3. Lokal testen

- Ohne Google-Zugang: `GEMINI_ENABLED` weglassen; das Postfach zeigt dann
  „KI-Analyse nicht aktiviert". Die Tests (`npm test`) mocken Gemini und Hostinger.
- Mit Zugang: `gcloud auth application-default login`, dann `GEMINI_ENABLED=true`
  und `GOOGLE_CLOUD_PROJECT` setzen.

### Modelle vergleichen (Benchmark)

`npm run benchmark:gemini` schickt feste, fiktive Testfälle für Postfach-Analyse,
Notiz-Analyse und den Verbindungstest der Wartungsseite an echte Modelle und
bewertet die Ergebnisse nach dem Backend-Mapping. Der Lauf ist kostenpflichtig,
gehört nicht zu `npm test` und bricht bei gesetztem `CI` ab. Er braucht nur den
Google-Zugang und `GOOGLE_CLOUD_PROJECT`, keine Datenbank; `GEMINI_MODEL` und
`GEMINI_ENABLED` werden ignoriert.

```sh
npm run benchmark:gemini                                        # Standardauswahl, 3 Durchläufe
npm run benchmark:gemini -- --models <aktuell>,<neu> --runs 5   # vor einer Migration
npm run benchmark:gemini -- --cases mail-buero,notiz-delta      # einzelne Fälle
npm run benchmark:gemini -- --list                              # Fälle anzeigen
```

Der Bericht (Qualität, kritische Fehler, Abbrüche, Dauer, Kosten, Abweichungen
je Prüfung) liegt danach unversioniert in `benchmark-results/`. Hinter einem
Proxy mit eigenem Zertifikat `NODE_OPTIONS=--use-system-ca` voranstellen.

Vor einem Modellwechsel:

1. Verfügbarkeit, Abschaltdatum und Preis in der
   [Google-Modellübersicht](https://docs.cloud.google.com/gemini/platform/models/model-versions)
   prüfen und den Preis in `PRICES` (`apps/server/test/benchmark/gemini-benchmark.ts`)
   eintragen.
2. Bei „Google Frontier Models“ die abweichende
   [Protokollierung von Prompts und Antworten](https://docs.cloud.google.com/gemini/platform/models/safety/abuse-monitoring)
   datenschutzrechtlich klären.
3. Altes und neues Modell im selben Lauf vergleichen. Neue kritische Fehler oder
   Abbrüche sprechen gegen den Wechsel, auch bei höherer Gesamtqualität.
   Seltene Fehler zeigen sich erst bei vielen Durchläufen: auffällige Fälle mit
   `--cases <id> --runs 40` nachmessen. Dasselbe gilt für Änderungen an den Prompts.
4. `GEMINI_MODEL` setzen, Server neu starten, Verbindungstest auf der
   Wartungsseite ausführen.

Die Fälle stehen in `apps/server/test/benchmark/gemini-cases.ts`. Neue Fälle
enthalten ausschließlich erfundene Daten. Der Möbelkatalog ist eine feste Kopie,
damit Ergebnisse über die Zeit vergleichbar bleiben.

## 4. Datenschutz und Verhalten

- An Gemini gehen: Betreff, Mailtext, lesbare Anhänge, Möbelkatalog (ID + Name).
  **Nicht** gesendet: Absendername/-adresse (Header), E-Mail-Adressen und
  Telefonnummern im Text werden vor dem Versand geschwärzt. Der Name/die Adresse
  des Absenders wird lokal in den Entwurf übernommen.
- **Restrisiko:** Namen im Fließtext und in Signaturen werden nicht erkannt.
  PDF- und Foto-Anhänge gehen unverändert an Gemini; darin enthaltene Namen,
  E-Mail-Adressen und Telefonnummern werden nicht geschwärzt. Geschwärzt werden
  nur Betreff, Mailtext und der aus `.docx`/`.xlsx`/`.csv` extrahierte Text.
  Der AVV mit Google ist vom Betreiber **freigegeben**; Aufbewahrungs-/No-Training-
  Einstellungen des Projekts bleiben im Google-Cloud-Projekt zu prüfen.
- Prompts und Antworten werden nicht geloggt; Mailinhalte werden nicht gespeichert.
- Das Lesen des Mailtexts setzt bei Hostinger `\Seen`; der Reply setzt `\Answered`.
- Gelesen werden PDF, Bilder, `.docx`, `.xlsx`, `.csv`. `.doc`/`.xls` werden
  nicht gelesen (Hinweis im Panel). Limits: 10 Anhänge, 20 MB gesamt,
  10 MB je Datei, Zip-Bomb-Schutz.
- XLSX-Anhänge werden serverseitig mit `read-excel-file` gelesen (kein
  ExcelJS). Die Extraktion übernimmt Blattnamen und tabgetrennte Zellwerte,
  einschließlich gespeicherter Formelergebnisse, ohne Formeln auszuführen.
  Sie begrenzt die Ausgabe auf 5 Blätter, 500 nichtleere Zeilen je Blatt,
  30 Spalten und insgesamt 60.000 Zeichen. Die ZIP-Prüfung läuft vor dem Parser.
- Ein Rate-Limit begrenzt Analysen (10/Stunde und eine gleichzeitig je Nutzer).
- Weitergeleitete Anfragen werden als Datenquelle gelesen; eindeutige spätere
  Korrekturen gehen vor, unauflösbare Widersprüche landen in der Notiz. Kunde
  und Antwortadresse stammen immer vom Absender der empfangenen Mail.
- Alternative Ziel- oder Auszugsorte („zwei separate Angebote“, „entweder … oder“)
  werden nicht als Zusatzstelle übernommen: Die betroffene Adresse bleibt leer,
  alle Varianten stehen in der Notiz. Der Server verwirft zusätzlich Adressen,
  deren Straße oder Ort Varianten mit „oder“/„bzw.“ kombiniert.
- Ungefähre Termine werden als Von/Bis-Zeitraum übernommen („Anfang“ = 1.–10.,
  „Mitte“ = 11.–20., „Ende“ = 21.–Monatsletzter). Ein Zeitraumbeginn vor dem
  heutigen Datum wird serverseitig auf heute gesetzt; vollständig vergangene
  Zeiträume werden verworfen. Ohne zeitlichen Anker bleibt der Termin leer.
  Kalenderwochen („KW 3 2027“) rechnet der Server nach ISO 8601 in Montag bis
  Sonntag um; nennt die Mail genau eine Kalenderwoche und liefert das Modell
  keinen Termin, übernimmt der Server diese Woche.
- Straßenangaben mit eingebetteter PLZ und Ort („Industriestraße 3, 50735 Köln“)
  teilt der Server in Straße, PLZ und Ort auf.
- „n-Zimmer-Wohnung“ ergibt die Zimmerzahl der zugehörigen Adresse.
- Jobcenter, Arbeitsamt, Sozialamt, Krankenkasse oder vergleichbare Kostenträger
  setzen „Kostenübernahme“; private Kostenträger (Arbeitgeber, Versicherung,
  Familie) nicht. Mengenspannen werden mit der Obergrenze übernommen,
  Sammelposten ohne Anzahl nur in der Notiz genannt. Bei Laufmeter-Katalog-
  einträgen ist die Anzahl die Summe der Breiten in Metern.
- Wird Ab- oder Aufbau gewünscht, füllt die Analyse die Ab-/Aufbau-Liste der
  Auszugsadresse: Schränke-Gesamtbreite als Summe der genannten Schrankbreiten
  (erster Maßwert; Regale, Sideboards, Kommoden und Garderoben zählen nicht),
  Anzahl aller Betten einschließlich Pflegebetten und Küchenbreite. Fehlende
  Breiten werden nicht geschätzt.
- Die KI-Notiz enthält keine Namen, Kontaktdaten, Diagnosen, Pflege- oder
  Sozialleistungsangaben; Hilfsmittel erscheinen nur als Gegenstände.
- Nicht im Katalog erkannte Möbel hängt der Server an die Notiz an: eine Zeile
  je Gegenstand mit geschätztem Volumen je Stück, danach „Berechnetes
  Umzugsvolumen“ (Katalogmöbel und Kartons), „Geschätztes Umzugsvolumen (nicht
  erkannte Möbel)“, „Gesamt: ca.“ und gegebenenfalls „Angegebenes
  Gesamtvolumen“. Das Volumenfeld bleibt der berechnete bzw. angegebene Wert.
  Dieser Block wird beim Kürzen der Notiz nie abgeschnitten.
- Mail-HTML wird serverseitig mit einer engen Allowlist bereinigt; Skripte,
  aktive Inhalte und Remote-Bilder werden nicht angezeigt. Anhänge laufen über
  den Backend-Proxy mit Content-Type-Prüfung und `nosniff`.
- Mehrfachverarbeitung derselben Mail wird nicht verhindert.
- Zugriff für alle angemeldeten Mitarbeiter (Admins und Kundenberater, nach
  abgeschlossener Einrichtung/TOTP). Berater dürfen das gesamte Postfach der
  konfigurierten Mailbox sehen. Mails können nur mit aktiven, nicht
  archivierten Aufträgen verknüpft werden.

## 5. Antwort auf die Originalmail

- „Antwort“ im Postfach sendet ein Reply-All: `Reply-To` (sonst `From`) ist
  Empfänger, ursprüngliche `To`/`Cc` werden `Cc`. Details in ADR 0007.
- Ein mit der Mail verknüpfter Auftrag kann als Angebot auf die Originalmail
  geantwortet werden. Die Originalmail wird per Message-ID gesucht; Empfänger
  ist ihr Absender.
- Die Angebotsantwort enthält eine bearbeitbare Liste fehlender Angaben aus dem
  zuletzt gespeicherten Auftrag: Name, Telefonnummer, Adressbestandteile und
  Etagen (auch aktivierte Zusatzadressen), Umzugstermin oder Zeitraum sowie
  vollständiges Umzugsgut oder Gesamtvolumen. Sie entfällt, wenn nichts davon
  fehlt. Einleitung und Liste erscheinen blau und fett direkt nach dem
  Gültigkeitshinweis. Sie gilt auch für manuell verknüpfte Aufträge; Mitarbeitende prüfen die
  Angaben vor dem Versand. Eine Straße ohne Ziffer wird als fehlende Hausnummer
  behandelt; eine Ziffer allein beweist umgekehrt keine vollständige Adresse.
  Ein nicht erkannter Termin wird bei neuen
  KI-Entwürfen nicht durch das heutige Datum oder eine Uhrzeit ersetzt. Bei
  früher gespeicherten Aufträgen lässt sich ein damals vorbelegter Termin nicht
  automatisch als unbekannt erkennen.
- Die Signatur setzt der Server beim Versand zwischen Antworttext und Zitat.
  Das Zitat liegt wie jede Staff-Mail in `EmailOutbox.contentHtml` und wird mit
  dem Auftrag aufbewahrt; „keine Mailinhalte gespeichert“ gilt nur für den
  Postfach-Abruf.

## 6. Notiz-Analyse im Auftragseditor

Der Button **„Analysieren"** neben dem Notizfeld des Auftragseditors nutzt
denselben Vertex-AI-Zugang und dieselben Runtime-Variablen wie die
Postfach-Analyse (`GEMINI_ENABLED`, `GEMINI_LOCATION`, `GEMINI_MODEL`,
`GOOGLE_CLOUD_PROJECT`). Ohne `GEMINI_ENABLED=true` liefert der Endpunkt
`POST /api/admin/note-analysis/analyze` den Fehler `GEMINI_NOT_CONFIGURED`.

- An Gemini gehen: der Notiztext, der bereits erfasste Auftragsstand
  (Adressen, Möbel, Leistungen), der Möbelkatalog (ID + Name) und der
  Leistungs-/Packmaterialkatalog (Art, ID + Name). **Nicht** gesendet:
  Preise, Namen/E-Mail/Telefon aus dem Kundenstamm. Die Notiz selbst kann
  Kontakt-, Gesundheits- oder Sozialdaten enthalten; das Modell wird
  angewiesen, solche Daten nicht zu extrahieren (siehe ADR 0009).
- Gemini liefert nur Deltas (weitere Be-/Entladestellen, Möbel, Leistungen)
  und eine gekürzte Notiz (`shortenedNote`), in der alles Erkannte entfernt
  wurde und der Rest unverändert bleibt. Preise und Volumen rechnet weiterhin
  das Backend.
- Die Vorschläge werden im Auftragseditor zur Prüfung angezeigt und erst nach
  Bestätigung übernommen. Nicht mappbare Möbel bleiben im gekürzten Notiztext
  erhalten; fehlen sie im Vorschlag, hängt das Backend sie mit Anzahl an.
- Die gekürzte Notiz vor dem Bestätigen prüfen: Das Modell lässt Übernommenes
  gelegentlich stehen oder kann Hinweise auslassen.
- Gleiche Limits wie das Postfach: 10 Analysen/Stunde, eine gleichzeitig je
  Mitarbeiter. Prompts und Antworten werden nicht geloggt.
