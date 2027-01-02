import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
// The demo stores write JSON files next to the app; keep them out of the working copy.
vi.hoisted(() => {
  const dir = process.getBuiltinModule("node:fs").mkdtempSync(process.getBuiltinModule("node:path").join(process.getBuiltinModule("node:os").tmpdir(), "ciq-fac-"));
  process.cwd = () => dir;
});

import { dispatch } from "@/lib/api/mock/router";
import type { Role } from "@/lib/auth/roles";
import type { SessionPayload } from "@/lib/auth/session";

const who = (role: Role): SessionPayload => ({ sub: `acc-${role}`, role, name: role, tenant: "TNTU", college: "COL-1001", mfa: true, exp: 9999999999 });
const call = (role: Role, method: string, path: string, body?: unknown) =>
  dispatch(method, path.split("/"), body, who(role), new URLSearchParams());

const TEACHING: Array<[string, string, unknown?]> = [
  ["GET", "faculty/me/allocations"],
  ["GET", "faculty/classes"],
  ["GET", "faculty/classes/sec-CSE101/roster"],
  ["GET", "faculty/classes/sec-CSE101/analytics"],
  ["GET", "faculty/analytics"],
  ["GET", "faculty/attendance"],
  ["POST", "faculty/attendance", {}],
  ["DELETE", "faculty/attendance/missing"],
  ["DELETE", "faculty/attendance"],
  ["GET", "faculty/question-papers"],
  ["POST", "faculty/question-papers", {}],
  ["POST", "faculty/question-papers/generate", {}],
  ["PATCH", "faculty/question-papers/missing", { status: "Draft" }],
  ["DELETE", "faculty/question-papers/missing"],
  ["POST", "faculty/classes/extra", {}],
  ["POST", "faculty/remedial/interventions", {}],
  ["PATCH", "faculty/remedial/interventions/missing", {}],
  ["DELETE", "faculty/remedial/interventions/missing"],
  ["POST", "faculty/remedial/generate-plan", {}],
];
const DIRECTORY: Array<[string, string, unknown?]> = [
  ["GET", "faculty"],
  ["POST", "faculty", {}],
  ["PUT", "faculty/missing", {}],
  ["DELETE", "faculty/missing"],
];

describe("faculty API access", () => {
  for (const role of ["student", "recruiter", "placement", "incubation"] as const) {
    it.each(TEACHING)(`refuses ${role}: %s %s`, async (method, path, body) => {
      expect((await call(role, method, path, body)).status).toBe(403);
    });
  }

  for (const role of ["student", "recruiter", "placement", "incubation", "faculty"] as const) {
    it.each(DIRECTORY)(`keeps the staff directory from ${role}: %s %s`, async (method, path, body) => {
      expect((await call(role, method, path, body)).status).toBe(403);
    });
  }

  it.each(["faculty", "hod", "institution", "admin"] as const)("lets %s read teaching data", async (role) => {
    for (const path of ["faculty/me/allocations", "faculty/attendance", "faculty/question-papers", "faculty/classes/sec-CSE101/roster"]) {
      expect((await call(role, "GET", path)).status, path).toBe(200);
    }
  });

  it.each(["hod", "institution", "admin"] as const)("lets %s read the staff directory", async (role) => {
    expect((await call(role, "GET", "faculty")).status).toBe(200);
  });

  it("still gives students the faculty names the club form needs, and their own document history", async () => {
    expect((await call("student", "GET", "staff/faculty-options")).status).toBe(200);
    expect((await call("student", "GET", "document-ai/history")).status).toBe(200);
  });
});
