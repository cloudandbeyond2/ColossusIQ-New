import { createPublicKey, verify as edVerify, type KeyObject } from "node:crypto";

/*
 * ColossusIQ license format (shared by the app and the developer-only key generator).
 *
 *   licence key   CIQ1.<base64url(payload JSON)>.<base64url(Ed25519 signature)>
 *   request code  CIQREQ1.<base64url({ v, fp, t })>        (shown by the app, sent to the developer)
 *
 * The signature covers the exact text "CIQ1.<payload>" so the payload cannot be re-framed. Only the PUBLIC key
 * ships with the app; the private key lives with the developer and is never part of any build.
 */

export const LICENSE_PREFIX = "CIQ1";
export const REQUEST_PREFIX = "CIQREQ1";

export interface LicensePayload {
  v: 1;
  /** Unique licence id (also written to the developer's ledger and watermarked into certificates). */
  id: string;
  college: string;
  collegeId: string;
  /** ISO date (YYYY-MM-DD). */
  issued: string;
  /** ISO date (YYYY-MM-DD): the licence is valid through the end of this day (UTC). */
  expires: string;
  /** Hardware component hashes this licence is bound to (see fingerprint.ts). At least 2 must match. */
  fp: string[];
  maxStudents: number;
  maxStaff: number;
  /** Module slugs this licence enables, or ["*"] for all. */
  modules: string[];
  /** Days of read-only use after expiry. */
  graceDays: number;
}

export interface RequestPayload {
  v: 1;
  fp: string[];
  /** Unix ms when the code was produced. */
  t: number;
}

/** Ed25519 SPKI DER prefix; the raw 32-byte public key follows. */
const SPKI_ED25519_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

export function publicKeyFromRaw(rawBase64: string): KeyObject {
  const raw = Buffer.from(rawBase64, "base64");
  if (raw.length !== 32) throw new Error("Public key must be 32 bytes.");
  return createPublicKey({ key: Buffer.concat([SPKI_ED25519_PREFIX, raw]), format: "der", type: "spki" });
}

export const b64u = (b: Buffer | string) => Buffer.from(b).toString("base64url");
export const fromB64u = (s: string) => Buffer.from(s, "base64url");

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isPayload(x: unknown): x is LicensePayload {
  if (!x || typeof x !== "object") return false;
  const p = x as Record<string, unknown>;
  const str = (k: string) => typeof p[k] === "string" && (p[k] as string).length > 0 && (p[k] as string).length <= 200;
  const num = (k: string) => typeof p[k] === "number" && Number.isInteger(p[k]) && (p[k] as number) >= 0 && (p[k] as number) < 1e9;
  return (
    p.v === 1 &&
    str("id") &&
    str("college") &&
    str("collegeId") &&
    typeof p.issued === "string" && DATE_RE.test(p.issued) &&
    typeof p.expires === "string" && DATE_RE.test(p.expires) &&
    Array.isArray(p.fp) && p.fp.length === 3 && p.fp.every((h) => typeof h === "string" && /^[0-9a-f]{0,32}$/.test(h)) &&
    num("maxStudents") &&
    num("maxStaff") &&
    Array.isArray(p.modules) && p.modules.length <= 200 && p.modules.every((m) => typeof m === "string" && m.length <= 64) &&
    num("graceDays")
  );
}

export type ParseResult = { ok: true; payload: LicensePayload } | { ok: false; reason: "format" | "signature" };

/** Checks the format and the signature. Does NOT check expiry or hardware: see verify.ts. */
export function parseLicenseKey(key: string, publicKey: KeyObject): ParseResult {
  const parts = key.replace(/\s+/g, "").split(".");
  if (parts.length !== 3 || parts[0] !== LICENSE_PREFIX || !parts[1] || !parts[2]) return { ok: false, reason: "format" };
  let sig: Buffer;
  let payload: unknown;
  try {
    sig = fromB64u(parts[2]);
    payload = JSON.parse(fromB64u(parts[1]).toString("utf8"));
  } catch {
    return { ok: false, reason: "format" };
  }
  if (sig.length !== 64) return { ok: false, reason: "format" };
  const signed = Buffer.from(`${LICENSE_PREFIX}.${parts[1]}`, "utf8");
  let good = false;
  try {
    good = edVerify(null, signed, publicKey, sig);
  } catch {
    good = false;
  }
  if (!good) return { ok: false, reason: "signature" };
  if (!isPayload(payload)) return { ok: false, reason: "format" };
  return { ok: true, payload };
}

export function encodeRequestCode(req: RequestPayload): string {
  return `${REQUEST_PREFIX}.${b64u(JSON.stringify(req))}`;
}

export function decodeRequestCode(code: string): RequestPayload | null {
  const parts = code.replace(/\s+/g, "").split(".");
  if (parts.length !== 2 || parts[0] !== REQUEST_PREFIX || !parts[1]) return null;
  try {
    const r = JSON.parse(fromB64u(parts[1]).toString("utf8")) as RequestPayload;
    if (r.v !== 1 || !Array.isArray(r.fp) || r.fp.length !== 3 || !r.fp.every((h) => typeof h === "string" && /^[0-9a-f]{0,32}$/.test(h))) return null;
    return r;
  } catch {
    return null;
  }
}
