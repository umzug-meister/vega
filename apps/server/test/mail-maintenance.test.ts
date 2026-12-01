import assert from "node:assert/strict";
import test from "node:test";
import { MAIL_MAINTENANCE_DEFAULT_LIMIT, resolveMaintenanceLimit, runMailMaintenance } from "../src/mail/mail-maintenance.js";
import type { MailService } from "../src/mail/mail-service.js";

test("maintenance limit falls back to the default and is capped", () => {
  assert.equal(resolveMaintenanceLimit(undefined), MAIL_MAINTENANCE_DEFAULT_LIMIT);
  assert.equal(resolveMaintenanceLimit("10"), 10);
  assert.equal(resolveMaintenanceLimit("0"), MAIL_MAINTENANCE_DEFAULT_LIMIT);
  assert.equal(resolveMaintenanceLimit("nope"), MAIL_MAINTENANCE_DEFAULT_LIMIT);
  assert.equal(resolveMaintenanceLimit("10000"), 200);
});

test("mail maintenance delegates to the due-delivery run without touching mail content", async () => {
  const calls: Array<{ limit: number }> = [];
  const progress: Array<{ processed: number; total: number; sent: number; failed: number }> = [];
  const fakeService = {} as MailService;
  const result = await runMailMaintenance(
    fakeService,
    10,
    async (_service, limit, onProgress) => {
      calls.push({ limit });
      onProgress?.({ processed: 1, total: 2, sent: 1, failed: 0 });
      return { sent: 2, failed: 1, unknown: 3 };
    },
    (entry) => progress.push(entry),
  );
  assert.deepEqual(result, { sent: 2, failed: 1, unknown: 3 });
  assert.deepEqual(calls, [{ limit: 10 }]);
  assert.deepEqual(progress, [{ processed: 1, total: 2, sent: 1, failed: 0 }]);
});
