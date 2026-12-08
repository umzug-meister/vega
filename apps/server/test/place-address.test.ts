import assert from "node:assert/strict";
import test from "node:test";
import { filledPlaceAddressParts } from "@vega/domain";

test("place address patch keeps every part of a complete result", () => {
  const address = { street: "Berliner Straße 12", postalCode: "13187", city: "Berlin" };
  assert.deepEqual(filledPlaceAddressParts(address), address);
});

test("place address patch omits empty parts instead of clearing typed input", () => {
  assert.deepEqual(
    filledPlaceAddressParts({ street: "Berliner Straße", postalCode: "", city: "Berlin" }),
    { street: "Berliner Straße", city: "Berlin" },
  );
  assert.deepEqual(
    filledPlaceAddressParts({ street: "", postalCode: "10115", city: "" }),
    { postalCode: "10115" },
  );
  assert.deepEqual(
    filledPlaceAddressParts({ street: " ", postalCode: "\t", city: "" }),
    {},
  );
});
