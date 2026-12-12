# App-interner Wartungslauf: Archivbereinigung und Mail-Outbox-Retry

**Stand:** 2026-12-03
**Geltung:** Order-/Finanzarchiv-Purges sowie Retry für alle Mails der Outbox
(Anfrage-Benachrichtigungen und In-App-Versand).
**Prinzip:** Öffentliche Anfragen werden sofort beantwortet (`201 { orderNumber }`);
der Versand läuft zweistufig: Sofortversuch nach dem DB-Commit plus dieser
Cron-Lauf als Retry für sicher wiederholbare Versuche. Derselbe Lauf entfernt
abgelaufene archivierte Orders nach 60 Tagen und Finanzdatensätze nach 30 Tagen.
Es gibt keinen öffentlichen Wartungsendpunkt und keinen zweiten Mail-Service.

## Was der Lauf tut

- Der produktive Node-App-Prozess startet den Scheduler nach dem Serverstart.
  Alle 20 Minuten zwischen 05:00 und 23:00 Uhr Europe/Berlin ruft der Wartungslauf
  `deliverDueOutboxMail()` für `PENDING`/`FAILED` mit `nextAttemptAt <= now` auf
  (`MAIL_MAINTENANCE_LIMIT`: Standard 25, maximal 200).
- Derselbe Lauf löscht Orders mit `archivedAt` und fälligem `purgeAt` (60 Tage)
  sowie archivierte Rechnungen, Gutschriften und Mahnungen mit fälligem
  `purgeAt` (je 30 Tage). Wiederhergestellte Datensätze werden nicht gelöscht.
  Abhängige Finanzdatensätze werden vor Rechnungen und Orders bearbeitet;
  Rechnungs-Snapshots bleiben beim Order-Purge erhalten und GCS-Bilder werden
  nicht aktiv gelöscht.
- Ebenfalls entfernt der Lauf terminale Outbox-Zeilen: `SENT` 24 Stunden nach
  `sentAt`, `NOT_QUEUED`/`RESOLVED` 24 Stunden nach der letzten Änderung und
  `REJECTED` 30 Tage nach der letzten Änderung. `PENDING`, `FAILED`, `SENDING`
  und `UNKNOWN` bleiben stehen. Beim Löschen wird `EmailEvent.outboxId` auf
  `NULL` gesetzt; der Verlaufseintrag bleibt erhalten. Verlaufseinträge ohne
  Auftragsbezug werden nach 24 Stunden ebenfalls entfernt, da sie in keiner
  Auftragshistorie erscheinen. Bei `REJECTED` werden
  Mailtext und Anhänge bereits bei der Ablehnung geleert, Betreff, Empfänger
  und Akteur bleiben für die Diagnose bis zur Löschung sichtbar.
- Erfolg (`204`, ohne Body) → `SENT` + genau ein `EmailEvent`, atomar mit
  ggf. Mahnungs-`sentAt` und Optionsangebots-Journal.
- Sicher nicht gesendet und wiederholbar (z. B. fehlgeschlagener
  Absender-Preflight oder explizite `429`-Ablehnung) → `FAILED` mit
  exponentiellem `nextAttemptAt`. Permanente Ablehnung → `REJECTED`,
  kein automatischer Retry.
- Netzwerkfehler/Timeout nach Beginn des Send-POSTs, `5xx`, unerwartete
  Antwort oder unklarer DB-Abschluss nach Versand → `UNKNOWN`.
  Diese Einträge werden **niemals automatisch erneut gesendet**.
  Auch ein eventuell bereits erfolgreicher, aber nicht bestätigter DB-Commit
  darf keinen zweiten Provideraufruf auslösen.
- Verwaiste `SENDING`-Claims werden nach 90 Sekunden (30 Sekunden
  Provider-Timeout plus 60 Sekunden Reserve) atomar auf `UNKNOWN` gesetzt.
  Der Claim bleibt damit auch nach Prozessabbruch sicher gesperrt.
- Geloggt werden nur Zähler (`sent`, `failed`, `unknown`, `purged`, `limit`), niemals Empfänger,
  Inhalte, Token oder Providerantworten.
- `failed` zählt fehlgeschlagene Versuche dieses Laufs, einschließlich
  neuer unklarer Ergebnisse. `unknown` zählt alle aktuell ungeklärten
  Einträge. Beim manuellen CLI-Lauf bedeutet Exit-Code `0` nur: Lauf
  abgeschlossen, **nicht** „alle Mails gesendet“; Exit-Code `1` signalisiert
  einen Fehler. Im App-Prozess wird das Ergebnis über `cron-result` mit
  `ok` protokolliert, ohne den Webserver zu beenden.

Der automatische Providerabgleich ist nicht enthalten; für `UNKNOWN` gibt es
die unten beschriebene manuelle Recovery.

## Versanddialog und Statusprüfung

Der Dialog speichert pro Dokument nur Versandkennung und Zustand in
`sessionStorage`, keine Empfänger, Betreffe oder Mailtexte. Nach Antwortverlust,
Dialog-Neuöffnung oder Reload verwendet „Status prüfen“ dieselbe Kennung und
sendet **keinen** neuen Entwurf an den Mailtransport.

