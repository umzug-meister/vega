import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { createLogger } from "@vega/logging";
import { loadDatabaseConfig } from "./database-config.js";
import { PrismaClient } from "./generated/prisma/client.js";

function createPrisma() {
  const log = createLogger("db", { diagnostic: true });
  const client = new PrismaClient({
    adapter: new PrismaMariaDb({
      ...loadDatabaseConfig(),
      // The MariaDB connector otherwise writes pool warnings as plain text to
      // stdout, which would break Vega's JSON log stream.
      logger: {
        warning: () => log.warn({ event: "mariadb-warning" }),
        error: () => log.warn({ event: "mariadb-error" }),
      },
    }),
    log: [{ emit: "event", level: "warn" }],
  });
  // Query failures are logged at Vega boundaries; Prisma's error event repeats them.
  client.$on("warn", () => log.warn({ event: "prisma-warning" }));
  return client;
}

const globalForPrisma = globalThis as typeof globalThis & {
  vegaPrisma?: ReturnType<typeof createPrisma>;
};
export const prisma = globalForPrisma.vegaPrisma ?? createPrisma();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.vegaPrisma = prisma;
}
