import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { promisify } from "node:util";

const run = promisify(execFile);

/*
 * Machine fingerprint = three independent component hashes. A licence stores all three and accepts the machine when
 * at least two match, so replacing one part (a disk, a motherboard swap on a cloned VM) does not lock a college out.
 *
 *   0  OS install id   Windows MachineGuid
 *   1  hardware id     BIOS / system UUID
 *   2  system disk     serial number of disk 0
 *
 * Only salted hashes ever leave the machine (in the request code).
 */

export const MATCH_REQUIRED = 2;

export const hashComponent = (label: string, value: string): string =>
  createHash("sha256").update(`ciq-fp-v1|${label}|${value.trim().toLowerCase()}`).digest("hex").slice(0, 32);

const BAD = new Set(["", "none", "unknown", "to be filled by o.e.m.", "default string", "00000000-0000-0000-0000-000000000000", "ffffffff-ffff-ffff-ffff-ffffffffffff"]);
const usable = (v: string | null | undefined): v is string => !!v && !BAD.has(v.trim().toLowerCase());

async function powershell(script: string): Promise<string | null> {
  try {
    const { stdout } = await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { timeout: 15_000, windowsHide: true });
    return stdout.trim() || null;
  } catch {
    return null;
  }
}

async function readFirst(...sources: (() => Promise<string>)[]): Promise<string | null> {
  for (const read of sources) {
    try {
      const v = (await read()).trim();
      if (v) return v;
    } catch {
      /* try the next one */
    }
  }
  return null;
}

async function rawComponents(): Promise<(string | null)[]> {
  if (process.platform === "win32") {
    const [guid, uuid, disk] = await Promise.all([
      run("reg", ["query", "HKLM\\SOFTWARE\\Microsoft\\Cryptography", "/v", "MachineGuid"], { timeout: 10_000, windowsHide: true })
        .then((r) => /MachineGuid\s+REG_SZ\s+(\S+)/i.exec(r.stdout)?.[1] ?? null)
        .catch(() => null),
      powershell("(Get-CimInstance Win32_ComputerSystemProduct).UUID"),
      powershell("(Get-CimInstance Win32_DiskDrive | Where-Object { $_.Index -eq 0 }).SerialNumber"),
    ]);
    return [guid, uuid, disk];
  }
  // Development / CI hosts only: the product target is Windows Server.
  return [
    await readFirst(() => readFile("/etc/machine-id", "utf8"), () => readFile("/var/lib/dbus/machine-id", "utf8")),
    await readFirst(() => readFile("/sys/class/dmi/id/product_uuid", "utf8")),
    await readFirst(() => readFile("/sys/class/block/sda/device/serial", "utf8")),
  ];
}

const LABELS = ["os", "hw", "disk"] as const;
let cached: Promise<string[]> | null = null;

/** Hashes of the three components; "" for one that could not be read. Cached for the life of the process. */
export function machineComponents(): Promise<string[]> {
  cached ??= rawComponents().then((raw) => raw.map((v, i) => (usable(v) ? hashComponent(LABELS[i] ?? "x", v) : "")));
  return cached;
}

/** How many of the licensed components this machine reproduces (empty components never match). */
export function matchCount(licensed: readonly string[], current: readonly string[]): number {
  let n = 0;
  for (let i = 0; i < 3; i++) if (licensed[i] && licensed[i] === current[i]) n++;
  return n;
}
