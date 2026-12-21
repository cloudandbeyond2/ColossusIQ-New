import type { ResourceRecord } from "@/config/resources";

export function recordKey(resource: string, record: ResourceRecord): string {
  if (record.assignmentId) return recordPathId(record);
  // User lists show one row per role assignment, unique by account, role and college.
  return resource === "users" ? JSON.stringify([record.id, record.role, record.collegeId]) : record.id;
}

// The public user ID stays visible. PostgreSQL role assignments have their own stable routes.
export function recordPathId(record: { id: string; assignmentId?: unknown }): string {
  return typeof record.assignmentId === "string" ? `RA-${record.assignmentId}` : record.id;
}
