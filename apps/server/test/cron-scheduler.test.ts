import assert from "node:assert/strict";
import test from "node:test";
import {
  CRON_INTERVAL_MS,
  isWithinCronWindow,
  startCronScheduler,
  type CronSchedulerRuntime,
} from "../src/cron-scheduler.js";

test("cron window follows Berlin time across standard and daylight saving time", () => {
  assert.equal(isWithinCronWindow(new Date("2026-01-15T03:59:00.000Z")), false);
  assert.equal(isWithinCronWindow(new Date("2026-01-15T04:00:00.000Z")), true);
  assert.equal(isWithinCronWindow(new Date("2026-01-15T21:59:00.000Z")), true);
  assert.equal(isWithinCronWindow(new Date("2026-01-15T22:00:00.000Z")), false);

  assert.equal(isWithinCronWindow(new Date("2026-07-15T02:59:00.000Z")), false);
  assert.equal(isWithinCronWindow(new Date("2026-07-15T03:00:00.000Z")), true);
  assert.equal(isWithinCronWindow(new Date("2026-07-15T20:59:00.000Z")), true);
  assert.equal(isWithinCronWindow(new Date("2026-07-15T21:00:00.000Z")), false);
});

test("scheduler aligns to five-minute boundaries and runs only inside the window", async () => {
  let now = new Date("2026-12-03T03:59:00.000Z");
  let runs = 0;
  const scheduled: Array<{ callback: () => void; delayMs: number }> = [];
  const runtime: CronSchedulerRuntime = {
    now: () => now,
    schedule: (callback, delayMs) => {
      scheduled.push({ callback, delayMs });
      return { cancel: () => undefined };
    },
  };

  const stop = startCronScheduler(
    async () => {
      runs += 1;
      return true;
    },
    () => undefined,
    runtime,
  );

  assert.equal(scheduled[0]?.delayMs, 60_000);
  now = new Date("2026-12-03T04:00:00.000Z");
  scheduled[0]?.callback();
  await Promise.resolve();
  assert.equal(runs, 1);
  assert.equal(scheduled[1]?.delayMs, CRON_INTERVAL_MS);

  now = new Date("2026-12-03T22:00:00.000Z");
  scheduled[1]?.callback();
  assert.equal(runs, 1);
  stop();
});
