import assert from "node:assert/strict";
import test from "node:test";
import { setImmediate } from "node:timers/promises";
import {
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

test("scheduler aligns to twenty-minute boundaries and includes the statistics slot at 23:00", async () => {
  let now = new Date("2026-12-03T03:59:00.000Z");
  let runs = 0;
  const slots: string[] = [];
  const scheduled: Array<{ callback: () => void; delayMs: number }> = [];
  const runtime: CronSchedulerRuntime = {
    now: () => now,
    schedule: (callback, delayMs) => {
      scheduled.push({ callback, delayMs });
      return { cancel: () => undefined };
    },
  };

  const stop = startCronScheduler(
    async (slot) => {
      runs += 1;
      slots.push(slot.toISOString());
      return true;
    },
    () => undefined,
    runtime,
  );

  assert.equal(scheduled[0]?.delayMs, 60_000);
  now = new Date("2026-12-03T04:00:00.000Z");
  scheduled[0]?.callback();
  await setImmediate();
  assert.equal(runs, 1);
  assert.equal(scheduled[1]?.delayMs, 20 * 60_000);

  now = new Date("2026-12-03T04:20:00.000Z");
  scheduled[1]?.callback();
  await setImmediate();
  assert.equal(runs, 2);

  now = new Date("2026-12-03T21:40:00.000Z");
  scheduled[2]?.callback();
  await setImmediate();
  assert.equal(runs, 3);
  assert.equal(scheduled[3]?.delayMs, 20 * 60_000);

  now = new Date("2026-12-03T22:00:00.000Z");
  scheduled[3]?.callback();
  await setImmediate();
  assert.equal(runs, 4);
  assert.deepEqual(slots, [
    "2026-12-03T04:00:00.000Z",
    "2026-12-03T04:20:00.000Z",
    "2026-12-03T21:40:00.000Z",
    "2026-12-03T22:00:00.000Z",
  ]);
  stop();
});

test("slightly early or late timers in different processes report the same slot", async () => {
  const slots: string[] = [];
  for (const firedAt of ["2026-12-03T10:19:59.950Z", "2026-12-03T10:20:00.120Z"]) {
    let callback: (() => void) | undefined;
    const stop = startCronScheduler(
      async (slot) => {
        slots.push(slot.toISOString());
        return true;
      },
      () => undefined,
      {
        now: () => new Date(firedAt),
        schedule: (next) => {
          callback ??= next;
          return { cancel: () => undefined };
        },
      },
    );
    callback?.();
    await setImmediate();
    stop();
  }
  assert.deepEqual(slots, ["2026-12-03T10:20:00.000Z", "2026-12-03T10:20:00.000Z"]);
});
