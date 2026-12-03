import assert from "node:assert/strict";
import test, { after } from "node:test";

const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl || !/^\/[a-zA-Z0-9_]+_test$/u.test(new URL(testUrl).pathname)) {
  throw new Error("TEST_DATABASE_URL must explicitly select a separate database ending in _test.");
}
process.env.DATABASE_URL = testUrl;
const { prisma } = await import("../../src/prisma.js");
const { claimMaintenanceSlot } = await import("../../src/maintenance/maintenance-slot.js");
after(() => prisma.$disconnect());

test("concurrent processes claim a maintenance slot exactly once and expire old slots", async () => {
  const now = new Date("2026-12-03T21:00:05.000Z");
  const slot = new Date("2026-12-03T21:00:00.000Z");
  const expired = new Date("2026-11-20T21:00:00.000Z");
  await prisma.maintenanceSlot.deleteMany({ where: { slot: { in: [slot, expired] } } });
  await prisma.maintenanceSlot.create({ data: { slot: expired } });
  try {
    const claims = await Promise.all(Array.from({ length: 4 }, () => claimMaintenanceSlot(slot, now)));
    assert.equal(claims.filter(Boolean).length, 1);
    assert.equal(await prisma.maintenanceSlot.count({ where: { slot } }), 1);
    assert.equal(await prisma.maintenanceSlot.count({ where: { slot: expired } }), 0);
    assert.equal(await claimMaintenanceSlot(slot, now), false);
  } finally {
    await prisma.maintenanceSlot.deleteMany({ where: { slot: { in: [slot, expired] } } });
  }
});
