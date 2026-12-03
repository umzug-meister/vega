import { prisma } from "../prisma.js";

const SLOT_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
}

/** Returns true for the single app process that claims the slot first. */
export async function claimMaintenanceSlot(slot: Date, now = new Date()): Promise<boolean> {
  try {
    await prisma.maintenanceSlot.create({ data: { slot, claimedAt: now } });
  } catch (error) {
    if (isUniqueViolation(error)) return false;
    throw error;
  }
  await prisma.maintenanceSlot.deleteMany({
    where: { slot: { lt: new Date(now.getTime() - SLOT_RETENTION_MS) } },
  });
  return true;
}
