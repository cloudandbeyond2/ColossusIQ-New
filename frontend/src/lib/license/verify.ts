import type { KeyObject } from "node:crypto";
import { MATCH_REQUIRED, matchCount } from "./fingerprint";
import { parseLicenseKey, type LicensePayload } from "./format";

export type LicenseState =
  | "valid" // inside its term
  | "expiring" // inside its term, 30 days or fewer left
  | "grace" // past its term but inside the grace period: read-only
  | "expired" // past the grace period
  | "missing" // no licence installed
  | "invalid" // not a genuine licence (bad format or signature)
  | "mismatch" // genuine, but issued for a different machine
  | "clock"; // the system clock was moved back

export interface LicenseStatus {
  state: LicenseState;
  /** The app may be used (read-only in grace). */
  usable: boolean;
  /** Writes are blocked. */
  readOnly: boolean;
  daysLeft: number | null;
  message: string;
  payload?: LicensePayload;
}

const DAY = 86_400_000;
export const EXPIRY_WARNING_DAYS = 30;
/** Clock moved back by more than this relative to the last time the app ran = tampering. */
export const CLOCK_TOLERANCE_MS = 36 * 3_600_000;

const endOfDayUtc = (isoDate: string) => Date.parse(`${isoDate}T23:59:59.999Z`);
const startOfDayUtc = (isoDate: string) => Date.parse(`${isoDate}T00:00:00.000Z`);

const NO: Omit<LicenseStatus, "state" | "message"> = { usable: false, readOnly: false, daysLeft: null };

export interface EvaluateInput {
  key: string | null;
  now: number;
  /** This machine's component hashes (fingerprint.ts). */
  components: readonly string[];
  publicKey: KeyObject;
  /** Latest time the app was seen running (tamper-evident store), if known. */
  lastSeen?: number | null;
}

/** Pure decision: no files, no clock reads. Everything the verdict depends on is an argument. */
export function evaluateLicense(input: EvaluateInput): LicenseStatus {
  const { key, now, components, publicKey, lastSeen } = input;
  if (!key || !key.trim()) return { ...NO, state: "missing", message: "No licence is installed. Enter the activation key supplied by your ColossusIQ provider." };

  const parsed = parseLicenseKey(key, publicKey);
  if (!parsed.ok) return { ...NO, state: "invalid", message: "This is not a valid ColossusIQ licence key. Check that it was copied completely." };
  const p = parsed.payload;

  if (matchCount(p.fp, components) < MATCH_REQUIRED) {
    return { ...NO, state: "mismatch", payload: p, message: "This licence was issued for a different server. Request a new activation key for this machine." };
  }

  if (now < startOfDayUtc(p.issued) - CLOCK_TOLERANCE_MS || (lastSeen != null && now < lastSeen - CLOCK_TOLERANCE_MS)) {
    return { ...NO, state: "clock", payload: p, message: "The server clock is earlier than expected. Correct the system date and time, then reload." };
  }

  const expiry = endOfDayUtc(p.expires);
  const daysLeft = Math.ceil((expiry - now) / DAY);
  if (now <= expiry) {
    const expiring = daysLeft <= EXPIRY_WARNING_DAYS;
    return {
      state: expiring ? "expiring" : "valid",
      usable: true,
      readOnly: false,
      daysLeft,
      payload: p,
      message: expiring ? `Licence expires in ${daysLeft} day${daysLeft === 1 ? "" : "s"}. Request a renewal key.` : "Licence is active.",
    };
  }
  const graceEnd = expiry + p.graceDays * DAY;
  if (now <= graceEnd) {
    const left = Math.ceil((graceEnd - now) / DAY);
    return { state: "grace", usable: true, readOnly: true, daysLeft: -left, payload: p, message: `Licence expired. The system is read-only for ${left} more day${left === 1 ? "" : "s"}. Enter a renewal key.` };
  }
  return { ...NO, state: "expired", payload: p, message: "Licence has expired. Enter a renewal key to continue." };
}
