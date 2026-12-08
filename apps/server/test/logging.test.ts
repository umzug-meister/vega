import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { createLogger } from "@vega/logging";
import { createAuth } from "../src/auth-config.js";
import { loadConfig } from "../src/config.js";

test("Better Auth's context logger retains severity but discards library messages and arguments", async () => {
  const lines: string[] = [];
  const log = createLogger("auth", { stream: { write: (line) => lines.push(line) } });
  const auth = createAuth(loadConfig({
    NODE_ENV: "test",
    BETTER_AUTH_SECRET: "synthetic-logging-test-secret-over-32-characters",
  }), log);
  const context = await auth.$context;
  const confidential = "synthetic-private-reset-url@example.test";
  context.logger.info("Below configured minimum");
  context.logger.warn(confidential, { password: confidential });
  context.logger.error(confidential, new Error(confidential));

  assert.equal(lines.length, 2);
  assert.ok(!lines.join("").includes(confidential));
  for (const [index, level] of ["warning", "error"].entries()) {
    const record = JSON.parse(lines[index]!);
    assert.equal(record.event, "better-auth-diagnostic");
    assert.equal(record.component, "auth");
    assert.equal(record.service, "vega");
    assert.equal(record.level, level);
    assert.equal(record.timestamp, new Date(record.time).toISOString());
  }
});

test("Better Auth router failures are logged through the safe API error hook", async () => {
  const lines: string[] = [];
  const auth = createAuth(loadConfig({
    NODE_ENV: "test",
    BETTER_AUTH_SECRET: "synthetic-logging-test-secret-over-32-characters",
  }), createLogger("auth", { stream: { write: (line) => lines.push(line) } }));
  const confidential = "https://synthetic-private-origin.example.test";
  const response = await auth.handler(new Request("http://localhost:3000/api/auth/update-user", {
    method: "POST",
    headers: { Origin: confidential, Cookie: "synthetic=session", "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Synthetic rejected update" }),
  }));
  assert.equal(response.status, 403);
  const entry = lines.map((line) => JSON.parse(line)).find((record) => record.event === "better-auth-api-error");
  assert.equal(entry?.level, "warning");
  assert.equal(entry?.statusCode, 403);
  assert.ok(!lines.join("").includes(confidential));
});

test("postbuild writes parseable skip and error records to the appropriate stream", () => {
  const cwd = new URL("../../../", import.meta.url);
  const run = (flag: string) => spawnSync(process.execPath, ["scripts/postbuild.js"], {
    cwd,
    encoding: "utf8",
    timeout: 5000,
    env: { ...process.env, VEGA_MIGRATE_ON_BUILD: flag, DATABASE_URL: "" },
  });
  const skipped = run("false");
  assert.equal(skipped.status, 0, skipped.stderr);
  assert.equal(skipped.stderr, "");
  const skipRecord = JSON.parse(skipped.stdout);
  assert.equal(skipRecord.event, "postbuild-migrations-skipped");
  assert.equal(skipRecord.level, "info");

  const failed = run("true");
  assert.equal(failed.status, 1);
  assert.equal(failed.stdout, "");
  const failureRecord = JSON.parse(failed.stderr);
  assert.equal(failureRecord.event, "postbuild-migrations-failed");
  assert.equal(failureRecord.code, "DATABASE_URL_MISSING");
  assert.equal(failureRecord.level, "error");
});
