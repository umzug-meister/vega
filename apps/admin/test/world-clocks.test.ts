import assert from "node:assert/strict";
import * as React from "react";
import test from "node:test";
import { WorldClocks } from "../src/components/WorldClocks.js";
import { AdminShell } from "../src/components/AdminShell.js";
import { resolveAdminRoute } from "../src/routes.js";
import { setWorldClocksEnabled } from "../src/world-clocks-preference.js";
import type { StaffUser } from "../src/types.js";
import { mount } from "./dom-test-helpers.js";

test("world clocks show local times, move the hands and clean up their timer", async (context) => {
  context.mock.timers.enable({ apis: ["Date"], now: new Date("2026-01-15T12:00:00Z") });
  let tick: (() => void) | undefined;
  let cleared: number | undefined;
  context.mock.method(window, "setInterval", (callback: TimerHandler) => {
    assert.equal(typeof callback, "function");
    tick = callback;
    return 42;
  });
  context.mock.method(window, "clearInterval", (id?: number) => {
    cleared = id;
  });
  const view = await mount(React.createElement(WorldClocks));
  let cleaned = false;
  context.after(() => cleaned ? undefined : view.cleanup());
  await view.flush();
  const section = view.container.querySelector('[aria-label="Ortszeiten"]');
  assert.ok(section);
  assert.equal(view.window.getComputedStyle(section).justifyItems, "center");
  assert.equal(section.querySelector(".MuiPaper-root"), null);
  assert.deepEqual(
    [...section.querySelectorAll("time")].map((time) => time.textContent),
    ["13:00", "15:00", "14:00", "14:00"],
  );
  assert.deepEqual(
    [...section.querySelectorAll("time")].map((time) => time.parentElement?.querySelector(".MuiTypography-caption")?.textContent),
    ["München", "Minsk", "Kaliningrad", "Warna"],
  );
  assert.equal(section.querySelectorAll("svg").length, 4);
  const faces = section.querySelectorAll("svg");
  assert.equal(view.window.getComputedStyle(faces[0]!).width, "76px");
  for (const face of [...faces].slice(1))
    assert.equal(view.window.getComputedStyle(face).width, "48px");
  const hands = section.querySelector("svg")?.querySelectorAll("line");
  assert.equal(hands?.length, 15);
  assert.equal(hands?.[12]?.getAttribute("transform"), "rotate(30 50 50)");
  assert.equal(hands?.[13]?.getAttribute("transform"), "rotate(0 50 50)");
  context.mock.timers.setTime(Date.parse("2026-07-15T12:01:00Z"));
  assert.ok(tick);
  await React.act(async () => tick());
  assert.deepEqual(
    [...section.querySelectorAll("time")].map((time) => time.textContent),
    ["14:01", "15:01", "14:01", "15:01"],
  );
  assert.equal(hands?.[12]?.getAttribute("transform"), "rotate(60.5 50 50)");
  assert.equal(hands?.[13]?.getAttribute("transform"), "rotate(6 50 50)");
  await view.cleanup();
  cleaned = true;
  assert.equal(cleared, 42);
});

test("world clocks can be hidden and shown via the profile preference", async () => {
  const user: StaffUser = {
    id: "staff",
    name: "Test",
    email: "staff@example.test",
    role: "Admin",
    twoFactorEnabled: true,
    mustChangePassword: false,
    blocked: false,
  };
  const route = resolveAdminRoute("/offers");
  assert.ok(route);
  const shell = () =>
    React.createElement(AdminShell, {
      user,
      route,
      pathname: route.path,
      navigate: () => {},
      children: null,
    });

  setWorldClocksEnabled(false);
  const hidden = await mount(shell());
  try {
    assert.equal(
      hidden.container.querySelector('[aria-label="Ortszeiten"]'),
      null,
    );
  } finally {
    await hidden.cleanup();
    hidden.window.localStorage.removeItem("vega.worldClocksEnabled");
  }

  setWorldClocksEnabled(true);
  const shown = await mount(shell());
  try {
    assert.ok(shown.container.querySelector('[aria-label="Ortszeiten"]'));
  } finally {
    await shown.cleanup();
    shown.window.localStorage.removeItem("vega.worldClocksEnabled");
  }
});

test("world clocks pause while the page is hidden and resume when visible", async (context) => {
  context.mock.timers.enable({ apis: ["Date"], now: new Date("2026-01-15T12:00:00Z") });
  const started: Array<() => void> = [];
  const cleared: number[] = [];
  let nextId = 100;
  context.mock.method(window, "setInterval", (callback: TimerHandler) => {
    assert.equal(typeof callback, "function");
    started.push(callback as () => void);
    return nextId++;
  });
  context.mock.method(window, "clearInterval", (id?: number) => {
    if (id !== undefined) cleared.push(id);
  });
  const view = await mount(React.createElement(WorldClocks));
  let cleaned = false;
  context.after(() => cleaned ? undefined : view.cleanup());
  await view.flush();
  assert.equal(started.length, 1);

  const document = view.window.document;
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
  await React.act(async () => document.dispatchEvent(new view.window.Event("visibilitychange")));
  assert.deepEqual(cleared, [100]);

  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
  await React.act(async () => document.dispatchEvent(new view.window.Event("visibilitychange")));
  assert.equal(started.length, 2);

  await view.cleanup();
  cleaned = true;
  Reflect.deleteProperty(document, "visibilityState");
  assert.deepEqual(cleared, [100, 101]);
});
