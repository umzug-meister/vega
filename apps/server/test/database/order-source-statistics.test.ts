import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test, { after } from "node:test";

const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl || !/^\/[a-zA-Z0-9_]+_test$/u.test(new URL(testUrl).pathname))
  throw new Error("TEST_DATABASE_URL must select a separate database ending in _test.");
process.env.DATABASE_URL = testUrl;
const { prisma } = await import("../../src/prisma.js");
const { collectOrderSourceStatistics, readOrderSourceStatistics } =
  await import("../../src/maintenance/order-source-statistics.js");
after(() => prisma.$disconnect());

test("statistics captures proven roots once, survives purge and excludes orphaned copies", async () => {
  const ids = [randomUUID(), randomUUID(), randomUUID(), randomUUID(), randomUUID(), randomUUID()] as const;
  const base = {
    customerName: "Test", customerPhone: "0", data: {},
    createdAt: new Date("2026-12-10T12:00:00Z"),
  };
  try {
    await prisma.order.create({ data: {
      ...base, id: ids[0]!, orderNumber: 1900000001, source: "gemini", statisticsIsRoot: true,
    } });
    await prisma.order.create({ data: {
      ...base, id: ids[1]!, orderNumber: 1900000002, source: "schnell",
      activities: { create: { id: randomUUID(), action: "CREATED_PUBLIC", actorName: "-" } },
    } });
    await prisma.order.create({ data: {
      ...base, id: ids[2]!, orderNumber: 1900000003, source: "gemini",
      statisticsIsRoot: false, originOrderId: ids[0],
      activities: { create: { id: randomUUID(), action: "COPIED", actorName: "-" } },
    } });
    await prisma.order.create({ data: {
      ...base, id: ids[3]!, orderNumber: 1900000004, source: "gemini",
      activities: { create: { id: randomUUID(), action: "COPIED", actorName: "-" } },
    } });
    await prisma.order.create({ data: {
      ...base, id: ids[4]!, orderNumber: 1900000005, source: "gemini",
    } });

    const first = new Date("2026-12-10T22:00:00Z");
    const updatedAt = (await prisma.order.findUniqueOrThrow({ where: { id: ids[1] } })).updatedAt;
    assert.equal(await collectOrderSourceStatistics(first), true);
    assert.deepEqual((await prisma.order.findUniqueOrThrow({ where: { id: ids[1] } })).updatedAt, updatedAt);
    assert.equal(await collectOrderSourceStatistics(first), false);
    let result = await readOrderSourceStatistics(first);
    assert.deepEqual(result.entries.map(({ day, source, count }) => ({ day, source, count })), [
      { day: "2026-12-10", source: "gemini", count: 1 },
      { day: "2026-12-10", source: "schnell", count: 1 },
    ]);

    await prisma.order.update({ where: { id: ids[1] }, data: { source: "check24" } });
    await prisma.order.delete({ where: { id: ids[0] } });
    assert.equal((await prisma.order.findUniqueOrThrow({ where: { id: ids[2] } })).originOrderId, null);
    await prisma.order.create({ data: {
      ...base, id: ids[5]!, orderNumber: 1900000006, source: "check24",
      statisticsIsRoot: true, createdAt: new Date("2026-12-10T22:30:00Z"),
    } });
    const next = new Date("2026-12-11T22:00:00Z");
    assert.equal(await collectOrderSourceStatistics(next), true);
    result = await readOrderSourceStatistics(next);
    assert.equal(result.entries.find((row) => row.source === "gemini")?.count, 1);
    assert.equal(result.entries.find((row) => row.source === "schnell")?.count, 1);
    assert.equal(result.entries.find((row) => row.source === "check24")?.count, 1);
    assert.equal(result.entries.reduce((sum, row) => sum + row.count, 0), 3);

    await collectOrderSourceStatistics(new Date("2029-01-01T22:00:00Z"));
    assert.equal(await prisma.orderSourceDaily.count(), 0);
  } finally {
    await prisma.order.deleteMany({ where: { id: { in: [...ids] } } });
    await prisma.orderEngagementDaily.deleteMany();
    await prisma.orderSourceDaily.deleteMany();
    await prisma.orderSourceStatisticsState.update({
      where: { id: 1 },
      data: { firstRunAt: null, lastSuccessfulAt: null, lastScheduledDay: null, engagementBackfilledAt: null },
    });

  }
});

