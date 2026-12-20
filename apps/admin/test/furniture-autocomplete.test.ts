import assert from "node:assert/strict";
import * as React from "react";
import { createElement } from "react";
import test from "node:test";
import { FurnitureTab } from "../src/orders/FurnitureTab.js";
import { createEmptyOrder } from "../src/orders/order-form-types.js";
import { mount } from "./dom-test-helpers.js";

test("quick volume recalculation requires a confirmed complete list", async (context) => {
  context.mock.method(globalThis, "fetch", async (input) =>
    Response.json({
      data: String(input) === "/api/catalog/furniture" ? [] : {
        privacyUrl: null, boxCalculatorUrl: null, hgbUrl: null, successUrl: null,
        boxVolume: 0.13, wardrobeBoxVolume: null,
        uploadsAvailable: false, placesAvailable: false,
      },
    }),
  );
  const initial = createEmptyOrder();
  initial.details.quick = {
    furnitureAmount: "Ein Teil der Einrichtung", boxRange: "21-40",
    fromLift: true, toLift: false, assemblyDetails: "",
  };
  initial.details.furniture.volumeComplete = false;
  initial.details.furniture.items = [{ name: "Sofa", quantity: 1, volume: 2 }];
  function Harness() {
    const [value, setValue] = React.useState(initial);
    return createElement(React.Fragment, null,
      createElement(FurnitureTab, {
        value,
        update: (patch) => setValue((current) => ({ ...current, ...patch })),
        onFurnitureChange: (furniture) => setValue((current) => ({
          ...current, details: { ...current.details, furniture },
        })),
      }),
      createElement("pre", { "data-testid": "furniture" }, JSON.stringify(value.details.furniture)),
    );
  }
  const view = await mount(createElement(Harness));
  context.after(() => view.cleanup());
  await view.flush();
  assert.doesNotMatch(view.container.textContent ?? "", /Aufzug beim/u);
  const button = [...view.container.querySelectorAll("button")].find((entry) => entry.textContent?.includes("Volumen neu berechnen"));
  const checkbox = [...view.container.querySelectorAll("label")].find((entry) => entry.textContent?.includes("Möbel- und Kartonliste ist vollständig"))?.querySelector("input");
  assert.ok(button && checkbox);
  const furniture = () => JSON.parse(view.container.querySelector('[data-testid="furniture"]')!.textContent!);
  await view.click(button);
  assert.equal(furniture().volume, 2);
  assert.equal(furniture().volumeComplete, false);
  await view.click(checkbox);
  await view.click(button);
  assert.equal(furniture().volumeComplete, true);
  const boxesLabel = [...view.container.querySelectorAll("label")].find((entry) => entry.textContent?.trim() === "Kleiderboxen")!;
  await view.input(view.container.querySelector<HTMLInputElement>(`#${boxesLabel.htmlFor}`)!, "1");
  assert.equal(furniture().volumeComplete, false);
  assert.equal(checkbox.checked, false);
  await view.click(checkbox);
  await view.click(button);
  assert.equal(furniture().volumeComplete, false);
});

test("quick assembly details appear in the move-in card instead of the overview", async (context) => {
  context.mock.method(globalThis, "fetch", async (input) =>
    Response.json({
      data: String(input) === "/api/catalog/furniture" ? [] : {
        privacyUrl: null, boxCalculatorUrl: null, hgbUrl: null, successUrl: null,
        boxVolume: 0.13, wardrobeBoxVolume: null,
        uploadsAvailable: false, placesAvailable: false,
      },
    }),
  );
  const initial = createEmptyOrder();
  initial.details.quick = {
    furnitureAmount: "Ein Teil der Einrichtung", boxRange: "21-40",
    fromLift: true, toLift: false,
    assemblyDetails: "2 Betten\nSchränke (22 m Gesamtbreite)\netwas anderes",
  };
  function Harness() {
    const [value, setValue] = React.useState(initial);
    return createElement(FurnitureTab, {
      value,
      update: (patch) => setValue((current) => ({ ...current, ...patch })),
      onFurnitureChange: (furniture) => setValue((current) => ({
        ...current, details: { ...current.details, furniture },
      })),
    });
  }
  const view = await mount(createElement(Harness));
  context.after(() => view.cleanup());
  await view.flush();
  const cards = [...view.container.querySelectorAll<HTMLElement>(".MuiCardContent-root")];
  const overview = cards.find((card) => card.textContent?.includes("Angaben aus der schnellen Anfrage"));
  const moveIn = cards.find((card) => card.textContent?.includes("Aufbau erwünscht?"));
  assert.ok(overview && moveIn);
  assert.doesNotMatch(overview.textContent ?? "", /Montage/u);
  assert.deepEqual(
    [...overview.querySelectorAll("li")].map((item) => item.textContent),
    ["Umzugsmenge: Ein Teil der Einrichtung", "Geschätzte Kartonanzahl: 21-40"],
  );
  assert.match(moveIn.textContent ?? "", /Montage:/u);
  assert.deepEqual(
    [...moveIn.querySelectorAll("li")].map((item) => item.textContent),
    ["2 Betten", "Schränke (22 m Gesamtbreite)", "etwas anderes"],
  );
  assert.equal((view.container.textContent?.match(/Montage:/gu) ?? []).length, 1);
});

