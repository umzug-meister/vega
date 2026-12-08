import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { createLogger } from "@vega/logging";
import { loadDatabaseConfig } from "./database-config.js";
import { PrismaClient } from "./generated/prisma/client.js";

function createPrisma() {
  const client = new PrismaClient({
    adapter: new PrismaMariaDb(loadDatabaseConfig()),
    log: [{ emit: "event", level: "warn" }],
  });
  const log = createLogger("db", { diagnostic: true });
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
