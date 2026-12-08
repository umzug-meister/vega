import { readFileSync, readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";

const command = process.argv[2];
if (command !== "build" && command !== "typecheck") {
  throw new Error("Expected build or typecheck");
}
const versions = readdirSync("apps/customer-form", { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && /^v[1-9]\d*$/.test(entry.name))
  .map((entry) => entry.name)
  .filter((version) => {
    let manifest;
    try {
      manifest = JSON.parse(readFileSync(`apps/customer-form/${version}/package.json`, "utf8"));
    } catch (error) {
      if (error?.code !== "ENOENT") throw error;
      console.warn(`Skipping ${version}: package.json is missing.`);
      return false;
    }
    if (manifest.name !== `@vega/customer-form-${version}`) {
      throw new Error(`Invalid workspace name for ${version}`);
    }
    return true;
  })
  .sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
if (versions.length === 0) throw new Error("No customer form versions found");
for (const version of versions) {
  const result = spawnSync(process.platform === "win32" ? "npm.cmd" : "npm", [
    "run", command, "--workspace", `@vega/customer-form-${version}`,
  ], { stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
