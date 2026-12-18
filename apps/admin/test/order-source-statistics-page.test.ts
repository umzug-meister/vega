import assert from "node:assert/strict";
import test from "node:test";
import * as React from "react";
import { OrderSourceStatisticsPage } from "../src/statistics/OrderSourceStatisticsPage.js";
import { mount } from "./dom-test-helpers.js";

test("statistics defaults to the last 7 days, shows stacked bars without source filters and exposes the numbers in a table", async (context) => {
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
    engagement: [],
  } }));
  const view = await mount(React.createElement(OrderSourceStatisticsPage));
  context.after(() => view.cleanup());
  await view.flush();
  assert.ok(view.container.textContent?.includes("Letzter erfolgreicher Lauf"));
  assert.equal(view.container.textContent?.includes("Nur nachweisbare Root-Aufträge"), false);
  assert.equal(view.container.querySelectorAll('input[type="date"]').length, 0);
  assert.equal(view.container.querySelectorAll('input[type="radio"]').length, 0);
  const toggles = [...view.container.querySelectorAll(".MuiToggleButton-root")];
  assert.deepEqual(toggles.map((toggle) => [toggle.textContent, toggle.getAttribute("aria-pressed")]),
    [["7 Tage", "true"], ["30 Tage", "false"], ["90 Tage", "false"], ["Zeitraum wählen", "false"], ["Tag", "true"], ["Woche", "false"], ["Monat", "false"]]);
  const row = [...view.container.querySelectorAll("tbody tr")].find((item) => item.textContent?.includes("10.12.26"));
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

test("the custom period option reveals date fields and applies the chosen range", async (context) => {
  context.mock.method(globalThis, "fetch", async () => Response.json({ data: {
    today: "2026-12-12", availableFrom: "2024-12-12",
    firstRunAt: "2026-12-10T22:00:00Z", lastSuccessfulAt: "2026-12-11T22:00:00Z",
    lastScheduledDay: "2026-12-11", expectedScheduledDay: "2026-12-11",
    entries: [
      { day: "2026-12-10", source: "schnell", count: 2 },
      { day: "2026-12-11", source: "schnell", count: 3 },
    ],
    engagement: [],
  } }));
  const view = await mount(React.createElement(OrderSourceStatisticsPage));
  context.after(() => view.cleanup());
  await view.flush();
  const customToggle = [...view.container.querySelectorAll<HTMLElement>(".MuiToggleButton-root")]
    .find((toggle) => toggle.textContent === "Zeitraum wählen");
  assert.ok(customToggle);
  await view.click(customToggle);
  await view.flush();
  const dates = view.container.querySelectorAll<HTMLInputElement>('input[type="date"]');
  assert.equal(dates.length, 2);
  assert.equal(dates[0]?.value, "2026-12-06");
  assert.equal(dates[1]?.value, "2026-12-12");
  await view.input(dates[0]!, "2026-12-11");
  await view.input(dates[1]!, "2026-12-12");
  const form = view.container.querySelector("form");
  assert.ok(form);
  await React.act(async () => form.dispatchEvent(new view.window.Event("submit", { bubbles: true, cancelable: true })));
  await view.flush();
  const row = [...view.container.querySelectorAll("tbody tr")].find((item) => item.textContent?.includes("11.12.26"));
  assert.ok(row);
  assert.deepEqual([...row.querySelectorAll("td")].map((cell) => cell.textContent),
    ["0", "3", "0", "0", "0", "3"]);
  const toggle = (label: string) => [...view.container.querySelectorAll<HTMLElement>(".MuiToggleButton-root")]
    .find((item) => item.textContent === label);
  await view.click(toggle("30 Tage")!);
  await view.flush();
  await view.click(toggle("Zeitraum wählen")!);
  await view.flush();
  const reopened = view.container.querySelectorAll<HTMLInputElement>('input[type="date"]');
  assert.equal(reopened[0]?.value, "2026-12-11");
  assert.equal(reopened[1]?.value, "2026-12-12");
  await view.input(reopened[0]!, "2026-12-13");
  const reopenedForm = view.container.querySelector("form");
  assert.ok(reopenedForm);
  await React.act(async () => reopenedForm.dispatchEvent(new view.window.Event("submit", { bubbles: true, cancelable: true })));
  await view.flush();
  assert.ok(view.container.textContent?.includes("Bitte einen gültigen Zeitraum"));
  await view.click(toggle("7 Tage")!);
  await view.flush();
  assert.equal(view.container.textContent?.includes("Bitte einen gültigen Zeitraum"), false);
});

test("the chart does not present zero counts before the first successful run", async (context) => {
  context.mock.method(globalThis, "fetch", async () => Response.json({ data: {
    today: "2026-12-12", availableFrom: "2024-12-12",
    firstRunAt: null, lastSuccessfulAt: null, lastScheduledDay: null,
    expectedScheduledDay: "2026-12-11", entries: [], engagement: [],
  } }));
  const view = await mount(React.createElement(OrderSourceStatisticsPage));
  context.after(() => view.cleanup());
  await view.flush();
  assert.ok(view.container.textContent?.includes("noch nicht erstmals berechnet"));
  assert.equal(view.container.querySelector("table"), null);
});

test("engagement sections show pictures and furniture lists relative to the total", async (context) => {
  context.mock.method(globalThis, "fetch", async () => Response.json({ data: {
    today: "2026-12-12", availableFrom: "2024-12-12",
    firstRunAt: "2026-12-10T22:00:00Z", lastSuccessfulAt: "2026-12-11T22:00:00Z",
    lastScheduledDay: "2026-12-11", expectedScheduledDay: "2026-12-11",
    entries: [
      { day: "2026-12-10", source: "individuelle", count: 3 },
      { day: "2026-12-10", source: "gemini", count: 2 },
    ],
    engagement: [
      { day: "2026-12-10", metric: "pictures", count: 3 },
      { day: "2026-12-10", metric: "furnitureList", count: 2 },
    ],
  } }));
  const view = await mount(React.createElement(OrderSourceStatisticsPage));
  context.after(() => view.cleanup());
  await view.flush();
  assert.ok(view.container.textContent?.includes("Anfragen mit Bildern"));
  assert.ok(view.container.textContent?.includes("Ausgefüllte Möbellisten"));
  assert.ok(view.container.textContent?.includes("Mit Bildern"));
  assert.ok(view.container.textContent?.includes("Ohne Bilder"));
  assert.ok(view.container.textContent?.includes("Mit Möbelliste"));
  assert.ok(view.container.textContent?.includes("Ohne Möbelliste"));
  assert.equal(view.container.textContent?.includes("Gesamt im gewählten Zeitraum"), false);
  const table = (caption: string) => [...view.container.querySelectorAll("table")]
    .find((entry) => entry.querySelector("caption")?.textContent === caption);
  const row = (caption: string) => [...table(caption)!.querySelectorAll("tbody tr")]
    .find((entry) => entry.textContent?.includes("10.12.26"));
  assert.deepEqual([...row("Anfragen mit Bildern")!.querySelectorAll("td")].map((cell) => cell.textContent), ["5", "3", "2"]);
  assert.deepEqual([...row("Ausgefüllte Möbellisten")!.querySelectorAll("td")].map((cell) => cell.textContent), ["5", "2", "3"]);
});
