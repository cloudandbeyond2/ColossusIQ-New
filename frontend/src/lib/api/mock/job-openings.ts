import "server-only";
import { randomUUID } from "node:crypto";
import { ALL_COLLEGES } from "@/config/tenancy";
import { JobItem } from "@/lib/api/jobs-schemas";
import { dataBackend } from "@/lib/data";
import { db } from "@/lib/data/postgres/db";
import { sharedState } from "./global-state";

// Keep the posting separate from the match calculated for each applicant.
const Details = JobItem.omit({
  id: true, matchScore: true, matchedSkills: true, missingSkills: true,
  isEligible: true, eligibilityReasons: true, eligibilityGaps: true,
});
export type Opening = ReturnType<typeof Details.parse> & { id: string };
const memory = sharedState("placement.openings", () => new Map<string, { college: string; job: Opening }>());

export async function listOpenings(college: string): Promise<Opening[]> {
  if (dataBackend() === "memory") {
    return [...memory.values()]
      .filter(row => college === ALL_COLLEGES || row.college === college || row.college === ALL_COLLEGES)
      .map(row => row.job).reverse();
  }
  // The request transaction sets the college for the table's row-level policies.
  const rows = await db().placementJobOpening.findMany({
    select: { id: true, details: true },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
  });
  return rows.map(row => ({ id: row.id, ...Details.parse(row.details) }));
}

export async function addOpening(college: string, details: Omit<Opening, "id">): Promise<Opening> {
  const id = `custom-job-${randomUUID()}`;
  const job = { id, ...details };
  if (dataBackend() === "memory") {
    memory.set(id, { college, job });
  } else {
    await db().placementJobOpening.create({
      data: {
        id, details,
        college: college === ALL_COLLEGES ? undefined : { connect: { publicId: college } },
      },
    });
  }
  return job;
}

export async function removeOpening(college: string, id: string): Promise<boolean> {
  if (dataBackend() === "memory") {
    if (college !== ALL_COLLEGES && memory.get(id)?.college !== college) return false;
    return memory.delete(id);
  }
  const { count } = await db().placementJobOpening.deleteMany({ where: { id } });
  return count === 1;
}
