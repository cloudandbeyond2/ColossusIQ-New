import type { ResourceRecord } from "@/config/resources";

export function recordKey(resource: string, record: ResourceRecord): string {
  // User lists show one row per role assignment, unique by account, role and college.
  return resource === "users" ? JSON.stringify([record.id, record.role, record.collegeId]) : record.id;
}
