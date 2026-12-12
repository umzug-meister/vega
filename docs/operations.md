# Betrieb und Konfiguration

Betriebswissen für Entwicklung und Hostinger-Betrieb. Fachregeln stehen in
`target-architecture.md` und den ADRs.

## Betriebsrisiken und Nachweise

Die App läuft laut Betreiber produktiv. Ein laufender Dienst und lokale Tests
belegen jedoch nicht automatisch alle folgenden Nachweise; ihren aktuellen
Stand muss der Betreiber anhand konkreter Ergebnisse beurteilen.

- **Rechnungsaufbewahrung:** Die App überschreibt Rechnungen und bewahrt keine
  PDF-Versionen auf. Archivierte Rechnungen, Gutschriften und Mahnungen werden
  nach 30 Tagen gelöscht. Benötigte ausgestellte Stände vor Änderung oder
  Archivierung extern sichern. Die gesetzliche Aufbewahrung muss durch
  Buchhaltung/Steuerberatung bestätigt sein; ein Dialog oder Runtime-Wert ist
  kein Nachweis (Details und Rechtsquellen: `adr/0005-rechnungen-und-gesetzliche-aufbewahrung.md`).
- **Scheduler und Wiederherstellung:** App-internen Scheduler für Order-Purge
  nach 60 Tagen, Finanz-Purge nach 30 Tagen, Mail-Retries und die
  Outbox-Aufbewahrung (24 Stunden nach Versand/Abbruch, 30 Tage für
  abgelehnte Mails) mit fälligen Testdatensätzen prüfen; Backups und Restore
  praktisch nachweisen. Vorgehen und Umgang mit unklarem Versand stehen in
  `hostinger-mail-cron.md`.
- **Auftragsquellen:** Den gesonderten 23-Uhr-Lauf und das Nachholen im nächsten
  verfügbaren Slot mit Testdaten nachweisen. Die Statistik zeigt den letzten
  erfolgreichen Lauf und weist auf unvollständige Historie hin. Aggregate werden
  24 Monate ab Auftragstag aufbewahrt; Fehler erscheinen als
  `order-source-statistics-failed` ohne Auftragsdaten.
- **Provider und Einbettung:** Mailversand einschließlich Reset, Anhängen,
  Ablehnung und unklarem Ergebnis, WordPress-Loader/CORS/CSP, Formular und
  Upload sowie Google Places/Routes mit echten Testzugängen prüfen. Schlüssel
  auf die benötigten APIs beschränken; Distanz-/Preisabnahme und die offene
  Fachfrage zur Mehrfachadress-Reihenfolge mit dem Betreiber klären.
- **Teilnachweise:** Eine Hostinger-Erstinstallation wurde am 2026-10-18 als
  erfolgreich bestätigt; sie ersetzt keine vollständige Prüfung des Tarifs,
  Proxys oder Crons. GCS-Bucket-Konfiguration und Rollenbindungen wurden am
  2026-10-18 geprüft; Credentials, App-Zugriff und vollständiger Browser-Upload
  waren damals noch offen (`gcs-bucket-setup.md`).
- **Änderungen:** CI, Node-/Paketkompatibilität und Deployment im Zieltarif
  nachweisen. Für Order-/Copy-/Archive-/Mail-/PDF-Abläufe sowie
  Berechtigungs-, HTML-, CORS-, Rate-Limit- und Upload-Grenzen sind E2E- und
  Sicherheitsprüfungen einzuplanen; lokale Tests ersetzen sie nicht.

## Runtime-Konfiguration

Alle Werte sind serverseitige Runtime-Variablen (Vorlage: `.env.example`). Keine
Domains oder Secrets in Vite-Builds.

