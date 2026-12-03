import { spawnSync } from "node:child_process";
import { createLogger } from "@vega/logging";

const log = createLogger("postbuild");
const diagnostic = createLogger("postbuild", { diagnostic: true });

function run() {
  if (process.env.VEGA_MIGRATE_ON_BUILD !== "true") {
    log.info({ event: "postbuild-migrations-skipped" }, "Skipping database migrations: VEGA_MIGRATE_ON_BUILD is not true.");
    return 0;
  }
  if (!process.env.DATABASE_URL) {
    diagnostic.error({ event: "postbuild-migrations-failed", code: "DATABASE_URL_MISSING" }, "Cannot run database migrations: DATABASE_URL is not set.");
    return 1;
  }
  log.info({ event: "postbuild-migrations-started" }, "Running pending database migrations after build.");

  const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";
  const result = spawnSync(npmCommand, ["run", "db:migrate:deploy"], {
    stdio: "inherit",
    env: process.env,
  });
  const exitCode = result.status ?? 1;
  if (result.error || exitCode !== 0) {
    diagnostic.error({ event: "postbuild-migrations-failed", exitCode }, "Could not run database migrations after build.");
    return exitCode;
  }
  log.info({ event: "postbuild-migrations-completed", exitCode });
  return exitCode;
}

process.exitCode = run();
