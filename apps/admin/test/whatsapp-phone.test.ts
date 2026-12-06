import assert from "node:assert/strict";
import test from "node:test";
import { whatsAppNumber } from "../src/orders/whatsapp-phone.js";

test("WhatsApp numbers replace the German leading zero with the country code", () => {
  assert.deepEqual(whatsAppNumber("089 123456"), {
    display: "+49 89123456",
    digits: "4989123456",
  });
  assert.deepEqual(whatsAppNumber("0171/1234567"), {
    display: "+49 1711234567",
    digits: "491711234567",
  });
  assert.deepEqual(whatsAppNumber("089-123-456"), {
    display: "+49 89123456",
    digits: "4989123456",
  });
});

test("WhatsApp numbers keep international numbers and normalize 00 prefixes", () => {
  assert.deepEqual(whatsAppNumber("+49 (0) 89 123456"), {
    display: "+49 89123456",
    digits: "4989123456",
  });
  assert.deepEqual(whatsAppNumber("0049 89 123456"), {
    display: "+49 89123456",
    digits: "4989123456",
  });
  assert.deepEqual(whatsAppNumber("+43 664 1234567"), {
    display: "+436641234567",
    digits: "436641234567",
  });
});

test("WhatsApp numbers reject values that cannot be linked", () => {
  for (const value of ["", "   ", "0", "0171", "12345", "+49 12", "abc", "089"]) {
    assert.equal(whatsAppNumber(value), null, value);
  }
});
