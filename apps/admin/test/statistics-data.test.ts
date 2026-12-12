import assert from "node:assert/strict";
import test from "node:test";
import { groupEntries, yearBefore } from "../src/statistics/statistics-data.js";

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

test("monthly aggregation crosses years and leap day is clamped", () => {
  assert.deepEqual(groupEntries([
    { day: "2026-12-31", source: "schnell", count: 2 },
    { day: "2027-01-01", source: "schnell", count: 1 },
  ], "2026-12-31", "2027-01-01", "month").map((row) => row.counts.schnell), [2, 1]);
  assert.equal(yearBefore("2024-02-29"), "2023-02-28");
});
