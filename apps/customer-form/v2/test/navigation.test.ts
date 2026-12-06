import assert from "node:assert/strict";
import { createElement, act } from "react";
import test from "node:test";
import { mount } from "../../../admin/test/dom-test-helpers.js";
import { App } from "../src/App.js";
import { createQuickPayload, QuickConfirmation } from "../src/QuickForm.js";
import { initialDraft } from "../src/form-model.js";
import { ORDER_ADDRESS_LIFT_TYPES, type CreateOrderInput } from "@vega/domain";
import viteConfig from "../vite.config.js";

async function chooseDetailed(dom: Awaited<ReturnType<typeof mount>>) {
  const button = [...dom.container.querySelectorAll("button")].find((item) =>
    item.textContent?.includes("Detailliertes Angebot"),
  );
  assert.ok(button);
  await dom.click(button);
  await dom.flush();
}

test("quick confirmation only offers configured contact methods", async () => {
  for (const [companyEmail, whatsappNumber, expected] of [
    [null, null, []],
    ["info+test@example.test", null, ["Per E-Mail senden"]],
    [null, "+491234567890", ["WhatsApp öffnen"]],
  ] as const) {
    const dom = await mount(createElement(QuickConfirmation, {
      orderNumber: 1234, config: { companyEmail, whatsappNumber },
    }));
    try {
      const links = [...dom.container.querySelectorAll<HTMLAnchorElement>("a")];
      assert.match(dom.container.querySelector('[role="status"]')?.textContent ?? "", /Ihre Anfrage bei Umzug Ruck Zuck wurde übermittelt/);
      assert.deepEqual(links.map((link) => link.textContent?.trim()), expected);
      if (companyEmail) assert.match(links[0]!.href, /^mailto:info%2Btest@example\.test\?/);
      if (whatsappNumber) assert.match(dom.container.textContent ?? "", /per WhatsApp senden/);
      if (!companyEmail && !whatsappNumber) assert.doesNotMatch(dom.container.textContent ?? "", /weitere Details/);
    } finally {
      await dom.cleanup();
    }
  }
});

test("quick assembly submits only selected options still available for dismantling", () => {
  const draft = initialDraft();
  draft.from.demontage = true;
  draft.from.bedNumber = "2";
  draft.from.wardrobeWidth = "3";
  draft.from.liftType = "kein Aufzug";
  draft.to.liftType = "kein Aufzug";
  draft.to.montage = true;
  const quick = {
    contactMethod: "email" as const, volume: "Ein Teil der Einrichtung", boxes: "21-40",
    assemblyDetails: "Regal", assemblySelections: { beds: true, wardrobes: true },
    heavyPresets: { Klavier: false, Tresor: false },
  };
  const result = () => createQuickPayload(draft, quick).details?.quick?.assemblyDetails;
  assert.equal(result(), "2 Betten\nSchränke (3 m Gesamtbreite)\nRegal");
  draft.from.bedNumber = "0";
  assert.equal(result(), "Schränke (3 m Gesamtbreite)\nRegal");
  draft.from.demontage = false;
  assert.equal(result(), "Regal");
  draft.to.montage = false;
  assert.equal(result(), "");
});

test("quick dates use Berlin today independently of the browser timezone", async (context) => {
  const previousTimezone = process.env.TZ;
  process.env.TZ = "America/Los_Angeles";
  context.after(() => {
    if (previousTimezone === undefined) delete process.env.TZ;
    else process.env.TZ = previousTimezone;
  });
  context.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-05T23:30:00Z") });
  context.mock.method(globalThis, "fetch", async () => Response.json({
    data: {
      privacyUrl: "https://example.test/privacy", boxCalculatorUrl: null, successUrl: null,
      boxVolume: null, wardrobeBoxVolume: null, uploadsAvailable: false, placesAvailable: false,
    },
  }));
  const dom = await mount(createElement(App));
  context.after(() => dom.cleanup());
  const quick = [...dom.container.querySelectorAll("button")].find((item) =>
    item.textContent?.includes("Schnelle Kostenschätzung"),
  );
  assert.ok(quick);
  await dom.click(quick);
  await act(async () => { await import("../src/DateField.js"); });
  await dom.flush();
  const date = dom.container.querySelector<HTMLInputElement>('input[type="date"]');
  assert.ok(date);
  assert.equal(date.value, "2026-12-06");
  assert.equal(date.min, "2026-12-06");
});

test("step bypass is enabled only for the development server and explicit opt-in", async (context) => {
  const previous = process.env.VITE_SKIP_STEP_VALIDATION;
  context.after(() => {
    if (previous === undefined) delete process.env.VITE_SKIP_STEP_VALIDATION;
    else process.env.VITE_SKIP_STEP_VALIDATION = previous;
  });
  const flag = async (command: "serve" | "build", mode: string) =>
    (await viteConfig({ command, mode, isSsrBuild: false, isPreview: false })).define
      ?.__VEGA_SKIP_STEP_VALIDATION__;
  process.env.VITE_SKIP_STEP_VALIDATION = "true";
  assert.equal(await flag("serve", "development"), "true");
  assert.equal(await flag("serve", "production"), "false");
  assert.equal(await flag("build", "development"), "false");
  assert.equal(await flag("build", "production"), "false");
  delete process.env.VITE_SKIP_STEP_VALIDATION;
  assert.equal(await flag("serve", "development"), "false");
});

