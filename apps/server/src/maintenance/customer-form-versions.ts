import { readFile, readdir, stat } from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import { prisma } from "../prisma.js";

const VERSION = /^v[1-9]\d*$/u;

export function isUnavailableCustomerFormError(error: unknown): boolean {
  return error instanceof SyntaxError ||
    (error instanceof Error && (
      error.message === "INVALID_FORM_MANIFEST" ||
      error.message === "INVALID_FORM_ASSET" ||
      error.message === "INVALID_CUSTOMER_FORM_VERSION" ||
      ("code" in error && (error.code === "ENOENT" || error.code === "ENOTDIR" || error.code === "EACCES" || error.code === "EPERM"))
    ));
}

export async function activeCustomerFormVersion(): Promise<string> {
  const settings = await prisma.appSettings.findUniqueOrThrow({
    where: { id: 1 },
    select: { activeCustomerFormVersion: true },
  });
  return settings.activeCustomerFormVersion;
}

export async function customerFormEntry(root: string, version: string, validateAll = false) {
  if (!VERSION.test(version)) throw new Error("INVALID_CUSTOMER_FORM_VERSION");
  const directory = resolve(root, version, "dist");
  const manifest: unknown = JSON.parse(await readFile(join(directory, ".vite/manifest.json"), "utf8"));
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) throw new Error("INVALID_FORM_MANIFEST");
  let entry: { file: string; css: string[] } | undefined;
  const files = ["index.html"];
  for (const item of Object.values(manifest)) {
    if (typeof item !== "object" || item === null || typeof item.file !== "string" ||
      (item.css !== undefined && (!Array.isArray(item.css) || item.css.some((file: unknown) => typeof file !== "string")))) {
      throw new Error("INVALID_FORM_MANIFEST");
    }
    const css: string[] = item.css ?? [];
    if (validateAll || item.isEntry === true) files.push(item.file, ...css);
    if (item.isEntry === true) entry = { file: item.file, css };
  }
  if (!entry) throw new Error("INVALID_FORM_MANIFEST");
  await Promise.all(files.map(async (file) => {
    const path = resolve(directory, file);
    if (!path.startsWith(`${directory}${sep}`)) throw new Error("INVALID_FORM_ASSET");
    if (!(await stat(path)).isFile()) throw new Error("INVALID_FORM_ASSET");
  }));
  return entry;
}

export async function listCustomerFormVersions(root: string, baseUrl: URL) {
  const active = await activeCustomerFormVersion();
  const entries = await readdir(root, { withFileTypes: true });
  const versions = entries.filter((entry) => entry.isDirectory() && VERSION.test(entry.name))
    .map((entry) => entry.name);
  if (!versions.includes(active)) versions.push(active);
  versions.sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
  const result = await Promise.all(versions.map(async (version) => {
    let available = true;
    try {
      await customerFormEntry(root, version, true);
    } catch (error) {
      if (!isUnavailableCustomerFormError(error)) throw error;
      available = false;
    }
    return { version, active: version === active, available, url: new URL(`/customer-form/${version}/`, baseUrl).href };
  }));
  return result;
}

export async function activateCustomerFormVersion(root: string, version: string) {
  await customerFormEntry(root, version, true);
  await prisma.appSettings.update({
    where: { id: 1 },
    data: { activeCustomerFormVersion: version },
  });
}
