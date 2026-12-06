import assert from "node:assert/strict";
import test from "node:test";
import {
  hasUnchangedCustomerDateRange,
  validateCustomerFormInput,
  validateOrderCreateInput,
} from "../src/orders/order-input.js";
import { orderFixture, quickOrderFixture } from "./fixtures/order.js";

test("quick requests require the short contract and preserve qualitative data", () => {
  const input = quickOrderFixture();
  const parsed = validateOrderCreateInput(input, { allowMissingPhone: true });
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.deepEqual(parsed.value.details?.quick, input.details?.quick);
  assert.deepEqual(validateCustomerFormInput(parsed.value, { quick: true }), []);
  assert.notEqual(validateCustomerFormInput(parsed.value).length, 0);

  const phoneOnly = {
    ...input,
    customer: { ...input.customer, email: "", phone: "089123456" },
    details: { ...input.details!, quick: { ...input.details!.quick!, contactMethod: "whatsapp" as const } },
  };
  const parsedPhone = validateOrderCreateInput(phoneOnly, { allowMissingPhone: true });
  assert.ok(parsedPhone.ok);
  assert.deepEqual(validateCustomerFormInput(parsedPhone.value, { quick: true }), []);
  const noContact = { ...parsedPhone.value, customer: { ...parsedPhone.value.customer, phone: "" } };
  assert.ok(validateCustomerFormInput(noContact, { quick: true }).some((issue) => issue.field === "customer.phone"));
  assert.ok(validateCustomerFormInput({ ...parsed.value, customer: { ...parsed.value.customer, email: "", phone: "089123456" } }, { quick: true }).some((issue) => issue.field === "customer.email"));
  assert.ok(validateCustomerFormInput({ ...parsedPhone.value, customer: { ...parsedPhone.value.customer, email: "ada@example.test", phone: "" } }, { quick: true }).some((issue) => issue.field === "customer.phone"));
  const { contactMethod: _contactMethod, ...oldQuick } = parsed.value.details!.quick!;
  const oldInput = { ...parsed.value, details: { ...parsed.value.details!, quick: oldQuick } };
  assert.equal(validateOrderCreateInput(oldInput, { allowIncomplete: true, allowStaffPricing: true }).ok, true);
  assert.ok(validateCustomerFormInput(oldInput, { quick: true }).some((issue) => issue.field === "details.quick.contactMethod"));
  assert.ok(validateCustomerFormInput({ ...parsed.value, privacyAccepted: false }, { quick: true }).some((issue) => issue.field === "privacyAccepted"));
  assert.ok(validateCustomerFormInput({ ...parsed.value, movingDate: "2026-11-16" }, { quick: true }).some((issue) => issue.field === "dateFixed"));
});

test("quick request dates use the current Berlin calendar day", () => {
  const input = quickOrderFixture();
  const now = new Date("2026-12-05T23:30:00Z");
  const issues = (movingDate: string, dateFixed: boolean) =>
    validateCustomerFormInput({
      ...input,
      movingDate,
      dateFixed,
      ...(dateFixed ? {} : { dateFrom: movingDate, dateTo: "2026-12-10" }),
    }, { quick: true, now });
  assert.ok(issues("2026-12-05", true).some((issue) => issue.field === "movingDate"));
  assert.ok(issues("2026-12-05", false).some((issue) => issue.field === "dateFrom"));
  assert.deepEqual(issues("2026-12-06", true), []);
  assert.deepEqual(issues("2026-12-06", false), []);
});

test("quick lift types agree with the yes/no details while older requests remain valid", () => {
  const input = quickOrderFixture();
  const details = input.details!.quick!;
  const selected = {
    ...input,
    from: { ...input.from, liftType: "2 Personen" },
    to: { ...input.to!, liftType: "kein Aufzug" },
    details: { ...input.details!, quick: { ...details, fromLift: true, toLift: false } },
  };
  const parsed = validateOrderCreateInput(selected, { allowMissingPhone: true });
  assert.ok(parsed.ok);
  assert.equal(parsed.value.from.liftType, "2 Personen");
  assert.equal(parsed.value.to?.liftType, "kein Aufzug");
  assert.deepEqual(validateCustomerFormInput(parsed.value, { quick: true }), []);
  const inconsistent = {
    ...parsed.value,
    details: { ...parsed.value.details!, quick: { ...parsed.value.details!.quick!, fromLift: false, toLift: true } },
  };
  assert.deepEqual(
    validateCustomerFormInput(inconsistent, { quick: true }).map((issue) => issue.field),
    ["from.liftType", "to.liftType"],
  );
  assert.deepEqual(validateCustomerFormInput(input, { quick: true }), []);
});

