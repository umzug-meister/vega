import assert from "node:assert/strict";
import test from "node:test";
import { runCron, type CronLogFields } from "../src/cron-runner.js";

test("cron logs start, progress, phase results and an overall result", async () => {
  const logs: Array<{ event: string; fields: CronLogFields }> = [];

  const ok = await runCron(
    {
      archive: async (onProgress) => {
        onProgress({ step: "reminder-events", deleted: 1 });
        onProgress({ step: "orders", deleted: 2 });
        return { orders: 2, invoices: 0, creditNotes: 0, reminderEvents: 1 };
      },
      mail: async (onProgress) => {
        onProgress({ processed: 1, total: 2, sent: 1, failed: 0 });
        return { sent: 1, failed: 0, unknown: 0, limit: 25 };
      },
    },
    (event, fields = {}) => logs.push({ event, fields }),
  );

  assert.equal(ok, true);
  assert.deepEqual(
    logs.map((entry) => entry.event),
    [
      "cron-start",
      "cron-step",
      "archive-maintenance-progress",
      "archive-maintenance-progress",
      "archive-maintenance",
      "cron-step",
      "mail-maintenance-progress",
      "mail-maintenance",
      "cron-result",
    ],
  );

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
  assert.ok(logs.some((entry) => entry.event === "mail-maintenance"));

  const result = logs.at(-1);
  assert.equal(result?.event, "cron-result");
  assert.equal(result?.fields.ok, false);
});
