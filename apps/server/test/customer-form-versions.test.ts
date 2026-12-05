import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createApp } from "../src/app.js";
import { createAuth } from "../src/auth-config.js";
import { loadConfig } from "../src/config.js";
import { prisma } from "../src/prisma.js";

test("admin switches the uncached loader between independently hosted versions", async (context) => {
  const root = await mkdtemp(join(tmpdir(), "vega-form-versions-"));
  context.after(() => rm(root, { recursive: true, force: true }));
  for (const version of ["v1", "v2"]) {
    const dist = join(root, version, "dist");
    await mkdir(join(dist, ".vite"), { recursive: true });
    await mkdir(join(dist, "assets"));
    await writeFile(join(dist, ".vite", "manifest.json"), JSON.stringify({
      "index.html": { isEntry: true, file: "assets/main.js", css: ["assets/main.css"] },
      "chunk.ts": { file: "assets/chunk.js" },
    }));
    await writeFile(join(dist, "index.html"), `<title>${version}</title>`);
    await writeFile(join(dist, "assets", "main.js"), version);
    await writeFile(join(dist, "assets", "main.css"), "/* test */");
    await writeFile(join(dist, "assets", "chunk.js"), "// test");
  }
  let active = "v1";
  const settings = prisma.appSettings;
  const findUniqueOrThrow = settings.findUniqueOrThrow;
  const update = settings.update;
  Reflect.set(settings, "findUniqueOrThrow", async () => ({ activeCustomerFormVersion: active }));
  Reflect.set(settings, "update", async (args: { data: { activeCustomerFormVersion: string } }) => {
    active = String(args.data.activeCustomerFormVersion);
    return { activeCustomerFormVersion: active };
  });
  context.after(() => {
    Reflect.set(settings, "findUniqueOrThrow", findUniqueOrThrow);
    Reflect.set(settings, "update", update);
  });
  const config = loadConfig({
    NODE_ENV: "test",
    APP_BASE_URL: "https://vega.example.test",
    BETTER_AUTH_SECRET: "test-only-secret-for-vega-auth-tests-32-chars",
  });
  const auth = createAuth(config);
  let role = "Kundenberater";
  context.mock.method(auth.api, "getSession", async () => ({
    user: { id: "staff", role, blocked: false, mustChangePassword: false, twoFactorEnabled: true },
    session: {},
  }));
  const app = createApp(config, { auth, customerFormVersions: root, logStream: { write() {} } });
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  context.after(() => new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const base = `http://127.0.0.1:${address.port}`;
  const loader = async () => {
    const response = await fetch(`${base}/customer-form/loader.js`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    return response.text();
  };
  assert.match(await loader(), /\/customer-form\/v1\/assets\/main\.js/u);
  assert.equal((await fetch(`${base}/api/admin/maintenance/customer-forms`)).status, 403);
  role = "Admin";
  const list = await fetch(`${base}/api/admin/maintenance/customer-forms`);
  assert.deepEqual((await list.json()).data.map((item: { version: string; active: boolean }) => [item.version, item.active]), [["v1", true], ["v2", false]]);
  await rm(join(root, "v2", "dist", "assets", "chunk.js"));
  const damaged = await fetch(`${base}/api/admin/maintenance/customer-forms`);
  assert.equal(damaged.status, 200);
  assert.deepEqual((await damaged.json()).data.map((item: { version: string; available: boolean }) => [item.version, item.available]), [["v1", true], ["v2", false]]);
  assert.equal((await fetch(`${base}/api/admin/maintenance/customer-forms/v2/activate`, { method: "POST" })).status, 404);
  assert.equal(active, "v1");
  await writeFile(join(root, "v2", "dist", "assets", "chunk.js"), "// test");
  const switchVersion = await fetch(`${base}/api/admin/maintenance/customer-forms/v2/activate`, { method: "POST" });
  assert.equal(switchVersion.status, 200);
  assert.match(await loader(), /\/customer-form\/v2\/assets\/main\.js/u);
  assert.equal(await (await fetch(`${base}/customer-form/v1/assets/main.js`)).text(), "v1");
  assert.equal(await (await fetch(`${base}/customer-form/v2/assets/main.js`)).text(), "v2");
  assert.equal((await fetch(`${base}/api/admin/maintenance/customer-forms/v3/activate`, { method: "POST" })).status, 404);
  assert.equal(active, "v2");
  active = "v3";
  assert.notEqual((await fetch(`${base}/customer-form/loader.js`)).status, 200);
  const missing = await fetch(`${base}/api/admin/maintenance/customer-forms`);
  assert.equal(missing.status, 200);
  assert.deepEqual((await missing.json()).data.map((item: { version: string; active: boolean; available: boolean }) =>
    [item.version, item.active, item.available]), [["v1", false, true], ["v2", false, true], ["v3", true, false]]);
  assert.equal((await fetch(`${base}/api/admin/maintenance/customer-forms/v1/activate`, { method: "POST" })).status, 200);
  assert.match(await loader(), /\/customer-form\/v1\/assets\/main\.js/u);
  await writeFile(join(root, "v2", "dist", ".vite", "manifest.json"), "{broken");
  const malformed = await fetch(`${base}/api/admin/maintenance/customer-forms`);
  assert.equal((await malformed.json()).data[1].available, false);
});
