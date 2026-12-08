import "dotenv/config";
import { createLogger } from "@vega/logging";
import { withCommandDatabase } from "../apps/server/src/database-command.js";

const diagnostic = createLogger("admin-recovery", { diagnostic: true });
const [userId, acknowledgement, ...extra] = process.argv.slice(2);
if (!userId || acknowledgement !== "--confirm-identity-and-backup" || extra.length) {
  diagnostic.error({ event: "admin-recovery-failed", code: "ADMIN_RECOVERY_USAGE" }, "Aufruf: npm run auth:recover-admin -- <user-id> --confirm-identity-and-backup. Identität und Datenbanksicherung vorab außerhalb der App prüfen.");
  process.exitCode = 1;
} else {
  try {
    await withCommandDatabase(async () => {
      const { recoverSoleAdmin } = await import("../apps/server/src/staff/admin-recovery.js");
      await recoverSoleAdmin(userId);
    });
    createLogger("admin-recovery").info({ event: "admin-recovery-completed" }, "Sitzungen, Authenticator und Recovery-Codes widerrufen. Admin muss sich mit seinem bestehenden Passwort anmelden und TOTP neu einrichten.");
  } catch (error) {
    const code = error instanceof Error && "code" in error && error.code === "NOT_SOLE_ADMIN"
      ? "NOT_SOLE_ADMIN" : "ADMIN_RECOVERY_FAILED";
    diagnostic.error({ event: "admin-recovery-failed", code });
    process.exitCode = 1;
  }
}
