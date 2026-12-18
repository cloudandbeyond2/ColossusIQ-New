import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { dispatch } from "@/lib/api/mock/router";
import type { SessionPayload } from "@/lib/auth/session";

const studentA: SessionPayload = {
  sub: "student-a",
  role: "student",
  name: "Anand Kumar",
  tenant: "uni-tntu",
  college: "COL-1001",
  mfa: true,
  exp: Math.floor(Date.now() / 1000) + 3600,
};

const studentB: SessionPayload = {
  sub: "student-b",
  role: "student",
  name: "Divya Ramesh",
  tenant: "uni-tntu",
  college: "COL-1001",
  mfa: true,
  exp: Math.floor(Date.now() / 1000) + 3600,
};

const q = new URLSearchParams();

describe("Team Finder API", () => {
  it("loads overview and shares posted requests & applications across students in the same college", async () => {
    const initial = await dispatch("GET", ["team-finder"], undefined, studentA, q);
    expect(initial.status).toBe(200);
    const body = initial.body as {
      candidates: unknown[];
      requests: Array<{ id: string; applicantsCount: number }>;
      myProjects: Array<{ id: string; team: string[] }>;
    };
    expect(body.candidates.length).toBeGreaterThan(0);
    expect(body.myProjects.length).toBeGreaterThan(0);

    const postRes = await dispatch(
      "POST",
      ["team-finder", "requests"],
      {
        projectId: body.myProjects[0]!.id,
        projectTitle: "Smart Campus Navigation",
        roleNeeded: "Backend Engineer",
        skillsRequired: ["PostgreSQL", "Node.js"],
        slots: 2,
        department: "Computer Science & Engineering",
        description: "Need help building campus APIs",
      },
      studentA,
      q,
    );
    expect(postRes.status).toBe(200);
    const createdReq = postRes.body as { id: string };

    const applyRes = await dispatch("POST", ["team-finder", "apply"], { requestId: createdReq.id }, studentB, q);
    expect(applyRes.status).toBe(200);

    const peerOverview = await dispatch("GET", ["team-finder"], undefined, studentB, q);
    expect(peerOverview.status).toBe(200);
    const peerBody = peerOverview.body as {
      requests: Array<{ id: string; projectTitle: string; applicantsCount: number }>;
    };
    const found = peerBody.requests.find((r) => r.id === createdReq.id);
    expect(found).toBeDefined();
    expect(found?.projectTitle).toBe("Smart Campus Navigation");
    expect(found?.applicantsCount).toBeGreaterThanOrEqual(1);
  });

  it("invites a teammate onto an existing project", async () => {
    const overview = await dispatch("GET", ["team-finder"], undefined, studentA, q);
    const projects = (overview.body as { myProjects: Array<{ id: string }> }).myProjects;
    const projectId = projects[0]!.id;

    const inviteRes = await dispatch(
      "POST",
      ["team-finder", "invite"],
      { projectId, studentName: "Kirshna" },
      studentA,
      q,
    );
    expect(inviteRes.status).toBe(200);
    const inviteBody = inviteRes.body as { ok: boolean; team: string[] };
    expect(inviteBody.ok).toBe(true);
    expect(inviteBody.team).toContain("Kirshna");
  });
});
