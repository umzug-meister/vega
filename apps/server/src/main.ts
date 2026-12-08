import "dotenv/config";
import { once } from "node:events";
import { createLogger } from "@vega/logging";
import { legacyGoogleKeyVariables, loadConfig } from "./config.js";
import { ConfigurationError } from "./configuration-error.js";
import { isSafeDiagnosticCode } from "./error-diagnostics.js";
import { startCronScheduler } from "./cron-scheduler.js";

const log = createLogger("server");

async function startServer() {
  let phase = "configuration";
  try {
    const config = loadConfig();
    phase = "initialization";
    const { createApp } = await import("./app.js");
    const { logCronEvent, runScheduledMaintenanceCron } = await import("./cron-job.js");
    const app = createApp(config);

    const legacyGoogleKeys = legacyGoogleKeyVariables();
    if (legacyGoogleKeys.length > 0) {
      log.warn({ event: "legacy-google-config-ignored", variables: legacyGoogleKeys }, "Use GOOGLE_MAPS_API_KEY.");
    }

    phase = "listen";
    const server = app.listen(config.port, config.host);
    await once(server, "listening");
    log.info({ event: "server-listening", host: config.host, port: config.port, nodeEnv: config.nodeEnv });
    if (config.nodeEnv === "production") {
      startCronScheduler((slot) => runScheduledMaintenanceCron(slot), logCronEvent);
    } else {
      logCronEvent("cron-scheduler-disabled", { nodeEnv: config.nodeEnv });
    }
  } catch (error) {
    const code = error instanceof Error && "code" in error ? error.code : undefined;
    log.error({
      event: "server-start-failed",
      phase,
      ...(error instanceof ConfigurationError
        ? { errorCode: "INVALID_CONFIGURATION", setting: error.setting }
        : typeof code === "string" && isSafeDiagnosticCode(code) ? { errorCode: code } : {}),
    });
    process.exitCode = 1;
  }
}

// Hostinger's LiteSpeed runner loads the entrypoint with require().
void startServer();
