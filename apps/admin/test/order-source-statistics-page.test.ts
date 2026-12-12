import assert from "node:assert/strict";
import test from "node:test";
import * as React from "react";
import { OrderSourceStatisticsPage } from "../src/statistics/OrderSourceStatisticsPage.js";
import { mount } from "./dom-test-helpers.js";

test("statistics defaults to the last 30 days, shows stacked bars without source filters and exposes the numbers in a table", async (context) => {
  context.mock.method(globalThis, "fetch", async () => Response.json({ data: {
    today: "2026-12-12", availableFrom: "2024-12-12",
    firstRunAt: "2026-12-10T22:00:00Z", lastSuccessfulAt: "2026-12-11T22:00:00Z",
    lastScheduledDay: "2026-12-11", expectedScheduledDay: "2026-12-11",
    entries: [
      { day: "2026-12-10", source: "individuelle", count: 1 },
      { day: "2026-12-10", source: "check24", count: 1 },
      { day: "2026-12-10", source: "gemini", count: 2 },
      { day: "2026-12-10", source: "schnell", count: 3 },
      { day: "2026-12-10", source: "umzugruckzuck.de", count: 1 },
      { day: "2026-12-10", source: "UmzugRuckZuck", count: 2 },
      { day: "2026-12-10", source: "umzugruckzuck24.de", count: 4 },
      { day: "2026-12-10", source: "express", count: 10 },
      { day: "2026-12-10", source: "Moebelliste", count: 10 },
      { day: "2026-12-10", source: "Unbekannt/Sonstige", count: 10 },
    ],
  } }));
  const view = await mount(React.createElement(OrderSourceStatisticsPage));
  context.after(() => view.cleanup());
  await view.flush();
  assert.ok(view.container.textContent?.includes("Letzter erfolgreicher Lauf"));
  assert.equal(view.container.textContent?.includes("Nur nachweisbare Root-Aufträge"), false);
  const dates = view.container.querySelectorAll<HTMLInputElement>('input[type="date"]');
  assert.equal(dates[0]?.value, "2026-11-13");
  assert.equal(dates[1]?.value, "2026-12-12");
  assert.equal(view.container.querySelectorAll('input[type="radio"]').length, 0);
  const chips = [...view.container.querySelectorAll('[aria-pressed]')];
  assert.deepEqual(chips.map((chip) => [chip.querySelector(".MuiChip-label")?.textContent, chip.getAttribute("aria-pressed")]),
    [["Tag", "false"], ["Woche", "true"], ["Monat", "false"]]);
  const row = [...view.container.querySelectorAll("tbody tr")].find((item) => item.textContent?.includes("07.12.26"));
  assert.ok(row);
  assert.deepEqual([...row.querySelectorAll("td")].map((cell) => cell.textContent),
    ["1", "3", "1", "2", "7", "14"]);
  const segmentFills = [...view.container.querySelectorAll('svg[role="img"] rect')]
    .map((rect) => rect.getAttribute("fill"))
    .filter((fill) => fill && fill !== "transparent");
  assert.deepEqual(segmentFills, ["#F59E0B", "#16A34A", "#9333EA", "#DC2626", "#2563EB"]);
  assert.equal(view.container.querySelectorAll('input[type="checkbox"]').length, 0);
  assert.equal(view.container.textContent?.includes("Quellen einblenden"), false);
  for (const label of ["individuelle", "schnell", "check24", "gemini", "umzugruckzuck.de"])
    assert.ok(view.container.textContent?.includes(label), label);
  for (const label of ["express", "Moebelliste", "Unbekannt/Sonstige", "umzugruckzuck24.de"])
    assert.equal(view.container.textContent?.includes(label), false, label);
  assert.ok(view.container.querySelector('svg[role="img"]'));
});

test("the chart does not present zero counts before the first successful run", async (context) => {
  context.mock.method(globalThis, "fetch", async () => Response.json({ data: {
    today: "2026-12-12", availableFrom: "2024-12-12",
    firstRunAt: null, lastSuccessfulAt: null, lastScheduledDay: null,
    expectedScheduledDay: "2026-12-11", entries: [],
  } }));
  const view = await mount(React.createElement(OrderSourceStatisticsPage));
  context.after(() => view.cleanup());
  await view.flush();
  assert.ok(view.container.textContent?.includes("noch nicht erstmals berechnet"));
  assert.equal(view.container.querySelector("table"), null);
});
