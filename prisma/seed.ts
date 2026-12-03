import "dotenv/config";
import { randomUUID } from "node:crypto";
import { createLogger } from "@vega/logging";
import { withCommandDatabase } from "../apps/server/src/database-command.js";
import { ensureInitialAdmin } from "../apps/server/src/initial-admin.js";

const log = createLogger("seed");
try {
  const result = await withCommandDatabase((prisma) => prisma.$transaction(async (tx) => ensureInitialAdmin({
    hasAdmin: async () => Boolean(await tx.user.findFirst({
      where: { role: "Admin" },
      select: { id: true },
    })),
    hasEmail: async (email) => Boolean(await tx.user.findUnique({
      where: { email },
      select: { id: true },
    })),
    create: async (record) => {
      const userId = randomUUID();
      await tx.user.create({
        data: {
          id: userId,
          name: record.name,
          email: record.email,
          emailVerified: record.emailVerified,
          role: record.role,
          mustChangePassword: record.mustChangePassword,
          accounts: {
            create: {
              id: randomUUID(),
              accountId: userId,
              providerId: "credential",
              password: record.passwordHash,
            },
          },
        },
      });
    },
  }, process.env), { isolationLevel: "Serializable" }));

  if (result === "created") {
    log.info({ event: "initial-admin-created" }, "Initial admin created. Remove the bootstrap environment variables now.");
  } else if (result === "already-exists") {
    log.info({ event: "initial-admin-already-exists" }, "An admin already exists; no account or password was changed.");
  } else {
    log.info({ event: "initial-admin-seed-skipped" }, "Initial admin seed skipped; set both bootstrap variables to create the first admin.");
  }
} catch {
  createLogger("seed", { diagnostic: true }).error({ event: "initial-admin-seed-failed" }, "Initial admin seed failed. Check database access and bootstrap configuration.");
  process.exitCode = 1;
}