| Variable                                                               | Zweck                                                                 |
| ---------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `DATABASE_URL`                                                         | MySQL/MariaDB-URL für Prisma-CLI und Server                           |
| `APP_BASE_URL`, `BETTER_AUTH_URL`                                      | Öffentliche Basis-URL der App                                         |
| `BETTER_AUTH_SECRET`                                                   | Zufälliges Secret, mindestens 32 Zeichen (`openssl rand -base64 32`)  |
| `BETTER_AUTH_TRUSTED_ORIGINS`                                          | Exakte Admin-Origins                                                  |
| `CORS_ALLOWED_ORIGINS`                                                 | Exakte Origins inkl. WordPress/Kundenformular; in Produktion HTTPS    |
| `INITIAL_ADMIN_EMAIL`, `INITIAL_ADMIN_PASSWORD`                        | Nur für den einmaligen Seed, danach entfernen                         |
| `HOSTINGER_MAIL_API_TOKEN`, `HOSTINGER_MAILBOX_RESOURCE_ID`            | Mailversand; ohne sie antwortet Versand mit `503 MAIL_NOT_CONFIGURED` |
| `HOSTINGER_MAIL_API_BASE_URL`                                          | Optional, Standard `https://api.mail.hostinger.com`                   |
| `GOOGLE_MAPS_API_KEY`                                                  | Places-Proxy und Admin-Route; ohne Key bleibt manuelle Eingabe        |
| `GCS_BUCKET`, `GOOGLE_CLOUD_PROJECT`, `GOOGLE_APPLICATION_CREDENTIALS` | Bild-Uploads und Vertex-AI-Analyse; `GOOGLE_CLOUD_PROJECT` ist bei `GEMINI_ENABLED=true` Pflicht (siehe `gcs-bucket-setup.md`, `gemini-setup.md`) |
| `GEMINI_ENABLED`, `GEMINI_LOCATION`, `GEMINI_MODEL`                    | Postfach-Analyse mit Vertex AI, Region `global` (siehe `gemini-setup.md`)   |

`localhost` und `127.0.0.1` sind unterschiedliche Origins. Der Kundenformular-Origin
gehört nur in `CORS_ALLOWED_ORIGINS`. Nach Änderungen an `.env` den Server neu starten.

### Fehlerlogs und Diagnose

Vega schreibt serverseitige Logs als NDJSON: eine JSON-Zeile je Ereignis
mit `timestamp` (UTC/ISO 8601), `level` (`info`, `warning`, `error`),
`service: "vega"`, `component` und stabilem `event`.
`time` (Unix-Millisekunden) bleibt für bestehende HTTP-Auswertungen verfügbar.
`msg` ist optional; zum Filtern `component` und `event` verwenden.

```json
{"level":"info","time":1796328000000,"timestamp":"2026-12-03T20:00:00.000Z","service":"vega","component":"cron","event":"cron-result","runId":"<uuid>","ok":true,"durationMs":28,"archive":{"orders":0,"invoices":0,"creditNotes":0,"reminderEvents":0},"mail":{"sent":0,"failed":0,"unknown":0,"purged":0,"limit":25}}
```

Server, HTTP und Cron schreiben über `console.log` (stdout) in das normale
App-Log, Diagnoseausgaben über `console.error` (stderr). Hostingers
LiteSpeed-Runner zeigt direkte Schreibzugriffe auf Dateideskriptoren oder
Streams nicht an; Pino nutzt deshalb die Konsole als Ziel.
Erfolgreiche HTTP-Requests werden standardmäßig nicht geloggt. Bei der Mail-Recovery
bleiben die maschinenlesbaren Ergebnisse auf stdout und Fehler auf stderr;
Ereignisnamen, Nutzdatenfelder und Exit-Codes ändern sich nicht. Für
Prisma-Warnungen und CLI-Fehler stderr mit erfassen.

Bei ungültiger Startkonfiguration nennt `server-start-failed` mit
`errorCode: "INVALID_CONFIGURATION"` die betroffene Variable in `setting`,
ohne den konfigurierten Wert auszugeben.

