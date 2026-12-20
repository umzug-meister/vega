import assert from "node:assert/strict";
import test from "node:test";
import {
  generateOrderPdf,
  orderPdfEditDate,
  orderPdfFilename,
  normalizeOrderPdfFilename,
} from "../src/pdf/order-pdf.js";
import { orderPdfFixture } from "./order-pdf-fixture.js";

const now = new Date("2026-10-10T10:00:00Z");
const streams = (pdf: Buffer) =>
  [...pdf.toString("latin1").matchAll(/stream\n([\s\S]*?)\nendstream/g)].map(
    (match) => match[1]!,
  );

test("confirmed PDF names are normalized, safe and stable across order edits", () => {
  assert.equal(normalizeOrderPdfFilename("  Angebot Müller  "), "Angebot Müller.pdf");
  assert.equal(normalizeOrderPdfFilename("  Angebot.PDF  "), "Angebot.pdf");
  for (const value of [undefined, null, 3, "", "  ", ".pdf", ".", "..", "../angebot", "a/b", "a\\b", "a\nb", "a:b", "a?b", "a\u0000b"])
    assert.equal(normalizeOrderPdfFilename(value), null, String(value));
  assert.equal(normalizeOrderPdfFilename("a".repeat(251)), `${"a".repeat(251)}.pdf`);
  assert.equal(normalizeOrderPdfFilename("a".repeat(252)), null);
  assert.equal(normalizeOrderPdfFilename("ä".repeat(126)), null);
  const input = orderPdfFixture();
  input.data.movingDate = "2027-01-01";
  input.data.customer.lastName = "Changed";
  assert.equal(orderPdfFilename({ ...input, pdfFilename: "Bestätigtes Angebot.pdf" }), "Bestätigtes Angebot.pdf");
});

test("order PDF renders saved customer, positions and amounts with a valid attachment filename", () => {
  const input = orderPdfFixture();
  input.services.push(
    {
      id: 22,
      name: "Nicht im Kundenformular",
      price: 42,
      sort: 3,
      kind: "service",
    },
    {
      id: 23,
      name: "Ausgeblendete Verpackung",
      price: 7,
      sort: 4,
      kind: "packaging",
    },
  );
  const pdf = generateOrderPdf(input, now);
  assert.equal(pdf.subarray(0, 4).toString("ascii"), "%PDF");
  assert.ok(pdf.byteLength < 500_000, "order PDF should compress its logo image");
  const pageCount = pdf.toString("latin1").match(/\/Type \/Page\b/g)?.length;
  assert.equal(pageCount, 4);
  const content = pdf.toString("latin1");
  assert.match(content, /%%EOF\s*$/u);
  for (const value of [
    "Ada",
    "Beispiel",
    "Sofa",
    "Bett",
    "Bohren",
    "Umzugskarton",
    "Halteverbot",
    "Leistungen",
    "Einzelpreis",
    "1.190,00",
    "119,00",
    "1.309,00",
    "089 413 277 31",
    "0163 918 5996",
    "0176 101 719 90",
    "Nicht im Kundenformular",
    "Ausgeblendete Verpackung",
  ])
    assert.ok(content.includes(value), value);
  assert.equal(
    orderPdfFilename(orderPdfFixture()),
    "24.10.2026_Beispiel_1042_3+2x3.5_4_Std_1xHVZ.pdf",
  );
});

test("order PDF retains the saved multiline hourly crew description", () => {
  const input = orderPdfFixture();
  input.data.details!.conditions = [
    {
      description:
        "5 Träger / 2 x LKW 3,5t\nMindestabnahme: 6 Stunden, jede weitere Stunde: 265 €/Std\nMaximale Abnahme: 7 Stunden",
      quantity: 2,
      unitPrice: 735,
      amount: 1470,
      kind: "base",
    },
  ];
  const pdf = generateOrderPdf(input, now).toString("latin1");
  for (const text of [
    "2 x LKW 3,5t",
    "Mindestabnahme: 6 Stunden",
    "jede weitere Stunde:",
    "265",
    "Maximale Abnahme: 7 Stunden",
    "735,00",
    "2",
    "1.470,00",
  ])
    assert.ok(pdf.includes(text), text);
});

test("fixed-price order PDF contains no minimum or additional-hour language", () => {
  const input = orderPdfFixture();
  input.data.details!.basis.hours = 0;
  input.data.details!.basis.basePrice = 300;
  input.data.details!.conditions = [
    { description: "2 Träger / 1 x LKW 3,5t", amount: 300, kind: "base" },
    { description: "An-/Abfahrtskosten", amount: 90, kind: "travel" },
  ];
  const pdf = generateOrderPdf(input, now).toString("latin1");
  assert.ok(pdf.includes("Gesamt:"));
  assert.ok(pdf.includes("390,00"));
  assert.ok(!pdf.includes("Gesamtpreis f"));
  assert.ok(!pdf.includes("weitere Stunde"));
  assert.ok(!pdf.includes("Mindestabnahme"));
});

