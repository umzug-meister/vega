# ADR 0003: WordPress-Loader und minimale öffentliche API

- **Status:** Akzeptiert
- **Datum:** 2026-10-05

## Kontext

Die öffentliche Website bleibt WordPress. Das aktuelle Formular wird als Script/CSS eingebettet, nicht in einem iframe. Der künftige Loader liegt auf der Vega-Node-App. Kunden müssen Services/Katalogdaten lesen und Anfragen absenden können, dürfen aber keine Kunden-/Auftragsdaten lesen.

## Entscheidung

- WordPress ruft den Vega-Loader auf; der Loader stellt absolute Asset-/API-Pfade bereit.
- Nur der lange deutsche Umzugsflow bleibt; Express- und eigenständiger
  Möbellistenflow entfallen. **Änderung vom 2026-10-09 auf ausdrückliche
  Freigabe:** Der in das lange Formular eingebettete Möbel-/Volumenrechner
  wird für die gewünschte Legacy-Übernahme ebenfalls portiert.
- Public API beschränkt sich auf Safe Catalog GET und Order POST (plus begrenzte Upload-Anbahnung).
- Enge Ausnahme: öffentlicher Places-Proxy nur für die zwei Aktionen
  `POST /api/customer-form/places/autocomplete` und `POST /api/customer-form/places/address`
  (DE/AT-Vorschläge, danach genau `street`/`postalCode`/`city`; rate-limitiert, `Cache-Control: no-store`,
  manueller Fallback; kein generischer Google-Proxy, kein Place-/Order-Speicher, kein öffentlicher Order-Read).
  **Ergänzung vom 2026-12-06:** Adressfelder senden `scope: "address"` und erhalten nur Vorschläge
  vom Typ Straße, Adresse oder Gebäude (`route`, `street_address`, `premise`). Ohne `scope` bleiben
  alle Vorschlagstypen erlaubt. Leere Teile eines Ergebnisses überschreiben keine bereits
  eingegebenen Felder. Dasselbe gilt für den authentifizierten Admin-Proxy unter `/api/admin/places`.
- Admin-Streckenberechnung ist authentifizierte Admin-API unter `/api/admin/routes`
  (`GET /config`, `POST /distance`; Depot-Rundreise ab Betriebsstandort). Die
  Erstberechnung startet automatisch nach dem Laden der Konfiguration, eine
  geänderte, vollständige Adresse löst beim Verlassen des Felds eine
  Neuberechnung aus; einen separaten Berechnen-Button gibt es nicht.
- CORS-Allowlist, Rate-Limits, Schema-/Payloadprüfung und API-seitige Freigabe projektspezifischer DTOs.
- Kein Honeypot/CAPTCHA zum Start.
- Hostnamen werden nicht in Frontend-Builds fest codiert.

## Folgen

- WordPress bleibt erforderlich, aber nur als CMS-/Embed-Schicht.
- CORS wird nicht als Sicherheitsgrenze behandelt.
- Vor Umsetzung ist der Loader mit WordPress/Hostinger Routing und der Origin-Allowlist zu verifizieren.

## Formularversionen

Formularversionen werden getrennt unter `apps/customer-form/vN` gepflegt und
gemeinsam deployt. Die aktive Version wird von Administratoren in der Wartung
gewählt und bei jedem Loader-Aufruf aus der Datenbank gelesen; direkte
Versionslinks bleiben öffentlich. Änderungen überschreiben den jeweiligen
Build. Für alte, zwischengespeicherte Asset-URLs gibt es keinen Redirect und
keine Archivierung; deren Behandlung erfolgt separat.

