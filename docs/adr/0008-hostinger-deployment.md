# ADR 0008: Verwaltete Hostinger Node.js-App

- **Status:** Akzeptiert
- **Datum:** 2026-10-05

## Entscheidung

Die App läuft als verwaltete Node.js-Web-App bei Hostinger mit Node 24 LTS, einer Express-Instanz und Hostinger MySQL. Hostnames, Auth-URLs, CORS Origins und Geheimnisse werden zur Laufzeit konfiguriert, nicht in Vite-Builds eingebrannt.

Der Node-App-Prozess verarbeitet Order-Purges nach 60 Tagen, Finanzbeleg-Purges nach 30 Tagen sowie Mail-Retries über einen internen Scheduler. Betreiber verwaltet Backups, initiale Katalogpflege und finalen Go-live. Provider- und Archivzugänge werden ausschließlich über serverseitige Runtime-Umgebungsvariablen bereitgestellt.

### Ergänzung vom 2026-12-03

Der Scheduler startet mit dem Express-Prozess und läuft alle 20 Minuten
zwischen 05:00 und 23:00 Uhr Europe/Berlin. Ein separater Hostinger-Cronjob ist
nicht erforderlich. `scripts/cron.js` bleibt für
manuelle Prüfungen verfügbar.

### Ergänzung vom 2026-12-03 (Mehrere Prozesse)

Hostingers LiteSpeed-Runner hat in Produktion zwei App-Prozesse gestartet,
die denselben Slot parallel ausführten. Jeder geplante Slot wird daher vor dem
Lauf per Primärschlüssel in `maintenanceSlot` beansprucht; nur der erfolgreiche
Prozess führt ihn aus. Die Sperre ist an den Slot gebunden, nicht an eine
Datenbanksitzung, und funktioniert damit unabhängig vom Prisma-Connection-Pool.
Der manuelle CLI-Lauf beansprucht keinen Slot.

## Verifikation

Hostinger dokumentiert Node 24.x für unterstützte Webhosting-Tarife. Die konkrete App muss trotzdem im tatsächlichen Tarif mit App-Start, Migrationslauf und Scheduler-Ausführung samt Log-Nachweis bewiesen werden.

- https://www.hostinger.com/support/how-to-select-the-node-js-version-for-your-application/
- https://www.hostinger.com/support/how-to-deploy-a-nodejs-website-in-hostinger/

## Folgen

- Der Node-Prozess muss dauerhaft laufen; seine Scheduler-Logs werden im
  Hostinger-App-Log geprüft.
- Deployment-/Rollback-Prozess und Backup-Prozess werden dokumentiert; Backup-Automatisierung wird nicht in die Anwendung eingebaut.
