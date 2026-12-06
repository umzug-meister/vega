import assert from "node:assert/strict";
import { act, createElement, useState } from "react";
import test from "node:test";
import type { OrderAddressInput } from "@vega/domain";
import { InvoiceStreetField } from "../src/invoices/InvoiceEditorPage.js";
import { AddressFields } from "../src/orders/AddressFields.js";
import { mount } from "./dom-test-helpers.js";

type Dom = Awaited<ReturnType<typeof mount>>;

function pause(ms: number) {
  return act(async () => {
    await new Promise<void>((resolve) => setTimeout(resolve, ms));
  });
}

function mockPlaces(context: import("node:test").TestContext) {
  context.mock.method(globalThis, "fetch", async (url: string) => {
    if (url === "/api/admin/places/autocomplete")
      return Response.json({ data: [{ id: "place-1", label: "Berliner Straße, Berlin" }] });
    if (url === "/api/admin/places/address")
      return Response.json({ data: { street: "Berliner Straße", postalCode: "", city: "Berlin" } });
    return assert.fail(`unexpected request: ${url}`);
  });
}

function inputByLabel(dom: Dom, text: string) {
  const label = [...dom.container.querySelectorAll("label")].find((item) => item.textContent === text);
  assert.ok(label, `label "${text}" should exist`);
  const input = dom.window.document.getElementById(label.htmlFor);
  assert.ok(input instanceof dom.window.HTMLInputElement, `input "${text}" should exist`);
  return input as HTMLInputElement;
}

/** Types a street, waits for the debounced suggestions and picks the listed place. */
async function chooseStreetSuggestion(dom: Dom, text: string) {
  const input = dom.container.querySelector<HTMLInputElement>(".MuiAutocomplete-root input");
  assert.ok(input, "the street input should exist");
  await dom.input(input, text);
  await pause(400);
  await dom.flush();
  const option = [...dom.window.document.querySelectorAll('[role="option"]')]
    .find((item) => item.textContent === "Berliner Straße, Berlin");
  assert.ok(option, "the place suggestion should be listed");
  await dom.click(option);
  await dom.flush();
}

test("order address keeps a typed postal code when the selected street has none", async (context) => {
  mockPlaces(context);
  function OrderAddressHarness() {
    const [value, setValue] = useState<OrderAddressInput>({ street: "", postalCode: "10115", city: "" });
    return createElement(AddressFields, {
      title: "Auszug", value, showApartmentDetails: false,
      onChange: (patch) => setValue((current) => ({ ...current, ...patch })),
    });
  }
  const dom = await mount(createElement(OrderAddressHarness));
  context.after(() => dom.cleanup());

  await chooseStreetSuggestion(dom, "Berliner Str");

  assert.equal(inputByLabel(dom, "Adresse").value, "Berliner Straße");
  assert.equal(inputByLabel(dom, "PLZ").value, "10115");
  assert.equal(inputByLabel(dom, "Ort").value, "Berlin");
});

test("invoice street field passes only the filled parts of a place", async (context) => {
  mockPlaces(context);
  const selections: Array<Partial<OrderAddressInput>> = [];
  function InvoiceStreetHarness() {
    const [street, setStreet] = useState("");
    return createElement(InvoiceStreetField, {
      street, onStreet: setStreet,
      onSelect: (parts) => selections.push(parts),
    });
  }
  const dom = await mount(createElement(InvoiceStreetHarness));
  context.after(() => dom.cleanup());

  await chooseStreetSuggestion(dom, "Berliner Str");

  assert.deepEqual(selections, [{ street: "Berliner Straße", city: "Berlin" }]);
});
