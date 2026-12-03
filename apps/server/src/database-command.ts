import type { PrismaClient } from "./generated/prisma/client.js";

export async function withCommandDatabase<T>(run: (prisma: PrismaClient) => Promise<T>): Promise<T> {
  const { prisma } = await import("./prisma.js");
  try {
    return await run(prisma);
  } finally {
    await prisma.$disconnect();
  }
}