test("engagement statistics count pictures and furniture lists on roots only", async () => {
  const ids = [randomUUID(), randomUUID(), randomUUID()] as const;
  const base = {
    customerName: "Test", customerPhone: "0", data: {},
    createdAt: new Date("2026-12-10T12:00:00Z"),
  };
  const furniture = { id: randomUUID(), kind: "FURNITURE" as const, position: 0, name: "Tisch", quantity: 1 };
  try {
    await prisma.order.create({ data: {
      ...base, id: ids[0]!, orderNumber: 1900001001, source: "gemini",
      statisticsIsRoot: true,
      positions: { create: { ...furniture } },
      images: { create: { id: randomUUID(), tokenHash: "x", objectKey: "k0", size: 1, expiresAt: new Date("2026-12-20T00:00:00Z") } },
    } });
    await prisma.order.create({ data: {
      ...base, id: ids[1]!, orderNumber: 1900001002, source: "gemini",
      statisticsIsRoot: true,
      positions: { create: { ...furniture, id: randomUUID() } },
    } });
    await prisma.order.create({ data: {
      ...base, id: ids[2]!, orderNumber: 1900001003, source: "gemini",
      statisticsIsRoot: false, originOrderId: ids[0],
      positions: { create: { ...furniture, id: randomUUID() } },
      images: { create: { id: randomUUID(), tokenHash: "", objectKey: "k2", size: 1, expiresAt: new Date("2026-12-20T00:00:00Z") } },
      activities: { create: { id: randomUUID(), action: "COPIED", actorName: "-" } },
    } });

    const first = new Date("2026-12-10T22:00:00Z");
    assert.equal(await collectOrderSourceStatistics(first), true);
    const result = await readOrderSourceStatistics(first);
    assert.deepEqual(result.engagement.map(({ day, metric, count }) => ({ day, metric, count })), [
      { day: "2026-12-10", metric: "furnitureList", count: 2 },
      { day: "2026-12-10", metric: "pictures", count: 1 },
    ]);
  } finally {
    await prisma.order.deleteMany({ where: { id: { in: [...ids] } } });
    await prisma.orderEngagementDaily.deleteMany();
    await prisma.orderSourceDaily.deleteMany();
    await prisma.orderSourceStatisticsState.update({
      where: { id: 1 },
      data: { firstRunAt: null, lastSuccessfulAt: null, lastScheduledDay: null, engagementBackfilledAt: null },
    });
  }
});

test("engagement backfills already-captured roots without re-counting sources", async () => {
  const id = randomUUID();
  try {
    await prisma.order.create({ data: {
      id, orderNumber: 1900002001, source: "gemini", statisticsIsRoot: true,
      customerName: "Test", customerPhone: "0", data: {},
      createdAt: new Date("2026-12-10T12:00:00Z"),
      statisticsCaptured: true,
      positions: { create: { id: randomUUID(), kind: "FURNITURE", position: 0, name: "Tisch", quantity: 1 } },
      images: { create: { id: randomUUID(), tokenHash: "x", objectKey: "k", size: 1, expiresAt: new Date("2026-12-20T00:00:00Z") } },
    } });
    await prisma.orderSourceDaily.create({ data: { day: "2026-12-10", source: "gemini", count: 1 } });
    await prisma.orderSourceStatisticsState.update({ where: { id: 1 }, data: {
      firstRunAt: new Date("2026-12-09T22:00:00Z"),
      lastSuccessfulAt: new Date("2026-12-09T22:00:00Z"),
      lastScheduledDay: "2026-12-09",
      engagementBackfilledAt: null,
    } });

    assert.equal(await collectOrderSourceStatistics(new Date("2026-12-10T22:00:00Z")), true);
    let result = await readOrderSourceStatistics(new Date("2026-12-10T22:00:00Z"));
    assert.equal(result.entries.find((row) => row.source === "gemini")?.count, 1);
    assert.deepEqual(result.engagement.map(({ metric, count }) => ({ metric, count })), [
      { metric: "furnitureList", count: 1 },
      { metric: "pictures", count: 1 },
    ]);

    await collectOrderSourceStatistics(new Date("2026-12-11T22:00:00Z"));
    result = await readOrderSourceStatistics(new Date("2026-12-11T22:00:00Z"));
    assert.equal(result.entries.find((row) => row.source === "gemini")?.count, 1);
    assert.deepEqual(result.engagement.map(({ metric, count }) => ({ metric, count })), [
      { metric: "furnitureList", count: 1 },
      { metric: "pictures", count: 1 },
    ]);
  } finally {
    await prisma.order.deleteMany({ where: { id } });
    await prisma.orderEngagementDaily.deleteMany();
    await prisma.orderSourceDaily.deleteMany();
    await prisma.orderSourceStatisticsState.update({
      where: { id: 1 },
      data: { firstRunAt: null, lastSuccessfulAt: null, lastScheduledDay: null, engagementBackfilledAt: null },
    });
  }
});

test("daily aggregates expire at the 24-month anniversary", async () => {
  try {
    await prisma.orderSourceDaily.createMany({ data: [
      { day: "2024-12-10", source: "gemini", count: 1 },
      { day: "2024-12-11", source: "gemini", count: 1 },
    ] });
    await collectOrderSourceStatistics(new Date("2026-12-10T22:00:00Z"));
    assert.deepEqual((await prisma.orderSourceDaily.findMany()).map((row) => row.day), ["2024-12-11"]);
  } finally {
    await prisma.orderSourceDaily.deleteMany();
    await prisma.orderEngagementDaily.deleteMany();
    await prisma.orderSourceStatisticsState.update({
      where: { id: 1 },
      data: { firstRunAt: null, lastSuccessfulAt: null, lastScheduledDay: null, engagementBackfilledAt: null },
    });
  }
});
