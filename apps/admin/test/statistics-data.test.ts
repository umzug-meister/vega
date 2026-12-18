import assert from "node:assert/strict";
import test from "node:test";
import { engagementSeries, groupEntries, presetRange } from "../src/statistics/statistics-data.js";

test("weeks start on Monday and partial weeks count only selected days", () => {
  const rows = groupEntries([
    { day: "2026-12-06", source: "gemini", count: 10 },
    { day: "2026-12-07", source: "gemini", count: 2 },
    { day: "2026-12-09", source: "gemini", count: 3 },
    { day: "2026-12-14", source: "gemini", count: 4 },
  ], "2026-12-08", "2026-12-14", "week");
  assert.deepEqual(rows, [
    { start: "2026-12-08", end: "2026-12-13", counts: { gemini: 3 } },
    { start: "2026-12-14", end: "2026-12-14", counts: { gemini: 4 } },
  ]);
});

test("monthly aggregation crosses years", () => {
  assert.deepEqual(groupEntries([
    { day: "2026-12-31", source: "schnell", count: 2 },
    { day: "2027-01-01", source: "schnell", count: 1 },
  ], "2026-12-31", "2027-01-01", "month").map((row) => row.counts.schnell), [2, 1]);
});

test("only the five shown categories count and umzugruckzuck.de variants are summed", () => {
  const rows = groupEntries([
    { day: "2026-12-10", source: "individuelle", count: 1 },
    { day: "2026-12-10", source: "schnell", count: 2 },
    { day: "2026-12-10", source: "check24", count: 3 },
    { day: "2026-12-10", source: "gemini", count: 4 },
    { day: "2026-12-10", source: "umzugruckzuck.de", count: 5 },
    { day: "2026-12-10", source: "UmzugRuckZuck", count: 6 },
    { day: "2026-12-10", source: "umzugruckzuck24.de", count: 7 },
    { day: "2026-12-10", source: "express", count: 8 },
    { day: "2026-12-10", source: "Moebelliste", count: 9 },
    { day: "2026-12-10", source: "Unbekannt/Sonstige", count: 10 },
  ], "2026-12-10", "2026-12-10", "day");
  assert.deepEqual(rows, [{
    start: "2026-12-10", end: "2026-12-10",
    counts: { individuelle: 1, schnell: 2, check24: 3, gemini: 4, "umzugruckzuck.de": 18 },
  }]);
});

test("engagement series sums total requests from all sources and the metric subset", () => {
  assert.deepEqual(engagementSeries([
    { day: "2026-12-10", source: "individuelle", count: 2 },
    { day: "2026-12-10", source: "Unbekannt/Sonstige", count: 3 },
  ], [
    { day: "2026-12-10", metric: "pictures", count: 2 },
    { day: "2026-12-10", metric: "furnitureList", count: 1 },
    { day: "2026-12-10", metric: "unknown", count: 9 },
  ], "2026-12-10", "2026-12-10", "day", "pictures"), [{
    start: "2026-12-10", end: "2026-12-10", total: 5, value: 2,
  }]);
});

test("preset ranges cover the last 7, 30 and 90 days including today", () => {
  assert.deepEqual(presetRange("7", "2026-12-12", "2024-12-12"),
    { from: "2026-12-06", to: "2026-12-12" });
  assert.deepEqual(presetRange("30", "2026-12-12", "2024-12-12"),
    { from: "2026-11-13", to: "2026-12-12" });
  assert.deepEqual(presetRange("90", "2026-12-12", "2024-12-12"),
    { from: "2026-09-14", to: "2026-12-12" });
  assert.deepEqual(presetRange("30", "2026-12-12", "2026-12-01"),
    { from: "2026-12-01", to: "2026-12-12" });
});
