import assert from "node:assert/strict";
import { act, createElement, useState } from "react";
import test from "node:test";
import { mount } from "../../../admin/test/dom-test-helpers.js";
import { AddressFields } from "../src/AddressFields.js";
import { App } from "../src/App.js";
import { initialDraft, type AddressDraft } from "../src/form-model.js";

type Dom = Awaited<ReturnType<typeof mount>>;

function pause(ms: number) {
  return act(async () => {
    await new Promise<void>((resolve) => setTimeout(resolve, ms));
  });
}

function mockPlaces(context: import("node:test").TestContext) {
  context.mock.method(globalThis, "fetch", async (url: string) => {
    if (url.endsWith("/config"))
      return Response.json({ data: { privacyUrl: null, boxCalculatorUrl: null, hgbUrl: null, successUrl: null, companyEmail: null, whatsappNumber: null, boxVolume: null, wardrobeBoxVolume: null, uploadsAvailable: false, placesAvailable: true } });
    if (url.endsWith("/places/autocomplete"))
      return Response.json({ data: [{ id: "place-1", label: "Berliner Straße, Berlin" }] });
    if (url.endsWith("/places/address"))
      return Response.json({ data: { street: "Berliner Straße", postalCode: "", city: "Berlin" } });
    return assert.fail(`unexpected request: ${url}`);
  });
}

/** Types a street, waits for the debounced suggestions and picks the listed place. */
async function chooseStreetSuggestion(dom: Dom, input: HTMLInputElement, text: string) {
  await dom.input(input, text);
  await pause(400);
  await dom.flush();
  const option = [...dom.window.document.querySelectorAll('[role="option"]')]
    .find((item) => item.textContent === "Berliner Straße, Berlin");
  assert.ok(option, "the place suggestion should be listed");
  await dom.click(option);
  await dom.flush();
}

test("detailed form keeps a typed postal code when the selected street has none", async (context) => {
  mockPlaces(context);
  function AddressHarness() {
    const [address, setAddress] = useState<AddressDraft>({ ...initialDraft().from, postalCode: "10115" });
    return createElement(AddressFields, {
      address, autocomplete: true,
      update: (patch) => setAddress((current) => ({ ...current, ...patch })),
    });
  }
  const dom = await mount(createElement(AddressHarness));
  context.after(() => dom.cleanup());
  const field = (name: string) => dom.container.querySelector<HTMLInputElement>(`input[autocomplete="${name}"]`)!;

  await chooseStreetSuggestion(dom, field("street-address"), "Berliner Str");

  assert.equal(field("street-address").value, "Berliner Straße");
  assert.equal(field("postal-code").value, "10115");
  assert.equal(field("address-level2").value, "Berlin");
});

test("quick form keeps a typed postal code when the selected street has none", async (context) => {
  mockPlaces(context);
  const dom = await mount(createElement(App));
  context.after(() => dom.cleanup());
  const quick = [...dom.container.querySelectorAll("button")].find((item) => item.textContent?.includes("Schnelle Kostenschätzung"))!;
  await dom.click(quick);
  await dom.flush();
  const field = (name: string) => dom.container.querySelector<HTMLInputElement>(`input[autocomplete="section-from ${name}"]`)!;

  await dom.input(field("postal-code"), "10115");
  await chooseStreetSuggestion(dom, field("street-address"), "Berliner Str");

  assert.equal(field("street-address").value, "Berliner Straße");
  assert.equal(field("postal-code").value, "10115");
  assert.equal(field("address-level2").value, "Berlin");
});