test("quick requests reject invalid qualitative values and staff pricing", () => {
  const input = quickOrderFixture();
  const quick = input.details!.quick!;
  for (const altered of [
    { ...quick, boxRange: "25" },
    { ...quick, furnitureAmount: "50 Prozent" },
    { ...quick, fromLift: "2 Personen" },
    { ...quick, contactMethod: "sms" },
    { ...quick, assemblyDetails: "x".repeat(1001) },
  ]) {
    const invalid = { ...input, details: { ...input.details!, quick: altered } };
    assert.equal(validateOrderCreateInput(invalid, { allowMissingPhone: true }).ok, false);
  }
  const priced = { ...input, details: { ...input.details!, basis: { ...input.details!.basis, basePrice: 50 } } };
  assert.equal(validateOrderCreateInput(priced, { allowMissingPhone: true }).ok, false);
  assert.equal(validateOrderCreateInput(priced, { allowMissingPhone: true, allowStaffPricing: true }).ok, true);
  assert.equal(validateOrderCreateInput(input).ok, false);
});

const validOrder = {
  customer: {
    firstName: "Ada",
    lastName: "Beispiel",
    phone: "+49 89 123456",
    email: "ada@example.test",
    unexpected: "must not be retained",
  },
  from: { street: "Altstraße 1", postalCode: "80331", city: "München" },
  to: { street: "Neustraße 2", postalCode: "80333", city: "München" },
  movingDate: "2026-11-15",
  movingTime: "07:30",
  note: "Bitte vorher anrufen.",
  price: 0.01,
};

test("staff updates cannot set, replace or remove customer date ranges", () => {
  const range = { dateFrom: "2026-11-02", dateTo: "2026-11-04" };
  assert.equal(hasUnchangedCustomerDateRange(range, range), true);
  assert.equal(
    hasUnchangedCustomerDateRange({ ...range, dateFrom: "2026-11-03" }, range),
    false,
  );
  assert.equal(
    hasUnchangedCustomerDateRange({ ...range, dateTo: "2026-11-05" }, range),
    false,
  );
  assert.equal(hasUnchangedCustomerDateRange({}, range), false);
  assert.equal(hasUnchangedCustomerDateRange(range, {}), false);
  assert.equal(
    hasUnchangedCustomerDateRange({ dateFrom: "", dateTo: "" }, {}),
    true,
  );
  assert.equal(hasUnchangedCustomerDateRange({}, null), true);
  assert.equal(validateOrderCreateInput({ ...validOrder, ...range }).ok, true);
});

test("validates order submission and strips fields outside the approved input contract", () => {
  const result = validateOrderCreateInput(validOrder);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal("price" in result.value, false);
  assert.equal("unexpected" in result.value.customer, false);
  assert.deepEqual(result.value.from, validOrder.from);
});

test("validates disposal details and preserves them in the order", () => {
  const input = {
    ...validOrder,
    from: { ...validOrder.from, disposalRequested: true, disposalDetails: " Altes Sofa " },
  };
  const result = validateOrderCreateInput(input);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.value.from.disposalRequested, true);
    assert.equal(result.value.from.disposalDetails, "Altes Sofa");
  }
  for (const from of [
    { ...input.from, disposalRequested: "ja" },
    { ...input.from, disposalDetails: "x".repeat(5001) },
  ]) {
    assert.equal(validateOrderCreateInput({ ...input, from }).ok, false);
  }
});

test("only staff orders may omit the destination address", () => {
  const { to: _destination, ...singleAddressOrder } = validOrder;
  assert.equal(
    validateOrderCreateInput(singleAddressOrder, { allowStaffPricing: true }).ok,
    true,
  );
  const publicResult = validateOrderCreateInput(singleAddressOrder);
  assert.equal(publicResult.ok, false);
  if (!publicResult.ok)
    assert.ok(publicResult.issues.some((issue) => issue.field === "to"));
});

test("accepts Maisonette-Wohnung as an address object type", () => {
  const input = orderFixture();
  for (const address of [input.from, input.to]) {
    address.movementObject = "Maisonette-Wohnung";
    address.floor = "EG";
    address.liftType = "Lastenaufzug";
    address.runningDistance = "10 m.";
  }
  assert.equal(
    validateOrderCreateInput(input, { allowStaffPricing: true }).ok,
    true,
  );
});

test("preserves the previous public order source in stored and submitted order data", () => {
  const input = {
    ...orderFixture(),
    orderSource: "umzugruckzuck24.de",
  };
  const result = validateOrderCreateInput(input, {
    allowStaffPricing: true,
    allowIncomplete: true,
  });

  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.value.orderSource, "umzugruckzuck24.de");
});

