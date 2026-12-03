import { prisma } from "./prisma.js";
import { loadConfig } from "./config.js";
import { createConfiguredMailService } from "./mail/configured-mail-service.js";
import { resolveMaintenanceLimit, runMailMaintenance } from "./mail/mail-maintenance.js";
import { runArchiveMaintenance } from "./maintenance/archive-maintenance.js";
import { runCron, type CronLogger } from "./cron-runner.js";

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
      archive: (onProgress) =>
        runArchiveMaintenance(new Date(), undefined, onProgress),
      mail: async (onProgress) => {
        const config = loadConfig();
        const mailService = createConfiguredMailService(config);
        if (!mailService) throw new Error("Mail transport is not configured.");

        const limit = resolveMaintenanceLimit(process.env.MAIL_MAINTENANCE_LIMIT);
        const result = await runMailMaintenance(
          mailService,
          limit,
          undefined,
          onProgress,
        );
        return { ...result, limit };
      },
    },
    (event, fields) => log(event, { ...fields, runId }),
  );
}

export async function disconnectCronDatabase(): Promise<void> {
  await prisma.$disconnect();
}
import { randomUUID } from "node:crypto";
import { createLogger } from "@vega/logging";