Die V2 beginnt mit einer Auswahl zwischen schneller Kostenschätzung und
detailliertem Angebot. Das detaillierte Angebot öffnet das bestehende lange
Formular. Im Verpackungsschritt sind die Artikel immer sichtbar; gewählte
Mengen werden als Verpackungspositionen übermittelt. Ohne Auswahl wird kein
Verpackungsbedarf gemeldet. Beim Wechsel zwischen den beiden V2-Wegen werden
gemeinsame Kontakt-, Termin-, Adress- und Leistungsangaben sowie Freitext und
Datenschutzbestätigung im laufenden Formular synchronisiert. Die jeweils
eigenständigen Angaben bleiben im jeweiligen Entwurf erhalten; es erfolgt keine
dauerhafte Speicherung im Browser. Die einseitige schnelle Kostenschätzung verwendet denselben
öffentlichen Order-POST mit dem explizit validierten Kennzeichen `schnell`.
Sie benötigt vollständige Adressen, Stockwerke, Aufzugauswahl, Zimmerzahl,
qualitative Möbelmenge, Kartonbereich, Termin, Vor- und Nachname, die gewählte
Kontaktart und die Datenschutzbestätigung. E-Mail ist standardmäßig gewählt
und erfordert eine E-Mail-Adresse; bei WhatsApp ist eine Telefonnummer
erforderlich. Im Formular ist nur das gewählte Kontaktfeld sichtbar; Eingaben
bleiben beim Wechsel erhalten, aber nur das gewählte Kontaktfeld wird
übermittelt. Die Kontaktwahl ist im Admin-Auftrag sichtbar. Der lange Anfragevertrag bleibt
unverändert; andere öffentliche Quellen werden weiterhin serverseitig auf
`umzugruckzuck.de` gesetzt. Die Terminauswahl entspricht dem langen Formular.
Möbelmenge, Kartonbereich, Aufzugangaben sowie Montageangaben
bleiben als strukturierte Angaben im Order-Snapshot erhalten. Sie werden nicht
in exakte Volumina oder Kartonzahlen umgerechnet. Die Aufzugauswahl entspricht
dem langen Formular und speichert den gewählten Aufzugstyp sowie das dazu
passende Ja/Nein. Für ältere Schnell-Anfragen ohne Aufzugstyp bleibt das
Ja/Nein unverändert erhalten. Das
Umzugsvolumen wird zunächst als unvollständig markiert. Eine Neuberechnung im
Admin kann es als vollständig markieren, wenn die Vollständigkeit ausdrücklich
bestätigt wird, eine Liste oder Kartonzahlen vorliegen und alle erfassten
Positionen ein Volumen haben. Eine nur als
Ja/Nein angegebene Aufzugsausstattung wird nicht als Aufzugstyp ausgegeben;
der unbekannte Typ bleibt im Admin als nicht angegeben erkennbar. Küchenbreite, Betten und
Schrankbreite beim Abbau verwenden dieselben Felder wie das lange Formular.
Für schwere Gegenstände stehen Klavier und Tresor als Auswahl mit jeweils einem
Stück zur Verfügung.
Weitere Gegenstände können wie im langen Formular mit Bezeichnung, Maßen,
Gewicht und Anzahl erfasst und übermittelt werden. Nicht ausgewählte Vorgaben
und ausgeblendete Angaben bei „Nein“ werden nicht übermittelt.
Die Montage wird beim Einzug abgefragt. Für beim Abbau angegebene Betten und
Schrankbreiten können die gleichen Angaben einzeln für die Montage ausgewählt
werden; Küchen sind ausgeschlossen. Ausgewählte Angaben und zusätzlicher
Freitext werden gemeinsam als Montagebeschreibung gespeichert. Leistungen verwenden die bestehenden
Order-Felder. Fotos und Möbellisten
können im schnellen Formular nicht hinzugefügt werden; weitere Details sind
als Freitext möglich. Ohne konfigurierte Erfolgs-URL zeigt die Bestätigung die
vergebene Anfragenummer prominent sowie optional Links zum Nachreichen von
Details, Fotos oder Möbellisten per E-Mail und WhatsApp. Die Links enthalten
eine vorbereitete Nachricht mit Anfragenummer; der Kunde entscheidet selbst
über Versand und Anhänge. Jeder Link erscheint nur bei konfiguriertem
Empfänger. Bei konfigurierter Erfolgs-URL erfolgt stattdessen die Weiterleitung.
Termine und der Beginn eines Zeitraums dürfen bei öffentlichen Schnell-Anfragen
nicht vor dem heutigen Datum in der Zeitzone Europe/Berlin liegen. Eine automatische
Preisberechnung ist nicht freigegeben.

## Lokaler Umsetzungsstand (2026-10-09)

