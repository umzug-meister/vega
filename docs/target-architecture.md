# Zielarchitektur

## Kontext und Grenzen

```text
Kunde
  └─ example.com (WordPress / Content)
       └─ Loader von Vega-Node-App
            ├─ langes Formular (React/Vite-Bundle)
            ├─ öffentliche API: Safe Catalog GET + Order POST plus eng begrenzter Places-Proxy
            └─ kurzlebige GCS Upload-Links

Kundenberater/Admin
  └─ vega.example.com
       ├─ React/Vite Admin-SPA am Origin-Root (`/`); Redirect zu `/login` bzw. nach erfolgreicher Passwortprüfung zu `/two-factor`; direkter Aufruf von `/two-factor` ohne laufende Anmelde-Challenge führt zu `/login`, unbekannte Pfade zeigen 404
       ├─ Better Auth + TOTP
       ├─ Express 5 API / Domain Services
       ├─ Prisma → Hostinger MySQL
       ├─ Hostinger Mail API
       └─ Google Cloud Storage (private EU bucket)
```

Die Vega-Admin-Navigation behält die Legacy-Routen für Aufträge, Bearbeitung
und Rechnungserstellung. Optionen (`/options`), Katalogbereiche (`/offers`,
`/prices`, `/packings`, `/services`, `/categories`, `/furniture`) und Nutzer
(`/users`) sind direkte Pfade ohne vorgeschaltetes `/settings`-Segment;
archivierte Orders/Rechnungen und Profil haben eigene Routen.
Der Admin-Inhaltsbereich nutzt die verfügbare Breite neben der Seitenleiste
ohne feste Maximalbreite; ein seitlicher Innenabstand bleibt bestehen.

Wartung (`/maintenance`) liegt im Admin-Bereich „Verwaltung“ und ist
ausschließlich für Admins sichtbar und zugänglich.
Die Seite stellt den serverseitig aus `APP_BASE_URL` erzeugten WordPress-Loadercode
und eine explizit freigegebene Liste von Runtime-Variablennamen mit Setzstatus
bereit, niemals geheime Werte. Ein manuell gestarteter, begrenzter Smoke-Test
prüft Datenbank, Formular-Build und konfigurierte Mail-, Google-, Gemini- und GCS-Zugänge
ohne Fachdatenänderung oder Mailversand; Einzelheiten und Prüfgrenzen stehen
in `operations.md`.

Die Admin-App ist über ein Webmanifest installierbar. Der Service Worker
cached ausschließlich versionierte, beim Admin-Aufruf geladene Build-Assets;
Fachdaten und Schreibvorgänge bleiben netzwerkgebunden. Die technischen
Scope-Grenzen, Updates und Offline-Hinweise beschreibt `pwa-specification.md`.

Die Admin-Oberfläche unterstützt unter „Mein Profil“ → „Darstellung“ die Auswahl
„Hell“, „Dunkel“ und „System“, auch auf Mobilgeräten. „System“ ist der Standard
und folgt Änderungen der Betriebssystemeinstellung automatisch. Eine Auswahl
bleibt lokal im Browser gespeichert.

Nach erfolgreicher Neuanlage öffnet die Admin-App direkt den gespeicherten
Auftrag unter `/edit/<Auftragsnummer>`. Es gibt keine separate Erfolgsansicht.

Auftrags- und Rechnungseditoren zeigen Speichern, PDF, E-Mail und Archivieren
in der Toolbar; Aufträge zusätzlich Kopie und Rechnungserstellung. Neue
Dokumente gelten immer als ungespeichert. Änderungen setzen den Dirty-Indikator
am Speichern-Icon. Solange ein Dokument dirty ist, ist nur Speichern verfügbar;
PDF, Kopie, Archivieren und Rechnungserstellung werden erst nach erfolgreichem
Speichern freigegeben und speichern nicht implizit. Während Lade-/Speichervorgängen
oder bei Ladefehlern sind alle Dokumentaktionen gesperrt. E-Mail folgt
denselben Sperrregeln: Beim Auftrag öffnet ein Menü „Angebot versenden",
„Absage versenden" und – nur bei Angebotskopien – „2 Angebote versenden"; bei
Rechnungen (Admin-only) „Rechnung versenden". Bei „2 Angebote versenden" werden
zuerst genau zwei nicht archivierte Angebote der Auftragsfamilie ausgewählt. Der
Auswahldialog zeigt je Angebot LKW, Helfer, Bruttosumme und den letzten
bestätigten Angebotsversand aus der dauerhaften Versandhistorie. Das Angebot mit
der kleineren Nummer ist die 1. Option. Der Versanddialog lädt einen
serverseitigen Entwurf, lässt Empfänger, Betreff und Text bearbeiten und sendet
über die Outbox. Der Auftragseditor zeigt Links zwischen Ursprungsauftrag und
seinen Kopien. Antworten auf E-Mails sind ausschließlich im Postfach nach
Auswahl einer E-Mail verfügbar, nicht im E-Mail-Menü des Auftragseditors.
Der Angebotsversand aus dem Postfach antwortet auf die ausgewählte,
mit dem Auftrag verknüpfte E-Mail; bei Angebotskopien steht dort auch
„2 Angebote versenden" zur Verfügung. Auf kleinen Bildschirmen sind alle verfügbaren
Dokumentaktionen einschließlich der einzelnen E-Mail-Aktionen erreichbar;
dieselben Sperr- und Rollenregeln gelten. In aktiven und archivierten
Auftragslisten steht eine angegebene Firma vor dem Kundennamen.
In der ausgeklappten Admin-Seitenleiste stehen analoge Uhren mit aktuellen
Ortszeiten: München oben, Minsk, Kaliningrad und Warna darunter. Die Anzeige
nutzt Ortszeitzonen und berücksichtigt Sommer- und Winterzeit automatisch. Im
Profil unter „Darstellung“ lässt sich die Anzeige der Weltuhren für den
jeweiligen Browser ein- und ausschalten; die Auswahl wird nur lokal gespeichert.

