import { prisma } from "./prisma.js";
import { loadConfig } from "./config.js";
import { createConfiguredMailService } from "./mail/configured-mail-service.js";
import { resolveMaintenanceLimit, runMailMaintenance } from "./mail/mail-maintenance.js";
import { runArchiveMaintenance } from "./maintenance/archive-maintenance.js";
import { runCron, type CronLogger } from "./cron-runner.js";
import { isWithinCronWindow } from "./cron-scheduler.js";
import { collectOrderSourceStatistics } from "./maintenance/order-source-statistics.js";

const cronLog = createLogger("cron");
export const logCronEvent: CronLogger = (event, fields = {}) => {
  const level = event.endsWith("-failed") || fields.ok === false ? "error"
    : event === "cron-scheduler-skipped" ? "warn" : "info";
  cronLog[level]({ ...fields, event });
};

export function runMaintenanceCron(log: CronLogger = logCronEvent): Promise<boolean> {
  const runId = randomUUID();
  return runCron(
    {
      archive: () => runArchiveMaintenance(new Date()),
      mail: async () => {
        const config = loadConfig();
        const mailService = createConfiguredMailService(config);
        if (!mailService) throw new Error("Mail transport is not configured.");

        const limit = resolveMaintenanceLimit(process.env.MAIL_MAINTENANCE_LIMIT);
        const result = await runMailMaintenance(mailService, limit);
        return { ...result, limit };
      },
    },
    (event, fields) => log(event, { ...fields, runId }),
  );
}

export async function disconnectCronDatabase(): Promise<void> {
  await prisma.$disconnect();
}

/** Scheduler entry: runs a slot only in the app process that claims it in the database. */
export async function runScheduledMaintenanceCron(
  slot: Date,
  log: CronLogger = logCronEvent,
  claim: (slot: Date) => Promise<boolean> = claimMaintenanceSlot,
  run: (log: CronLogger) => Promise<boolean> = runMaintenanceCron,
  collect: (now: Date) => Promise<boolean> = collectOrderSourceStatistics,
): Promise<boolean> {
  if (!(await claim(slot))) {
    log("cron-slot-claimed-elsewhere", { slot: slot.toISOString(), pid: process.pid });
    return true;
  }
  let statisticsOk = true;
  try {
    const updated = await collect(new Date(Math.max(slot.getTime(), Date.now())));
    if (updated) log("order-source-statistics-completed", { slot: slot.toISOString() });
  } catch {
    statisticsOk = false;
    log("order-source-statistics-failed", { code: "ORDER_SOURCE_STATISTICS_FAILED" });
  }
  const maintenanceOk = isWithinCronWindow(slot) ? await run(log) : true;
  return statisticsOk && maintenanceOk;
}
import { randomUUID } from "node:crypto";
import { createLogger } from "@vega/logging";
import { claimMaintenanceSlot } from "./maintenance/maintenance-slot.js";