`POST …/emails/status` ist autorisiert wie der jeweilige Dokumentbereich.
Eine noch nicht eingereihte Kennung wird atomar auf `NOT_QUEUED`
stillgelegt (`MAIL_CANCELLED`, ohne Mailinhalt). Das verhindert, dass ein
verspäteter Originalrequest nach dem Statuscheck doch noch versendet wird.
Erst nach `NOT_QUEUED`, sicherer Ablehnung oder abgeschlossenem Versand darf
ausdrücklich ein neuer Entwurf mit neuer Kennung gestartet werden.
`SENDING`, `RETRY_SCHEDULED` und `UNKNOWN` erlauben keinen neuen Versand.

### Versandstatus im Admin-UI

Unter **Verwaltung → Wartung → „Versandstatus“** listet die Admin-App
`UNKNOWN`-, `SENDING`- und `REJECTED`-Einträge mit Metadaten (Art, Versuche,
Fehlercode, Zeitpunkt, Auftragsnummer). Mailinhalte (`contentHtml`) werden
niemals ausgegeben. Bei `REJECTED` werden zusätzlich Betreff, Empfänger
(To/CC) und Akteur angezeigt, damit die abgelehnte Nachricht eindeutig
identifiziert werden kann; `UNKNOWN` und `SENDING` bleiben ohne Empfänger,
Betreff oder Inhalte.

Für `UNKNOWN` gibt es pro Zeile einen **Versendet**-Button. Er sendet nichts,
sondern markiert die E-Mail nach eigener Prüfung durch den Betreiber als
`SENT` und legt den Versand sowie einen atomaren
`MAIL_RECONCILIATION`/`RESOLVED`-Nachweis mit Akteur und Zeitpunkt an. Damit
entfällt der Blocker, ohne einen Doppelversand auszulösen. `SENDING` und
`REJECTED` sind nicht über diesen Button auflösbar; für `REJECTED` ist ein
neuer Entwurf mit neuer Idempotenzkennung nötig.

Löschen ist bewusst nicht manuell möglich. Die automatische Aufbewahrung
entfernt terminale Outbox-Zeilen nach den genannten Fristen; erfolgreiche
Versandnachweise bleiben als `EmailEvent` erhalten. Die API ist Admin-only, Origin-geprüft, rate-limitiert und gibt niemals
Mailinhalte aus. Der strengere, evidenzbasierte Abgleich mit Sent-Ordner-UID
oder Anbieterbestätigung bleibt dem CLI vorbehalten und ist bei rechtlichen
oder abrechnungsrelevanten Fällen zu bevorzugen.

## Ausführung im App-Prozess

Ein eigener Job im hPanel ist nicht anzulegen. Der Scheduler läuft im
Webserver-Prozess alle 20 Minuten (`:00`, `:20`, `:40`) von 05:00 bis
einschließlich 22:40 Uhr Europe/Berlin. Er nutzt
die serverseitige Runtime-Konfiguration der App:
`DATABASE_URL`, `BETTER_AUTH_SECRET` (≥ 32 Zeichen), `APP_BASE_URL`,
`HOSTINGER_MAIL_API_TOKEN` und `HOSTINGER_MAILBOX_RESOURCE_ID`.
Optional: `MAIL_MAINTENANCE_LIMIT` (1–200, Default 25).

Um 23:00 Uhr wird ausschließlich die Auftragsquellen-Statistik aktualisiert.
Ihre Erstbefüllung und verpasste tägliche Läufe erfolgen auch im nächsten
verfügbaren Maintenance-Slot; Mail- und Archivverarbeitung laufen dort
unabhängig weiter, selbst wenn die Statistik fehlschlägt.

Der Prozess muss dauerhaft laufen. Nach Neustarts setzt der Scheduler beim
nächsten Zeitfenster fort; fällige Datensätze werden durch ihre
`purgeAt`- bzw. `nextAttemptAt`-Bedingungen weiterhin erkannt. Hostingers
LiteSpeed-Runner kann mehrere App-Prozesse starten. Jeder Prozess plant
denselben Slot; vor dem Lauf trägt er den Slot in `maintenanceSlot` ein. Nur
der Prozess, dessen Eintrag gelingt, führt den Lauf aus; die anderen
protokollieren `cron-slot-claimed-elsewhere` und überspringen. Slot-Einträge
älter als 7 Tage werden beim nächsten erfolgreichen Claim gelöscht.

`node scripts/cron.js` bleibt für einen manuellen einmaligen Lauf verfügbar,
etwa zur Verifikation. Dieser CLI-Aufruf verwendet dieselbe Runtime-
Konfiguration, beansprucht keinen Slot und ist nicht zusätzlich im Hosting zu planen.

## Verifikation (Release-Nachweis)