Der Loader `/customer-form/loader.js` liest die Vite-Manifestdatei und liefert
absolute JS-/CSS-/API-Pfade aus der Server-Runtime. Das Formular verwendet einen
eigenen Mountpoint und scoped MUI-Basisstile, kein iframe und keinen globalen
CSS-Reset für die WordPress-Seite. Die explizite Projektion unter
`/api/customer-form/config` enthält Datenschutz-/Erfolgs-/Kartonrechner-Links,
Kartonvolumina, Verfügbarkeitsflags sowie den ausdrücklich freigegebenen
Firmenempfänger und die öffentliche WhatsApp-Nummer; Standort,
Absenderdaten und Providerzugänge bleiben davon ausgeschlossen.

## Ergänzung Google-Maps (2026-10-11)

Die einzige öffentliche Google-Ausnahme sind die zwei Places-Aktionen unter
`/api/customer-form/places/*` (Autocomplete-Vorschläge ab 3 Zeichen mit
DE/AT-Filter und Session-Token, danach Adressdetails projiziert auf
`street`/`postalCode`/`city`). Beide sind rate-limitiert, senden
`Cache-Control: no-store` und geben weder API-Schlüssel noch
Google-Rohantworten, Betriebsadresse oder Mitarbeiterdaten aus. Fällt der
Provider aus oder fehlt der Key (`503`/`502`), bleibt die manuelle Eingabe
voll möglich; die eingereichte Adresse wird serverseitig unabhängig validiert.
Die Streckenberechnung (`/api/admin/routes/*`) ist ausschließlich
authentifizierte Admin-API für Admin/Kundenberater mit abgeschlossener
2FA-Session: Depot → 1–4 Umzugsadressen → Depot (bei Staff-Aufträgen ohne
Entladestelle genügt eine Beladestelle),
gerundet auf ganze Kilometer in den ungespeicherten Entwurf. Ein einziger
serverseitiger `GOOGLE_MAPS_API_KEY` deckt Places API (New) und Routes API ab
(bewusste Betreiberentscheidung: gemeinsame Quoten, keine getrennte Rotation).
Unmittelbar aufeinanderfolgende gleiche Adressen werden vor dem Provideraufruf
zusammengefasst und nachher als Null-Kilometer-/Null-Minuten-Abschnitt
wiederhergestellt; die übrigen Streckenabschnitte werden normal berechnet.
Der echte Google-/Hostinger-Provider-Proof bleibt offen.

## Ergänzung automatische Streckenberechnung (2026-10-17)

Der bisherige explizite Klick ist nicht mehr die einzige Auslösung. Sobald
Auftragsentwurf und Konfiguration geladen sind (`GET /api/admin/routes/config`),
berechnet die Admin-Oberfläche einmal automatisch, wenn der Betriebsstandort
gesetzt, Google-Routes verfügbar, die Routenstopps vollständig und noch keine
manuelle oder berechnete Entfernung vorliegt. Vollständig leere
Be-/Entladestellen werden ignoriert; jede teilweise ausgefüllte Adresse braucht
mindestens Straße oder Ort, und mindestens eine Adresse muss vorhanden sein.
Ein bereits vorhandener manueller oder
berechnete Kilometerwert wird beim Öffnen nicht überschrieben. Ändert der
Mitarbeiter Straße, PLZ oder Ort einer aktiven Adresse, wird die Route beim
Verlassen des Felds neu berechnet, sobald die Routenstopps vollständig sind. Die Postleitzahl ist für Mitarbeiter
optional; auch ein ausschließlich eingetragener Ort wird als Routenstopp
verwendet. Unveränderte Blurs und Änderungen an nicht routenrelevanten Feldern
lösen keine Anfrage aus. Laufende Berechnungen werden bei einer neueren
Adressversion abgebrochen, veraltete Antworten ignoriert. Fehlender Key,
fehlender Betriebsstandort oder eine teilweise ausgefüllte Adresse ohne Straße und Ort setzen die Automatik
aus, ohne die manuelle Eingabe zu blockieren; Providerfehler zeigen einen
Fehler, ohne den zuletzt gespeicherten Kilometerwert zu löschen. Eine erneute
Berechnung erfolgt bei der nächsten Adressänderung; einen separaten Button gibt
es nicht. Browser rufen
Google weiterhin nie direkt auf; der Schlüssel bleibt in der Server-Runtime.