Vor dem ersten Angebots-PDF-Download oder dem Öffnen eines Angebots-
Versanddialogs fragt ein kleines Modal nach dem Dateinamen. Es ist mit dem
bisherigen Standardnamen ohne `.pdf` vorbelegt; die Endung steht als fester,
nicht editierbarer Zusatz rechts im Eingabefeld. „OK“ speichert den Namen am Auftrag und
setzt die gewünschte Aktion fort; „Abbrechen“ führt weder Download noch
Dialogöffnung aus. Die Endung `.pdf` wird ergänzt. Weitere Downloads,
Mailentwürfe und PDF-Anhänge verwenden den gespeicherten Namen ohne erneute
Abfrage, auch nach Bearbeitungen. Kopien starten ohne eigenen Dateinamen.
Beim Versand von zwei Angeboten stehen beide Namen in einem gemeinsamen Modal,
sobald mindestens einer fehlt; ein gespeicherter Name ist vorausgefüllt.
Der gespeicherte Name wird ohne `.pdf` mittig in der Auftrags-Navbar angezeigt.
Beim Hover oder Tastaturfokus erscheint ein Bearbeitungsstift; auf Touchgeräten
ist er dauerhaft sichtbar. Er öffnet denselben Dialog mit dem aktuellen Namen.
„OK“ speichert die Änderung und aktualisiert Navbar und künftige PDF-/Mailnamen;
„Abbrechen“ behält den gespeicherten Namen. Dieselben Dirty-/Busy-Sperren gelten.
Gleichzeitige Namensänderungen vergleichen den bisherigen Namen atomar.
Der Name ist separate Metadaten: Auftragsrevision, Bearbeitungsflag und
PDF-Bearbeitungsdatum bleiben unverändert. Auch im Archiv kann der erste
Dateiname für den PDF-Download festgelegt werden; Fachdaten bleiben gesperrt.

Archivierte Aufträge und Rechnungen sind nicht bearbeitbar. Die Archivlisten
bieten PDF-Download zum Drucken sowie Wiederherstellung und zeigen das
Archivierungsdatum und den gespeicherten frühesten Löschtermin. Die tatsächliche
Löschung erfolgt erst bei einem erfolgreichen Cron-Lauf ab diesem Termin;
fehlt ein Termin, wird keiner errechnet. Direkte Editoraufrufe
archivierter Dokumente führen zurück ins Archiv. Auftrags-PDFs zeigen das Datum
der letzten Bearbeitung (`updatedAt`); Archivieren und Wiederherstellen verändern
diesen Zeitpunkt nicht. Für zuvor archivierte oder wiederhergestellte Aufträge,
deren `updatedAt` noch durch diese Aktionen verändert wurde, wird das Datum
aus dem letzten `UPDATED`-/`COPIED`-Journalereignis ermittelt. Ohne solche
Bearbeitungsereignisse gilt das Anlagedatum. Rechnungs-PDFs verwenden das im Admin-Formular gesetzte
Rechnungsdatum (`invoiceDate`).

Der alternative Zeitraum (`dateFrom`, `dateTo`) stammt aus dem Kundenformular
und ist in der Admin-Bearbeitung schreibgeschützt. Die Admin-API weist
Änderungen dieses Zeitraums zurück; Umzugsdatum und Uhrzeit bleiben editierbar.
Die Verpackungsverwaltung zeigt dieselben Artikel wie das Kundenformular.
Öffentlich sichtbare Artikel stehen in Formularreihenfolge; ausgeblendete
Artikel bleiben in einem gesondert gekennzeichneten Bereich bearbeitbar. Die
Vorschau im Bearbeitungsdialog aktualisiert sich während der Eingabe. Die
Verpackungsverwaltung zeigt umschaltbare Ansichten für die
Kundenformularversionen V1 und V2; die gewählte Version gilt auch für die
Vorschau im Bearbeitungsdialog. Der Server
normalisiert Beschreibungen mit derselben HTML-Allowlist wie im E-Mail-Editor;
der Formularclient rendert nur diese Ausgabe. Optionale HTTP(S)-Medienlinks
werden im Kundenformular und in der Admin-Vorschau ohne Referrer geladen.

Der Möbelkatalog enthält neben ID und Kategoriezuordnungen nur Name, Volumen,
Schrittgröße 0,5 oder 1 (Standard 1) und Sortierung
(Standard 0) sowie die Kategoriezuordnungen in Kategorie-Sortierung, bei
Gleichstand nach ID.
Gewicht, Montage-/Aufpreise und die bisherigen Möbel-Flags entfallen aus
DTOs, Eingaben und Datenbank. Die Migration setzt bisher leere Schrittgrößen
auf 1; vorhandene Kategoriezuordnungen bleiben erhalten.
Im Möbelkatalog-Dialog wird die Schrittgröße als Auswahl zwischen 0,5 und 1
dargestellt. Der Server weist andere Werte bei Anlage und Änderung zurück.
Bereits gespeicherte andere Schrittgrößen werden nicht automatisch geändert;
beim Bearbeiten muss eine der beiden zulässigen Optionen gewählt werden.
Im Auftragseditor akzeptiert das m³-Feld einer Möbelposition nichtnegative
Dezimalwerte ohne feste Schrittgröße; Mengen- und Katalogregeln bleiben unverändert.
Ein gespeicherter Wert 0 wird beim Laden als leeres Feld angezeigt; eine explizit
eingegebene 0 bleibt während der Bearbeitung sichtbar. Leeren setzt den Wert auf 0.
Dasselbe Eingabeverhalten gilt für das Volumen beim Anlegen und Bearbeiten
von Möbelkatalogeinträgen; die Volumeneingabe bleibt in 0,01-m³-Schritten möglich.

