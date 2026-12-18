import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { dispatch } from "@/lib/api/mock/router";
import { apiAreaOpen, apiAreaSlugs, pairKey } from "@/lib/module-access";
import { createEvent, deleteEvent, listEvents, updateEvent } from "@/lib/api/mock/event-store";
import type { SessionPayload } from "@/lib/auth/session";

const q = new URLSearchParams();
const as = (role: SessionPayload["role"], college = "COL-1001", sub = `${role}-${college}`): SessionPayload => ({
  sub,
  role,
  name: `${role} tester`,
  tenant: "uni-tntu",
  college,
  mfa: true,
  exp: 9_999_999_999,
});

const call = (s: SessionPayload, method: string, path: string, body?: unknown) =>
  dispatch(method, path.split("/"), body, s, q);

describe("Super Admin & Portal Fixes Regression", () => {
  it("serves live audit entries for admin and denies students", async () => {
    expect((await call(as("student"), "GET", "audit/recent")).status).toBe(403);
    const r = await call(as("admin", "all"), "GET", "audit/recent");
    expect(r.status).toBe(200);
    expect(Array.isArray(r.body)).toBe(true);
  });

  it("serves live AI observability ListData from modules/ai-observability", async () => {
    const r = await call(as("admin", "all"), "GET", "modules/ai-observability");
    expect(r.status).toBe(200);
    const body = r.body as {
      template: string;
      columns: Array<{ key: string }>;
      rows: Array<Record<string, unknown>>;
    };
    expect(body.template).toBe("list");
    expect(body.columns.map((c) => c.key)).toEqual(["time", "provider", "model", "latency", "result", "route"]);
    expect(Array.isArray(body.rows)).toBe(true);
  });

  it("persists PATCH modules/naac-readiness per college and enforces role & scope", async () => {
    expect((await call(as("admin", "all"), "PATCH", "modules/naac-readiness", { plan: ["Step 1"] })).status).toBe(409);
    expect((await call(as("student", "COL-1001"), "PATCH", "modules/naac-readiness", { plan: ["Step 1"] })).status).toBe(403);

    const before = (await call(as("institution", "COL-1001"), "GET", "modules/naac-readiness")).body as {
      dimensions: Array<{ name: string; score: number; target: number }>;
    };
    const updatedDims = before.dimensions.map((d, idx) => (idx === 0 ? { ...d, score: 92, target: 90 } : d));

    const saved = await call(as("institution", "COL-1001"), "PATCH", "modules/naac-readiness", {
      dimensions: updatedDims,
      strengths: ["Updated NAAC strength item"],
      gaps: ["Updated NAAC gap item"],
      plan: ["Updated NAAC action plan"],
    });
    expect(saved.status).toBe(200);

    const after = (await call(as("institution", "COL-1001"), "GET", "modules/naac-readiness")).body as {
      dimensions: Array<{ name: string; score: number; target: number }>;
      strengths: string[];
      gaps: string[];
      plan: string[];
    };
    expect(after.dimensions[0]?.score).toBe(92);
    expect(after.strengths).toEqual(["Updated NAAC strength item"]);
    expect(after.gaps).toEqual(["Updated NAAC gap item"]);
    expect(after.plan).toEqual(["Updated NAAC action plan"]);
  });

  it("enforces RBAC and college scoping on modules/staff", async () => {
    expect((await call(as("student", "COL-1001"), "GET", "modules/staff")).status).toBe(403);
    expect((await call(as("hod", "COL-1001"), "GET", "modules/staff")).status).toBe(200);
    expect((await call(as("hod", "COL-1001"), "POST", "modules/staff", { name: "Blocked HOD" })).status).toBe(403);

    expect((await call(as("admin", "all"), "POST", "modules/staff", { name: "Missing College" })).status).toBe(422);

    const created = await call(as("institution", "COL-1002"), "POST", "modules/staff", {
      name: "Dr. Kaveri Faculty",
      department: "Commerce",
      role: "Faculty",
    });
    expect(created.status).toBe(200);
    const createdId = (created.body as { staff: { id: string } }).staff.id;

    expect((await call(as("institution", "COL-1001"), "PUT", `modules/staff/${createdId}`, { name: "Hijack" })).status).toBe(404);
    expect((await call(as("institution", "COL-1001"), "DELETE", `modules/staff/${createdId}`)).status).toBe(404);

    expect((await call(as("institution", "COL-1002"), "PUT", `modules/staff/${createdId}`, { name: "Dr. Kaveri Updated" })).status).toBe(200);
    expect((await call(as("institution", "COL-1002"), "DELETE", `modules/staff/${createdId}`)).status).toBe(200);
  });

  it("enforces events:manage permission, Campus Life group switch, and college scoping on modules/events", async () => {
    expect((await call(as("student", "COL-1001"), "GET", "modules/events")).status).toBe(200);
    expect((await call(as("student", "COL-1001"), "POST", "modules/events", { title: "Hack Event" })).status).toBe(403);

    expect((await call(as("institution", "COL-1004"), "GET", "modules/events")).status).toBe(403);
    expect((await call(as("institution", "COL-1004"), "POST", "modules/events", { title: "Disabled Group" })).status).toBe(403);

    const created = await call(as("institution", "COL-1001"), "POST", "modules/events", { title: "AIT Symposium" });
    expect(created.status).toBe(201);
    const id = (created.body as { id: string }).id;

    expect((await call(as("institution", "COL-1002"), "PUT", `modules/events/${id}`, { title: "Tampered" })).status).toBe(404);
    expect((await call(as("institution", "COL-1002"), "DELETE", `modules/events/${id}`)).status).toBe(404);
    expect((await call(as("institution", "COL-1001"), "DELETE", `modules/events/${id}`)).status).toBe(200);

    const direct = await createEvent({ title: "Scoped Direct" }, "COL-1001");
    expect((await listEvents("COL-1002")).events.some((e) => e.id === direct.id)).toBe(false);
    expect(await updateEvent(direct.id, { title: "X" }, "COL-1002")).toBeNull();
    expect(await deleteEvent(direct.id, "COL-1002")).toBe(false);
    expect(await deleteEvent(direct.id, "COL-1001")).toBe(true);
  });

  it("protects incubation/*, incubation-pipeline, and alumni routes via API_AREAS & Module Control", async () => {
    expect(apiAreaSlugs(["incubation", "mentors"])).toEqual(["mentors"]);
    expect(apiAreaSlugs(["incubation-pipeline", "ventures"])).toEqual(["incubation-pipeline"]);
    expect(apiAreaSlugs(["alumni", "requests"])).toEqual(["alumni"]);
    expect(apiAreaOpen(["incubation", "mentors"], "incubation", new Set([pairKey("mentors", "incubation")]))).toBe(false);

    const superAdmin = as("admin", "all");
    expect((await call(superAdmin, "PUT", "module-control", { disabled: ["mentors|incubation"] })).status).toBe(200);
    expect((await call(as("incubation", "COL-1001"), "GET", "incubation/mentors")).status).toBe(403);

    expect((await call(superAdmin, "PUT", "module-control", { disabled: ["alumni|student"] })).status).toBe(200);
    expect((await call(as("student", "COL-1001"), "GET", "alumni")).status).toBe(403);

    expect((await call(superAdmin, "PUT", "module-control", { disabled: [] })).status).toBe(200);
    expect((await call(as("incubation", "COL-1001"), "GET", "incubation/mentors")).status).toBe(200);
    expect((await call(as("student", "COL-1001"), "GET", "alumni")).status).toBe(200);
  });

  it("enforces role, ownership, and college scope on alumni mentorship request PATCH & DELETE", async () => {
    const stuA = as("student", "COL-1001", "stu-a");
    const stuB = as("student", "COL-1001", "stu-b");
    const staffCol1 = as("placement", "COL-1001", "plac-1");
    const staffCol2 = as("placement", "COL-1002", "plac-2");

    const dir = (await call(stuA, "GET", "alumni")).body as { items: Array<{ id: string }> };
    const alumniId = dir.items[0]!.id;

    const reqRes = await call(stuA, "POST", "alumni/request", {
      alumniId,
      topic: "Mock interview prep",
      preferredMode: "Virtual Call",
      message: "Need guidance",
    });
    expect(reqRes.status).toBe(201);
    const reqId = (reqRes.body as { request: { id: string } }).request.id;

    expect((await call(stuA, "PATCH", `alumni/requests/${reqId}`, { status: "Accepted" })).status).toBe(403);
    expect((await call(stuB, "DELETE", `alumni/requests/${reqId}`)).status).toBe(403);
    expect((await call(staffCol2, "PATCH", `alumni/requests/${reqId}`, { status: "Accepted" })).status).toBe(404);
    expect((await call(staffCol2, "DELETE", `alumni/requests/${reqId}`)).status).toBe(404);

    expect((await call(staffCol1, "PATCH", `alumni/requests/${reqId}`, { status: "Accepted" })).status).toBe(200);
    expect((await call(stuA, "DELETE", `alumni/requests/${reqId}`)).status).toBe(200);
  });
});
