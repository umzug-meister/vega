import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { setTimeout } from "node:timers/promises";
import { fileURLToPath } from "node:url";

test("Hostinger's require entrypoint serves API, both frontends and absolute loader assets", { timeout: 30_000 }, async (context) => {
  const root = fileURLToPath(new URL("../../../../", import.meta.url));
  const probe = createServer();
  probe.listen(0, "127.0.0.1");
  await once(probe, "listening");
  const address = probe.address();
  assert.ok(address && typeof address !== "string");
  const port = address.port;
  await new Promise<void>((resolve, reject) => probe.close((error) => error ? reject(error) : resolve()));
  const child = spawn(process.execPath, ["--input-type=commonjs", "-e", 'require("./server.js")'], {
    cwd: root, stdio: ["ignore", "pipe", "pipe"],
    env: {
      ...process.env, NODE_ENV: "production", HOST: "127.0.0.1", PORT: String(port),
      DATABASE_URL: "mysql://deployment_test:deployment_test@127.0.0.1:1/vega_deployment_test",
      APP_BASE_URL: "https://vega.example.test", BETTER_AUTH_URL: "https://vega.example.test",
      BETTER_AUTH_TRUSTED_ORIGINS: "https://vega.example.test",
      CORS_ALLOWED_ORIGINS: "https://wordpress.example.test",
      BETTER_AUTH_SECRET: "deployment-test-only-secret-at-least-32-characters",
      HOSTINGER_MAIL_API_TOKEN: "deployment-test-only-token",
      HOSTINGER_MAILBOX_RESOURCE_ID: "deployment-test-mailbox",
      HOSTINGER_MAIL_API_BASE_URL: "", GCS_BUCKET: "", GOOGLE_MAPS_API_KEY: "",
    },
  });
  let output = "";
  child.stdout.setEncoding("utf8").on("data", (chunk: string) => { output += chunk; });
  let stderr = "";
  child.stderr.setEncoding("utf8").on("data", (chunk: string) => { stderr += chunk; });
  let spawnError: Error | undefined;
  child.on("error", (error) => { spawnError = error; });
  context.after(async () => {
    if (child.exitCode !== null || child.signalCode !== null || !child.pid) return;
    const exited = once(child, "exit");
    child.kill("SIGTERM");
    await exited;
  });
  const base = `http://127.0.0.1:${port}`;
  let ready = false;
  for (let attempt = 0; attempt < 100; attempt++) {
    if (spawnError) throw spawnError;
    assert.equal(child.exitCode, null, `production server exited before readiness:\n${output}${stderr}`);
    try {
      ready = (await fetch(`${base}/health`, { signal: AbortSignal.timeout(500) })).ok;
    } catch {
      // The listener may not yet exist during startup.
    }
    if (ready) break;
    await setTimeout(100);
  }
  assert.ok(ready, "production healthcheck did not become ready");
  const health = await fetch(`${base}/health`, { headers: { Origin: "https://wordpress.example.test" } });
  assert.deepEqual(await health.json(), { status: "ok", service: "vega" });
  assert.equal(health.headers.get("access-control-allow-origin"), "https://wordpress.example.test");
  assert.ok(health.headers.get("content-security-policy"));
  for (const path of ["/login", "/customer-form/", "/maintenance"]) {
    const response = await fetch(`${base}${path}`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type") ?? "", /text\/html/u);
    const html = await response.text();
    const script = html.match(/src="([^"]+\.js)"/u)?.[1];
    assert.ok(script, `${path} must load its built entrypoint`);
    assert.equal((await fetch(new URL(script, base))).status, 200);
  }
  const loader = await fetch(`${base}/customer-form/loader.js`);
  assert.equal(loader.status, 200);
  assert.equal(loader.headers.get("cross-origin-resource-policy"), "cross-origin");
  const source = await loader.text();
  assert.ok(source.includes('root.dataset.apiBase = "https://vega.example.test"'));
  const assets = [...source.matchAll(/https:\/\/vega\.example\.test(\/customer-form\/assets\/[^"]+)/gu)];
  assert.ok(assets.length >= 2, "loader must include absolute JS and CSS");
  for (const match of assets) assert.equal((await fetch(`${base}${match[1]}`)).status, 200);
  const pwaManifest = await fetch(`${base}/manifest.webmanifest`);
  assert.equal(pwaManifest.status, 200);
  assert.match(pwaManifest.headers.get("content-type") ?? "", /manifest\+json/u);
  assert.equal(pwaManifest.headers.get("cache-control"), "no-cache");
  const pwa = await pwaManifest.json() as { start_url: string; scope: string; icons: Array<{ src: string }> };
  assert.equal(pwa.start_url, "/");
  assert.equal(pwa.scope, "/");
  for (const icon of pwa.icons) assert.equal((await fetch(new URL(icon.src, base))).status, 200);
  assert.equal((await fetch(`${base}/apple-touch-icon.png`)).status, 200);
  const serviceWorker = await fetch(`${base}/sw.js`);
  assert.equal(serviceWorker.status, 200);
  assert.equal(serviceWorker.headers.get("cache-control"), "no-cache");
  const workerSource = await serviceWorker.text();
  assert.doesNotMatch(workerSource, /__VEGA_ASSETS__|__VEGA_VERSION__/u);
  assert.match(workerSource, /\/assets\/.+\.js/u);
  const manifest = JSON.parse(await readFile(`${root}/apps/customer-form/dist/.vite/manifest.json`, "utf8")) as Record<string, { file: string; isEntry?: boolean }>;
  const entry = Object.values(manifest).find((item) => item.isEntry);
  assert.ok(entry);
  const bundle = await readFile(`${root}/apps/customer-form/dist/${entry.file}`, "utf8");
  assert.equal(bundle.includes("https://vega.example.test"), false, "runtime origin must not be embedded in Vite output");
  assert.equal((await fetch(`${base}/api/public/orders/1000`)).status, 404);
  assert.equal((await fetch(`${base}/api/admin/settings`)).status, 401);
  assert.equal((await fetch(`${base}/api/admin/maintenance`)).status, 401);
  assert.equal((await fetch(`${base}/api/admin/maintenance/smoke-test`, { method: "POST" })).status, 401);
  const records = output.trim().split("\n").map((line) => JSON.parse(line));
  assert.ok(records.some((record) => record.event === "server-listening" && record.component === "server" && record.port === port));
  assert.ok(records.some((record) => record.event === "cron-scheduler-started" && record.component === "cron" && record.level === 30));
  assert.ok(!records.some((record) => record.event === "http-request-completed"));
});

test("JSON logs reach a host's stdout and stderr stream capture", () => {
  const cwd = new URL("../../../../", import.meta.url);
  const result = spawnSync(process.execPath, ["--input-type=commonjs", "-e", `
    const writeStdout = process.stdout.write.bind(process.stdout);
    process.stdout.write = process.stderr.write.bind(process.stderr);
    process.stderr.write = writeStdout;
    const { createLogger } = require("@vega/logging");
    createLogger("server").info({ event: "stream-capture-info" });
    createLogger("db", { diagnostic: true }).warn({ event: "stream-capture-diagnostic" });
  `], { cwd, encoding: "utf8", timeout: 5000 });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stderr).event, "stream-capture-info");
  assert.equal(JSON.parse(result.stdout).event, "stream-capture-diagnostic");
});

test("startup logs identify invalid settings without emitting their values", () => {
  const cwd = new URL("../../../../", import.meta.url);
  const confidential = "synthetic-private-config-value";
  const cases = [
    { setting: "BETTER_AUTH_SECRET", value: "", phase: "configuration" },
    { setting: "PORT", value: confidential, phase: "configuration" },
    { setting: "BETTER_AUTH_TRUSTED_ORIGINS", value: confidential, phase: "configuration" },
    { setting: "DATABASE_URL", value: confidential, phase: "initialization" },
  ];
  for (const { setting, value, phase } of cases) {
    const result = spawnSync(process.execPath, ["server.js"], {
      cwd,
      encoding: "utf8",
      timeout: 5000,
      env: {
        ...process.env,
        NODE_ENV: "test",
        APP_BASE_URL: "http://localhost:3000",
        BETTER_AUTH_URL: "http://localhost:3000",
        BETTER_AUTH_TRUSTED_ORIGINS: "",
        BETTER_AUTH_SECRET: "synthetic-logging-test-secret-over-32-characters",
        CORS_ALLOWED_ORIGINS: "",
        PORT: "3000",
        HOSTINGER_MAIL_API_TOKEN: "",
        HOSTINGER_MAILBOX_RESOURCE_ID: "",
        GEMINI_ENABLED: "false",
        GEMINI_LOCATION: "global",
        GEMINI_MODEL: "",
        [setting]: value,
      },
    });
    assert.equal(result.status, 1, result.stderr);
    assert.equal(result.stderr, "");
    assert.ok(!result.stdout.includes(confidential));
    const record = JSON.parse(result.stdout);
    assert.equal(record.event, "server-start-failed");
    assert.equal(record.level, 50);
    assert.equal(record.phase, phase);
    assert.equal(record.errorCode, "INVALID_CONFIGURATION");
    assert.equal(record.setting, setting);
  }
});