1. Im App-Log die JSON-Zeilen prüfen: `cron-scheduler-started`, je Lauf
   `cron-start` und `cron-result` mit `ok`, `durationMs`, den Purge-Zählern in
   `archive` sowie `sent`, `failed`, `unknown`, `purged` und `limit` in `mail`.
   Bei Fehlern erscheint zusätzlich `archive-maintenance-failed` bzw.
   `mail-maintenance-failed`.
   Einträge desselben Laufs haben dieselbe `runId` und `component: "cron"`.
   Das Format steht in [Betrieb und Konfiguration](./operations.md#fehlerlogs-und-diagnose).
2. In der Datenbank prüfen, dass fällige `EmailOutbox`-Einträge auf `SENT`
   wechseln und genau ein `EmailEvent` je Eintrag entsteht. Nach Ablauf der
   Aufbewahrung muss die Outbox-Zeile fehlen, der `EmailEvent`-Eintrag aber
   weiterhin mit `outboxId = NULL` vorhanden sein.
3. App-Protokoll auf regelmäßige `cron-result`-Ereignisse prüfen. `ok: false`
   bzw. ein `<phase>-failed`-Ereignis signalisiert einen Fehler in mindestens
   einem Teil-Lauf; der Webserver bleibt dabei aktiv.
4. Sicher wiederholbare Fehler (`FAILED` + `lastErrorCode`) beheben und
   den nächsten Lauf abwarten. `UNKNOWN` ausschließlich wie unten auflösen;
   Status oder Idempotency-Key nicht per SQL zurücksetzen.

## Unklaren Versand manuell abgleichen

Die maßgebliche OpenAPI-Spezifikation
[`hostinger-email-api-definition.json`](../hostinger-email-api-definition.json)
beschreibt für den Send-POST eine Kopie in `INBOX.Sent`, aber keinen
Idempotency-Key und keinen Statusendpunkt für diesen POST. Ein fehlender
Treffer im Gesendet-Ordner ist **kein** Beleg dafür, dass nicht gesendet wurde.

1. Unsichere Einträge ohne Mailinhalte auflisten:
   `node apps/server/dist/mail/mail-reconciliation-cli.js inspect`.
2. Vor Auflösung **App-Prozess und alle Mail-Cron-Läufe stoppen**. Laufende
   Provideranfragen müssen beendet sein; nötigenfalls die 70-Sekunden-Frist
   abwarten. `--workers-stopped` bestätigt diesen Betreiber-Schritt, ersetzt
   ihn aber nicht technisch.
3. Den ursprünglichen Versand anhand Nachricht, Zeitpunkt und Empfänger mit
   `INBOX.Sent` bzw. dem Anbieter abgleichen. Nicht erneut eine Testmail senden.
   Den Nachweis außerhalb der CLI sichern; als `evidenceRef` nur eine
   Referenz ohne Mailinhalte oder Zugangsdaten verwenden.
4. Genau einen belegten Ausgang auflösen:

```sh
# Bestätigter Originalversand: UID aus INBOX.Sent und originaler UTC-Zeitpunkt.
node apps/server/dist/mail/mail-reconciliation-cli.js resolve \
  OUTBOX_ID sent OPERATOR TICKET_REF SENT_UID 2026-10-16T12:00:00Z --workers-stopped

# Nur bei ausdrücklicher Anbieterbestätigung, dass nicht gesendet wurde.
node apps/server/dist/mail/mail-reconciliation-cli.js resolve \
  OUTBOX_ID not-sent OPERATOR TICKET_REF --provider-confirmed-not-sent --workers-stopped
```

`sent` setzt `SENT`, Versandjournal, ggf. Mahnungs-`sentAt` und
Optionsangebots-Aktion atomar. Dies belegt die Providerübergabe, nicht die
Zustellung beim Kunden. `not-sent` setzt `PENDING` für einen späteren sicheren
Retry, ohne ein Versandereignis zu erfinden. Beide Wege erzeugen atomar einen
terminalen Outbox-Nachweis (`MAIL_RECONCILIATION`/`RESOLVED`) mit Operator,
Versuchsnummer und Evidenzreferenz. Eine zweite oder konkurrierende Auflösung
wird abgewiesen. CLI-Fehler liefern Exit-Code `1`, Erfolg `0`.

Danach den App-Prozess wieder starten, Status und Zähler kontrollieren.
Ohne belastbaren Providerbeleg bleibt `UNKNOWN` stehen; die CLI kann
den tatsächlichen Versand nicht selbst feststellen.

## Offene Gates

- Scheduler-Ausführung im gebuchten Tarif ist vor Go-live anhand der
  App-Logs nachzuweisen; ein separater Cron-CLI-Zugang ist nicht erforderlich.
- Vollständige Mailkonfiguration (Firmen-/Absenderadresse) bleibt
  Go-live-Voraussetzung: Ohne sie bleiben Firmenmails als sichtbarer
  Konfigurationsfehler stehen.
- Provider-Proof inkl. Send-Erfolg, Ablehnung, unklarem Ausgang und manuellem
  Abgleich bleibt vor dem Produktivbetrieb erforderlich.
