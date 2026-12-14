import assert from "node:assert/strict";
import test from "node:test";
import { runCron, type CronLogFields } from "../src/cron-runner.js";

test("cron logs only start and one overall result on success", async () => {
  const logs: Array<{ event: string; fields: CronLogFields }> = [];

  const ok = await runCron(
    {
      archive: async () => ({ orders: 2, invoices: 0, creditNotes: 0, reminderEvents: 1 }),
      mail: async () => ({ sent: 1, failed: 0, unknown: 0, purged: 5, limit: 25 }),
    },
    (event, fields = {}) => logs.push({ event, fields }),
  );

  assert.equal(ok, true);
  assert.deepEqual(logs.map((entry) => entry.event), ["cron-start", "cron-result"]);

  const start = logs[0];
  assert.equal(start?.fields.node, process.version);
  assert.equal(start?.fields.cwd, process.cwd());

  const result = logs.at(-1);
  assert.equal(result?.fields.ok, true);
  assert.equal(typeof result?.fields.durationMs, "number");
  assert.deepEqual(result?.fields.archive, {
    orders: 2,
    invoices: 0,
    creditNotes: 0,
    reminderEvents: 1,
  });
  assert.deepEqual(result?.fields.mail, {
    sent: 1,
    failed: 0,
    unknown: 0,
    purged: 5,
    limit: 25,
  });
});

test("cron logs safe diagnostics and continues after a failed phase", async () => {
  const logs: Array<{ event: string; fields: CronLogFields }> = [];
  const error = Object.assign(new Error("secret database password leaked"), {
    code: "P2002",
  });

  const ok = await runCron(
    {
      archive: async () => {
        throw error;
      },
      mail: async () => ({ sent: 0, failed: 0, unknown: 0, purged: 0, limit: 25 }),
    },
    (event, fields = {}) => logs.push({ event, fields }),
  );

  assert.equal(ok, false);
  const failure = logs.find((entry) => entry.event === "archive-maintenance-failed");
  assert.deepEqual(failure?.fields, {
    code: "ARCHIVE_MAINTENANCE_FAILED",
    errorName: "Error",
    errorCode: "P2002",
  });
  assert.equal(
    JSON.stringify(logs).includes("secret database password leaked"),
    false,
  );
  assert.deepEqual(logs.map((entry) => entry.event), ["cron-start", "archive-maintenance-failed", "cron-result"]);

  const result = logs.at(-1);
  assert.equal(result?.event, "cron-result");
  assert.equal(result?.fields.ok, false);
  assert.deepEqual(result?.fields.mail, { sent: 0, failed: 0, unknown: 0, purged: 0, limit: 25 });
});

test("scheduled maintenance runs only in the process that claims the slot", async () => {
  const { runScheduledMaintenanceCron } = await import("../src/cron-job.js");
  const slot = new Date("2026-12-03T21:00:00.000Z");
  const logs: Array<{ event: string; fields: CronLogFields }> = [];
  let runs = 0;
  const run = async () => { runs += 1; return true; };
  const log = (event: string, fields: CronLogFields = {}) => logs.push({ event, fields });

  assert.equal(await runScheduledMaintenanceCron(slot, log, async () => true, run, async () => false), true);
  assert.equal(runs, 1);
  assert.equal(logs.length, 0);

  assert.equal(await runScheduledMaintenanceCron(slot, log, async () => false, run, async () => false), true);
  assert.equal(runs, 1);
  assert.deepEqual(logs.map((entry) => entry.event), ["cron-slot-claimed-elsewhere"]);
  assert.equal(logs[0]?.fields.slot, slot.toISOString());
});

test("23:00 statistics runs without mail and archive; failures do not block maintenance", async () => {
  const { runScheduledMaintenanceCron } = await import("../src/cron-job.js");
  let maintenance = 0;
  const logs: string[] = [];
  const run = async () => { maintenance++; return true; };
  const log = (event: string) => { logs.push(event); };
  assert.equal(await runScheduledMaintenanceCron(
    new Date("2026-12-03T22:00:00Z"), log, async () => true, run, async () => true,
  ), true);
  assert.equal(maintenance, 0);
  assert.equal(await runScheduledMaintenanceCron(
    new Date("2026-12-04T04:00:00Z"), log, async () => true, run, async () => { throw new Error("failure"); },
  ), false);
  assert.equal(maintenance, 1);
  assert.ok(logs.includes("order-source-statistics-failed"));
});

test("a delayed scheduler collects up to the actual execution time", async () => {
  const { runScheduledMaintenanceCron } = await import("../src/cron-job.js");
  const before = Date.now();
  let capturedAt = 0;
  await runScheduledMaintenanceCron(
    new Date("2026-01-01T22:00:00Z"), () => undefined, async () => true,
    async () => true, async (now) => { capturedAt = now.getTime(); return true; },
  );
  assert.ok(capturedAt >= before);
});