Unerwartete Serverfehler werden mit `requestId`, Methode/Pfad, HTTP-Status,
Fehlerklasse, einer stabilen Kategorie (`errorReason`, z. B.
`database-input-validation`) und – sofern vorhanden – einem streng geprüften
Infrastrukturcode protokolliert. Bei Prisma `P2039` (nicht zugeordneter
Treiberfehler) kommen die ursprüngliche numerische Datenbank-Fehlernummer
(`databaseErrorCode`, z. B. `1267`) und der SQLSTATE (`databaseErrorState`)
hinzu; die Logmeldung nennt sie als `MariaDB <Nummer>`. Die Logmeldung selbst
nennt Statuscode und Fehlerklasse, etwa
`request failed: INTERNAL_SERVER_ERROR (PrismaClientValidationError, database-input-validation)`.
Routen dürfen zusätzlich einen whitelist-basierten `failureContext` ergänzen,
etwa `operation`, Suchart und Suchlänge der Auftragssuche; Suchbegriffe und
Kundendaten gehören nicht hinein. Prisma-Fehler ergänzen nur Tabellen-/Feldnamen
und Quellpositionen innerhalb des Servercodes. Fehlernachrichten, Stack-Text,
`cause`, SQL-Argumente, Request-Bodies, Tokens, E-Mail-Inhalte und beliebige
Fehler-Properties werden nicht geloggt. Für die Diagnose Antwort-`requestId` und
Logeintrag korrelieren; keine sensiblen Werte nachträglich in Logs aufnehmen.

Better Auth leitet Warnungen und Fehler über seine Logger- und API-Fehler-Hooks
weiter, ohne Bibliotheksnachricht oder Argumente. Der Prisma-Client verwendet
Warnereignisse ohne Rohinhalt; gewöhnliche Query-Fehler werden am
Vega-Aufrufrand ausgewertet, nicht zusätzlich über Prisma-Fehlerereignisse.
Google-, Mail- und Storage-Fehler bleiben an den vorhandenen Vega-Grenzen;
Provider-Debugging, SQL- und HTTP-Traces sind nicht aktiv.

**Vom JSON-Vertrag ausgenommen:** unabhängige Ausgaben von Node,
Bibliotheken ohne sicheren Hook, Hostinger/LiteSpeed sowie npm, Prisma-CLI
und Vite/CI. Der Vega-Postbuild protokolliert seine eigenen Ereignisse als
JSON; die Ausgabe des Migrations-Kindprozesses bleibt unverändert. Browser-
Diagnosen im Admin (Preisvorschau und Service Worker) bleiben in der
Browser-Konsole; das Kundenformular hat aktuell keine direkten
`console`-Aufrufe. Es wird keine Browser-Telemetrie eingesammelt.

Nach Deployment im hPanel unter **Runtime Logs** für das neueste Deployment
nach `server-listening` und `cron-scheduler-started` suchen. Ein erfolgreicher
Aufruf von `/health` erzeugt selbst keinen Logeintrag. In einer Testumgebung
einen harmlosen HTTP-Fehler mit passender `X-Request-ID` und `cron-result`
eines geplanten Laufs in den Hostinger-App-Logs prüfen. Vega-Zeilen müssen einzeln parsebar
sein, bestehende Ereignisfilter müssen weiter funktionieren und normale
Erfolgsrequests dürfen kein zusätzliches Logvolumen erzeugen. Fremdzeilen
separat auswerten. Nur Testdaten verwenden; keine produktiven Testmails
oder Löschläufe zum Log-Nachweis auslösen.

`MaxListenersExceededWarning: ... 11 error/close listeners added to
[PassThrough]` stammte aus `@google-cloud/storage` 8.x: Gestreamte Downloads
liefen dort über `teeny-request`, das zusammen mit `node-fetch` und dem Aufrufer
mehrere `stream.pipeline`-Listener auf denselben `PassThrough` legte. Storage 9
nutzt den gaxios-Transport ohne diese Kette; der Upload-Pfad bleibt bei
Storage 9 oder neuer. `lsnode: no request in 300 seconds, exit.` ist kein
App-Fehler, sondern der Idle-Timeout des Hostinger-/LiteSpeed-Runners: Der
Prozess beendet sich nach fünf Minuten ohne Anfrage und wird bei der nächsten
Anfrage neu gestartet.