test("rejects missing contact/address data, invalid email, and impossible dates", () => {
  const result = validateOrderCreateInput({
    ...validOrder,
    customer: { ...validOrder.customer, firstName: "", email: "nope" },
    from: { street: "", postalCode: "", city: "" },
    movingDate: "2026-02-31",
  });
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.ok(
    result.issues.some((issue) => issue.field === "customer.firstName"),
  );
  assert.ok(result.issues.some((issue) => issue.field === "customer.email"));
  assert.ok(result.issues.some((issue) => issue.field === "from.street"));
  assert.ok(result.issues.some((issue) => issue.field === "movingDate"));
});

test("rejects malformed and oversized payload sections", () => {
  const result = validateOrderCreateInput({
    ...validOrder,
    note: "x".repeat(5001),
  });
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.ok(result.issues.some((issue) => issue.field === "note"));
  assert.equal(validateOrderCreateInput(null).ok, false);
});

test("catalog references must be positive integer IDs for furniture, services and packing", () => {
  for (const catalogId of [0, 0.5, -1, 2_147_483_648]) {
    const input = orderFixture();
    input.details!.furniture.items[0]!.catalogId = catalogId;
    input.details!.extras.services[0]!.catalogId = catalogId;
    input.details!.extras.services[1]!.catalogId = catalogId;
    const result = validateOrderCreateInput(input, { allowStaffPricing: true });
    assert.equal(result.ok, false);
    if (result.ok) continue;
    for (const field of [
      "details.furniture.items.0.catalogId",
      "details.extras.services.0.catalogId",
      "details.extras.services.1.catalogId",
    ]) {
      assert.ok(result.issues.some((issue) => issue.field === field));
    }
  }
});

test("validates and persists secondary addresses while keeping prices staff-only", () => {
  const details = {
    showSecondaryFrom: true,
    showSecondaryTo: true,
    secondaryFrom: {
      street: "Weitere Straße 3",
      postalCode: "80335",
      city: "München",
    },
    secondaryTo: {
      street: "Zweite Zielstraße 4",
      postalCode: "80336",
      city: "München",
    },
    distanceKm: 17,
    furniture: {
      volume: 30,
      boxes: 12,
      wardrobeBoxes: 2,
      ownItems: "",
      items: [{ name: "Sofa", quantity: 1, volume: 3 }],
      expensive: false,
      expensiveText: "",
      heavy: false,
      heavyText: "",
      bulky: false,
      bulkyText: "",
    },
    extras: { packingRequested: false, services: [] },
    basis: {
      workers: 3,
      trucks: 1,
      hours: 4,
      basePrice: 0,
      extraHourPrice: 0,
      discountPercent: 0,
    },
    conditions: [],
  };
  const publicResult = validateOrderCreateInput({ ...validOrder, details });
  assert.equal(publicResult.ok, true);
  if (publicResult.ok) {
    assert.equal(
      publicResult.value.details?.secondaryFrom?.street,
      "Weitere Straße 3",
    );
    assert.equal(
      publicResult.value.details?.secondaryTo?.street,
      "Zweite Zielstraße 4",
    );
  }

  const pricedDetails = {
    ...details,
    basis: { ...details.basis, basePrice: 800 },
  };
  assert.equal(
    validateOrderCreateInput({ ...validOrder, details: pricedDetails }).ok,
    false,
  );
  assert.equal(
    validateOrderCreateInput(
      { ...validOrder, details: pricedDetails },
      { allowStaffPricing: true },
    ).ok,
    true,
  );
});

test("staff order basis accepts arbitrary whole worker and truck counts but public counts stay bounded", () => {
  const input = orderFixture();
  input.details!.basis.workers = 12_000;
  input.details!.basis.trucks = 8;
  assert.equal(
    validateOrderCreateInput(input, { allowStaffPricing: true }).ok,
    true,
  );
  assert.equal(validateOrderCreateInput(input).ok, false);

  input.details!.basis.workers = 2.5;
  assert.equal(
    validateOrderCreateInput(input, { allowStaffPricing: true }).ok,
    false,
  );
});

test("allows a staff draft with empty legacy fields but still requires public submissions to be complete", () => {
  const draft = {
    customer: { firstName: "", lastName: "", phone: "" },
    from: { street: "", postalCode: "", city: "" },
    to: { street: "", postalCode: "", city: "" },
    movingDate: "",
  };
  const staffResult = validateOrderCreateInput(draft, {
    allowIncomplete: true,
    allowStaffPricing: true,
  });
  assert.equal(staffResult.ok, true);
  if (staffResult.ok) assert.equal(staffResult.value.customer.firstName, "");
  assert.equal(validateOrderCreateInput(draft).ok, false);
});

