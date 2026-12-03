import "dotenv/config";
import {
  disconnectCronDatabase,
  runMaintenanceCron,
} from "./cron-job.js";

try {
  const ok = await runMaintenanceCron();
  process.exitCode = ok ? 0 : 1;
} finally {
  await disconnectCronDatabase();
}