### Hostinger-Reverse-Proxy

Betreiberentscheidung vom 2026-10-18: Express verwendet ausdrücklich
`app.set("trust proxy", 1)` vor Routern und Rate-Limits. Diese Einstellung gilt
auch lokal. Ohne `X-Forwarded-For` bleibt die Socket-Adresse maßgeblich;
mit Header verwendet Express die rechteste Adresse als `req.ip`. Vor den
Better-Auth-Routen überschreibt Vega `x-vega-auth-client-ip` mit genau diesem
Express-Wert; Better Auth nutzt ausschließlich diesen Header für IP-basiertes
Rate-Limiting. Ein vom Client gesendeter Header gleichen Namens wird ignoriert.

Nach Änderungen der Hosting-/Proxy-Konfiguration die Client-IP-Ermittlung und
Rate-Limits im Zielbetrieb erneut prüfen. Die Ein-Hop-Einstellung nur ändern,
wenn Hostingers Proxy-Kette verifiziert wurde; andernfalls könnten Clients ihre
IP-Rate-Limits umgehen oder gemeinsam limitiert werden. Rücknahme: die
Ein-Hop-Einstellung entfernen und den Better-Auth-Forwarding-Header deaktivieren.

### `DATABASE_URL`-Optionen

| Option             | Verhalten                        |
| ------------------ | -------------------------------- |
| `connection_limit` | Standard 5                       |
| `connect_timeout`  | Sekunden, Standard 5             |
| `pool_timeout`     | Sekunden, Standard 10            |
| `sslaccept=strict` | TLS mit Zertifikatsprüfung       |
| `sslcert`          | Pfad zur CA-Datei; aktiviert TLS |

Unbekannte/doppelte Optionen, Timeouts `0` und `sslaccept=accept_invalid_certs`
werden abgewiesen. Credentials in der URL prozentkodieren.

Der Server pinnt die Verbindung unabhängig von Hosting-/Server-Defaults auf
`utf8mb4` mit Collation `utf8mb4_unicode_ci` (Schema-Collation). MariaDB setzt
ab 11.5/11.8 für `utf8mb4` standardmäßig `uca1400`; ohne Pinning können
`contains`-/`LIKE`-Suchen mit `ER 1267 (Illegal mix of collations)` fehlschlagen.

## GCS-Produktion: CLI-Setup und Credential-Ablage

Produktionsbucket: `vega-eu-images`, Projekt: `housemoving-1527875558789`,
Service Account:
`vega-server-gcs-prod@housemoving-1527875558789.iam.gserviceaccount.com`.

Die ausführbaren Befehle stehen zentral in
[GCS-Bucket-Setup](./gcs-bucket-setup.md):

- Schritte 1–5: `gcloud`-Prüfungen, APIs, Bucket, Lifecycle, Produktions-CORS und
  bucketbezogene IAM-Rollen statt Klickanleitung.
- Schritt 6: SSH/SCP auf Port 65002 für Schlüsselablage außerhalb des Deployments,
  Verzeichnisrechte 700 und Dateirechte 600.
- Schritt 7: serverseitige Hostinger-Variablen und App-Neustart.
- Schritt 8: dokumentierter Cloud-Konfigurationsstand und offene Upload-Abnahme.

Zielpfad des Schlüssels:
`/home/u959171828/.config/vega/gcs-prod-service-account.json`.
Die Managed-App muss diesen Pfad sehen und lesen können; erfolgreicher SSH-
Zugriff allein weist das nicht nach. Keine Credentials in Git, Webroot,
Build-Artefakte oder Logs legen. SSH-`export` konfiguriert nicht die Managed-App.
Am 2026-10-18 wurden CORS und die beiden Bucket-Rollen gesetzt und geprüft;
Credential-Übertragung und End-to-End-Upload bleiben separat nachzuweisen.

