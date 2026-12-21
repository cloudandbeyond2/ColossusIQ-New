import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import type { ModuleDef } from "@/config/modules";
import { ALL_COLLEGES, TOGGLEABLE_GROUPS } from "@/config/tenancy";
import { collegeName, collegeStream, enabledGroups, isCollegeActive } from "@/lib/api/mock/records";
import { brandStyle, resolveBrand, type Brand } from "@/lib/api/mock/branding";
import { withRequestContext } from "@/lib/data";
import type { Stream } from "@/config/streams";
import { SESSION_COOKIE, type SessionPayload } from "./session";
import { activeSession } from "./college-sessions";
import type { Role } from "./roles";
import { blockedSlugs } from "@/lib/module-access";
import { accessState } from "@/lib/billing/dues";
import type { AccessState } from "@/lib/api/billing-schemas";
import { resolveUserDepartment } from "./department";

export async function getSession(): Promise<SessionPayload | null> {
  const store = await cookies();
  return activeSession(store.get(SESSION_COOKIE)?.value);
}

/** Server-side guard used by portal layouts and pages — the proxy is not the only line of defence. */
export async function requireRole(role: Role): Promise<SessionPayload> {
  const session = await getSession();
  if (!session) redirect(`/login?next=/${role}`);
  if (!session.mfa) redirect("/login/mfa");
  if (session.role !== role) redirect("/forbidden");
  // A college suspended by the university loses access immediately, even with a valid session.
  // Super Admin stays allowed so they can inspect or unsuspend Onboarding/Suspended colleges.
  if (session.role !== "admin" && session.college !== ALL_COLLEGES && !(await withRequestContext({ scope: "all", readOnly: true }, () => isCollegeActive(session.college)))) redirect("/login?reason=suspended");
  // Academic-year fee lock: a student with an unpaid fee only reaches Fees & Payments (and notices); staff of a
  // college the University has not cleared see the "awaiting clearance" page.
  const lock = await feeLock(session);
  if (lock.locked) {
    const path = (await headers()).get("x-pathname") ?? "";
    if (!lockedPaths(role).includes(path)) redirect(lockedPaths(role)[0]!);
  }
  return session;
}

/** The pages a locked account can still open; the first is where it is sent. */
export function lockedPaths(role: Role): string[] {
  return role === "student" ? ["/student/fee-payment", "/student/notice-board"] : [`/${role}/locked`, `/${role}/notice-board`];
}

export async function feeLock(session: SessionPayload): Promise<AccessState> {
  return withRequestContext({ scope: session.college, sub: session.sub, readOnly: true }, () => accessState(session));
}

export interface CollegeContext {
  scope: string;
  collegeName: string;
  isAllColleges: boolean;
  enabledGroups: string[] | "all";
  /** Academic stream of the college (null at university-wide scope). */
  stream: Stream | null;
  /** Modules the Super Admin has switched off for the signed-in role (Module Control). */
  blocked: string[];
  /** Department name for HOD, faculty, or student, if applicable. */
  departmentName: string | null;
}

export async function collegeContext(session: SessionPayload): Promise<CollegeContext> {
  const all = session.college === ALL_COLLEGES;
  return withRequestContext({ scope: session.college, sub: session.sub, readOnly: true }, async () => ({
    scope: session.college,
    collegeName: all ? "All colleges" : await collegeName(session.college),
    isAllColleges: all,
    enabledGroups: await enabledGroups(session.college),
    stream: all ? null : await collegeStream(session.college),
    blocked: await blockedSlugs(session.role),
    departmentName: await resolveUserDepartment(session),
  }));
}

/** Whether a module's area is switched on for the session's college. */
export function isModuleEnabled(mod: ModuleDef, ctx: CollegeContext): boolean {
  if (ctx.blocked.includes(mod.slug)) return false;
  // Stream-only modules (e.g. Clinical Rotations for medical colleges) are hidden elsewhere.
  if (mod.streams && ctx.stream && !mod.streams.includes(ctx.stream)) return false;
  if (!(TOGGLEABLE_GROUPS as readonly string[]).includes(mod.group)) return true;
  return ctx.enabledGroups === "all" || ctx.enabledGroups.includes(mod.group);
}

/** The institution's saved branding (colours, name, logo) for the portal layout, and the stylesheet that applies it. */
export async function collegeBrand(session: SessionPayload): Promise<{ brand: Brand; css: string | null }> {
  return withRequestContext({ scope: session.college, sub: session.sub, readOnly: true }, async () => {
    const brand = await resolveBrand(session.college);
    return { brand, css: brandStyle(brand) };
  });
}
