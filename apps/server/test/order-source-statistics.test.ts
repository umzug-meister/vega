import assert from "node:assert/strict";
import test from "node:test";
import { berlinDay, retentionStart, scheduledDay, statisticsSource } from "../src/maintenance/order-source-statistics.js";

test("statistics uses Berlin dates and the 23:00 boundary across DST", () => {
  assert.equal(berlinDay(new Date("2026-07-14T22:30:00Z")), "2026-07-15");
  assert.equal(scheduledDay(new Date("2026-07-15T20:59:59Z")), "2026-07-14");
  assert.equal(scheduledDay(new Date("2026-07-15T21:00:00Z")), "2026-07-15");
  assert.equal(scheduledDay(new Date("2026-12-15T22:00:00Z")), "2026-12-15");
  assert.equal(retentionStart("2028-02-29"), "2026-03-01");
  assert.equal(retentionStart("2026-02-28"), "2024-03-01");
  assert.equal(retentionStart("2026-12-12"), "2024-12-13");
});

test("sources are kept separate and unknown values are grouped", () => {
  assert.equal(statisticsSource("UmzugRuckZuck"), "UmzugRuckZuck");
  assert.equal(statisticsSource("umzugruckzuck.de"), "umzugruckzuck.de");
  assert.equal(statisticsSource("not-a-known-source"), "Unbekannt/Sonstige");
});
