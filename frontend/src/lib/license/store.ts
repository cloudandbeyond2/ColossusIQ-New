import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { licenseFiles } from "./files";
import path from "node:path";

/** Where the licence and the clock marker live. The installer sets LICENSE_DIR (default: C:\ProgramData\ColossusIQ\license). */
export function licenseDir(): string {
  if (process.env.LICENSE_DIR) return path.resolve(process.env.LICENSE_DIR);
  if (process.platform === "win32" && process.env.ProgramData) return path.join(process.env.ProgramData, "ColossusIQ", "license");
  return path.resolve(process.cwd(), ".data", "license");
}

const storage = () => licenseFiles(licenseDir());

export async function readLicenseKey(): Promise<string | null> {
  try {
    return (await storage().readAsync("license.key")).trim() || null;
  } catch {
    return null;
  }
}

export const writeLicenseKey = (key: string) => storage().write("license.key", key.replace(/\s+/g, ""));

/* The "last seen" marker is MAC'd with a key derived from this machine, so copying clock.json from another server
   or editing it by hand is detected (and an unreadable marker is treated as absent, never as a free pass). */
const macKey = (components: readonly string[]) => createHash("sha256").update(`ciq-clock|${components.join("|")}`).digest();
const mac = (components: readonly string[], t: number) => createHmac("sha256", macKey(components)).update(String(t)).digest("base64url");

export async function readLastSeen(components: readonly string[]): Promise<number | null> {
  try {
    const j = JSON.parse(await storage().readAsync("clock.json")) as { t?: unknown; m?: unknown };
    if (typeof j.t !== "number" || typeof j.m !== "string") return null;
    const a = Buffer.from(mac(components, j.t));
    const b = Buffer.from(j.m);
    return a.length === b.length && timingSafeEqual(a, b) ? j.t : null;
  } catch {
    return null;
  }
}

export async function writeLastSeen(components: readonly string[], t: number): Promise<void> {
  await storage().write("clock.json", JSON.stringify({ t, m: mac(components, t) }));
}
