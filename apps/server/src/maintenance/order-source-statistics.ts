import { prisma } from "../prisma.js";
import { retryOnTransactionConflict } from "../transaction.js";
import { Prisma } from "../generated/prisma/client.js";

const sources = new Set([
  "individuelle", "gemini", "check24", "umzugruckzuck.de", "schnell",
  "express", "Moebelliste", "UmzugRuckZuck", "umzugruckzuck24.de",
]);
const berlinDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit",
});
const berlinHour = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Berlin", hour: "2-digit", hourCycle: "h23",
});

export function berlinDay(date: Date): string {
  return berlinDate.format(date);
}

export function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function retentionStart(day: string): string {
  const [year, month, dayOfMonth] = day.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year! - 2, month!, 0)).getUTCDate();
  let start = `${year! - 2}-${String(month).padStart(2, "0")}-${String(Math.min(dayOfMonth!, lastDay)).padStart(2, "0")}`;
  for (;;) {
    const [startYear, startMonth, startDate] = start.split("-").map(Number);
    const anniversaryLastDay = new Date(Date.UTC(startYear! + 2, startMonth!, 0)).getUTCDate();
    const expiry = `${startYear! + 2}-${String(startMonth).padStart(2, "0")}-${String(Math.min(startDate!, anniversaryLastDay)).padStart(2, "0")}`;
    if (expiry > day) return start;
    start = addDays(start, 1);
  }
}

export function scheduledDay(now: Date): string {
  const today = berlinDay(now);
  return Number(berlinHour.format(now)) >= 23 ? today : addDays(today, -1);
}

export function statisticsSource(source: string): string {
  return sources.has(source) ? source : "Unbekannt/Sonstige";
}

export const ENGAGEMENT_PICTURES = "pictures";
export const ENGAGEMENT_FURNITURE_LIST = "furnitureList";

interface EngagementCandidate {
  createdAt: Date;
  images: ReadonlyArray<{ id: string }>;
  positions: ReadonlyArray<{ id: string }>;
}

function engagementMetrics(order: EngagementCandidate): string[] {
  const metrics: string[] = [];
  if (order.images.length > 0) metrics.push(ENGAGEMENT_PICTURES);
  if (order.positions.length > 0) metrics.push(ENGAGEMENT_FURNITURE_LIST);
  return metrics;
}

function collectEngagementRollups(
  orders: ReadonlyArray<EngagementCandidate>,
  start: string,
  today: string,
): Map<string, { day: string; metric: string; count: number }> {
  const engagements = new Map<string, { day: string; metric: string; count: number }>();
  for (const order of orders) {
    const day = berlinDay(order.createdAt);
    if (day < start || day > today) continue;
    for (const metric of engagementMetrics(order)) {
      const key = `${day}|${metric}`;
      const entry = engagements.get(key);
      if (entry) entry.count++;
      else engagements.set(key, { day, metric, count: 1 });
    }
  }
  return engagements;
}

async function upsertEngagementRollups(
  tx: Prisma.TransactionClient,
  engagements: Map<string, { day: string; metric: string; count: number }>,
): Promise<void> {
  for (const item of engagements.values()) {
    await tx.orderEngagementDaily.upsert({
      where: { day_metric: { day: item.day, metric: item.metric } },
      create: item,
      update: { count: { increment: item.count } },
    });
  }
}

export async function collectOrderSourceStatistics(now = new Date()): Promise<boolean> {
  const today = berlinDay(now);
  const start = retentionStart(today);
  const due = scheduledDay(now);
  return retryOnTransactionConflict(() => prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM orderSourceStatisticsState WHERE id = 1 FOR UPDATE`;
    const state = await tx.orderSourceStatisticsState.findUniqueOrThrow({ where: { id: 1 } });
    if (state.lastSuccessfulAt && state.lastScheduledDay && state.lastScheduledDay >= due)
      return false;

    // Orders captured before the engagement rollup existed were marked captured
    // without engagement rows. Backfill them once so historical days are complete.
    if (!state.engagementBackfilledAt) {
      const previouslyCaptured = await tx.order.findMany({
        where: {
          statisticsCaptured: true,
          createdAt: { gte: new Date(`${addDays(start, -1)}T00:00:00.000Z`), lte: now },
        },
        select: {
          createdAt: true,
          images: { take: 1, select: { id: true } },
          positions: { where: { kind: "FURNITURE" }, take: 1, select: { id: true } },
        },
      });
      await upsertEngagementRollups(tx, collectEngagementRollups(previouslyCaptured, start, today));
    }

    const candidates = await tx.order.findMany({
      where: {
        statisticsCaptured: false,
        createdAt: { gte: new Date(`${addDays(start, -1)}T00:00:00.000Z`), lte: now },
        OR: [
          { statisticsIsRoot: true },
          {
            statisticsIsRoot: null,
            originOrderId: null,
            activities: {
              some: { action: { in: ["CREATED_PUBLIC", "CREATED_ADMIN"] } },
              none: { action: "COPIED" },
            },
          },
        ],
      },
      select: {
        id: true,
        source: true,
        createdAt: true,
        images: { take: 1, select: { id: true } },
        positions: { where: { kind: "FURNITURE" }, take: 1, select: { id: true } },
      },
    });

    const counts = new Map<string, { day: string; source: string; count: number }>();
    const ids: string[] = [];
    for (const order of candidates) {
      const day = berlinDay(order.createdAt);
      if (day < start || day > today) continue;
      const source = statisticsSource(order.source);
      const key = `${day}|${source}`;
      const count = counts.get(key);
      if (count) count.count++;
      else counts.set(key, { day, source, count: 1 });
      ids.push(order.id);
    }

    for (const item of counts.values()) {
      await tx.orderSourceDaily.upsert({
        where: { day_source: { day: item.day, source: item.source } },
        create: item,
        update: { count: { increment: item.count } },
      });
    }
    await upsertEngagementRollups(tx, collectEngagementRollups(candidates, start, today));
    for (let offset = 0; offset < ids.length; offset += 500) {
      const batch = ids.slice(offset, offset + 500);
      // MariaDB's ON UPDATE would otherwise change the order's visible edit date.
      await tx.$executeRaw`UPDATE \`order\` SET statisticsCaptured = true, updatedAt = updatedAt
        WHERE id IN (${Prisma.join(batch)}) AND statisticsCaptured = false`;
    }
    await tx.orderSourceDaily.deleteMany({ where: { day: { lt: start } } });
    await tx.orderEngagementDaily.deleteMany({ where: { day: { lt: start } } });
    await tx.orderSourceStatisticsState.update({
      where: { id: 1 },
      data: {
        firstRunAt: state.firstRunAt ?? now,
        lastSuccessfulAt: now,
        lastScheduledDay: due,
        engagementBackfilledAt: state.engagementBackfilledAt ?? now,
      },
    });
    return true;
  }, { timeout: 120_000 }));
}

export async function readOrderSourceStatistics(now = new Date()) {
  const today = berlinDay(now);
  const start = retentionStart(today);
  const [state, entries, engagement] = await prisma.$transaction([
    prisma.orderSourceStatisticsState.findUniqueOrThrow({ where: { id: 1 } }),
    prisma.orderSourceDaily.findMany({
      where: { day: { gte: start, lte: today } },
      orderBy: [{ day: "asc" }, { source: "asc" }],
    }),
    prisma.orderEngagementDaily.findMany({
      where: { day: { gte: start, lte: today } },
      orderBy: [{ day: "asc" }, { metric: "asc" }],
    }),
  ]);
  return { today, availableFrom: start, expectedScheduledDay: scheduledDay(now), ...state, entries, engagement };
}
