import assert from "node:assert/strict";
import test from "node:test";
import * as React from "react";
import { OrderSourceStatisticsPage } from "../src/statistics/OrderSourceStatisticsPage.js";
import { mount } from "./dom-test-helpers.js";

test("statistics shows weekly data, toggles sources and exposes the numbers in a table", async (context) => {
  context.mock.method(globalThis, "fetch", async () => Response.json({ data: {
    today: "2026-12-12", availableFrom: "2024-12-12",
    firstRunAt: "2026-12-10T22:00:00Z", lastSuccessfulAt: "2026-12-11T22:00:00Z",
    lastScheduledDay: "2026-12-11", expectedScheduledDay: "2026-12-11",
    entries: [
      { day: "2026-12-10", source: "gemini", count: 2 },
      { day: "2026-12-10", source: "schnell", count: 3 },
    ],
  } }));
  const view = await mount(React.createElement(OrderSourceStatisticsPage));
  context.after(() => view.cleanup());
  await view.flush();
  assert.ok(view.container.textContent?.includes("Letzter erfolgreicher Lauf"));
  assert.equal(view.container.textContent?.includes("Nur nachweisbare Root-Aufträge"), false);
  const dates = view.container.querySelectorAll<HTMLInputElement>('input[type="date"]');
  assert.equal(dates[0]?.value, "2025-12-13");
  assert.equal(dates[1]?.value, "2026-12-12");
  const weekly = view.container.querySelector<HTMLInputElement>('input[value="week"]');
  assert.equal(weekly?.checked, true);
  const row = [...view.container.querySelectorAll("tbody tr")].find((item) => item.textContent?.includes("07.12.26"));
  assert.ok(row);
  assert.equal(row.lastElementChild?.textContent, "5");
  const gemini = [...view.container.querySelectorAll(".MuiFormControlLabel-label")]
    .find((item) => item.textContent === "gemini")?.closest("label")?.querySelector("input");
  assert.ok(gemini);
  await view.click(gemini);
  const updated = [...view.container.querySelectorAll("tbody tr")].find((item) => item.textContent?.includes("07.12.26"));
  assert.equal(updated?.lastElementChild?.textContent, "3");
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
