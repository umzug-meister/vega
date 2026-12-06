export interface WhatsAppNumber {
  /** International display form, e.g. `+49 89123456`. */
  display: string;
  /** Digits only, as expected by `wa.me` links. */
  digits: string;
}

/**
 * Best-effort conversion of a stored phone number into international form.
 * German national numbers get `+49` instead of the leading `0`.
 */
export function whatsAppNumber(phone: string): WhatsAppNumber | null {
  const compact = phone.trim().replace(/\(0\)/gu, "").replace(/[\s()./-]/gu, "");
  if (!compact) return null;
  const international = compact.startsWith("+")
    ? compact
    : compact.startsWith("00")
      ? `+${compact.slice(2)}`
      : compact.startsWith("0")
        ? `+49${compact.slice(1)}`
        : null;
  if (!international || !/^\+[1-9]\d{6,14}$/u.test(international)) return null;
  return {
    display: international.startsWith("+49")
      ? `+49 ${international.slice(3)}`
      : international,
    digits: international.slice(1),
  };
}