test("staff drafts accept partial route addresses and preserve other address fields", () => {
  const input = structuredClone(orderFixture()) as unknown as Record<
    string,
    unknown
  >;
  input.from = {
    street: "Senderstraße 1",
    city: "München",
    floor: "EG",
    movementObject: "Wohnung",
  };
  input.to = {
    street: "",
    city: "Bad Aibling",
    floor: "EG",
    movementObject: "Haus",
  };

  const result = validateOrderCreateInput(input, {
    allowIncomplete: true,
    allowStaffPricing: true,
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(result.value.from, {
    street: "Senderstraße 1",
    postalCode: "",
    city: "München",
    floor: "EG",
    movementObject: "Wohnung",
  });
  assert.deepEqual(result.value.to, {
    street: "",
    postalCode: "",
    city: "Bad Aibling",
    floor: "EG",
    movementObject: "Haus",
  });
});

test("anonymous orders cannot forge staff distance provenance", () => {
  const input = orderFixture();
  input.details!.distanceKm = 0;
  input.details!.distanceSource = "route";
  const result = validateOrderCreateInput(input);
  assert.equal(result.ok, false);
  if (!result.ok)
    assert.ok(
      result.issues.some((issue) => issue.field === "details.distanceSource"),
    );
  assert.equal(
    validateOrderCreateInput(input, { allowStaffPricing: true }).ok,
    true,
  );
});

test("route snapshots persist validated legs for staff and are rejected for public orders", () => {
  const input = orderFixture();
  const routeSnapshot = {
    calculatedAt: "2026-10-18T12:00:00.000Z",
    origin: "Depot 1, 80331 München",
    addresses: ["A-Straße 1, 80332 München", "B-Straße 2, 80333 München"],
    distanceKm: 9,
    durationMinutes: 15,
    legs: [
      { distanceKm: 5, durationMinutes: 8 },
      { distanceKm: 0, durationMinutes: 0 },
      { distanceKm: 4, durationMinutes: 7 },
    ],
  };
  input.details!.distanceKm = 9;
  input.details!.distanceSource = "route";
  input.details!.routeSnapshot = routeSnapshot;

  const staff = validateOrderCreateInput(input, {
    allowStaffPricing: true,
    allowIncomplete: true,
  });
  assert.equal(staff.ok, true);
  if (staff.ok)
    assert.deepEqual(staff.value.details?.routeSnapshot, routeSnapshot);

  const singleAddress = structuredClone(input);
  delete singleAddress.to;
  singleAddress.details!.showSecondaryFrom = false;
  delete singleAddress.details!.secondaryFrom;
  singleAddress.details!.showSecondaryTo = false;
  delete singleAddress.details!.secondaryTo;
  singleAddress.details!.routeSnapshot = {
    ...routeSnapshot,
    addresses: ["A-Straße 1, 80332 München"],
    legs: [
      { distanceKm: 5, durationMinutes: 8 },
      { distanceKm: 4, durationMinutes: 7 },
    ],
  };
  const singleAddressResult = validateOrderCreateInput(singleAddress, {
    allowStaffPricing: true,
    allowIncomplete: true,
  });
  assert.equal(singleAddressResult.ok, true);

  const publicInput = validateOrderCreateInput(input);
  assert.equal(publicInput.ok, false);
  if (!publicInput.ok)
    assert.ok(
      publicInput.issues.some(
        (issue) => issue.field === "details.routeSnapshot",
      ),
    );

  const malformed = structuredClone(input);
  malformed.details!.routeSnapshot!.legs.pop();
  const invalid = validateOrderCreateInput(malformed, {
    allowStaffPricing: true,
    allowIncomplete: true,
  });
  assert.equal(invalid.ok, false);
  if (!invalid.ok)
    assert.ok(
      invalid.issues.some(
        (issue) => issue.field === "details.routeSnapshot.legs",
      ),
    );
});

test("preserves the complete normalized payload for public and staff orders", () => {
  const staffInput = orderFixture();
  const staffResult = validateOrderCreateInput(staffInput, {
    allowStaffPricing: true,
  });
  assert.deepEqual(staffResult, { ok: true, value: staffInput });

  const publicInput = orderFixture();
  if (!publicInput.details)
    throw new Error("Order fixture must include details");
  publicInput.details.basis = {
    ...publicInput.details.basis,
    basePrice: 0,
    extraHourPrice: 0,
    discountPercent: 0,
  };
  const publicResult = validateOrderCreateInput(publicInput);
  assert.deepEqual(publicResult, { ok: true, value: publicInput });
});

test("preserves the ordered validation issues for malformed order details", () => {
  const input = orderFixture();
  if (!input.details) throw new Error("Order fixture must include details");
  input.customer.firstName = " ";
  input.customer.email = "not-an-email";
  input.from.street = "";
  input.movingDate = "2026-02-31";
  input.movingTime = "25:61";
  input.details.distanceKm = -1;
  input.details.secondaryFrom = {
    street: "",
    postalCode: "80335",
    city: "Muenchen",
  };
  input.details.furniture.volume = -1;
  input.details.furniture.items = [{ name: "", quantity: -1 }];
  input.details.extras.services = [{ name: "", kind: "service", quantity: -1 }];
  input.details.basis.basePrice = 800;
  input.details.conditions = [{ description: "", amount: 100 }];

  const result = validateOrderCreateInput({
    ...input,
    details: { ...input.details, showSecondaryFrom: "yes" },
  });
  assert.deepEqual(result, {
    ok: false,
    issues: [
      { field: "customer.firstName", message: "Dieses Feld ist erforderlich." },
      {
        field: "customer.email",
        message: "Bitte geben Sie eine gültige E-Mail-Adresse ein.",
      },
      { field: "from.street", message: "Dieses Feld ist erforderlich." },
      { field: "details.showSecondaryFrom", message: "Ungültiger Wert." },
      {
        field: "details.distanceKm",
        message: "Bitte geben Sie eine Zahl zwischen 0 und 10000 ein.",
      },
      {
        field: "details.secondaryFrom.street",
        message: "Dieses Feld ist erforderlich.",
      },
      {
        field: "details.furniture.volume",
        message: "Bitte geben Sie eine Zahl zwischen 0 und 100000 ein.",
      },
      {
        field: "details.furniture.items.0.name",
        message: "Dieses Feld ist erforderlich.",
      },
      {
        field: "details.furniture.items.0.quantity",
        message: "Bitte geben Sie eine Zahl zwischen 0 und 100000 ein.",
      },
      {
        field: "details.extras.services.0.name",
        message: "Dieses Feld ist erforderlich.",
      },
      {
        field: "details.extras.services.0.quantity",
        message: "Bitte geben Sie eine Zahl zwischen 0 und 100000 ein.",
      },
      {
        field: "details.basis",
        message:
          "Preis- und Rabattangaben sind nur für angemeldete Mitarbeiter verfügbar.",
      },
      {
        field: "details.conditions.0.description",
        message: "Dieses Feld ist erforderlich.",
      },
      {
        field: "details.conditions.0.amount",
        message: "Preisangaben sind nur für angemeldete Mitarbeiter verfügbar.",
      },
      {
        field: "movingDate",
        message: "Bitte geben Sie ein gültiges Datum ein.",
      },
      {
        field: "movingTime",
        message: "Bitte geben Sie eine gültige Uhrzeit ein.",
      },
    ],
  });
});

test("calculates condition amount from quantity and unit price on the server", () => {
  const input = orderFixture();
  input.details!.conditions = [
    { description: "Möbelmontage", quantity: 2, unitPrice: 15.255, amount: 0 },
  ];
  const result = validateOrderCreateInput(input, { allowStaffPricing: true });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(result.value.details!.conditions, [
    {
      description: "Möbelmontage",
      quantity: 2,
      unitPrice: 15.255,
      amount: 30.51,
    },
  ]);

  input.details!.conditions[0]!.quantity = 100_000;
  input.details!.conditions[0]!.unitPrice = 1_000_000;
  const tooLarge = validateOrderCreateInput(input, { allowStaffPricing: true });
  assert.equal(tooLarge.ok, false);
  if (!tooLarge.ok)
    assert.ok(
      tooLarge.issues.some(
        (issue) => issue.field === "details.conditions.0.amount",
      ),
    );
});

test("preserves exact normalization and defaults for an incomplete staff draft", () => {
  const result = validateOrderCreateInput(
    {
      customer: { firstName: "", lastName: "", phone: "" },
      from: { street: "", postalCode: "", city: "" },
      to: { street: "", postalCode: "", city: "" },
      movingDate: "",
    },
    { allowIncomplete: true, allowStaffPricing: true },
  );

  assert.deepEqual(result, {
    ok: true,
    value: {
      customer: { firstName: "", lastName: "", phone: "" },
      from: { street: "", postalCode: "", city: "" },
      to: { street: "", postalCode: "", city: "" },
      movingDate: "",
    },
  });
});
