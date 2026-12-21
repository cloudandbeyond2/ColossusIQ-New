import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { dispatch } from "@/lib/api/mock/router";
import type { SessionPayload } from "@/lib/auth/session";
import { driveStore } from "@/lib/api/mock/drive-store";
import { DriveBody } from "@/lib/api/drive-schemas";
import {
  PlacementAnalyticsOverview,
  InstitutionalPlacementTargets,
} from "@/lib/api/placement-analytics-schemas";

const institutionSession: SessionPayload = {
  sub: "principal-1",
  role: "institution",
  name: "Dr. S. Radhakrishnan",
  tenant: "TNTU",
  college: "COL-1001",
  mfa: true,
  exp: 9999999999,
};

const placementSession: SessionPayload = {
  sub: "placement-head-1",
  role: "placement",
  name: "Prof. K. Venkatesh",
  tenant: "TNTU",
  college: "COL-1001",
  mfa: true,
  exp: 9999999999,
};

const hodSession: SessionPayload = {
  sub: "hod-cse-1",
  role: "hod",
  name: "Dr. Meena Raghavan",
  tenant: "TNTU",
  college: "COL-1001",
  mfa: true,
  exp: 9999999999,
};

const adminSession: SessionPayload = {
  sub: "admin-1",
  role: "admin",
  name: "Super Admin",
  tenant: "TNTU",
  college: "all",
  mfa: true,
  exp: 9999999999,
};

const studentSession: SessionPayload = {
  sub: "student-1",
  role: "student",
  name: "Karthik Iyer",
  tenant: "TNTU",
  college: "COL-1001",
  mfa: true,
  exp: 9999999999,
};

describe("Placement Analytics Dynamic API", () => {
  it("allows Institution Head to fetch placement analytics overview", async () => {
    const res = await dispatch("GET", ["placement-analytics"], undefined, institutionSession, new URLSearchParams());
    expect(res.status).toBe(200);

    const data = res.body as PlacementAnalyticsOverview;
    expect(PlacementAnalyticsOverview.parse(data)).toEqual(data);
    expect(data.collegeName).toBe("Anna Institute of Technology");
    expect(data.executiveSummary.totalOffers).toBe(0);
    expect(data.executiveSummary.highestAdvertisedLpa).toBeNull();
    expect(data.hiringFunnel.every((stage) => stage.count === 0)).toBe(true);
    expect(data.departmentBreakdown.reduce((sum, d) => sum + d.totalStudents, 0)).toBe(data.students.length);
    expect(data.recruiterDrives).toEqual([]);
    for (const gap of data.readinessGaps) expect(gap.proficientCount + gap.criticalCount).toBe(data.students.length);
  });

  it("allows Placement Officer and HOD to fetch placement analytics", async () => {
    const resPlacement = await dispatch("GET", ["placement-analytics"], undefined, placementSession, new URLSearchParams());
    expect(resPlacement.status).toBe(200);

    const resHod = await dispatch("GET", ["placement-analytics"], undefined, hodSession, new URLSearchParams());
    expect(resHod.status).toBe(200);
  });

  it("allows University Super Admin to view placement analytics", async () => {
    const res = await dispatch("GET", ["placement-analytics"], undefined, adminSession, new URLSearchParams());
    expect(res.status).toBe(200);
  });

  it("forbids student role from accessing placement analytics", async () => {
    const res = await dispatch("GET", ["placement-analytics"], undefined, studentSession, new URLSearchParams());
    expect(res.status).toBe(403);
  });

  it("filters placement analytics by department and salary tier", async () => {
    const drives = driveStore();
    const body = DriveBody.parse({ company: "Example", role: "Engineer", type: "Virtual", date: "2026-01-01",
      status: "Completed", registered: 6, shortlisted: 3, offers: 2, packageMax: 18 });
    const drive = await drives.create(institutionSession, body);
    const other = await drives.create(institutionSession, { ...body, packageMax: 9 });
    try {
      const q = new URLSearchParams({ department: "Unknown department", tier: "Super Dream" });
      const res = await dispatch("GET", ["placement-analytics"], undefined, institutionSession, q);
      const data = PlacementAnalyticsOverview.parse(res.body);
      expect(data.students).toEqual([]);
      expect(data.departmentBreakdown).toEqual([]);
      expect(data.recruiterDrives.map((d) => d.driveId)).toEqual([drive.id]);
      expect(data.executiveSummary).toMatchObject({ totalOffers: 2, registered: 6, shortlisted: 3, highestAdvertisedLpa: 18 });
      expect(data.salaryTierDistribution.reduce((sum, tier) => sum + tier.offersCount, 0)).toBe(2);
    } finally {
      await drives.remove(institutionSession, drive.id);
      await drives.remove(institutionSession, other.id);
    }
  });

  it("allows Institution Head to update institutional placement targets", async () => {
    const updatePayload = {
      targetPlacementPct: 95,
      minAverageLpaTarget: 11.5,
      mockInterviewCompletionTarget: 98,
      targetCompaniesCount: 75,
    };

    const res = await dispatch("PATCH", ["placement-analytics", "targets"], updatePayload, institutionSession, new URLSearchParams());
    expect(res.status).toBe(200);

    const updated = res.body as InstitutionalPlacementTargets;
    expect(updated.targetPlacementPct).toBe(95);
    expect(updated.minAverageLpaTarget).toBe(11.5);
    expect(updated.mockInterviewCompletionTarget).toBe(98);
    expect(updated.targetCompaniesCount).toBe(75);

    // Verify subsequent GET reflects new targets
    const getRes = await dispatch("GET", ["placement-analytics"], undefined, institutionSession, new URLSearchParams());
    const data = getRes.body as PlacementAnalyticsOverview;
    expect(data.institutionalTargets.targetPlacementPct).toBe(95);
    expect(data.institutionalTargets.minAverageLpaTarget).toBe(11.5);
  });
});