Die Profilseite bietet Profil, Passwort und OTP-Einstellungen als drei getrennte
Änderungsformulare.

Die Nutzerverwaltung zeigt alle Mitarbeiterkonten ohne Suchfeld und ohne
Seitennavigation.
Die Oberfläche lädt bei Bedarf alle Seiten der weiterhin
begrenzten Admin-API automatisch nach.

Die Katalognavigation öffnet standardmäßig Leistungen (`/services`),
und wird ausschließlich über das Seitenmenü bedient; in den Seiten selbst gibt
es keine zweite Tab-Navigation. Katalogbereiche sind direkt über ihre kurzen
Pfade erreichbar.
Der Preise-Reiter (`/prices`) enthält die globalen Preisgruppen AGB
und Konfigurator; Leistungen enthält nur den Leistungskatalog.
Optionen enthält keine globalen Preisgruppen.
Die Angebotsverwaltung gruppiert Angebote wie im bisherigen Admin in Karten
nach LKW-Anzahl und Trägern; Änderungen laufen weiterhin über die Vega-
Katalog-API.

WordPress bleibt CMS und Einbettungsfläche. Es ist nicht länger Order-Backend, Auth-System oder Mailer. Alte WordPress-REST-Daten und Altdaten werden nicht migriert. Das Formular-Bundle wird aus derselben Codebasis wie die Node-App gebaut; der kleine Loader auf Vega liefert absolute URLs. Die konkreten Runtime-Pfade kommen aus Konfiguration und werden nicht in Vite-Builds eingebrannt.

## Laufzeitmodule

### Express-Server

