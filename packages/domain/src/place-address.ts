import type { OrderAddressInput } from "./index.js";

export type PlaceAddressParts = Pick<
  OrderAddressInput,
  "street" | "postalCode" | "city"
>;

/**
 * Reduces a Places address result to the parts that carry a value.
 * Suggestions without a house number or spanning several postal codes
 * return empty strings; applying those would erase what the user already
 * typed, so only filled parts are returned as a patch.
 */
export function filledPlaceAddressParts(
  address: PlaceAddressParts,
): Partial<PlaceAddressParts> {
  const parts: Partial<PlaceAddressParts> = {};
  for (const key of ["street", "postalCode", "city"] as const) {
    const value = address[key];
    if (value.trim() !== "") parts[key] = value;
  }
  return parts;
}
