import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

test("build script skips orphaned version directories but rejects invalid workspaces", async (context) => {
  const root = await mkdtemp(join(tmpdir(), "vega-form-build-"));
  context.after(() => rm(root, { recursive: true, force: true }));
  const forms = join(root, "apps/customer-form");
  const bin = join(root, "bin");
  await mkdir(join(forms, "v1"), { recursive: true });
  await mkdir(join(forms, "v2", "dist"), { recursive: true });
  await mkdir(bin);
  await writeFile(join(forms, "v1", "package.json"), JSON.stringify({ name: "@vega/customer-form-v1" }));
  const log = join(root, "calls");
  const npm = join(bin, process.platform === "win32" ? "npm.cmd" : "npm");
  await writeFile(npm, '#!/bin/sh\nprintf "%s\\n" "$*" >> "$CALLS_FILE"\n');
  await chmod(npm, 0o755);
  const script = fileURLToPath(new URL("../../../scripts/customer-forms.js", import.meta.url));
  const run = () => spawnSync(process.execPath, [script, "build"], {
    cwd: root, encoding: "utf8", env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, CALLS_FILE: log },
  });
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stderr, /Skipping v2: package\.json is missing/u);
  assert.equal((await readFile(log, "utf8")).trim(), "run build --workspace @vega/customer-form-v1");
  await writeFile(join(forms, "v2", "package.json"), JSON.stringify({ name: "wrong" }));
  const invalid = run();
  assert.notEqual(invalid.status, 0);
  assert.match(invalid.stderr, /Invalid workspace name for v2/u);
});
