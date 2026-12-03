import "dotenv/config";
import { createLogger } from "@vega/logging";

try {
  const { disconnectCronDatabase, runMaintenanceCron } = await import("./cron-job.js");
  try {
    process.exitCode = (await runMaintenanceCron()) ? 0 : 1;
  } finally {
    await disconnectCronDatabase();
  }
} catch {
  createLogger("cron", { diagnostic: true }).error({ event: "cron-cli-failed", code: "CRON_CLI_FAILED" });
  process.exitCode = 1;
}
