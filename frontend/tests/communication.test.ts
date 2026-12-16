import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/ai/gemini", async (orig) => {
  const actual = await orig<typeof import("@/lib/ai/gemini")>();
  return { ...actual, geminiEnabled: () => false };
});

import { dispatch } from "@/lib/api/mock/router";
import type { CommOverview, CommPracticeAttempt } from "@/lib/api/communication-schemas";
import type { SessionPayload } from "@/lib/auth/session";

const q = new URLSearchParams();
const studentA: SessionPayload = {
  sub: "student-comm-a",
  role: "student",
  name: "Anand Kumar",
  tenant: "uni-tntu",
  college: "COL-1001",
  mfa: true,
  exp: 9e9,
};
const studentB: SessionPayload = { ...studentA, sub: "student-comm-b", name: "Divya S" };
const faculty: SessionPayload = { ...studentA, sub: "faculty-COL-1001", role: "faculty", name: "Dr. Meena" };

const getComm = (s: SessionPayload) => dispatch("GET", ["communication"], undefined, s, q);
const submitDrill = (s: SessionPayload, body: unknown) => dispatch("POST", ["communication", "practice"], body, s, q);
const deleteDrill = (s: SessionPayload, id: string) => dispatch("DELETE", ["communication", "history", id], undefined, s, q);

describe("Communication Lab (communication)", () => {
  it("restricts communication endpoints to students", async () => {
    expect((await getComm(faculty)).status).toBe(403);
    expect(
      (
        await submitDrill(faculty, {
          mode: "Presentation",
          promptTitle: "Test",
          promptText: "Explain a topic clearly.",
          responseText: "First, our system automates campus scheduling with high reliability.",
        })
      ).status,
    ).toBe(403);
  });

  it("starts at 0% with personalized prompts when a student has no activity yet", async () => {
    const res = await getComm(studentA);
    expect(res.status).toBe(200);
    const data = res.body as CommOverview;

    expect(data.hasActivity).toBe(false);
    expect(data.overall).toBe(0);
    expect(data.dimensions).toHaveLength(5);
    expect(data.dimensions.every((d) => d.score === 0)).toBe(true);
    expect(data.prompts.length).toBe(4);
    expect(data.headline).toContain("Anand Kumar");
  });

  it("evaluates filler words, email structure, persists history per student, and deletes attempts", async () => {
    // 1. Presentation with filler words
    const res1 = await submitDrill(studentA, {
      mode: "Presentation",
      promptTitle: "Smart Campus Pitch",
      promptText: "Explain your solution clearly.",
      responseText:
        "Um, basically like our project is actually kind of about smart campus delivery. First we built a sensor module, and as a result it reduced wait time by 35 percent.",
      durationSec: 45,
    });
    expect(res1.status).toBe(201);
    const body1 = res1.body as { attempt: CommPracticeAttempt; overview: CommOverview };
    expect(body1.attempt.fillersFound).toEqual(expect.arrayContaining(["um", "basically", "like", "actually", "kind of"]));
    expect(body1.overview.hasActivity).toBe(true);
    expect(body1.overview.overall).toBeGreaterThan(0);
    expect(body1.overview.signalsUsed).toContain("Communication Lab Practice");
    expect(body1.overview.history).toHaveLength(1);

    // 2. Workplace Email with greeting and sign-off
    const res2 = await submitDrill(studentA, {
      mode: "Workplace Email",
      promptTitle: "Milestone Status Update",
      promptText: "Send a status update email to your mentor.",
      responseText:
        "Dear Dr. Meena,\n\nI am writing to share our milestone update on the campus rover prototype. Therefore, we completed sensor calibration and will schedule testing by Friday.\n\nBest regards,\nAnand Kumar",
    });
    expect(res2.status).toBe(201);
    const body2 = res2.body as { attempt: CommPracticeAttempt; overview: CommOverview };
    expect(body2.attempt.fillersFound).toHaveLength(0);
    expect(body2.attempt.dimensions["Filler Word Control"]).toBeGreaterThan(
      body1.attempt.dimensions["Filler Word Control"]!,
    );
    expect(body2.overview.history).toHaveLength(2);

    // Isolated from studentB
    const other = (await getComm(studentB)).body as CommOverview;
    expect(other.hasActivity).toBe(false);
    expect(other.history).toHaveLength(0);

    // Delete attempt
    const delRes = await deleteDrill(studentA, body1.attempt.id);
    expect(delRes.status).toBe(200);
    expect((delRes.body as CommOverview).history).toHaveLength(1);
  });

  it("integrates Language Learning activity and serves compatible ScorecardData on /modules/communication", async () => {
    const chatRes = await dispatch(
      "POST",
      ["ai", "chat"],
      { agent: "language", message: "Help me practice my introduction" },
      studentB,
      q,
    );
    expect(chatRes.status).toBe(200);

    const ov = (await getComm(studentB)).body as CommOverview;
    expect(ov.hasActivity).toBe(true);
    expect(ov.signalsUsed).toContain("Language Learning");
    expect(ov.overall).toBeGreaterThan(0);

    const modRes = await dispatch("GET", ["modules", "communication"], undefined, studentB, q);
    expect(modRes.status).toBe(200);
    const modBody = modRes.body as { template: string; overall: number; dimensions: unknown[] };
    expect(modBody.template).toBe("scorecard");
    expect(modBody.overall).toBe(ov.overall);
    expect(modBody.dimensions).toHaveLength(5);
  });
});
