import assert from "node:assert/strict";
import test from "node:test";
import { request } from "../src/api.js";

test("customer API requests parse envelopes and report empty or non-JSON bodies cleanly", async (context) => {
  const originalFetch = globalThis.fetch;
  context.after(() => { globalThis.fetch = originalFetch; });

  globalThis.fetch = async () => Response.json({ data: { enabled: true } });
  assert.deepEqual(await request("/api/customer-form/config"), { enabled: true });

  globalThis.fetch = async () => Response.json({ error: { message: "Nicht erlaubt" } }, { status: 403 });
  await assert.rejects(request("/api/customer-form/config"), { message: "Nicht erlaubt" });

  globalThis.fetch = async () => Response.json({ error: { issues: [{ message: "Pflichtfeld fehlt" }] } }, { status: 422 });
  await assert.rejects(request("/api/customer-form/config"), { message: "Pflichtfeld fehlt" });

  globalThis.fetch = async () => new Response("not-json");
  await assert.rejects(request("/api/customer-form/config"), { message: "Die Serverantwort ist unvollständig." });

  globalThis.fetch = async () => new Response(null, { status: 204 });
  await assert.rejects(request("/api/customer-form/config"), { message: "Die Serverantwort ist unvollständig." });

  globalThis.fetch = async () => new Response("<!doctype html><h1>Bad Gateway</h1>", {
    status: 502,
    headers: { "Content-Type": "text/html" },
  });
  await assert.rejects(request("/api/customer-form/config"), { message: "Die Anfrage konnte nicht verarbeitet werden (HTTP 502)." });
});
