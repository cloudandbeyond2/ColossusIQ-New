import { afterEach, expect, it, vi } from "vitest";
import { activeSession, collegeGeneration, revokeCollegeSessions } from "@/lib/auth/college-sessions";
import { CSRF_COOKIE, CSRF_HEADER, SESSION_COOKIE, signSession, type SessionPayload } from "@/lib/auth/session";
import { NextRequest } from "next/server";
import { GET, POST } from "@/app/api/v1/[...path]/route";
import { loadRecordPages } from "@/lib/api/record-pages";

vi.mock("server-only", () => ({}));
afterEach(() => { vi.unstubAllGlobals(); });

it("invalidates only the selected college's previous sessions, including pre-MFA sessions", async () => {
  expect(process.env.DATA_BACKEND).toBe("memory");
  const session: SessionPayload = {
    role: "institution", college: "COL-1001", name: "Test", sub: "test", tenant: "demo", mfa: true, exp: 9e9,
  };
  const other = await signSession({ ...session, college: "COL-1002" });
  const admin = await signSession({ ...session, role: "admin" });
  const token = await signSession(session);
  const pending = await signSession({ ...session, mfa: false });
  expect(await activeSession(token)).toBeTruthy();
  const request = new NextRequest("http://localhost/api/v1/security/revoke-sessions", {
    method: "POST", headers: { [CSRF_HEADER]: "test-csrf" },
  });
  request.cookies.set(SESSION_COOKIE, token);
  request.cookies.set(CSRF_COOKIE, "test-csrf");
  const result = await POST(request, { params: Promise.resolve({ path: ["security", "revoke-sessions"] }) });
  expect(result.status).toBe(200);
  const expired = new NextRequest("http://localhost/api/v1/auth/session");
  expired.cookies.set(SESSION_COOKIE, token);
  expect((await GET(expired, { params: Promise.resolve({ path: ["auth", "session"] }) })).status).toBe(401);
  expect(await activeSession(token)).toBeNull();
  expect(await activeSession(pending)).toBeNull();
  expect(await activeSession(other)).toBeTruthy();
  expect(await activeSession(admin)).toBeTruthy();
  const fresh = await signSession({ ...session, generation: await collegeGeneration(session.college) });
  expect(await activeSession(fresh)).toBeTruthy();
  await revokeCollegeSessions(session.college);
  expect(await activeSession(fresh)).toBeNull();
  await expect(revokeCollegeSessions("all")).rejects.toThrow();
});

it.each(["courses", "rotations"] as const)("loads every %s page for local filters and exports", async (resource) => {
  const records = Array.from({ length: 101 }, (_, i) => ({ id: String(i), createdAt: "", updatedAt: "", version: 1 }));
  const fetcher = vi.fn(async (path: string) => {
    const url = new URL(path, "http://localhost");
    const page = Number(url.searchParams.get("page"));
    const items = records.slice((page - 1) * 50, page * 50);
    return Response.json({ items, total: records.length, page, pageSize: 50, counts: {}, canManage: true });
  });
  vi.stubGlobal("fetch", fetcher);
  expect((await loadRecordPages(resource)).items).toEqual(records);
  expect(fetcher).toHaveBeenCalledTimes(3);
});
