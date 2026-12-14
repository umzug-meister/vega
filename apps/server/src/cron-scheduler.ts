import type { CronLogger } from "./cron-runner.js";

const CRON_INTERVAL_MS = 20 * 60 * 1000;
export const CRON_TIME_ZONE = "Europe/Berlin";

const START_HOUR = 5;
const END_HOUR_EXCLUSIVE = 23;

const berlinHourFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: CRON_TIME_ZONE,
  hour: "2-digit",
  hourCycle: "h23",
});

export interface CronSchedulerRuntime {
  now(): Date;
  schedule(callback: () => void, delayMs: number): { cancel(): void };
}

const defaultRuntime: CronSchedulerRuntime = {
  now: () => new Date(),
  schedule: (callback, delayMs) => {
    const timer = setTimeout(callback, delayMs);
    return { cancel: () => clearTimeout(timer) };
  },
};

export function isWithinCronWindow(now: Date): boolean {
  const hour = Number(berlinHourFormatter.format(now));
  return hour >= START_HOUR && hour < END_HOUR_EXCLUSIVE;
}

export function isStatisticsCronSlot(now: Date): boolean {
  return Number(berlinHourFormatter.format(now)) === 23 &&
    now.getUTCMinutes() === 0;
}

export function startCronScheduler(
  run: (slot: Date) => Promise<boolean>,
  log: CronLogger,
  runtime: CronSchedulerRuntime = defaultRuntime,
): () => void {
  let stopped = false;
  let inProgress = false;
  let timer: { cancel(): void } | undefined;

  log("cron-scheduler-started", {
    intervalMinutes: CRON_INTERVAL_MS / 60_000,
    timeZone: CRON_TIME_ZONE,
    windowStart: "05:00",
    windowEndExclusive: "23:00",
  });

  const scheduleNext = (): void => {
    const now = runtime.now().getTime();
    const nextBoundary =
      (Math.floor(now / CRON_INTERVAL_MS) + 1) * CRON_INTERVAL_MS;
    timer = runtime.schedule(() => {
      timer = undefined;
      if (stopped) return;

      const scheduledAt = runtime.now();
      scheduleNext();
      const slot = new Date(Math.round(scheduledAt.getTime() / CRON_INTERVAL_MS) * CRON_INTERVAL_MS);
      if (!isWithinCronWindow(slot) && !isStatisticsCronSlot(slot)) return;

      if (inProgress) {
        log("cron-scheduler-skipped", {
          reason: "previous-run-still-active",
          scheduledAt: scheduledAt.toISOString(),
        });
        return;
      }

      inProgress = true;
      // Round to the nearest boundary so slightly early or late timers in different processes agree on the slot.
      void Promise.resolve()
        .then(() => run(slot))
        .catch((error: unknown) => {
          const errorName =
            error instanceof Error &&
            /^[A-Za-z][A-Za-z0-9_.]{0,79}$/u.test(error.name)
              ? error.name
              : undefined;
          log("cron-scheduler-failed", {
            code: "CRON_RUN_FAILED",
            ...(errorName ? { errorName } : {}),
          });
        })
        .finally(() => {
          inProgress = false;
        });
    }, nextBoundary - now);
  };

  scheduleNext();

  return () => {
    stopped = true;
    timer?.cancel();
    timer = undefined;
  };
}