test("development bypass skips step navigation only, not final submission", async (context) => {
  Reflect.set(globalThis, "__VEGA_SKIP_STEP_VALIDATION__", true);
  context.after(() => Reflect.deleteProperty(globalThis, "__VEGA_SKIP_STEP_VALIDATION__"));
  context.mock.method(globalThis, "fetch", async (url: string) =>
    Response.json({
      data: url.endsWith("/config")
        ? {
            privacyUrl: "https://example.test/privacy",
            boxCalculatorUrl: null,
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
  await chooseDetailed(dom);
  await act(async () => {
    await import("../src/MovingSteps.js");
    await import("../src/FinalSteps.js");
  });
  for (const hash of ["#/auszug", "#/einzug", "#/verpackung", "#/absenden"]) {
    const next = [...dom.container.querySelectorAll("button")].find(
      (button) => button.textContent === "weiter",
    );
    assert.ok(next);
    await dom.click(next);
    await dom.flush();
    assert.equal(dom.window.location.hash, hash);
  }
  const privacy = dom.container.querySelector<HTMLInputElement>('input[type="checkbox"]');
  assert.ok(privacy);
  await dom.click(privacy);
  const submit = [...dom.container.querySelectorAll("button")].find(
    (button) => button.textContent?.includes("Absenden"),
  );
  assert.ok(submit);
  await dom.click(submit);
  assert.ok(dom.container.querySelector('input[autocomplete="given-name"]'));
  assert.ok(
    [...dom.container.querySelectorAll('[role="alert"]')].some((alert) =>
      alert.textContent?.includes("Vorname"),
    ),
  );
});

test("selection opens both forms and preserves drafts when returning", async (context) => {
  const requests: string[] = [];
  context.mock.method(globalThis, "fetch", async (url: string) => {
    requests.push(url);
    return Response.json({
      data: url.endsWith("/config")
        ? {
            privacyUrl: "https://example.test/privacy",
            boxCalculatorUrl: null,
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
  const quick = [...dom.container.querySelectorAll("button")].find((item) =>
    item.textContent?.includes("Schnelle Kostenschätzung"),
  );
  assert.ok(quick);
  assert.match(quick.textContent ?? "", /1-2 Personen, 1-3 Zimmer/);
  assert.match(quick.textContent ?? "", /ca\. 3-7 Minuten/);
  const detailed = [...dom.container.querySelectorAll("button")].find((item) =>
    item.textContent?.includes("Detailliertes Angebot"),
  );
  assert.ok(detailed);
  assert.match(detailed.textContent ?? "", /ca\. 10-20 Minuten/);
  assert.equal(dom.window.getComputedStyle(quick).backgroundColor, "rgb(242, 248, 245)");
  assert.equal(dom.window.getComputedStyle(detailed).backgroundColor, "rgb(243, 246, 248)");
  assert.equal(dom.window.getComputedStyle(quick).color, "rgb(0, 129, 72)");
  assert.equal(dom.window.getComputedStyle(detailed).color, "rgb(28, 83, 131)");
  for (const [card, background] of [[quick, "rgb(0, 129, 72)"], [detailed, "rgb(28, 83, 131)"]] as const) {
    const chip = card.querySelector(".MuiChip-root");
    assert.ok(chip);
    assert.match(chip.textContent ?? "", /Auswählen/);
    assert.equal(dom.window.getComputedStyle(chip).alignSelf, "flex-end");
    assert.equal(dom.window.getComputedStyle(chip).backgroundColor, background);
    assert.equal(dom.window.getComputedStyle(chip).color, "rgb(255, 255, 255)");
  }
  assert.equal(requests.length, 0);
  await dom.click(quick);
  await dom.flush();
  assert.ok(!dom.container.querySelector("h1"));
  const quickHeading = [...dom.container.querySelectorAll("h2")].find((item) => item.textContent === "Wann?");
  assert.ok(quickHeading);
  assert.equal(dom.window.getComputedStyle(quickHeading).color, "rgb(0, 129, 72)");
  await act(async () => { await import("../src/DateField.js"); });
  await dom.flush();
  const dateChoice = [...dom.container.querySelectorAll(".MuiFormControl-root")].find((item) =>
    item.textContent?.includes("Steht der Umzugstermin fest?"),
  );
  assert.ok(dateChoice);
  const fixedDate = dom.container.querySelector<HTMLInputElement>('input[type="date"]');
  assert.ok(fixedDate);
  await dom.input(fixedDate, "2099-01-15");
  await dom.click(dateChoice.querySelector('input[value="false"]')!);
  const dates = dom.container.querySelectorAll<HTMLInputElement>('input[type="date"]');
  assert.equal(dates.length, 2);
  await dom.input(dates[0]!, "2099-02-01");
  await dom.input(dates[1]!, "2099-02-20");
  assert.equal(dates[1]!.min, "2099-02-01");
  await dom.click(dateChoice.querySelector('input[value="true"]')!);
  assert.equal(dom.container.querySelector<HTMLInputElement>('input[type="date"]')?.value, "2099-01-15");
  await dom.click(dateChoice.querySelector('input[value="false"]')!);
  assert.deepEqual([...dom.container.querySelectorAll<HTMLInputElement>('input[type="date"]')].map((input) => input.value), ["2099-02-01", "2099-02-20"]);
  const quickName = dom.container.querySelector<HTMLInputElement>('input[autocomplete="given-name"]');
  assert.ok(quickName);
  await dom.input(quickName, "Ada");
  const fromStreet = dom.container.querySelector<HTMLInputElement>('input[autocomplete="section-from street-address"]');
  const toStreet = dom.container.querySelector<HTMLInputElement>('input[autocomplete="section-to street-address"]');
  assert.ok(fromStreet);
  assert.ok(toStreet);
  await dom.input(fromStreet, "Altstraße 1");
  await dom.input(toStreet, "Neustraße 2");
  const volume = [...dom.container.querySelectorAll("button")].find((item) =>
    item.textContent?.includes("Ein Teil der Einrichtung"),
  );
  assert.ok(volume);
  assert.ok(volume.querySelector('[data-testid="RadioButtonUncheckedIcon"][aria-hidden="true"]'));
  await dom.click(volume);
  assert.equal(volume.getAttribute("aria-pressed"), "true");
  assert.ok(volume.querySelector('[data-testid="RadioButtonCheckedIcon"][aria-hidden="true"]'));
  assert.equal(volume.querySelector('[data-testid="CheckOutlinedIcon"]'), null);
  const demolition = [...dom.container.querySelectorAll(".MuiFormControl-root")].find((item) =>
    item.textContent?.startsWith("Demontage"),
  );
  assert.ok(demolition);
  await dom.click(demolition.querySelector('input[value="true"]')!);
  for (const label of ["Küchenbreite", "Betten", "Gesamtbreite der Schränke"])
    assert.ok([...dom.container.querySelectorAll("label")].some((item) => item.textContent === label));
  assert.doesNotMatch(dom.container.textContent ?? "", /Ein abschließender Aufbau der Küche/);
  assert.match(dom.container.textContent ?? "", /Einpackservice \(Umzugsgut in Kartons einpacken\)/);
  const bedsLabel = [...dom.container.querySelectorAll("label")].find((item) => item.textContent === "Betten")!;
  const beds = dom.container.querySelector<HTMLInputElement>(`input[id="${bedsLabel.htmlFor}"]`)!;
  await dom.input(beds, "2");
  await dom.click(demolition.querySelector('input[value="false"]')!);
  await dom.click(demolition.querySelector('input[value="true"]')!);
  const restoredBeds = [...dom.container.querySelectorAll("label")].find((item) => item.textContent === "Betten")!;
  assert.equal(dom.container.querySelector<HTMLInputElement>(`input[id="${restoredBeds.htmlFor}"]`)?.value, "2");
  const quickSubmit = [...dom.container.querySelectorAll("button")].find((item) => item.textContent === "Kostenschätzung anfragen");
  assert.ok(quickSubmit && !quickSubmit.disabled);
  assert.equal(requests.length, 1);
  const quickBack = [...dom.container.querySelectorAll("button")].find((item) => item.textContent === "Zurück");
  assert.ok(quickBack);
  await dom.click(quickBack);
  await dom.click(quick);
  assert.equal(quickName.value, "Ada");
  assert.equal(fromStreet.value, "Altstraße 1");
  assert.equal(toStreet.value, "Neustraße 2");
  assert.equal(volume.getAttribute("aria-pressed"), "true");
  await dom.click(quickBack);
  await chooseDetailed(dom);
  const detailedHeading = [...dom.container.querySelectorAll<HTMLElement>("[data-step-heading]")]
    .find((heading) => !heading.closest("[hidden]"));
  assert.ok(detailedHeading);
  assert.equal(dom.window.getComputedStyle(detailedHeading).color, "rgb(28, 83, 131)");
  const firstName = [...dom.container.querySelectorAll<HTMLInputElement>('input[autocomplete="given-name"]')]
    .find((input) => !input.closest("[hidden]"));
  assert.ok(firstName);
  assert.equal(requests.length, 7);
  assert.equal(firstName.value, "Ada");
  assert.deepEqual(
    [...dom.container.querySelectorAll<HTMLInputElement>('input[type="date"]')]
      .filter((input) => !input.closest("[hidden]")).map((input) => input.value),
    ["2099-02-01", "2099-02-20"],
  );
  await dom.input(firstName, "Grace");
  for (const [autocomplete, value] of [
    ["family-name", "Beispiel"],
    ["email", "grace@example.test"],
    ["tel", "089123456"],
  ]) {
    const input = [...dom.container.querySelectorAll<HTMLInputElement>(`input[autocomplete="${autocomplete}"]`)]
      .find((item) => !item.closest("[hidden]"));
    assert.ok(input);
    await dom.input(input, value);
  }
  const next = [...dom.container.querySelectorAll("button")].find((button) => button.textContent === "weiter")!;
  await dom.click(next);
  await act(async () => { await import("../src/MovingSteps.js"); });
  await dom.flush();
  const detailedFromStreet = [...dom.container.querySelectorAll<HTMLInputElement>('input[autocomplete="street-address"]')]
    .find((input) => !input.closest("[hidden]"));
  assert.ok(detailedFromStreet);
  assert.equal(detailedFromStreet.value, "Altstraße 1");
  await dom.input(detailedFromStreet, "Andere Straße 3");
  const back = [...dom.container.querySelectorAll("button")].find((button) => button.textContent === "zurück")!;
  await dom.click(back);
  await dom.click(back);
  assert.ok(dom.container.querySelector("h1")?.textContent?.includes("Umzug planen"));
  assert.equal(dom.window.getComputedStyle(dom.container.querySelector("h1")!).color, "rgb(3, 71, 50)");
  await dom.click(quick);
  assert.equal(quickName.value, "Grace");
  assert.equal(fromStreet.value, "Andere Straße 3");
  assert.equal(toStreet.value, "Neustraße 2");
  assert.equal(volume.getAttribute("aria-pressed"), "true");
  await dom.input(quickName, "");
  await dom.click(quickBack);
  await chooseDetailed(dom);
  const restoredName = [...dom.container.querySelectorAll<HTMLInputElement>('input[autocomplete="given-name"]')]
    .find((input) => !input.closest("[hidden]"));
  assert.equal(restoredName?.value, "");
  assert.equal(requests.length, 7);
});

test("quick request submits losslessly after validation and retains input after a server error", async (context) => {
  const submitted: CreateOrderInput[] = [];
  context.mock.method(globalThis, "fetch", async (url: string, init?: RequestInit) => {
    if (url.endsWith("/config")) return Response.json({ data: {
      privacyUrl: "https://example.test/privacy", boxCalculatorUrl: null, successUrl: null,
      companyEmail: "company@example.test", whatsappNumber: "+491234567890",
      boxVolume: null, wardrobeBoxVolume: null, uploadsAvailable: false, placesAvailable: false,
    } });
    assert.equal(url, "/api/public/orders");
    submitted.push(JSON.parse(String(init?.body)));
    if (submitted.length < 3) return Response.json({ error: { message: "Bitte erneut versuchen." } }, { status: 503 });
    return Response.json({ data: { orderNumber: 1234 } }, { status: 201 });
  });
  const dom = await mount(createElement(App));
  context.after(() => dom.cleanup());
  const quick = [...dom.container.querySelectorAll("button")].find((item) => item.textContent?.includes("Schnelle Kostenschätzung"))!;
  await dom.click(quick);
  await dom.flush();
  const submit = [...dom.container.querySelectorAll("button")].find((item) => item.textContent === "Kostenschätzung anfragen")!;
  await dom.click(submit);
  assert.equal(submitted.length, 0);
  assert.match(dom.container.querySelector('[role="alert"]')?.textContent ?? "", /Straße/);

  for (const [path, street, postal, city] of [
    ["from", "Altstrasse 1", "80331", "München"],
    ["to", "Neustrasse 2", "80333", "München"],
  ]) {
    await dom.input(dom.container.querySelector<HTMLInputElement>(`input[autocomplete="section-${path} street-address"]`)!, street!);
    await dom.input(dom.container.querySelector<HTMLInputElement>(`input[autocomplete="section-${path} postal-code"]`)!, postal!);
    await dom.input(dom.container.querySelector<HTMLInputElement>(`input[autocomplete="section-${path} address-level2"]`)!, city!);
  }
  const sections = [...dom.container.querySelectorAll("section")];
  for (const [index, section] of sections.slice(1, 3).entries()) {
    const floor = section.querySelectorAll('[role="combobox"]')[1]!;
    await act(async () => floor.dispatchEvent(new dom.window.MouseEvent("mousedown", { bubbles: true, button: 0 })));
    await dom.flush();
    const option = [...dom.window.document.querySelectorAll('[role="option"]')].find((item) => item.textContent === "EG")!;
    await dom.click(option);
    await dom.click(submit);
    assert.match(dom.container.querySelector('[role="alert"]')?.textContent ?? "", /Bitte wählen Sie den Aufzug/);
    assert.equal(submitted.length, 0);
    const lift = section.querySelectorAll('[role="combobox"]')[2]!;
    assert.equal(lift.getAttribute("aria-required"), "true");
    await act(async () => lift.dispatchEvent(new dom.window.MouseEvent("mousedown", { bubbles: true, button: 0 })));
    await dom.flush();
    const options = [...dom.window.document.querySelectorAll('[role="option"]')];
    assert.deepEqual(options.map((item) => item.textContent), [...ORDER_ADDRESS_LIFT_TYPES]);
    await dom.click(options.find((item) => item.textContent === (index === 0 ? "2 Personen" : "kein Aufzug"))!);
  }
  await dom.input(dom.container.querySelector<HTMLInputElement>('input[type="number"]')!, "2");
  const volumeButtons = [...dom.container.querySelectorAll("button")];
  const singleFurniture = volumeButtons.find((item) => item.value === "Nur einzelne Möbelstücke")!;
  const partialFurniture = volumeButtons.find((item) => item.value === "Ein Teil der Einrichtung")!;
  assert.ok(singleFurniture.querySelector('[data-testid="RadioButtonUncheckedIcon"]'));
  assert.ok(partialFurniture.querySelector('[data-testid="RadioButtonUncheckedIcon"]'));
  await dom.click(singleFurniture);
  assert.equal(singleFurniture.getAttribute("aria-pressed"), "true");
  assert.ok(singleFurniture.querySelector('[data-testid="RadioButtonCheckedIcon"]'));
  await dom.click(partialFurniture);
  assert.ok(singleFurniture.querySelector('[data-testid="RadioButtonUncheckedIcon"]'));
  assert.equal(partialFurniture.getAttribute("aria-pressed"), "true");
  assert.ok(partialFurniture.querySelector('[data-testid="RadioButtonCheckedIcon"]'));
  await dom.click(dom.container.querySelector('input[value="21-40"]')!);
  const demolition = [...dom.container.querySelectorAll(".MuiFormControl-root")].find((item) => item.textContent?.startsWith("Demontage"))!;
  await dom.click(demolition.querySelector('input[value="true"]')!);
  for (const [label, value] of [["Küchenbreite", "3"], ["Betten", "2"], ["Gesamtbreite der Schränke", "2"]]) {
    const element = [...dom.container.querySelectorAll("label")].find((item) => item.textContent === label)!;
    await dom.input(dom.container.querySelector<HTMLInputElement>(`input[id="${element.htmlFor}"]`)!, value!);
  }
  const heavy = [...sections[1]!.querySelectorAll(".MuiFormControl-root")].find((item) =>
    item.textContent?.startsWith("Klavier, Tresor oder andere schwere Gegenstände"),
  )!;
  await dom.click(heavy.querySelector('input[value="true"]')!);
  const preset = (name: string) => [...sections[1]!.querySelectorAll("label")].find((label) => label.textContent?.startsWith(`${name} (`))!.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
  assert.ok([...sections[1]!.querySelectorAll("label")].some((item) => item.textContent === "Klavier (kein E-Klavier)"));
  assert.ok([...sections[1]!.querySelectorAll("label")].some((item) => item.textContent === "Tresor (ab 80 kg)"));
  assert.equal(preset("Klavier").checked, false);
  assert.equal(preset("Tresor").checked, false);
  assert.equal([...sections[1]!.querySelectorAll("label")].some((item) => item.textContent === "Bezeichnung"), false);
  await dom.click(preset("Klavier"));
  await dom.click(preset("Tresor"));
  assert.equal([...sections[1]!.querySelectorAll("label")].some((item) => item.textContent?.startsWith("Anzahl Klavier")), false);
  await dom.click(preset("Tresor"));
  await dom.click([...sections[1]!.querySelectorAll("button")].find((item) => item.textContent === "Etwas anderes")!);
  for (const [label, value] of [["Bezeichnung", "Flügel"], ["Breite", "100"], ["Tiefe", "80"], ["Höhe", "60"], ["Gewicht", "200"], ["Anzahl", "2"]]) {
    const element = [...sections[1]!.querySelectorAll<HTMLLabelElement>("label")].find((item) => item.textContent === label)!;
    await dom.input(sections[1]!.querySelector<HTMLInputElement>(`input[id="${element.htmlFor}"]`)!, value!);
  }
  await dom.click([...sections[1]!.querySelectorAll("button")].find((item) => item.textContent === "Zeile")!);
  const remove = [...sections[1]!.querySelectorAll("button")].filter((item) => item.textContent?.includes("Gegenstand entfernen"));
  assert.equal(remove.length, 2);
  await dom.click(remove[1]!);
  await dom.click(heavy.querySelector('input[value="false"]')!);
  assert.equal([...sections[1]!.querySelectorAll("label")].some((item) => item.textContent === "Bezeichnung"), false);
  await dom.click(heavy.querySelector('input[value="true"]')!);
  const nameLabel = [...sections[1]!.querySelectorAll<HTMLLabelElement>("label")].find((item) => item.textContent === "Bezeichnung")!;
  assert.equal(sections[1]!.querySelector<HTMLInputElement>(`input[id="${nameLabel.htmlFor}"]`)?.value, "Flügel");
  assert.equal(preset("Klavier").checked, true);
  await dom.click(heavy.querySelector('input[value="false"]')!);
  const montage = [...sections[2]!.querySelectorAll(".MuiFormControl-root")].find((item) => item.textContent?.startsWith("Montage"))!;
  assert.ok(montage);
  assert.ok(!sections[1]!.contains(montage));
  await dom.click(montage.querySelector('input[value="true"]')!);
  const montageCheckbox = (text: string) => [...sections[2]!.querySelectorAll<HTMLLabelElement>("label")]
    .find((item) => item.textContent === text)?.querySelector<HTMLInputElement>('input[type="checkbox"]');
  assert.equal(montageCheckbox("2 Betten")?.checked, false);
  assert.equal(montageCheckbox("Schränke (2 m Gesamtbreite)")?.checked, false);
  assert.equal(montageCheckbox("3 m Küche"), undefined);
  await dom.click(montageCheckbox("2 Betten")!);
  await dom.click(montageCheckbox("Schränke (2 m Gesamtbreite)")!);
  await dom.click(montageCheckbox("Schränke (2 m Gesamtbreite)")!);
  await dom.click(demolition.querySelector('input[value="false"]')!);
  assert.equal(montageCheckbox("2 Betten"), undefined);
  await dom.click(demolition.querySelector('input[value="true"]')!);
  assert.equal(montageCheckbox("2 Betten")?.checked, true);
  const bedsLabel = [...sections[1]!.querySelectorAll<HTMLLabelElement>("label")].find((item) => item.textContent === "Betten")!;
  const beds = sections[1]!.querySelector<HTMLInputElement>(`input[id="${bedsLabel.htmlFor}"]`)!;
  await dom.input(beds, "3");
  assert.equal(montageCheckbox("3 Betten")?.checked, true);
  await dom.input(beds, "2");
  await dom.click(montage.querySelector('input[value="false"]')!);
  assert.equal(montageCheckbox("2 Betten"), undefined);
  await dom.click(montage.querySelector('input[value="true"]')!);
  assert.equal(montageCheckbox("2 Betten")?.checked, true);
  const assemblyLabel = [...sections[2]!.querySelectorAll("label")].find((item) => item.textContent === "Was soll montiert werden?")!;
  const assemblyField = sections[2]!.querySelector<HTMLTextAreaElement>(`textarea[id="${assemblyLabel.htmlFor}"]`)!;
  await dom.input(assemblyField, "Ein Regal");
  await dom.input(dom.container.querySelector<HTMLInputElement>('input[autocomplete="given-name"]')!, "Ada");
  await dom.input(dom.container.querySelector<HTMLInputElement>('input[autocomplete="family-name"]')!, "Beispiel");
  const email = dom.container.querySelector<HTMLInputElement>('input[autocomplete="email"]')!;
  const lastName = dom.container.querySelector<HTMLInputElement>('input[autocomplete="family-name"]')!;
  const contactChoice = dom.container.querySelector('[role="group"][aria-label="Kontakt über"]')!;
  const emailChoice = contactChoice.querySelector<HTMLButtonElement>('button[value="email"]')!;
  const whatsappChoice = contactChoice.querySelector<HTMLButtonElement>('button[value="whatsapp"]')!;
  assert.ok(lastName.compareDocumentPosition(contactChoice) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING);
  assert.ok(contactChoice.compareDocumentPosition(email) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING);
  assert.equal(email.required, true);
  assert.equal(emailChoice.getAttribute("aria-pressed"), "true");
  assert.ok(emailChoice.querySelector('[data-testid="EmailOutlinedIcon"]'));
  assert.ok(emailChoice.querySelector('[data-testid="RadioButtonCheckedIcon"][aria-hidden="true"]'));
  assert.ok(whatsappChoice.querySelector('[data-testid="RadioButtonUncheckedIcon"][aria-hidden="true"]'));
  assert.ok(whatsappChoice.querySelector('[data-testid="WhatsAppIcon"]'));
  assert.equal(dom.container.querySelector('input[autocomplete="tel"]'), null);
  assert.ok(!dom.container.textContent?.includes("Fotos oder Möbelliste hinzufügen"));
  const note = [...dom.container.querySelectorAll<HTMLTextAreaElement>("textarea")].find((item) => item.labels?.[0]?.textContent?.includes("Weitere Details"))!;
  await dom.input(note, "Ein Sofa");
  await dom.click(submit);
  assert.equal(submitted.length, 0);
  assert.ok([...dom.container.querySelectorAll('[role="alert"]')].some((item) => item.textContent?.includes("E-Mail-Adresse")));
  await dom.input(email, "ungültig");
  await dom.click(whatsappChoice);
  assert.equal(whatsappChoice.getAttribute("aria-pressed"), "true");
  assert.ok(whatsappChoice.querySelector('[data-testid="RadioButtonCheckedIcon"][aria-hidden="true"]'));
  assert.ok(emailChoice.querySelector('[data-testid="RadioButtonUncheckedIcon"][aria-hidden="true"]'));
  assert.equal(dom.container.querySelector('input[autocomplete="email"]'), null);
  const phone = dom.container.querySelector<HTMLInputElement>('input[autocomplete="tel"]')!;
  assert.equal(phone.required, true);
  await dom.click(submit);
  assert.ok([...dom.container.querySelectorAll('[role="alert"]')].some((item) => item.textContent?.includes("WhatsApp-Nummer")));
  await dom.input(phone, "abc");
  await dom.click(submit);
  assert.equal(submitted.length, 0);
  assert.ok([...dom.container.querySelectorAll('[role="alert"]')].some((item) => item.textContent?.includes("gültige Telefonnummer")));
  await dom.input(phone, "089123456");
  await dom.click(emailChoice);
  assert.equal(dom.container.querySelector<HTMLInputElement>('input[autocomplete="email"]')?.value, "ungültig");
  await dom.click(whatsappChoice);
  assert.equal(dom.container.querySelector<HTMLInputElement>('input[autocomplete="tel"]')?.value, "089123456");
  await dom.click(submit);
  assert.equal(submitted.length, 0);
  assert.ok([...dom.container.querySelectorAll('[role="alert"]')].some((item) => item.textContent?.includes("Datenschutzerklärung")));
  const privacy = [...dom.container.querySelectorAll<HTMLLabelElement>("label")].find((item) => item.textContent?.includes("Datenschutzerklärung"))!;
  await dom.click(privacy.querySelector('input[type="checkbox"]')!);
  await dom.input(assemblyField, "a".repeat(1000));
  await dom.click(submit);
  assert.equal(submitted.length, 0);
  assert.ok([...dom.container.querySelectorAll('[role="alert"]')].some((item) => item.textContent?.includes("1000 Zeichen")));
  await dom.input(assemblyField, "Ein Regal");
  await dom.click(submit);
  await dom.flush();
  assert.ok([...dom.container.querySelectorAll('[role="alert"]')].some((item) => item.textContent?.includes("erneut versuchen")));
  assert.equal(dom.container.querySelector<HTMLInputElement>('input[autocomplete="given-name"]')?.value, "Ada");
  const payload = submitted[0];
  assert.ok(payload?.details);
  assert.equal(payload.customer.email, "");
  assert.equal(payload.customer.phone, "089123456");
  assert.equal(payload.orderSource, "schnell");
  assert.deepEqual(payload.details.quick, {
    furnitureAmount: "Ein Teil der Einrichtung", boxRange: "21-40",
    fromLift: true, toLift: false, assemblyDetails: "2 Betten\nEin Regal", contactMethod: "whatsapp",
  });
  assert.equal(payload.from.liftType, "2 Personen");
  assert.equal(payload.to?.liftType, "kein Aufzug");
  assert.equal(payload.to?.montage, true);
  assert.equal(payload.note, "Ein Sofa");
  assert.equal(payload.details.furniture.ownItems, "");
  assert.equal(payload.details.furniture.heavy, false);
  assert.equal(payload.details.furniture.heavyText, "");
  assert.deepEqual(payload.imageClaims, []);
  assert.deepEqual(
    (({ kitchenWidth, bedNumber, wardrobeWidth }) => ({ kitchenWidth, bedNumber, wardrobeWidth }))(payload.from),
    { kitchenWidth: 3, bedNumber: 2, wardrobeWidth: 2 },
  );
  await dom.click(montageCheckbox("Schränke (2 m Gesamtbreite)")!);
  await dom.click(heavy.querySelector('input[value="true"]')!);
  await dom.click(submit);
  assert.equal(submitted[1]?.details?.quick?.assemblyDetails, "2 Betten\nSchränke (2 m Gesamtbreite)\nEin Regal");
  assert.equal(submitted[1]?.details?.furniture.heavyText, "1 × Klavier\n2 × Flügel (100 × 80 × 60 cm), 200 kg");
  await dom.click(preset("Tresor"));
  await dom.click(submit);
  await dom.flush();
  assert.match(dom.container.querySelector('[role="status"]')?.textContent ?? "", /1234/);
  const emailLink = [...dom.container.querySelectorAll<HTMLAnchorElement>("a")].find((item) => item.textContent?.includes("Per E-Mail senden"))!;
  const whatsappLink = [...dom.container.querySelectorAll<HTMLAnchorElement>("a")].find((item) => item.textContent?.includes("WhatsApp öffnen"))!;
  const emailUrl = new URL(emailLink.href);
  const whatsappUrl = new URL(whatsappLink.href);
  assert.equal(emailUrl.pathname, "company@example.test");
  assert.match(emailUrl.searchParams.get("subject") ?? "", /1234/);
  assert.match(emailUrl.searchParams.get("body") ?? "", /1234/);
  assert.equal(whatsappUrl.origin + whatsappUrl.pathname, "https://wa.me/491234567890");
  assert.match(whatsappUrl.searchParams.get("text") ?? "", /1234/);
  assert.equal(submitted.length, 3);
  assert.equal(submitted[2]?.details?.furniture.heavy, true);
  assert.equal(submitted[2]?.details?.furniture.heavyText, "1 × Klavier\n1 × Tresor\n2 × Flügel (100 × 80 × 60 cm), 200 kg");
});

test("quick form marks invalid fields after a failed submit until they are valid", async (context) => {
  context.mock.method(globalThis, "fetch", async (url: string) =>
    Response.json({
      data: url.endsWith("/config")
        ? {
            privacyUrl: "https://example.test/privacy",
            boxCalculatorUrl: null,
            successUrl: null,
            companyEmail: null,
            whatsappNumber: null,
            boxVolume: null,
            wardrobeBoxVolume: null,
            uploadsAvailable: false,
            placesAvailable: false,
          }
        : [],
    }),
  );
  const dom = await mount(createElement(App));
  context.after(() => dom.cleanup());
  const quick = [...dom.container.querySelectorAll("button")].find((item) =>
    item.textContent?.includes("Schnelle Kostenschätzung"),
  )!;
  await dom.click(quick);
  await dom.flush();
  const field = (autocomplete: string) =>
    dom.container.querySelector<HTMLInputElement>(
      `input[autocomplete="${autocomplete}"]`,
    )!;
  const submit = [...dom.container.querySelectorAll("button")].find(
    (item) => item.textContent === "Kostenschätzung anfragen",
  )!;

  await dom.click(submit);
  const marked = [
    "section-from street-address",
    "section-from postal-code",
    "section-from address-level2",
    "section-to street-address",
    "section-to postal-code",
    "section-to address-level2",
    "given-name",
    "family-name",
    "email",
  ];
  for (const autocomplete of marked) {
    assert.equal(field(autocomplete).getAttribute("aria-invalid"), "true", autocomplete);
  }
  assert.equal(
    dom.container.querySelector<HTMLInputElement>('input[type="number"]')
      ?.getAttribute("aria-invalid"),
    "true",
  );

  await dom.input(field("section-from street-address"), "Altstraße 1");
  assert.equal(field("section-from street-address").getAttribute("aria-invalid"), "false");
  assert.equal(field("section-from postal-code").getAttribute("aria-invalid"), "true");
});

test("quick request keeps its confirmation instead of following the success URL", async (context) => {
  context.mock.method(globalThis, "fetch", async (url: string) => {
    if (url.endsWith("/config"))
      return Response.json({
        data: {
          privacyUrl: "https://example.test/privacy",
          boxCalculatorUrl: null,
          successUrl: "https://example.test/danke",
          companyEmail: null,
          whatsappNumber: null,
          boxVolume: null,
          wardrobeBoxVolume: null,
          uploadsAvailable: false,
          placesAvailable: false,
        },
      });
    return Response.json({ data: { orderNumber: 4321 } }, { status: 201 });
  });
  const dom = await mount(createElement(App));
  context.after(() => dom.cleanup());
  await dom.click([...dom.container.querySelectorAll("button")].find((item) =>
    item.textContent?.includes("Schnelle Kostenschätzung"),
  )!);
  await dom.flush();
  const sections = [...dom.container.querySelectorAll("section")];
  for (const path of ["from", "to"] as const) {
    await dom.input(dom.container.querySelector<HTMLInputElement>(
      `input[autocomplete="section-${path} street-address"]`)!, "Altstraße 1");
    await dom.input(dom.container.querySelector<HTMLInputElement>(
      `input[autocomplete="section-${path} postal-code"]`)!, "80331");
    await dom.input(dom.container.querySelector<HTMLInputElement>(
      `input[autocomplete="section-${path} address-level2"]`)!, "München");
  }
  for (const [index, section] of sections.slice(1, 3).entries()) {
    const floor = section.querySelectorAll('[role="combobox"]')[1]!;
    await act(async () => floor.dispatchEvent(new dom.window.MouseEvent("mousedown", { bubbles: true, button: 0 })));
    await dom.flush();
    await dom.click([...dom.window.document.querySelectorAll('[role="option"]')]
      .find((item) => item.textContent === "EG")!);
    const lift = section.querySelectorAll('[role="combobox"]')[2]!;
    await act(async () => lift.dispatchEvent(new dom.window.MouseEvent("mousedown", { bubbles: true, button: 0 })));
    await dom.flush();
    await dom.click([...dom.window.document.querySelectorAll('[role="option"]')]
      .find((item) => item.textContent === (index === 0 ? "2 Personen" : "kein Aufzug"))!);
  }
  await dom.input(dom.container.querySelector<HTMLInputElement>('input[type="number"]')!, "2");
  await dom.click([...dom.container.querySelectorAll("button")]
    .find((item) => item.value === "Ein Teil der Einrichtung")!);
  await dom.click(dom.container.querySelector('input[value="21-40"]')!);
  await dom.input(dom.container.querySelector<HTMLInputElement>('input[autocomplete="given-name"]')!, "Ada");
  await dom.input(dom.container.querySelector<HTMLInputElement>('input[autocomplete="family-name"]')!, "Beispiel");
  await dom.input(dom.container.querySelector<HTMLInputElement>('input[autocomplete="email"]')!, "ada@example.test");
  await dom.click([...dom.container.querySelectorAll("label")]
    .find((item) => item.textContent?.includes("Datenschutzerklärung"))!
    .querySelector('input[type="checkbox"]')!);

  const errorSpy = context.mock.method(console, "error", () => {});
  const submit = [...dom.container.querySelectorAll("button")].find(
    (item) => item.textContent === "Kostenschätzung anfragen",
  )!;
  await dom.click(submit);
  await dom.flush();
  const navigations = errorSpy.mock.calls
    .map((call) => call.arguments.map(String).join(" "))
    .filter((text) => text.includes("Not implemented: navigation"));
  assert.deepEqual(navigations, []);
  assert.match(dom.container.querySelector('[role="status"]')?.textContent ?? "", /4321/);
});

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

test("date input respects the later of Berlin today and the selected start date", async () => {
  const { DateField } = await import("../src/DateField.js");
  for (const [min, expected] of [["2026-12-05", "2026-12-06"], ["2026-12-07", "2026-12-07"]]) {
    const dom = await mount(createElement(DateField, {
      label: "Umzugstermin", value: "", onChange: () => {}, today: "2026-12-06", min,
    }));
    try {
      assert.equal(dom.container.querySelector<HTMLInputElement>('input[type="date"]')?.min, expected);
    } finally {
      await dom.cleanup();
    }
  }
});

test("invalid fields show an error toast, focus and scroll again on repeated validation", async (context) => {
  context.mock.method(globalThis, "fetch", async (url: string) =>
    Response.json({
      data: url.endsWith("/config")
        ? {
            privacyUrl: "https://example.test/privacy",
            boxCalculatorUrl: null,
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
  await chooseDetailed(dom);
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
            boxCalculatorUrl: null,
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
  await chooseDetailed(dom);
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
            boxCalculatorUrl: null,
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
  await chooseDetailed(dom);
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
  assert.equal(dom.window.document.activeElement?.tagName, "H2");
  assert.equal(dom.window.document.activeElement?.textContent, "Auszug");
  assert.match(
    dom.container.querySelector('[aria-current="step"]')?.textContent ?? "",
    /Auszug/,
  );
  assert.equal(
    dom.container.querySelector('input[autocomplete="given-name"]'),
    null,
  );
  const disposalLabel = [...dom.container.querySelectorAll("label")].find(
    (label) => label.textContent === "Entsorgung",
  );
  assert.ok(disposalLabel);
  const disposalGroup = dom.container.querySelector(
    `[role="radiogroup"][aria-labelledby="${disposalLabel.id}"]`,
  );
  assert.ok(disposalGroup);
  const yes = disposalGroup.querySelector<HTMLInputElement>('input[value="true"]');
  const no = disposalGroup.querySelector<HTMLInputElement>('input[value="false"]');
  assert.ok(yes);
  assert.ok(no);
  assert.equal(dom.container.querySelector("textarea"), null);
  await dom.click(yes);
  const description = dom.container.querySelector<HTMLTextAreaElement>("textarea");
  assert.ok(description);
  await dom.input(description, "Ein altes Sofa");
  await dom.click(no);
  assert.equal(dom.container.querySelector("textarea"), null);
  await dom.click(yes);
  assert.equal(dom.container.querySelector("textarea")?.value, "Ein altes Sofa");
  const heavyLabel = [...dom.container.querySelectorAll("label")].find(
    (label) => label.textContent === "Besonders schwere Gegenstände, ab 100kg",
  );
  assert.ok(heavyLabel);
  const heavyGroup = dom.container.querySelector(
    `[role="radiogroup"][aria-labelledby="${heavyLabel.id}"]`,
  );
  assert.ok(heavyGroup);
  const heavyYes = heavyGroup.querySelector<HTMLInputElement>('input[value="true"]');
  assert.ok(heavyYes);
  await dom.click(heavyYes);
  const nameLabel = [...dom.container.querySelectorAll("label")].find(
    (label) => label.textContent === "Bezeichnung",
  );
  assert.ok(nameLabel);
  const name = dom.container.querySelector<HTMLInputElement>(`#${nameLabel.htmlFor}`);
  assert.ok(name);
  await dom.input(name, "Klavier");
  await dom.click(button("Zeile"));
  const removeButtons = [...dom.container.querySelectorAll("button")].filter(
    (item) => item.textContent?.includes("Gegenstand entfernen"),
  );
  assert.equal(removeButtons.length, 2);
  await dom.click(removeButtons[1]!);
  assert.equal(name.value, "Klavier");
  assert.equal(
    [...dom.container.querySelectorAll("button")].filter((item) =>
      item.textContent?.includes("Gegenstand entfernen"),
    ).length,
    1,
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
