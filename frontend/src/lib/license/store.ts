import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

/** Where the licence and the clock marker live. The installer sets LICENSE_DIR (default: C:\ProgramData\ColossusIQ\license). */
export function licenseDir(): string {
  if (process.env.LICENSE_DIR) return path.resolve(process.env.LICENSE_DIR);
  if (process.platform === "win32" && process.env.ProgramData) return path.join(process.env.ProgramData, "ColossusIQ", "license");
  return path.resolve(process.cwd(), ".data", "license");
}

const keyFile = () => path.join(licenseDir(), "license.key");
const clockFile = () => path.join(licenseDir(), "clock.json");

async function atomicWrite(file: string, data: string): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await writeFile(tmp, data, { encoding: "utf8", mode: 0o600 });
  await rename(tmp, file);
}

export async function readLicenseKey(): Promise<string | null> {
  try {
    return (await readFile(keyFile(), "utf8")).trim() || null;
  } catch {
    return null;
  }
}

export const writeLicenseKey = (key: string) => atomicWrite(keyFile(), key.replace(/\s+/g, ""));

/* The "last seen" marker is MAC'd with a key derived from this machine, so copying clock.json from another server
   or editing it by hand is detected (and an unreadable marker is treated as absent, never as a free pass). */
const macKey = (components: readonly string[]) => createHash("sha256").update(`ciq-clock|${components.join("|")}`).digest();
const mac = (components: readonly string[], t: number) => createHmac("sha256", macKey(components)).update(String(t)).digest("base64url");

export async function readLastSeen(components: readonly string[]): Promise<number | null> {
  try {
    const j = JSON.parse(await readFile(clockFile(), "utf8")) as { t?: unknown; m?: unknown };
    if (typeof j.t !== "number" || typeof j.m !== "string") return null;
    const a = Buffer.from(mac(components, j.t));
    const b = Buffer.from(j.m);
    return a.length === b.length && timingSafeEqual(a, b) ? j.t : null;
  } catch {
    return null;
  }
}

export async function writeLastSeen(components: readonly string[], t: number): Promise<void> {
  await atomicWrite(clockFile(), JSON.stringify({ t, m: mac(components, t) }));
}