- Statische Admin- und Kundenformular-Builds ausliefern.
- Admin-SPA am Origin-Root: `/`, `/edit/:id`, `/options`, `/offers`, `/prices`, `/packings`, `/services`, `/categories`, `/furniture`, `/users`, `/maintenance`; zusätzlich `/invoices`, `/invoices/new`, `/invoices/archived`, `/orders/archived`, `/inbox`, `/profile`, `/statistics`. Unbekannte Admin-Pfade zeigen 404.
- Better Auth-Routen und Session-Cookies auf Vega hosten.
- Öffentliche und geschützte API-Router getrennt registrieren.
- Request-ID, strukturierte Logs, Rate-Limits, CSP und Security-Headers zentral konfigurieren.
- Node-Laufzeit, Wartungsbefehle und Vega-Skripte verwenden denselben Pino-JSON-Logger. Bibliotheksdiagnosen nur über unterstützte Hooks und mit freigegebenen Feldern übernehmen; Browser-, Tool- und Hosting-Ausgabe bleibt getrennt (siehe [Betriebsdokumentation](./operations.md#fehlerlogs-und-diagnose)).
- Interner Maintenance-Scheduler im Node-Prozess: alle 20 Minuten von 05:00 bis vor 23:00 Uhr Europe/Berlin; kein ungeschützter öffentlicher Purge-Endpunkt.
- Auftragsquellen-Statistik: gesonderter Lauf um 23:00 Uhr Europe/Berlin, Erstbefüllung und Nachholen verpasster Läufe im nächsten Maintenance-Slot.

### Domain Services

- Order/Copy/Archive Service: implementiert Nummernvergabe, Kopien,
  Bearbeitungsflag, Archivieren/Wiederherstellen und minimales Journal;
  der 60-Tage-Purge bleibt Cron-Arbeit.
- Catalog/Pricing Service: Server ist Preisquelle; Einzelangebotsabweichungen werden im jeweiligen Order-Datensatz gespeichert.
- Invoice/Credit Service: implementiert Admin-only Rechnungs-CRUD mit optionalem
  Auftragsbezug, Such-Snapshots und Rechnungs-PDF-on-demand sowie Gutschriften
  (eine je Rechnung) und Mahnstufen 1–3 mit PDF und Mail; Mahnungen werden mit
  ihrer Rechnung archiviert/wiederhergestellt.
- Mail Service: Hostinger API Adapter, Outbox, Retry/Failure Handling,
  Actor/Event Logs und Versanddialoge für Angebote, Absagen, Rechnungen,
  Gutschriften und Mahnungen.
- Inbox Service: liest die `INBOX` der konfigurierten Mailbox live über die
  Hostinger API, ohne Mailinhalte zu speichern; Antworten (Reply-All) und
  Angebotsantworten laufen über die Outbox. Gemini erzeugt nur einen
  Auftragsentwurf; Einrichtung, Datenschutz und Limits in `gemini-setup.md`.
- Upload Service: GCS URL-Signierung, Upload-Verifikation und Zuordnung von Bildreferenzen.
- Settings Service: versionierter Singleton für die sieben aktiven
  Legacy-Optionen (`boxCbm`, `kleiderboxCbm`, `origin`, `dataPrivacyUrl`,
  `successUrl`, `boxCalculatorUrl`, `hgbUrl`) und freigegebene Mailwerte
  (`companyEmail`, `emailFromName`, `emailFromAddress`) sowie die öffentliche
  `whatsappNumber` im internationalen Format. Firmenempfänger,
  WhatsApp-Nummer und der Link zur HGB stehen dem Kundenformular zur
  Verfügung. Änderung nur durch
  Admins, Konfliktschutz über Revision; leere Werte bleiben unkonfiguriert.
- PDF Service: Rechnungen werden serverseitig aus aktuellen DB-Daten im
  übernommenen Legacy-Layout erzeugt; Gutschrift- und Mahn-PDFs ebenso.
  Lange Positionen und Texte werden vollständig auf Folgeseiten verteilt,
  Tabellenköpfe wiederholt und Summen zusammengehalten. UI, Validierung und
  PDF verwenden dieselbe Summenberechnung aus `@vega/domain`, ohne
  zusätzliche Zwischenrundung je Position.

## Rollen-/Berechtigungsmatrix

| Bereich/Aktion                                        | Admin | Kundenberater |       Öffentlich |
| ----------------------------------------------------- | ----: | ------------: | ---------------: |
| Eigene Authentifizierung/2FA                          |    ja |            ja |             nein |
| Kundenanfragen lesen/bearbeiten                       |    ja |            ja |             nein |
| Angebotskopie erstellen/kopieren/anpassen/archivieren |    ja |            ja |             nein |
| Aggregierte Auftragsquellen lesen                     |    ja |            ja |             nein |
| Preis einer einzelnen Angebotskopie anpassen          |    ja |            ja |             nein |
| E-Mail-Postfach lesen, beantworten, analysieren       |    ja |            ja |             nein |
| Globale Preise, Services, Möbel, Kategorien ändern    |    ja |          nein |             nein |
| Mitarbeiter/Accounts verwalten                        |    ja |          nein |             nein |
| Rechnungen, Gutschriften, Mahnungen                   |    ja |          nein |             nein |
| Öffentliche Katalogprojektion lesen                   |    ja |            ja | ja, nur Safe DTO |
| Neue Anfrage absenden                                 |    ja |            ja | ja, Rate-Limited |
| Aufträge/Kunden öffentlich lesen                      |  nein |          nein |             nein |

Alle Rechte werden im Backend geprüft. `Admin` hat alle Rechte; `Kundenberater` erhält keine versteckten Admin-APIs.

### Better Auth Sicherheitskonfiguration

- Prisma-Adapter mit dem Schema, das für die gepinnte Better-Auth-Version generiert wurde. Bei Änderung von Adapter/Plugins CLI-Schema erneut generieren und Migration prüfen.
- Better-Auth-Konfiguration benennt Prisma-Modelle gemäß ORM-Modellnamen (nicht SQL-Tabellennamen); generiertes Plugin-Schema wird nicht von Hand an der CLI vorbei geändert.
- E-Mail/Passwort aktiv; neu gesetzte Passwörter erfordern mindestens 8 Zeichen sowie Großbuchstabe, Kleinbuchstabe und Zahl. `sendResetPassword` nutzt den serverseitigen Hostinger-Maildienst. Reset-Antworten geben nicht preis, ob ein Account existiert; Reset-Token sind kurzlebig/einmalig und Passwortreset widerruft bestehende Sessions.
- `twoFactor` Server- und Client-Plugin für TOTP. Enrollment benötigt Passwortbestätigung und einen erfolgreichen ersten Code; nur dann gilt 2FA als aktiviert. Einmalige Recovery-Codes verschlüsselt speichern/anzeigen; Pflicht nur für Admins; Kundenberater richten TOTP optional ein und können es mit Passwortbestätigung deaktivieren. 2FA-Reset erzwingt bei Admins erneutes Enrollment.
- Der Initialpasswortwechsel widerruft andere Sitzungen und übernimmt die
  Ersatzcookies der aktuellen Sitzung. TOTP-Start, Enrollment-Abschluss und
  erlaubte Deaktivierung widerrufen ebenfalls andere Sitzungen; eine bereits
  aktive Sitzung darf nicht allein durch die Konto-Freischaltung Zugriff erhalten.
- Serverseitige Middleware blockiert geschützte Kundendatenrouten, bis 2FA aktiviert ist. Kein „trusted device“-Bypass zum Start.
- `BETTER_AUTH_SECRET` ist ein zufälliges, einzigartiges Secret (mindestens 32 Zeichen/hohe Entropie) aus Hostinger Runtime-Variablen.
- Trusted Origins werden exakt aus Runtime-Konfiguration abgeleitet. Der Public-Form-Origin ist CORS-Origin, aber nicht automatisch Auth-Origin. Kein Wildcard-Origin, keine deaktivierte CSRF-/Origin-Prüfung und keine Cross-Subdomain-Cookies, da Login und Admin auf derselben Vega-Origin liegen.
- HTTPS, `Secure`, `HttpOnly` und `SameSite=Lax` Cookies. Proxy-IP-Header nur dann vertrauen, wenn der Hostinger-Reverse-Proxy verifiziert ist.
- Better-Auth-Rate-Limits bleiben aktiviert; Login, Reset und 2FA bekommen strengere endpoint-spezifische Limits mit persistenter Speicherung statt nur In-Memory-Countern. Proxy-IP-Header werden nur nach Verifikation der Hostinger-Proxykette vertraut.
- Mitarbeiter-E-Mail-Adressen müssen nicht verifiziert werden. Admins legen Konten an, können auch die Rolle `Admin` vergeben und Passwort-Reset-Mails auslösen. Sessions haben eine absolute Höchstdauer von 30 Tagen; spätestens dann ist eine erneute Anmeldung erforderlich. Anlage, Sperrung/Entsperrung, Rollenwechsel, Passwort-Reset-Mail und 2FA-Reset erfordern jeweils serverseitig das aktuelle Admin-Passwort (ADR 0002).
- Kontoaktionen laufen ausschließlich über Admin-only Vega-Endpunkte. Sperrung, Rollenwechsel und 2FA-Reset widerrufen Sitzungen/Challenges; Sperrung verhindert neue Sitzungen. Selbst-Lockout und Verlust des letzten aktiven Admins sind geschützt. Der einzige Admin erhält einen ausdrücklich bestätigten serverseitigen TOTP-Recovery-Pfad, keinen erneuten Bootstrap. Identität und Sicherung sind vorher außerhalb der App zu prüfen.
- Der Initial-Admin `root_user` wird einmalig per Prisma-Seed aus `INITIAL_ADMIN_EMAIL`/`INITIAL_ADMIN_PASSWORD` provisioniert; keine Bootstrap-Secrets im Client oder in Logs. Erstzugriff bleibt bis Passwortwechsel und TOTP-Verifizierung gesperrt.

## Datenmodell – fachliche Beziehungen

- `Order` speichert Kunden-/Adressdaten direkt, kein `Customer`-Stamm.
- `Order.orderNumber` ist eindeutige Geschäftsnummer; DB-PK separat.
- `OrderAddress` hält Straße/PLZ/Ort pro eindeutiger Adressrolle relational,
  optionale validierte Adressdetails bleiben JSON. `OrderPosition` hält
  Möbel-, Service- und Verpackungspositionen mit Reihenfolge, Menge und
  Volumensnapshot. Katalog-IDs sind historische Referenzwerte, keine
  Löschkaskaden auf Auftragspositionen. Bei Anlage, Änderung und Kopie werden
  Beziehungen transaktional geschrieben; API-Reads und Rechnungsadressen
  verwenden die relationalen Werte. Der validierte Formularsnapshot bleibt
  für die übrigen Details erhalten.
- V2-Kunden können beim Auszug Entsorgung anfragen und optional beschreiben.
  Wunsch und Beschreibung werden als validierte Auszugsadressdetails gespeichert
  und im Admin-Auftrag beim Auszug angezeigt und bearbeitet; daraus entsteht
  keine automatische Preisposition.
- Die Kundenformulare verwenden die freigegebene Farbpalette: Chocolate
  `#CA7232`, Dusk Blue `#1C5383`, Beige `#F2F3D9`, Deep Forest `#034732`
  und Sea Green `#008148`. Im V2-Schnellformular ist Sea Green die
  Primärfarbe; das detaillierte V2-Formular verwendet Dusk Blue. Die
  Auswahlkarten zeigen die Primärfarbe des jeweiligen Formulars auf einem
  stark aufgehellten Hintergrund und einen rechts ausgerichteten
  „Auswählen“-Chip in der jeweiligen Primärfarbe; die Überschrift der
  V2-Auswahl verwendet Deep Forest.
- Die schnelle V2-Variante ist eine einseitige öffentliche Anfrage mit der
  Quelle `schnell`. Der gesondert validierte Vertrag und die Abbildung stehen in
  [ADR 0003](./adr/0003-wordpress-einbettung-und-public-api.md).
- Nach der serverseitigen Katalognormalisierung wird der gesamte Auftrag
  erneut validiert, bevor Nummer oder Datensatz geschrieben werden.
  Bereits gespeicherte Katalogpositionen bleiben historische Snapshots,
  auch nach Ausblenden oder Löschen im Katalog; Mengen dürfen angepasst
  werden. Neue Positionen und geänderte Katalogmetadaten müssen dagegen
  anhand des aktuellen Katalogs zulässig sein.
- `Order.revision` und `Invoice.revision` sichern Updates per atomarem
  Vergleich ab. Veraltete PUTs liefern `409`, fehlende Revisionen `400`.
  Beziehungen und Journal werden erst nach erfolgreichem Claim in derselben
  Transaktion geändert. Archivieren und Restore erhöhen den Zähler, ohne
  das fachliche Bearbeitungsdatum zu verändern. Es entsteht keine Historie.
- Der Intake-Endpunkt `POST /api/orders` ist öffentlich und für abgeschlossene
  Staff-Sessions verwendbar. Er speichert validierte Kunden-, Mehrfachadress-,
  Umzugsgut-, Zusatzleistungs-, Termin- und Positionsdaten, vergibt die Nummer
  serverseitig ab 1000 und liefert ausschließlich die neue Auftragsnummer zurück.
  Preisfelder sind bei anonymen Requests verboten; Staff-Preisangaben werden
  serverseitig typ- und wertebereichsgeprüft. Öffentliche Order-Reads bleiben
  verboten; anonyme Requests werden serverseitig limitiert.
- Die serverseitige Angebotskalkulation ist eine ausdrückliche Staff-Aktion
  (`POST /api/admin/orders/pricing-preview`), kein Effekt beim Speichern,
  Kopieren, Exportieren oder Mailversand. Sie verwendet den gepflegten
  `CatalogOffer.sum`, einen Basisrabatt, Fahrtkosten, Halteverbotszonen sowie
  ausgewählte Katalog-Services und Packungen. Der Katalog-Einzelpreis wird bei
  Auswahl vorbelegt; Admins und Kundenberater dürfen ihn pro Auftragsposition
  überschreiben oder für Freitextpositionen eingeben. Die API validiert und
  persistiert diese Staff-Einzelpreise und verwendet sie bei der ausdrücklichen
  Vorschau; Freitextpositionen ohne Einzelpreis sind nicht automatisch
  kalkulierbar. Fahrtkosten außerhalb Münchens
  sind das Maximum aus dem zentralen Anfahrtstarif pro LKW-Anzahl (unabhängig
  von der Trägerzahl) und Kilometerpreis mal Entfernung und LKW-Anzahl; der
  Kilometerbetrag wird auf das nächste Vielfache von 5 EUR gerundet. In München
  gilt der zentrale Anfahrtstarif pro LKW-Anzahl. Der Rabatt gilt nur für den
  Basispreis. Fertige Positionen werden
  auf Cent gerundet und als Bruttobeträge summiert; die Rechnungsarithmetik
  bleibt davon getrennt. Die Positionskarte darf zusätzlich die
  Bruttosumme informativ mit fest 19 % in Netto und MwSt. aufteilen
  (`Netto = Brutto / 1,19`); diese Anzeige ändert weder Orders noch
  Rechnungssteuersätze.
- Staff-Aufträge dürfen ohne Entladestelle gespeichert werden; es gibt dafür
  kein separates Auftragsmerkmal. Die automatische Route verwendet die
  vorhandene Beladestelle bzw. Beladestellen als Stopps zwischen dem
  konfigurierten Standort und der Rückfahrt dorthin. Öffentliche Kundenaufträge
  benötigen weiterhin eine Entladestelle.
- Bei gesetzten Stunden ist `CatalogOffer.sum` der Basispreis; `hourPrice`
  beschreibt Folgestunden, erzeugt aber keine zusätzliche Arbeitsstunde.
  Ohne Stunden ist `basis.basePrice` der Festpreis und kein `CatalogOffer`
  erforderlich; Fahrtkosten gelten weiterhin. Konditionen, Mail und PDF
  enthalten dann keine Stundenhinweise. Die Personalposition nennt Träger und
  gegebenenfalls LKW 3,5t; bei Stunden zusätzlich Mindestabnahme und
  Folgestundenpreis, bis vier Stunden auch die maximale Abnahme (Stunden + 1).
  Ein maximales Umzugsgutvolumen wird dort nicht genannt.
- Halteverbotszonen kosten die Anzahl aktivierter Adressen mal `hvzPrice`.
  Mitarbeiterzahlen sind positive Ganzzahlen und dürfen über den
  Katalogvorschlägen liegen. Ab mehr als vier LKW wird die Anfahrt manuell
  gepflegt. Services und Packungen werden auch bei `show=false` für Staff
  angeboten; Preis-Snapshot und PDF-Katalogtabellen umfassen den gesamten
  Katalogstand zur Kalkulation. Packungen tragen den Hinweis „wird nach
  Verbrauch berechnet“. Manuelle Positionen mit Menge und Einzelpreis ergeben
  serverseitig den gerundeten Betrag; sie bleiben bei Neuberechnung erhalten.
- PDF und Angebotsmail nutzen gespeicherte Positionen. PDF-Preislisten nutzen
  den Snapshot; ohne Snapshot werden keine historischen Preise erfunden.
  Kopien übernehmen den Snapshot unverändert.
- Berechnete Positionen bleiben im Admin-Editor anpassbar. Erneutes Ersetzen
  vorhandener Positionen verlangt eine Bestätigung. Katalognormaländerungen
  ändern gespeicherte Preise nicht. Der serverseitige `pricingSnapshot` im
  bestehenden Order-JSON hält verwendete Katalog-/Tarifpreise, optionale
  positionsbezogene Staff-Einzelpreise und Berechnungsgrundlagen fest; die finalen Beträge liegen ausschließlich in den
  Auftragspositionen (intern `details.conditions`). Vorschau- und Katalogkonflikte liefern `409`. Orders ohne
  Snapshot bleiben bearbeitbar und werden nicht nachträglich neu bepreist.
- Preisrelevante fehlende Grundlagen, insbesondere eine unbekannte Entfernung
  für Nicht-München, blockieren nur die automatische Kalkulation. Manuelle
  Angebote und unvollständige Entwürfe bleiben möglich. Anonyme Requests
  können weder den Staff-Preisweg noch einen `pricingSnapshot` setzen.
- Öffentliche Katalogprojektionen sind getrennte, rate-limitierte GETs unter
  `/api/catalog/categories`, `/api/catalog/furniture`, `/api/catalog/offers`,
  `/api/catalog/packings`, `/api/catalog/services` und
  `/api/catalog/service-rates`. Packungen und Leistungen werden öffentlich nur
  ausgeliefert, wenn `show=true` ist. Die Admin-CRUD-Routen liegen getrennt unter
  `/api/admin/catalog/*`, verlangen eine abgeschlossene Admin-Session und geben
  nur explizit freigegebene DTO-Felder aus.
- Angebotskopie ist ein neuer Order-Datensatz mit neuer Nummer und nullable Ursprung-Relation. Die Kopie ist eigenständig; FK-Regeln dürfen keine anderen Orders löschen.
- `Order.edited` beschreibt die bestehende Bearbeitungsmarkierung, nicht „gesehen“: Kundeingang false, Kopie true, tatsächliche Änderung/erfolgreiche In-App-Mail true; Öffnen allein unverändert.
- `Order.archivedAt`/`purgeAt` bestimmen 60-Tage-Frist; Restore setzt Archivzustand zurück, Re-Archive startet Frist neu.
- `OrderImage` speichert Objekt-Key/Link-Metadaten. Order-Purge löscht nicht das GCS-Objekt.
- `Invoice` ist eigene Tabelle mit optionaler, für gesetzte Bezüge eindeutiger
  Beziehung zu einem Angebots-Order. Blanco-Rechnungen haben keinen Orderbezug.
  Sie enthält `orderNumberSnapshot`, `customerNameSnapshot`, Rechnungsnummer,
  Rechnungsadresse, Positionen, Fälligkeiten und fachliche Rechnungsfelder.
  Beim Order-Purge gilt `SET NULL` statt Cascade; Snapshots bleiben zum Suchen
  bis Invoice-Purge. Positionspreise sind Brutto inklusive des ausgewählten
  Rechnungssteuersatzes; die Rechnungssumme erhöht sie nicht nochmals um MwSt.
- Rechnungsnummer ist von DB-ID und Auftragsnummer getrennt; einstellbarer Nummernkreis, editierbar, DB-seitig eindeutig.
- `CreditNote` ist separater optionaler Beleg (höchstens einer je Rechnung;
  eindeutige frei gesetzte Geschäftsnummer wie im Bestand, kein erfundener
  initialer Gutschriftennummernwert). `ReminderEvent` hält Mahnungsdaten und
  einen erst bei erfolgreichem Versand zu setzenden `sentAt` fest. Beide
  Tabellen enthalten Rechnungsnummer-/Kunden-/Auftragsnummer-Snapshots;
  Rechnungs-Purge setzt ihre FK-Bezüge auf NULL, ohne sie vor ihrer eigenen
  Aufbewahrungsfrist zu löschen. Die Admin-Use-Cases und die UI (Rechnungseditor
  mit Tabs für Rechnung, Mahnstufen 1–3 und Gutschrift) sind umgesetzt.
- `Invoice`, `CreditNote` und `ReminderEvent` haben jeweils eigene Archiv-/Purge-Felder. Admins archivieren die Finanzdatensätze; Purge erfolgt einheitlich nach 30 Tagen, Restore ist bis dahin möglich.
- `OrderActivityEvent` enthält nur Objekt, Aktion, Zeitstempel und Benutzername;
  keine Feld-Diffs. Öffentliche Anfragen verwenden als Akteur `-`. Derzeitige
  Aktionen umfassen Anlage, Bearbeitung, Kopie, Archivierung, Wiederherstellung
  und Rechnungs-PDF-Export. Order-Purge entfernt seine Events.
- `EmailOutbox`/`EmailEvent` hält Retry-Zustand und erfolgreichen Versand inkl. Benutzer/Aktion/Zeitpunkt.
  `EmailEvent` bleibt als schlanker Verlaufsdatensatz auch nach dem Löschen der
  Outbox-Zeile erhalten (`outboxId` wird `NULL`); Mailinhalte werden nicht
  dauerhaft vorgehalten.
- Nur nachweislich nicht gesendete Mails sind automatisch wiederholbar.
  `UNKNOWN` blockiert Wiederholung; Recovery erfolgt operatorgestützt und
  protokolliert nach Providerabgleich. Statuschecks schicken keine Mailtexte
  und können keinen Versand auslösen. Fehlende Versandkennungen werden
  terminal als `NOT_QUEUED` gesperrt, um verspätete Originalrequests
  abzufangen (siehe `hostinger-mail-cron.md`).
- Auftragseigene Outbox-Inhalte und Mailereignisse werden beim Order-Purge
  ebenfalls gelöscht. Nicht auftragsgebundene Auth-Mails sind davon unabhängig.
  Erfolgreich versendete Outbox-Zeilen werden 24 Stunden nach `sentAt`
  entfernt; nicht eingereihte oder aufgelöste Zeilen nach 24 Stunden,
  abgelehnte nach 30 Tagen. `PENDING`, `FAILED`, `SENDING` und `UNKNOWN`
  bleiben bis zur Klärung stehen. Die zugehörigen `EmailEvent`-Verlaufszeilen
  überleben die Outbox-Löschung.
- Katalog-/Preisstammdaten werden manuell gepflegt.

## API-Sicherheitsgrenze

- `public` Router enthalten ausschließlich Endpunkte, die der Gastflow tatsächlich braucht.
- Der lange Formularflow erhält validierte Katalog-/Serviceprojektionen und kann eine Anfrage erstellen; er erhält niemals Order-Read-Zugriff.
- Einzige öffentliche Google-Ausnahme: `POST /api/customer-form/places/autocomplete` und
  `POST /api/customer-form/places/address` (DE/AT-Filter, Session-Token, Antwortprojektion auf
  `street`/`postalCode`/`city`, Rate-Limit, `Cache-Control: no-store`, manueller Fallback).
  Mit `scope: "address"` beschränkt der Autocomplete-Aufruf die Vorschläge auf Straßen, Adressen
  und Gebäude (`route`, `street_address`, `premise`); die Adressfelder des Kundenformulars nutzen das.
  Leere Teile eines Ergebnisses überschreiben keine bereits eingegebenen Felder.
  Kein generischer Google-Proxy, kein Place-Speicher, kein öffentlicher Order-Read.
- `admin` Router verlangen gültige Better-Auth-Session plus Rollen-/Capability-Check.
- Die Streckenberechnung unter `/api/admin/routes` (Depot → 1–4 Umzugsadressen → Depot,
  Kilometer gerundet in den ungespeicherten Entwurf; automatische Erst- und
  Adressänderungsberechnung über dieselbe Staff-API) ist
  ausschließlich authentifizierte Admin-API für Admin/Kundenberater. Direkt
  aufeinanderfolgende identische Adressen erzeugen einen Abschnitt mit 0 km/0 Min.;
  andere Abschnitte bleiben Teil der Google-Routenberechnung.
- Admin-only Finanzrouten liegen unter `/api/admin/invoices`; Kundenberater und
  öffentliche Clients erhalten keinen Finanzbeleg-Zugriff.
- CORS Origins kommen aus Runtime-Umgebung. Origin-Prüfung begrenzt Browserzugriff, ersetzt aber keine Auth.
- Better Auth Trusted Origins sind eine separate, engere Liste als CORS und umfassen nur Vega plus ausdrücklich eingerichtete lokale/Staging-Origin.
- Rate-Limits für öffentliche GET/POST/Upload-Anbahnung; Werte berücksichtigen das geprüfte Hostinger-Proxy-/IP-Verhalten.
- Server-Schema validiert jedes Eingabefeld, IDs, Zahlen/Preise, Arrays, Upload-Claims und Payload-Größen.
- Finanzdaten verlangen echte Kalenderdaten, endliche nichtnegative Zahlen
  und Beträge innerhalb der Datenbankgrenzen; auch Zeilen- und Gesamtsummen
  werden geprüft. Ausnahme: Rechnungs- und Gutschriftpositionen dürfen negative
  Einzelpreise haben, solange der Gesamtbetrag nichtnegativ bleibt (ADR 0005).
  Fehlerhafte JSON-Bodies liefern `400`, zu große `413`
  und nicht unterstützte Body-Encoding-/Charset-Angaben `415`, keine `500`.
- HTTP-Logs enthalten nur Methoden, bereinigte Pfade, Request-ID,
  Fehlerklasse/-kategorie, Fehlercodes/Status und explizit freigegebene,
  wertfreie Diagnosefelder, keine Query-Werte, Reset-Pfadtoken oder
  ungefilterten Error-Payloads.
- Keine Provider-API-Schlüssel, Mail-Tokens, GCS-Credentials oder Preise als allein browserseitige Wahrheit.

## Loader-/WordPress-Integration

- Die WordPress-Seite behält einen Script-Mountpoint/Loader; kein iframe.
- Der Loader auf Vega stellt absolute CSS-/JS-/API-Pfade zur Verfügung.
- Jede Formularversion liegt als eigenständige App unter `apps/customer-form/vN`.
  Das Deployment baut alle Versionen. Administratoren wählen unter Wartung
  genau eine aktive Version; der unveränderte Loader liest die Auswahl bei
  jedem Aufruf aus der Datenbank. Direkte Versionslinks bleiben öffentlich.
  Builds werden bei Änderungen ersetzt; alte Assets werden nicht archiviert.
- Der eingebettete Möbel-/Volumenrechner ist seit der ausdrücklichen Freigabe
  vom 2026-10-09 Teil des langen Formulars, kein eigenständiger neuer Flow.
- Formularoptionen stammen aus einer expliziten Safe-Projektion, nicht aus
  einem generischen öffentlichen Optionsendpunkt. Möbelvolumen wird beim
  Kundeneingang aus Katalog und gespeicherten Kartonvolumina serverseitig
  normalisiert. Fehlende Kartonvolumina und Anfragen ohne Möbel- oder
  Kartonangaben werden als unvollständiges Volumen gekennzeichnet, nicht als
  vollständig berechnete Nullwerte dargestellt.
- Loader-Basis und Hostnamen werden zur Laufzeit aufgelöst. Kein Hostname in Vite-Variablen, die in Clientassets gebündelt werden.
- CORS erlaubt nur die konfigurierte produktive WordPress-Origin und explizite nichtproduktive Test-Origin.
- Das WordPress-Plugin soll keine alten öffentlichen Order-/Options-REST-Routen in der neuen Integration weiterverwenden.

## Privacy/Retention und unbeaufsichtigte Tasks

| Objekt                                 | Verhalten                                                                                                                                                     |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Neue Anfrage                           | `edited=false`; bleibt aktiv, bis explizit archiviert                                                                                                         |
| Angebotskopie                          | eigenständiger Datensatz, eigene Nummer, `edited=true`                                                                                                        |
| Archivierter Auftrag/Kopie             | Restore-fähig; Purge nach 60 Tagen ab aktueller Archivierung                                                                                                  |
| Audit eines Auftrags                   | minimaler Aktionsdatensatz; zusammen mit Order-Purge entfernt                                                                                                 |
| Aggregierte Auftragsquellen            | Tageszahlen ohne Kundendaten; 24 Monate ab Auftragstag, auch nach Order-Purge. Root-/Kopie-Merkmal und Erfassungsmarker verbleiben nur am Auftrag. |
| GCS-Objekt                             | keine Order-Purge-Kaskade; Lifecycle nach 180 Tagen ab Upload                                                                                                 |
| Rechnung, Gutschrift, Mahnungsereignis | Admin-Archivierung und Restore; einheitlicher App-Purge 30 Tage nach Archivierung. Externe gesetzliche Archivierung bleibt Betreiberprozess und Go-live-Gate. |
| E-Mail-Outbox                          | Erfolgreich versendet: Zeile 24 h nach Versand löschen; abgebrochen/nicht eingereiht: 24 h; abgelehnt: 30 Tage. Mailtext und Anhänge abgelehnter Mails werden sofort geleert. `PENDING`/`FAILED`/`SENDING`/`UNKNOWN` bleiben bis zur Klärung. Verlauf bleibt über `EmailEvent`. |
| Invoice PDF                            | bei Bedarf aus aktuellem DB-Stand; nicht persistent in App/GCS                                                                                                |

Der Node-App-Prozess startet den Maintenance-Scheduler nach dem Serverstart.
Er führt alle 20 Minuten zwischen 05:00 und 23:00 Uhr Europe/Berlin
Archiv-Purges, fällige Mail-Retries und die Outbox-Aufbewahrung aus. Laufen mehrere App-Prozesse,
führt über einen Datenbank-Claim je Slot (`maintenanceSlot`) nur einer den
Lauf aus; `scripts/cron.js` bleibt als manueller Einstieg für Prüfungen
erhalten. Jeder Purge-Delete ist auf `archivedAt` und `purgeAt <= now`
beschränkt und damit idempotent; nach einem Teilfehler kann der nächste Lauf
sicher erneut gestartet werden. Es gibt keinen öffentlichen Purge-Endpunkt.

Die Quellenstatistik zählt Root-Aufträge nach Berliner Erstellungstag und
friert die Quelle bei der ersten Erfassung ein. Eine dauerhafte Kennzeichnung
verhindert die Zählung neuer Kopien nach dem Löschen ihres Ursprungs. Für
bestehende Orders zählt nur ein nachweisendes Anlageereignis ohne Kopieereignis.
Gelöschte oder nicht eindeutig erkennbare Altaufträge fehlen möglicherweise.
Aggregate und Erfassungsmarker werden transaktional aktualisiert. Der Lauf um
23:00 Uhr schließt den aktuellen Tag nicht ab; dessen letzte Stunde wird am
Folgetag erfasst. Verpasste Läufe werden im nächsten verfügbaren Scheduler-Slot
nachgeholt; bereits vor Erfassung gelöschte Orders sind nicht rekonstruierbar.