test("disposal request is shown and can be edited in the departure card", async (context) => {
  context.mock.method(globalThis, "fetch", async (input) =>
    Response.json({
      data: String(input) === "/api/catalog/furniture" ? [] : {
        privacyUrl: null, boxCalculatorUrl: null, hgbUrl: null, successUrl: null,
        boxVolume: 0.13, wardrobeBoxVolume: 0.6,
        uploadsAvailable: false, placesAvailable: false,
      },
    }),
  );
  const initial = createEmptyOrder();
  initial.from.disposalRequested = true;
  initial.from.disposalDetails = "Ein altes Sofa";
  function Harness() {
    const [value, setValue] = React.useState(initial);
    return createElement(
      React.Fragment,
      null,
      createElement(FurnitureTab, {
        value,
        update: (patch) => setValue((current) => ({ ...current, ...patch })),
        onFurnitureChange: (furniture) => setValue((current) => ({
          ...current, details: { ...current.details, furniture },
        })),
      }),
      createElement("pre", { "data-testid": "address" }, JSON.stringify(value.from)),
    );
  }
  const view = await mount(createElement(Harness));
  context.after(() => view.cleanup());
  const textarea = view.container.querySelector<HTMLTextAreaElement>("textarea");
  assert.ok(textarea);
  assert.equal(textarea.value, "Ein altes Sofa");
  await view.input(textarea, "Zwei Stühle");
  assert.equal(
    JSON.parse(view.container.querySelector('[data-testid="address"]')!.textContent!).disposalDetails,
    "Zwei Stühle",
  );
  const label = [...view.container.querySelectorAll("label")].find((item) =>
    item.textContent?.includes("Entsorgung erwünscht?"),
  );
  assert.ok(label);
  const toggle = label.querySelector("input");
  assert.ok(toggle);
  await view.click(toggle);
  assert.equal(view.container.querySelector("textarea"), null);
  const address = JSON.parse(view.container.querySelector('[data-testid="address"]')!.textContent!);
  assert.equal(address.disposalRequested, false);
  assert.equal(address.disposalDetails, "");
});

test("furniture input supports both free text and catalog suggestions", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url === "/api/catalog/furniture") {
      return Response.json({
        data: [
          {
            id: 41,
            name: "Sofa",
            categoryIds: [3],
            categoryRefs: [{ id: 3, name: "Wohnzimmer" }],
            volume: 1.7,
            step: 1,
            sortOrder: 0,
          },
        ],
      });
    }
    if (url === "/api/customer-form/config") {
      return Response.json({
        data: {
          privacyUrl: null,
          boxCalculatorUrl: null, hgbUrl: null,
          successUrl: null,
          boxVolume: 0.13,
          wardrobeBoxVolume: 0.6,
          uploadsAvailable: false,
          placesAvailable: false,
        },
      });
    }
    throw new Error(`Unexpected request: ${url}`);
  };

  const initial = createEmptyOrder();
  initial.details.furniture.items = [{ name: "", quantity: 1, volume: 0 }];
  function Harness() {
    const [value, setValue] = React.useState(initial);
    return createElement(
      React.Fragment,
      null,
      createElement(FurnitureTab, {
        value,
        update: (patch) => setValue((current) => ({ ...current, ...patch })),
        onFurnitureChange: (furniture) =>
          setValue((current) => ({
            ...current,
            details: { ...current.details, furniture },
          })),
      }),
      createElement(
        "pre",
        { "data-testid": "furniture-items" },
        JSON.stringify(value.details.furniture.items),
      ),
    );
  }

  const view = await mount(createElement(Harness));
  try {
    await view.flush();
    const input = view.container.querySelector<HTMLInputElement>(
      'input[role="combobox"]',
    );
    assert.ok(input);

    await view.input(input, "Custom bookcase");
    await view.flush();
    let items = JSON.parse(
      view.container.querySelector('[data-testid="furniture-items"]')!
        .textContent!,
    ) as Array<Record<string, unknown>>;
    assert.equal(items[0]?.name, "Custom bookcase");
    assert.equal("catalogId" in items[0]!, false);

    const volumeLabel = [...view.container.querySelectorAll("label")].find(
      (entry) => entry.textContent?.trim() === "m³",
    );
    assert.ok(volumeLabel);
    const volumeInput = view.container.querySelector<HTMLInputElement>(
      `#${volumeLabel.htmlFor}`,
    );
    assert.ok(volumeInput);
    const getVolume = () =>
      (
        JSON.parse(
          view.container.querySelector('[data-testid="furniture-items"]')!
            .textContent!,
        ) as Array<Record<string, unknown>>
      )[0]?.volume;
    assert.equal(volumeInput.value, "");
    await view.input(volumeInput, `${volumeInput.value}1`);
    await view.flush();
    assert.equal(volumeInput.value, "1");
    assert.equal(getVolume(), 1);

    await view.input(volumeInput, "");
    await view.flush();
    assert.equal(volumeInput.value, "");
    assert.equal(getVolume(), 0);
    await view.input(volumeInput, "0");
    await view.flush();
    assert.equal(volumeInput.value, "0");
    assert.equal(getVolume(), 0);

    await view.input(volumeInput, "");
    await view.input(volumeInput, "3.125");
    await view.flush();
    assert.equal(volumeInput.value, "3.125");
    assert.equal(volumeInput.checkValidity(), true);
    assert.equal(getVolume(), 3.125);

    await view.input(input, "Sofa");
    await view.flush();
    const option = [
      ...view.window.document.querySelectorAll('[role="option"]'),
    ].find((entry) => entry.textContent?.trim() === "Sofa");
    assert.ok(option);
    await view.click(option);
    await view.flush();
    items = JSON.parse(
      view.container.querySelector('[data-testid="furniture-items"]')!
        .textContent!,
    ) as Array<Record<string, unknown>>;
    assert.deepEqual(items[0], {
      name: "Sofa",
      quantity: 1,
      volume: 1.7,
      catalogId: 41,
      category: "Wohnzimmer",
    });
  } finally {
    globalThis.fetch = originalFetch;
    await view.cleanup();
  }
});

