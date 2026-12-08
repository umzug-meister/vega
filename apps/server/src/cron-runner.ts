import type { ArchiveMaintenanceResult } from "./maintenance/archive-maintenance.js";
import type { MailMaintenanceRunResult } from "./mail/mail-maintenance.js";
import { isSafeDiagnosticCode } from "./error-diagnostics.js";

export type CronLogFields = Record<string, unknown>;
export type CronLogger = (event: string, fields?: CronLogFields) => void;

export interface CronDependencies {
  archive: () => Promise<ArchiveMaintenanceResult>;
  mail: () => Promise<MailMaintenanceRunResult & { limit: number }>;
}

/** Runs both maintenance phases, logs start, failures and one result line, and reports overall success. */
export async function runCron(
  dependencies: CronDependencies,
  log: CronLogger,
): Promise<boolean> {
  const startedAt = Date.now();
  let failed = false;
  let archive: ArchiveMaintenanceResult | null = null;
  let mail: (MailMaintenanceRunResult & { limit: number }) | null = null;

  log("cron-start", {
    pid: process.pid,
    node: process.version,
    cwd: process.cwd(),
  });

  try {
    archive = await dependencies.archive();
  } catch (error) {
    failed = true;
    log("archive-maintenance-failed", {
      code: "ARCHIVE_MAINTENANCE_FAILED",
      ...errorDiagnostics(error),
    });
  }

  try {
    mail = await dependencies.mail();
  } catch (error) {
    failed = true;
    log("mail-maintenance-failed", {
      code: "MAIL_MAINTENANCE_FAILED",
      ...errorDiagnostics(error),
    });
  }

  log("cron-result", {
    ok: !failed,
    durationMs: Date.now() - startedAt,
    archive,
    mail,
  });

  return !failed;
}

function errorDiagnostics(error: unknown): {
  errorName?: string;
  errorCode?: string;
} {
  if (typeof error !== "object" || error === null) return {};
  const value = error as { name?: unknown; code?: unknown };
  const diagnostics: ReturnType<typeof errorDiagnostics> = {};

  if (
    typeof value.name === "string" &&
    /^[A-Za-z][A-Za-z0-9_.]{0,79}$/u.test(value.name)
  ) {
    diagnostics.errorName = value.name;
  }

  if (typeof value.code === "string" && isSafeDiagnosticCode(value.code)) {
    diagnostics.errorCode = value.code;
  }

  return diagnostics;
}
