import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

/**
 * `@google-cloud/storage` 8 streamed downloads through `teeny-request`. That
 * transport and the caller both ran `stream.pipeline` over the same
 * `PassThrough`, so every streamed download exceeded Node's listener limit and
 * logged `MaxListenersExceededWarning` for the `error` and `close` events.
 * Storage 9 drops `teeny-request` for the gaxios transport. This guard keeps
 * the warning from silently returning through a downgrade or a stale lockfile.
 */
test("GCS streamed downloads do not use the teeny-request transport", () => {
  const lock = JSON.parse(
    readFileSync(new URL("../../../package-lock.json", import.meta.url), "utf8"),
  ) as {
    packages: Record<
      string,
      { version?: string; dependencies?: Record<string, string> }
    >;
  };

  const storage = lock.packages["node_modules/@google-cloud/storage"];
  assert.ok(storage?.version, "@google-cloud/storage must be locked");

  const major = Number.parseInt(storage.version.split(".")[0] ?? "", 10);
  assert.ok(
    major >= 9,
    `@google-cloud/storage ${storage.version} reintroduces the streamed-download listener warning`,
  );
  assert.equal(
    Object.hasOwn(storage.dependencies ?? {}, "teeny-request"),
    false,
    "@google-cloud/storage must not stream downloads through teeny-request",
  );
});
