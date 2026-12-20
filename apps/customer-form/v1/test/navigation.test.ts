import assert from "node:assert/strict";
import { createElement, act } from "react";
import test from "node:test";
import { mount } from "../../../admin/test/dom-test-helpers.js";
import { App } from "../src/App.js";

test("date input ignores borders from the embedding page", async (context) => {
  const { DateField } = await import("../src/DateField.js");
  const dom = await mount(createElement(DateField, {
    label: "Umzugstermin",
    value: "2026-12-05",
    onChange: () => {},
  }));
  context.after(() => dom.cleanup());
  const hostStyles = dom.window.document.createElement("style");
  hostStyles.textContent = 'input[type="date"] { border: 2px solid black; }';
  dom.window.document.head.append(hostStyles);
  context.after(() => hostStyles.remove());
  const input = dom.container.querySelector<HTMLInputElement>('input[type="date"]')!;
  assert.equal(dom.window.getComputedStyle(input).borderStyle, "none");
});

test("invalid fields show an error toast, focus and scroll again on repeated validation", async (context) => {
  context.mock.method(globalThis, "fetch", async (url: string) =>
    Response.json({
      data: url.endsWith("/config")
        ? {
            privacyUrl: "https://example.test/privacy",
            boxCalculatorUrl: null, hgbUrl: null,
            successUrl: null,
            boxVolume: 0.1,
            wardrobeBoxVolume: 0.5,
            uploadsAvailable: false,
            placesAvailable: false,
          }
        : [],
    }),
  );
  const dom = await mount(createElement(App));
  context.after(() => dom.cleanup());
  await act(async () => {
    await import("../src/DateField.js");
  });
  await dom.flush();
  const scrolled: HTMLElement[] = [];
  context.mock.method(
    dom.window.HTMLElement.prototype,
    "scrollIntoView",
    function (this: HTMLElement) {
      scrolled.push(this);
    },
  );
  const next = [...dom.container.querySelectorAll("button")].find(
    (item) => item.textContent === "weiter",
  )!;
  const firstName = dom.container.querySelector<HTMLInputElement>(
    'input[autocomplete="given-name"]',
  )!;
  await dom.click(next);
  assert.equal(firstName.getAttribute("aria-invalid"), "true");
  assert.equal(dom.window.document.activeElement, firstName);
  assert.ok(
    dom.container
      .querySelector('[role="alert"]')
      ?.textContent?.includes("Vorname"),
  );
  assert.ok(scrolled.at(-1)?.contains(firstName));
  const previousScrolls = scrolled.length;
  await dom.click(next);
  assert.ok(scrolled.length > previousScrolls, "same error must scroll again");
  await dom.input(firstName, "Ada");
  assert.equal(firstName.getAttribute("aria-invalid"), "false");
  await dom.click(next);
  const lastName = dom.container.querySelector<HTMLInputElement>(
    'input[autocomplete="family-name"]',
  )!;
  assert.equal(lastName.getAttribute("aria-invalid"), "true");
  assert.equal(dom.window.document.activeElement, lastName);
  assert.ok(scrolled.at(-1)?.contains(lastName));
});

test("blur validates populated invalid fields but skips empty fields", async (context) => {
  context.mock.method(globalThis, "fetch", async (url: string) =>
    Response.json({
      data: url.endsWith("/config")
        ? {
            privacyUrl: "https://example.test/privacy",
            boxCalculatorUrl: null, hgbUrl: null,
            successUrl: null,
            boxVolume: 0.1,
            wardrobeBoxVolume: 0.5,
            uploadsAvailable: false,
            placesAvailable: false,
          }
        : [],
    }),
  );
  const dom = await mount(createElement(App));
  context.after(() => dom.cleanup());
  await dom.flush();
  const firstName = dom.container.querySelector<HTMLInputElement>(
    'input[autocomplete="given-name"]',
  )!;
  const lastName = dom.container.querySelector<HTMLInputElement>(
    'input[autocomplete="family-name"]',
  )!;
  const email = dom.container.querySelector<HTMLInputElement>(
    'input[autocomplete="email"]',
  )!;
  const phone = dom.container.querySelector<HTMLInputElement>(
    'input[autocomplete="tel"]',
  )!;

  await act(async () => {
    firstName.focus();
    lastName.focus();
  });
  assert.notEqual(firstName.getAttribute("aria-invalid"), "true");
  assert.equal(dom.container.querySelector('[role="alert"]'), null);

  await dom.input(firstName, "Ada");
  await dom.input(lastName, "Lovelace");
  await dom.input(email, "not-an-email");
  await dom.input(phone, "+49 89 123456");
  await act(async () => {
    email.focus();
    phone.focus();
  });
  assert.equal(email.getAttribute("aria-invalid"), "true");
  assert.match(
    dom.container.querySelector('[role="alert"]')?.textContent ?? "",
    /E-Mail Adresse ist ungültig/,
  );
});

test("lazy form steps retain contact input and load the native date input", async (context) => {
  const requests: string[] = [];
  context.mock.method(globalThis, "fetch", async (url: string) => {
    requests.push(url);
    return Response.json({
      data: url.endsWith("/config")
        ? {
            privacyUrl: "https://example.test/privacy",
            boxCalculatorUrl: null, hgbUrl: null,
            successUrl: null,
            boxVolume: 0.1,
            wardrobeBoxVolume: 0.5,
            uploadsAvailable: false,
            placesAvailable: false,
          }
        : [],
    });
  });
  const dom = await mount(createElement(App));
  context.after(() => dom.cleanup());
  await act(async () => {
    await import("../src/DateField.js");
  });
  await dom.flush();
  const dateInput = dom.container.querySelector<HTMLInputElement>(
    'input[type="date"]',
  );
  assert.ok(dateInput);
  assert.match(dateInput.value, /^\d{4}-\d{2}-\d{2}$/);
  for (const [autocomplete, value] of [
    ["given-name", "Ada"],
    ["family-name", "Beispiel"],
    ["email", "ada@example.test"],
    ["tel", "+49 89 123456"],
  ]) {
    await dom.input(
      dom.container.querySelector<HTMLInputElement>(
        `input[autocomplete="${autocomplete}"]`,
      )!,
      value!,
    );
  }
  await act(async () => {
    await import("../src/MovingSteps.js");
  });
  const button = (text: string) => {
    const node = [...dom.container.querySelectorAll("button")].find(
      (item) => item.textContent === text,
    );
    assert.ok(node, text);
    return node;
  };
  await dom.click(button("weiter"));
  await dom.flush();
  assert.equal(dom.window.location.hash, "#/auszug");
  assert.equal(
    dom.container.querySelector('input[autocomplete="given-name"]'),
    null,
  );
  await dom.click(button("zurück"));
  await dom.flush();
  assert.equal(
    dom.container.querySelector<HTMLInputElement>(
      'input[autocomplete="given-name"]',
    )?.value,
    "Ada",
  );
  assert.equal(
    dom.container.querySelector<HTMLInputElement>('input[autocomplete="email"]')
      ?.value,
    "ada@example.test",
  );
  assert.equal(requests.length, 6);
});