test("historically archived and restored orders recover their last edit date from the journal", () => {
  const createdAt = new Date("2026-08-01T10:00:00Z");
  const editedAt = new Date("2026-09-15T10:00:00Z");
  const updatedAt = new Date("2026-10-11T10:00:00Z");
  for (const action of ["ARCHIVED", "RESTORED"]) {
    const order = { createdAt, updatedAt };
    assert.equal(
      orderPdfEditDate(
        order,
        { action, createdAt: updatedAt },
        { createdAt: editedAt },
      ),
      editedAt,
    );
    assert.equal(
      orderPdfEditDate(order, { action, createdAt: updatedAt }, null),
      createdAt,
    );
    const recovered = orderPdfEditDate(
      order,
      { action, createdAt: updatedAt },
      { createdAt: editedAt },
    );
    assert.ok(
      generateOrderPdf(orderPdfFixture(), recovered)
        .toString("latin1")
        .includes("15.9.2026"),
    );
  }
  assert.equal(
    orderPdfEditDate(
      { createdAt, updatedAt },
      { action: "UPDATED", createdAt: updatedAt },
      { createdAt: editedAt },
    ),
    updatedAt,
  );
  assert.equal(
    orderPdfEditDate({ createdAt, updatedAt }, null, null),
    updatedAt,
  );
});

test("order PDF displays the supplied last-edit date rather than today's export date", () => {
  const pdf = generateOrderPdf(
    orderPdfFixture(),
    new Date("2025-02-03T23:30:00Z"),
  ).toString("latin1");
  assert.ok(pdf.includes("4.2.2025"));
  assert.ok(!pdf.includes("10.10.2026"));
});

test("PDF handles incomplete saved drafts without invalid dates or invented data", () => {
  const input = orderPdfFixture();
  input.data.movingDate = "";
  input.data.customer.lastName = "";
  delete input.data.details;
  const pdf = generateOrderPdf(input, now);
  assert.ok(pdf.length > 1000);
  assert.ok(!pdf.toString("latin1").includes("NaN"));
  assert.ok(!pdf.toString("latin1").includes("undefined"));
  assert.equal(orderPdfFilename(input), "_Auftrag_1042_1xHVZ.pdf");
});

test("order PDF includes only the loading address when no destination exists", () => {
  const input = orderPdfFixture();
  input.data.details!.showSecondaryTo = false;
  delete input.data.details!.secondaryTo;
  delete input.data.to;
  const pdf = generateOrderPdf(input, now).toString("latin1");
  assert.ok(pdf.includes("Beladestelle"));
  assert.ok(!pdf.includes("Musterstraße 2"));
  assert.ok(!pdf.includes("Bürostraße 4"));
});

test("saved custom-item notes, own furniture lists and removed services are retained", () => {
  const input = orderPdfFixture();
  const details = input.data.details!;
  details.furniture.expensive = true;
  details.furniture.expensiveText = "Antike Vase";
  details.furniture.heavy = true;
  details.furniture.heavyText = "Tresor";
  details.furniture.bulky = true;
  details.furniture.bulkyText = "Fluegel";
  details.furniture.ownItems = "Eigene Liste: Tisch und zwei Stuehle";
  details.extras.services.push({
    kind: "service",
    catalogId: 999,
    name: "Entfernter Katalogeintrag",
    quantity: 2,
  });
  details.basis.hours = 0;
  const pdf = generateOrderPdf(input, now).toString("latin1");
  for (const text of [
    "Antike Vase",
    "Tresor",
    "Fluegel",
    "Eigene Liste",
    "Entfernter Katalogeintrag",
    "Gesamt:",
  ])
    assert.ok(pdf.includes(text), text);
  assert.ok(!pdf.includes("Gesamtpreis f"));
});

test("order PDF includes quick inquiry details on page 3", () => {
  const input = orderPdfFixture();
  input.data.details!.quick = {
    furnitureAmount: "Der größte Teil der Einrichtung",
    boxRange: "Mehr als 60",
    fromLift: true,
    toLift: false,
    assemblyDetails: "2 Kleiderschränke und 1 Bett",
  };
  input.data.note = "";
  const pdf = generateOrderPdf(input, now);
  const content = pdf.toString("latin1");
  assert.ok(content.includes("weitere Informationen auf Seite 3"));
  const pageCount = content.match(/\/Type \/Page\b/g)?.length;
  assert.equal(pageCount, 4);
  const page3 = streams(pdf).find((stream) =>
    stream.includes(`1042 | Seite 3/${pageCount}`),
  );
  assert.ok(page3, "page 3 stream should exist");
  for (const text of [
    "Angaben aus Anfrage",
    "Umzugsmenge",
    "Der größte Teil der Einrichtung",
    "Geschätzte Kartonanzahl",
    "Mehr als 60",
    "Montage",
    "2 Kleiderschränke und 1 Bett",
  ])
    assert.ok(page3.includes(text), text);
  const page1 = streams(pdf).find((stream) =>
    stream.includes(`1042 | Seite 1/${pageCount}`),
  );
  assert.ok(page1);
  assert.ok(!page1.includes("Der größte Teil der Einrichtung"));
});

test("long content paginates and every page has its own numbered footer", () => {
  const input = orderPdfFixture();
  input.data.note = "Zusatzinformation ".repeat(2000);
  input.data.details!.furniture.items = Array.from({ length: 150 }, (_, i) => ({
    name: `Moebel ${i}`,
    quantity: 1,
    category: "Wohnzimmer",
  }));
  const pdf = generateOrderPdf(input, now);
  const count = pdf.toString("latin1").match(/\/Type \/Page\b/g)!.length;
  assert.ok(count > 4);
  for (const [index, stream] of streams(pdf).slice(0, count).entries())
    assert.ok(stream.includes(`1042 | Seite ${index + 1}/${count}`));
});

test("attachment filenames cannot contain paths or control characters", () => {
  const input = orderPdfFixture();
  input.data.customer.lastName = "Test/..\\Name\r\n";
  assert.ok(!/[/\\\r\n]/u.test(orderPdfFilename(input)));
});
