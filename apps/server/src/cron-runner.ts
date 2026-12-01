import type {
  ArchiveMaintenanceProgress,
  ArchiveMaintenanceResult,
} from "./maintenance/archive-maintenance.js";
import type {
  MailMaintenanceProgress,
  MailMaintenanceResult,
} from "./mail/mail-outbox-service.js";
import { isSafeDiagnosticCode } from "./error-diagnostics.js";

export type CronLogFields = Record<string, unknown>;
export type CronLogger = (event: string, fields?: CronLogFields) => void;

export interface CronDependencies {
  archive: (
    onProgress: (progress: ArchiveMaintenanceProgress) => void,
  ) => Promise<ArchiveMaintenanceResult>;
  mail: (
    onProgress: (progress: MailMaintenanceProgress) => void,
  ) => Promise<MailMaintenanceResult & { limit: number }>;
}

/** Runs both maintenance phases, logs safe progress lines, and reports overall success. */
export async function runCron(
  dependencies: CronDependencies,
  log: CronLogger,
): Promise<boolean> {
  const startedAt = Date.now();
  let failed = false;
  let archive: ArchiveMaintenanceResult | null = null;
  let mail: (MailMaintenanceResult & { limit: number }) | null = null;

  log("cron-start", {
    pid: process.pid,
    node: process.version,
    cwd: process.cwd(),
  });

  log("cron-step", { step: "archive-maintenance", status: "started" });
  try {
    archive = await dependencies.archive((progress) => {
      log("archive-maintenance-progress", { ...progress });
    });
    log("archive-maintenance", { ...archive });
  } catch (error) {
    failed = true;
    log("archive-maintenance-failed", {
      code: "ARCHIVE_MAINTENANCE_FAILED",
      ...errorDiagnostics(error),
    });
  }

  log("cron-step", { step: "mail-maintenance", status: "started" });
  try {
    mail = await dependencies.mail((progress) => {
      log("mail-maintenance-progress", { ...progress });
    });
    log("mail-maintenance", { ...mail });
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