## Datenbank

Lokal läuft **MariaDB 11.8.9** per Docker Compose auf `127.0.0.1:3307`, passend
zur Hostinger-Zieldatenbank. Dort meldete `SELECT VERSION();` am 2026-10-19
`11.8.9-MariaDB-log`. Hostinger nennt MariaDB ohne feste Version
([Hostinger-Support](https://www.hostinger.com/support/1583226-which-database-management-system-is-used-at-hostinger/));
vor jedem Deployment die Version erneut mit `SELECT VERSION();` prüfen.

### Hostinger-Datenbank einrichten

In hPanel eine MySQL-Datenbank und einen Datenbankbenutzer anlegen und dem
Benutzer Zugriff auf diese Datenbank geben. Für `DATABASE_URL` benötigt die App
alle vier Verbindungsangaben: Datenbankname, Benutzername, Passwort und den
Datenbank-Host. Den Host sowie einen abweichenden Port aus den Datenbankdetails
in hPanel übernehmen; `127.0.0.1` aus der lokalen `.env` gilt nur für die
Docker-Datenbank. Ein Benutzername und Passwort allein reichen nicht. Falls
Host, Datenbankname oder Benutzer in hPanel noch fehlen, zuerst die Datenbank
einrichten oder die Angaben beim Hostinger-Support erfragen.

Die URL im Format `mysql://BENUTZER:PASSWORT@HOST:PORT/DATENBANKNAME` als
serverseitige Runtime-Variable `DATABASE_URL` in der Hostinger-App konfigurieren,
nicht in ein Frontend-Build eintragen oder in Git committen. Sonderzeichen in
Benutzername und Passwort müssen URL-prozentkodiert sein. TLS-Optionen nur
konfigurieren, wenn Hostingers Datenbankdetails sie verlangen und das passende
CA-Zertifikat verfügbar ist. Anschließend die Verbindung und Version auf der
Zieldatenbank prüfen und Migrationen mit `npm run db:migrate:deploy` ausrollen.

```sh
npm run db:migrate:dev -- --name describe_change   # neue Migration
npm run db:generate                                  # Prisma-Client nach Schemaänderung
npm run db:migrate:deploy                            # geprüfte Migrationen ausrollen
npm run db:check-schema                              # Drift-Prüfung
```

Prisma 7.10.0 generiert nach `apps/server/src/generated/prisma/` (nicht
versioniert). `dev` und `build` generieren automatisch. Migrationen seeden nicht;
dafür `npm run db:seed`. Der ausschließlich für `@prisma/adapter-mariadb`
gesetzte Override auf `mariadb@3.5.4` behebt die Advisories
[GHSA-cqhc-2h57-wpxf](https://github.com/advisories/GHSA-cqhc-2h57-wpxf),
[GHSA-v6pj-gxxw-phfw](https://github.com/advisories/GHSA-v6pj-gxxw-phfw) und
[GHSA-cx2f-j9fh-8g68](https://github.com/advisories/GHSA-cx2f-j9fh-8g68).
Der Override weicht vom Adapter-Pin ab; bei Updates Versionen, Audit und echte
DB-/Auth-Regressionen erneut prüfen. Lokale Prisma-7-DB-/Auth-Tests wurden am
2026-10-10 mit isolierter MariaDB 10.11.19 bestanden; sie ersetzen weder Tests
mit der aktuellen Zielversion noch den Hostinger-Verbindungsnachweis.

Der Root-Build hat ein standardmäßig deaktiviertes `postbuild`: Nur mit
`VEGA_MIGRATE_ON_BUILD=true` und gesetztem `DATABASE_URL` führt es nach dem
erfolgreichen Build `npm run db:migrate:deploy` aus. Das ist ein expliziter
Opt-in für einen kontrollierten Deployment-Build, kein Ersatz für Backup- und
Zieldatenbankprüfung. Details zum Hostinger-Ablauf stehen in
[`hostinger-setup.md`](./hostinger-setup.md).

## Erstadmin

`npm run db:seed` legt einmalig `root_user` mit `INITIAL_ADMIN_EMAIL` und
`INITIAL_ADMIN_PASSWORD` an; ein erneuter Seed ändert nichts. Beim ersten Login
Initialpasswort ändern und TOTP einrichten.

## Signaturfarbe

Die Signaturfarbe wird im Mitarbeiterprofil gewählt. Unterstützt werden
Schwarz (`#000000`, Standard), Blau (`#28527A`) und Orange (`#CB722F`). Die
Farbe wird mit jeder E-Mail in der Outbox gespeichert, damit ein späterer Retry
dieselbe Signaturdarstellung verwendet. Die Vorschau im Profil reagiert direkt
auf Änderungen an Name und Farbauswahl.

Die gemeinsame E-Mail-Signatur und Inbox-Antworten zeigen Mobil- und Festnetz
im internationalen `+49`-Format als klickbare `tel:`-Links; die Website ist
ebenfalls verlinkt.

### Migration

Die Migration `20261018100000_user_signature_color` ergänzt den Benutzer und
die E-Mail-Outbox. Bestehende Benutzer erhalten den schwarzen Standardwert;
bereits eingereihte Nachrichten ohne Farbsnapshot werden beim Versand ebenfalls
schwarz dargestellt.

## Recovery bei Verlust des einzigen Admin-Authenticators

Nur für autorisierte Betreiber mit Server-/DB-Zugang. Vorher Identität über einen
unabhängigen Kontakt und eine aktuelle DB-Sicherung prüfen. Gibt es einen weiteren
aktiven Admin, dessen Mitarbeiterverwaltung nutzen (2FA-Reset); die CLI verweigert dann.

```sql
SELECT id FROM user WHERE role = 'Admin' AND blocked = false;
```

```sh
npm run auth:recover-admin -- <user-id> --confirm-identity-and-backup
```

Widerruft Sitzungen, Challenges, Authenticator und Recovery-Codes; Passwort und
Rolle bleiben. Danach anmelden und TOTP neu einrichten. Bei verlorenem Passwort
den Mailreset nutzen – ohne Mailversand ist das ein Betriebsblocker, kein Grund
für einen neuen Seed.

## Tests

Nach `npm ci` baut ein separates `npm run build` Prisma-Client, Domain,
Server und beide Frontends; kein automatischer Root-`postinstall`-Build.
Build-Tools werden über `.npmrc`
(`include=dev`) auch bei einer Produktionsinstallation installiert. Hostingers
Express-Eingabedatei ist die versionierte Root-Datei `server.js`; `npm start`
nutzt denselben Einstieg. LiteSpeed lädt ihn über `require()`. Deshalb darf
der statische Modulgraph des Server-Einstiegs kein Top-Level-`await` enthalten;
asynchrone Initialisierung erfolgt in der Startfunktion. Keine Builds oder
Migrationen beim Serverstart.
Details: [Hostinger-Setup](./hostinger-setup.md#3-nodejs-app-und-quellcode-bereitstellen).


```sh
npm run typecheck && npm run lint && npm test && npm run build
npm run test:deployment   # nach build: prüft u. a. den LiteSpeed-Ladeweg per require()
```

DB-Tests nur gegen eine **separate leere Datenbank mit Namen auf `_test`**:
Migrationen mit `DATABASE_URL` darauf ausrollen, dann
`TEST_DATABASE_URL=… npm run test:database`. Niemals die App-Datenbank verwenden.
Die Regressionen umfassen echte konkurrierende Auftrags-/Rechnungs-PUTs:
genau ein Update muss erfolgreich sein, das andere muss `409` liefern,
ohne Teiländerungen an Beziehungen. UI-Interaktionen laufen lokal mit
jsdom; sie ersetzen keinen Browser-/WordPress-Proof.

Die Suite priorisiert Fachregeln, Berechtigungen, Datenintegrität,
Fehlerbehandlung und reale Bedienabläufe. Reine CSS-/MUI-Strukturprüfungen,
Quelltext-Regex und redundante Wrapper-Tests werden nicht gepflegt.
PDF-Tests sichern vollständige Inhalte und Seitenbegrenzungen statt exakter
Zeichenkoordinaten oder Zeichenstrom-Hashes; die globale Vorgabe kompakter
Admin-Eingabefelder bleibt separat abgesichert.

CI (`.github/workflows/ci.yml`) nutzt Node 24 und MariaDB 11.8.9. Nach dem Build
laufen Lint, reguläre Tests, Deployment-Test und Datenbankprüfungen parallel.
Im Datenbankzweig folgen Migrationen, Drift-Prüfung und Datenbanktests
aufeinander; der Build führt selbst keine Migration aus.

## WordPress-Einbettung

Nach dem Produktionsbuild `<APP_BASE_URL>/customer-form/loader.js` in WordPress
einbinden (kein iframe). Den WordPress-Origin in `CORS_ALLOWED_ORIGINS` aufnehmen
und Styles/CSP dort prüfen.

Formularversionen liegen unter `apps/customer-form/v1`, `v2` usw.; der Build
erstellt alle vorhandenen Versionen. Unter **Verwaltung → Wartung →
Kundenformular** aktiviert ein Admin genau eine Version; der Loader liest die
Auswahl ohne Cache bei jedem Aufruf. Öffentliche Direktlinks zeigen die
jeweilige Version unabhängig von der Auswahl. Neue Versionen werden nur auf
Anweisung mit dem lokalen Skill `create-customer-form-version` aus einer
benannten Version kopiert. Datenbankmigrationen vor dem Start ausrollen.
Aktualisierungen ersetzen den Build der jeweiligen Version; alte Asset-Dateien
werden nicht archiviert, und alte Asset-URLs werden nicht umgeleitet. Bereits
zwischengespeicherte alte Einbindungen erfordern eine separate Lösung.
Fehlende oder beschädigte Builds erscheinen in der Tabelle als nicht verfügbar;
eine intakte Version kann weiterhin aktiviert werden. Verwaiste
Versionsverzeichnisse ohne `package.json` werden beim Build mit Warnung
übersprungen.

Für die lokale Entwicklung von V2 kann die Prüfung beim Weiterblättern
ausdrücklich übersprungen werden:

```sh
VITE_SKIP_STEP_VALIDATION=true npm run dev --workspace @vega/customer-form-v2 -- --port 5187
```

Der Root-Befehl `npm run dev` startet ebenfalls V2 als Kundenformular.

Die Option gilt nur für den Vite-Dev-Server im Modus `development`, nicht für
Builds. Die Validierung beim Absenden und im Backend bleibt aktiv. Nach Änderung
der Variable muss der Dev-Server neu gestartet werden.

Für Kontaktlinks auf der V2-Schnellanfrage-Dankeseite werden der
Firmenempfänger und die WhatsApp-Nummer in den Admin-Optionen gepflegt. Beide
Werte sind öffentlich; die WhatsApp-Nummer benötigt die internationale
Schreibweise mit `+` und ohne Leerzeichen. Nicht konfigurierte Links werden
nicht angezeigt. Eine konfigurierte Erfolgs-URL ersetzt die interne Dankeseite.

### Installierbare Admin-App

Die Admin-App bietet ein Manifest und einen Service Worker. Installation,
Update-Freigabe, Offline-Verhalten, Cache-Grenzen und die Einschränkung des
Root-Scopes sind in [Installierbare Admin-App](./pwa-specification.md)
beschrieben. Nach Deployment die PWA- und WordPress-Abnahme auf den tatsächlich
unterstützten Geräten durchführen.

### Wartung und Smoke-Test

Admins finden unter **Verwaltung → Wartung** (`/maintenance`) die
Loader-URL und einen kopierbaren `<script>`-Einbettungscode für einen
WordPress-Block „Individuelles HTML“. Die URL wird serverseitig aus
`APP_BASE_URL` erzeugt, nicht aus der aktuellen Browseradresse.

Die Seite zeigt ausschließlich Namen und Setzstatus freigegebener
Runtime-Variablen, keine Secrets, Datenbank-URLs, Credential-Dateipfade oder
Provider-Rohantworten. Pflichtwerte, optionale Integrationen, aktive Standards
und nach dem Seed zu entfernende Erstadmin-Werte sind getrennt gekennzeichnet.
Die Übersicht beschreibt den Stand beim Serverstart. Nach Änderungen an der
Runtime-Konfiguration den Server neu starten und die Seite neu laden.
Wenn eine beim Start zwingende Variable ungültig ist oder fehlt, startet die
App weiterhin nicht; diese Fehler müssen im Deployment behoben werden.

**Smoke-Test starten** ruft die Admin-only API
`POST /api/admin/maintenance/smoke-test` auf (höchstens zweimal pro Minute
und Mitarbeiter, Origin-Prüfung, `Cache-Control: no-store`). Die Statusübersicht
`GET /api/admin/maintenance` löst selbst keine Provider-Anfragen aus.
Der Test prüft parallel mit einer Obergrenze von 90 Sekunden (Gemini); Mail-,
Maps- und Storage-Aufrufe haben zusätzlich eigene kürzere Zeitlimits:

- Datenbank: `SELECT 1`, keine Änderungen an Fachdaten; kein Migrations-/Schema-Proof.
- Formular-Build: Vite-Manifest sowie referenzierte JS-/CSS-Dateien.
- Hostinger Mail: authentifizierter Quota-GET der konfigurierten Mailbox.
  Kein Mailversand, keine Prüfung der Zustellung oder Sendeberechtigung.
- Google Places (New) und Routes: synthetische Testadresse bzw. Testkoordinaten,
  keine Kunden-/Betriebsdaten. Die echten API-Aufrufe können Quota und Kosten
  verursachen.
- Vertex AI Gemini: nur wenn `GEMINI_ENABLED=true`; sendet einen kurzen
  synthetischen Prompt und erwartet eine strukturierte JSON-Antwort. Es werden
  keine Mailinhalte gesendet; Modell-Quota und Kosten können anfallen.
- GCS: Bucket-Metadaten und bestehende EU-/Privat-/180-Tage-Löschregeln.
  Keine Datei wird geschrieben; Schreibrechte und Signierung sind nicht geprüft.

Nicht konfigurierte Provider werden als „Nicht geprüft“ ausgewiesen.
Fehler einzelner Checks verhindern die übrigen Ergebnisse nicht. Die API und
Logs enthalten nur sichere Status-/Fehlerhinweise, keine Provider-Inhalte oder
Zugangsdaten. WordPress-Einbettung, CORS/CSP, Formularübermittlung, vollständiger
Bildupload und Mailzustellung müssen zusätzlich im echten Zielbetrieb geprüft
werden. Der Test ersetzt diese Freigabe-Gates nicht.

## Weitere Anleitungen

- `hostinger-setup.md` – Schritt-für-Schritt-Deployment, Runtime-Variablen, SSH, Migrationen und Go-live-Checkliste
- `hostinger-mail-cron.md` – App-interner Scheduler für Archiv-Purges und Mail-Retries sowie manueller Wartungslauf
- `gcs-bucket-setup.md` – GCS-Bucket, Lifecycle, CORS, Service Account
- `gemini-setup.md` – Postfach-Analyse: Vertex AI, Variablen, Datenschutz, Nebeneffekte (`\Seen`/`\Answered`), Zitat-Aufbewahrung
