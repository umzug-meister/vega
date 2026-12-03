import assert from "node:assert/strict";
import test from "node:test";
import { runCron, type CronLogFields } from "../src/cron-runner.js";

test("cron logs only start and one overall result on success", async () => {
  const logs: Array<{ event: string; fields: CronLogFields }> = [];

  const ok = await runCron(
    {
      archive: async () => ({ orders: 2, invoices: 0, creditNotes: 0, reminderEvents: 1 }),
      mail: async () => ({ sent: 1, failed: 0, unknown: 0, limit: 25 }),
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
      mail: async () => ({ sent: 0, failed: 0, unknown: 0, limit: 25 }),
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
  assert.deepEqual(result?.fields.mail, { sent: 0, failed: 0, unknown: 0, limit: 25 });
});
