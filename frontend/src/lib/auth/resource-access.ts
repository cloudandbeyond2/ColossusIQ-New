import "server-only";
import { notFound, redirect } from "next/navigation";
import { findModule, type ModuleDef } from "@/config/modules";
import { findResource, type ResourceDef } from "@/config/resources";
import { can, isRole, type Role } from "./roles";
import { collegeContext, isModuleEnabled, requireRole, type CollegeContext } from "./server";

const SAFE_RECORD_ID = /^[A-Za-z0-9_-]{1,64}$/;

/** Resolves a CRUD module page and enforces role, college module toggles and manage access before any UI renders. */
export async function resolveCrud(
  roleParam: string,
  moduleParam: string,
  { recordId, needManage = false }: { recordId?: string; needManage?: boolean } = {},
): Promise<{ role: Role; mod: ModuleDef; resource: ResourceDef; canManage: boolean; ctx: CollegeContext }> {
  if (!isRole(roleParam)) notFound();
  if (moduleParam === "courses" && ["institution", "faculty", "hod", "admin"].includes(roleParam)) {
    redirect(`/${roleParam}/course-management`);
  }
  const session = await requireRole(roleParam);
  const ctx = await collegeContext(session);
  const mod = findModule(moduleParam);
  if (!mod || !mod.roles.includes(roleParam) || !isModuleEnabled(mod, ctx)) notFound();
  if (recordId !== undefined && !SAFE_RECORD_ID.test(recordId)) notFound();
  // Course Management has its own list and creation UI but uses the shared record pages.
  if (mod.template !== "crud" && (mod.slug !== "course-management" || recordId === undefined)) notFound();
  const resource = findResource(mod.resource);
  if (!resource) notFound();
  const canManage = can(roleParam, resource.managePermission);
  if (needManage && !canManage) redirect(`/${roleParam}/${mod.slug}`);
  return { role: roleParam, mod: { ...mod, roles: [...mod.roles] }, resource, canManage, ctx };
}
