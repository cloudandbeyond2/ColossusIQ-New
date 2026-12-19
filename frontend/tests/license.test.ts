import { describe, expect, it } from "vitest";
import { generateKeyPairSync, sign, type KeyObject } from "node:crypto";
import { LICENSE_PREFIX, b64u, decodeRequestCode, encodeRequestCode, publicKeyFromRaw, type LicensePayload } from "@/lib/license/format";
import { hashComponent, matchCount } from "@/lib/license/fingerprint";
import { evaluateLicense } from "@/lib/license/verify";

const { publicKey, privateKey } = generateKeyPairSync("ed25519");
const other = generateKeyPairSync("ed25519");
const rawPub = (k: KeyObject) => Buffer.from(k.export({ format: "der", type: "spki" }).subarray(-32)).toString("base64");
const pub = publicKeyFromRaw(rawPub(publicKey));

const HERE = [hashComponent("os", "guid-1"), hashComponent("hw", "uuid-1"), hashComponent("disk", "disk-1")];
const DAY = 86_400_000;
const NOW = Date.parse("2026-06-15T10:00:00Z");

function issue(over: Partial<LicensePayload> = {}, signer: KeyObject = privateKey): string {
  const payload: LicensePayload = { v: 1, id: "CIQ-TEST-000001", college: "Test College", collegeId: "test-college", issued: "2026-06-01", expires: "2027-06-01", fp: HERE, maxStudents: 100, maxStaff: 10, modules: ["*"], graceDays: 14, ...over };
  const body = `${LICENSE_PREFIX}.${b64u(JSON.stringify(payload))}`;
  return `${body}.${b64u(sign(null, Buffer.from(body), signer))}`;
}
const check = (key: string | null, o: { now?: number; components?: string[]; lastSeen?: number | null } = {}) =>
  evaluateLicense({ key, now: o.now ?? NOW, components: o.components ?? HERE, publicKey: pub, lastSeen: o.lastSeen });

describe("licence verification", () => {
  it("accepts a genuine key for this machine", () => {
    const s = check(issue());
    expect(s.state).toBe("valid");
    expect(s.usable).toBe(true);
    expect(s.readOnly).toBe(false);
  });

  it("reports missing, malformed and forged keys", () => {
    expect(check(null).state).toBe("missing");
    expect(check("hello").state).toBe("invalid");
    expect(check(issue({}, other.privateKey)).state).toBe("invalid"); // signed by someone else's key
  });

  it("rejects a payload edited after signing (e.g. a later expiry)", () => {
    const [p, body, sig] = issue().split(".");
    const edited = JSON.parse(Buffer.from(body!, "base64url").toString());
    edited.expires = "2099-01-01";
    expect(check(`${p}.${b64u(JSON.stringify(edited))}.${sig}`).state).toBe("invalid");
  });

  it("binds to the machine but tolerates one changed component", () => {
    const oneChanged = [HERE[0]!, HERE[1]!, hashComponent("disk", "new-disk")];
    expect(check(issue(), { components: oneChanged }).state).toBe("valid");
    const twoChanged = [hashComponent("os", "x"), hashComponent("hw", "y"), HERE[2]!];
    expect(check(issue(), { components: twoChanged }).state).toBe("mismatch");
    expect(check(issue(), { components: ["", "", ""] }).state).toBe("mismatch");
  });

  it("never lets unreadable components match each other", () => {
    expect(matchCount(["", "", ""], ["", "", ""])).toBe(0);
  });

  it("warns inside 30 days, then goes read-only in grace, then expires", () => {
    const key = issue({ expires: "2026-07-01" });
    expect(check(key, { now: NOW }).state).toBe("expiring");
    const grace = check(key, { now: Date.parse("2026-07-10T00:00:00Z") });
    expect(grace.state).toBe("grace");
    expect(grace.usable && grace.readOnly).toBe(true);
    const dead = check(key, { now: Date.parse("2026-07-20T00:00:00Z") });
    expect(dead.state).toBe("expired");
    expect(dead.usable).toBe(false);
  });

  it("is valid through the whole last day", () => {
    expect(check(issue({ expires: "2026-06-15" }), { now: Date.parse("2026-06-15T23:00:00Z") }).state).toBe("expiring");
  });

  it("detects a clock moved back", () => {
    expect(check(issue(), { now: NOW, lastSeen: NOW + 10 * DAY }).state).toBe("clock");
    expect(check(issue(), { now: NOW, lastSeen: NOW + 3_600_000 }).state).toBe("valid"); // small skew is fine
    expect(check(issue({ issued: "2026-09-01" }), { now: NOW }).state).toBe("clock"); // before it was issued
  });
});

describe("request codes", () => {
  it("round-trips and rejects junk", () => {
    const code = encodeRequestCode({ v: 1, fp: HERE, t: 1 });
    expect(decodeRequestCode(code)?.fp).toEqual(HERE);
    expect(decodeRequestCode("CIQREQ1.nope")).toBeNull();
    expect(decodeRequestCode("x")).toBeNull();
  });
});