test("furniture numeric inputs start empty and accept explicit zero or cleared values", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    if (String(input) === "/api/catalog/furniture")
      return Response.json({ data: [] });
    if (String(input) === "/api/customer-form/config") {
      return Response.json({
        data: {
          privacyUrl: null,
          boxCalculatorUrl: null, hgbUrl: null,
          successUrl: null,
          boxVolume: 0.13,
          wardrobeBoxVolume: 0.6,
          uploadsAvailable: false,
          placesAvailable: false,
        },
      });
    }
    throw new Error(`Unexpected request: ${String(input)}`);
  };

  function Harness() {
    const [value, setValue] = React.useState(createEmptyOrder);
    return createElement(
      React.Fragment,
      null,
      createElement(FurnitureTab, {
        value,
        update: (patch) => setValue((current) => ({ ...current, ...patch })),
        onFurnitureChange: (furniture) =>
          setValue((current) => ({
            ...current,
            details: { ...current.details, furniture },
          })),
      }),
      createElement(
        "pre",
        { "data-testid": "numeric-state" },
        JSON.stringify({
          volume: value.details.furniture.volume,
          boxes: value.details.furniture.boxes,
          wardrobeBoxes: value.details.furniture.wardrobeBoxes,
          bedNumber: value.from.bedNumber,
          wardrobeWidth: value.from.wardrobeWidth,
          kitchenWidth: value.from.kitchenWidth,
        }),
      ),
    );
  }

  const view = await mount(createElement(Harness));
  try {
    await view.flush();
    assert.equal(
      view.container.querySelectorAll(".MuiInputAdornment-root").length,
      2,
    );
    const getInput = (labelText: string) => {
      const label = [...view.container.querySelectorAll("label")].find(
        (entry) => entry.textContent?.trim() === labelText,
      );
      assert.ok(label, `Missing field ${labelText}`);
      const input = view.container.querySelector<HTMLInputElement>(
        `#${label.htmlFor}`,
      );
      assert.ok(input, `Missing input ${labelText}`);
      return input;
    };

    for (const label of [
      "Berechnetes Umzugsvolumen (m³)",
      "Betten",
      "Schränke-Gesamtbreite",
      "Küche-Gesamtbreite",
      "Kartons",
      "Kleiderboxen",
    ]) {
      assert.equal(getInput(label).value, "", `${label} should start empty`);
    }

    const cartons = getInput("Kartons");
    await view.input(cartons, "0");
    await view.flush();
    assert.equal(cartons.value, "0");
    assert.equal(
      JSON.parse(
        view.container.querySelector('[data-testid="numeric-state"]')!
          .textContent!,
      ).boxes,
      0,
    );

    await view.input(cartons, "5");
    await view.flush();
    await view.input(cartons, "");
    await view.flush();
    assert.equal(cartons.value, "");
    assert.equal(
      JSON.parse(
        view.container.querySelector('[data-testid="numeric-state"]')!
          .textContent!,
      ).boxes,
      0,
    );

    const volume = getInput("Berechnetes Umzugsvolumen (m³)");
    await view.input(volume, "12");
    await view.flush();
    assert.equal(volume.value, "12");
    assert.equal(
      JSON.parse(
        view.container.querySelector('[data-testid="numeric-state"]')!
          .textContent!,
      ).volume,
      12,
    );

    await view.input(volume, "");
    await view.flush();
    assert.equal(volume.value, "");
    assert.equal(
      JSON.parse(
        view.container.querySelector('[data-testid="numeric-state"]')!
          .textContent!,
      ).volume,
      0,
    );
  } finally {
    globalThis.fetch = originalFetch;
    await view.cleanup();
  }
});
