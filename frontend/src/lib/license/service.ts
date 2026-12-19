import { encodeRequestCode } from "./format";
import { machineComponents } from "./fingerprint";
import { PUBLIC_KEY_B64 } from "./public-key";
import { publicKeyFromRaw } from "./format";
import { readLastSeen, readLicenseKey, writeLastSeen, writeLicenseKey } from "./store";
import { evaluateLicense, type LicenseStatus } from "./verify";

/** Licensing is enforced in installed builds (the installer sets LICENSE_ENFORCE=1). Development runs are not gated. */
export const licenseEnforced = (): boolean => process.env.LICENSE_ENFORCE === "1";

const TTL_MS = 30_000;
const MARK_EVERY_MS = 10 * 60_000;
const bag = globalThis as unknown as { __ciqLicense?: { at: number; status: LicenseStatus | null; marked: number } };
const cache = (bag.__ciqLicense ??= { at: 0, status: null, marked: 0 });

let publicKey: ReturnType<typeof publicKeyFromRaw> | null = null;
const pub = () => (publicKey ??= publicKeyFromRaw(PUBLIC_KEY_B64));

export function clearLicenseCache(): void {
  cache.at = 0;
  cache.status = null;
}

/** Current licence verdict (cached for 30 s). Also advances the tamper-evident "last seen" clock marker. */
export async function getLicenseStatus(): Promise<LicenseStatus> {
  const now = Date.now();
  if (cache.status && now - cache.at < TTL_MS) return cache.status;
  const components = await machineComponents();
  const [key, lastSeen] = await Promise.all([readLicenseKey(), readLastSeen(components)]);
  const status = evaluateLicense({ key, now, components, publicKey: pub(), lastSeen });
  // Only move the marker forward while the clock is sane, so a rolled-back clock cannot reset it.
  if (status.state !== "clock" && status.payload && now - cache.marked > MARK_EVERY_MS && (lastSeen == null || now > lastSeen)) {
    cache.marked = now;
    await writeLastSeen(components, now).catch(() => undefined);
  }
  cache.at = now;
  cache.status = status;
  return status;
}

export async function getRequestCode(): Promise<string> {
  return encodeRequestCode({ v: 1, fp: await machineComponents(), t: Date.now() });
}

export type ActivationResult = { ok: true; status: LicenseStatus } | { ok: false; status: LicenseStatus };

/** Installs a key only if it is genuine, for THIS machine, and not already expired. */
export async function activateLicense(key: string): Promise<ActivationResult> {
  const components = await machineComponents();
  const status = evaluateLicense({ key, now: Date.now(), components, publicKey: pub(), lastSeen: await readLastSeen(components) });
  if (status.state !== "valid" && status.state !== "expiring") return { ok: false, status };
  await writeLicenseKey(key);
  await writeLastSeen(components, Date.now()).catch(() => undefined);
  clearLicenseCache();
  return { ok: true, status };
}

/** Public, non-sensitive summary for the UI. */
export function summarize(s: LicenseStatus) {
  return {
    state: s.state,
    usable: s.usable,
    readOnly: s.readOnly,
    daysLeft: s.daysLeft,
    message: s.message,
    college: s.payload?.college ?? null,
    licenseId: s.payload?.id ?? null,
    expires: s.payload?.expires ?? null,
    maxStudents: s.payload?.maxStudents ?? null,
    maxStaff: s.payload?.maxStaff ?? null,
  };
}
