import type { CreateOrderInput } from "@vega/domain";

export function orderFixture(): CreateOrderInput {
  return {
    customer: { firstName: "Test", lastName: "Kunde", phone: "089123456", email: "customer@example.test" },
    from: { street: "Teststrasse 1", postalCode: "80331", city: "Muenchen", floor: "EG", parkingSlot: true },
    to: { street: "Teststrasse 2", postalCode: "80333", city: "Muenchen", parkingSlot: false },
    movingDate: "2026-11-15",
    details: {
      secondaryFrom: { street: "Testlager 3", postalCode: "80335", city: "Muenchen" },
      secondaryTo: { street: "Testlager 4", postalCode: "80336", city: "Muenchen" },
      showSecondaryFrom: true, showSecondaryTo: true, distanceKm: 10,
      furniture: {
        volume: 5, boxes: 2, wardrobeBoxes: 1, ownItems: "",
        items: [{ name: "Testsofa", quantity: 1.5, volume: 2.5, category: "Wohnen" }],
        expensive: false, expensiveText: "", heavy: false, heavyText: "", bulky: false, bulkyText: "",
      },
      extras: {
        packingRequested: true,
        services: [
          { name: "Testservice", kind: "service", quantity: 2 },
          { name: "Testkarton", kind: "packaging", quantity: 3 },
          { name: "Weiterer Testservice", kind: "service", quantity: 1 },
        ],
      },
      basis: { workers: 2, trucks: 1, hours: 3, basePrice: 100, extraHourPrice: 20, discountPercent: 0 },
      conditions: [],
    },
  };
}

export function quickOrderFixture(): CreateOrderInput {
  const input = orderFixture();
  input.orderSource = "schnell";
  input.movingDate = "2099-11-15";
  input.customer.phone = "";
  input.from = {
    street: "Teststrasse 1", postalCode: "80331", city: "Muenchen",
    floor: "EG", roomsNumber: "2", demontage: true,
    packservice: true, disposalRequested: true, disposalDetails: "Altes Sofa",
    kitchenWidth: 3, bedNumber: 1, wardrobeWidth: 2,
  };
  input.to = {
    street: "Teststrasse 2", postalCode: "80333", city: "Muenchen",
    floor: "1. Etage", montage: true,
  };
  input.dateFixed = false;
  input.dateFrom = input.movingDate;
  input.dateTo = "2099-11-20";
  input.privacyAccepted = true;
  input.details = {
    quick: {
      contactMethod: "email",
      furnitureAmount: "Ein Teil der Einrichtung",
      boxRange: "21-40",
      fromLift: true,
      toLift: false,
      assemblyDetails: "1 Bett",
    },
    showSecondaryFrom: false, showSecondaryTo: false, distanceKm: 0,
    furniture: {
      volume: 0, volumeComplete: false, boxes: 0, wardrobeBoxes: 0,
      ownItems: "Ein Sofa", items: [], expensive: false, expensiveText: "",
      heavy: true, heavyText: "", bulky: false, bulkyText: "",
    },
    extras: { packingRequested: false, services: [] },
    basis: { workers: 0, trucks: 0, hours: 0, basePrice: 0, extraHourPrice: 0, discountPercent: 0 },
    conditions: [],
  };
  return input;
}
