import { z } from "zod";
import { ROLES } from "@/lib/auth/roles";

/* Super Admin → Module Control: which modules each role may use. */

export const RoleId = z.enum(ROLES);

export const ControlModule = z.object({
  slug: z.string(),
  title: z.string(),
  description: z.string(),
  group: z.string(),
  icon: z.string(),
  phase: z.string(),
  roles: z.array(RoleId),
});
export type ControlModule = z.infer<typeof ControlModule>;

export const ModuleControlOverview = z.object({
  modules: z.array(ControlModule),
  groups: z.array(z.string()),
  roles: z.array(z.object({ id: RoleId, label: z.string() })),
  /** Switched-off pairs, "slug|role". */
  disabled: z.array(z.string()),
  /** Pairs that can never be switched off (the Super Admin's own controls). */
  locked: z.array(z.string()),
  canEdit: z.boolean(),
});
export type ModuleControlOverview = z.infer<typeof ModuleControlOverview>;

const PairKey = z.string().regex(/^[a-z0-9-]{2,60}\|[a-z]{3,12}$/);

export const ModuleControlBody = z.object({
  disabled: z.array(PairKey).max(1200),
  /** The switched-off pairs the editor started from. When given, the save is refused if they changed meanwhile. */
  base: z.array(PairKey).max(1200).optional(),
});
export type ModuleControlBody = z.infer<typeof ModuleControlBody>;

/** Any signed-in user: modules switched off for their own role (the portal menu re-syncs when this changes). */
export const ModuleAccessMine = z.object({ blocked: z.array(z.string()) });
export type ModuleAccessMine = z.infer<typeof ModuleAccessMine>;

/* Super Admin home → platform health. */
export const PlatformHealth = z.object({
  providers: z.array(z.object({ id: z.string(), name: z.string(), state: z.string(), tone: z.enum(["brand", "gold", "teal", "rose", "amber", "sky", "neutral"]), isDefault: z.boolean() })),
  ai: z.object({ requests: z.number(), ok: z.number(), since: z.string(), avgMs: z.number() }),
  access: z.array(z.object({ role: RoleId, label: z.string(), on: z.number(), granted: z.number() })),
  switchedOff: z.number(),
  integrations: z.array(z.object({ id: z.string(), name: z.string(), provider: z.string().nullable(), status: z.string() })),
  database: z.enum(["postgres", "memory"]),
});
export type PlatformHealth = z.infer<typeof PlatformHealth>;
