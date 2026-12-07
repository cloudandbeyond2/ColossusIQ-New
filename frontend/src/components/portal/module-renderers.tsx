"use client";

import dynamic from "next/dynamic";
import type { ModuleDef } from "@/config/modules";
import type { ResourceDef } from "@/config/resources";
import type { Role } from "@/lib/auth/roles";
import { TemplateSkeleton } from "@/components/modules/shared";

const loading = () => <TemplateSkeleton />;

const CrudListInner = dynamic(() => import("@/components/crud/crud-list").then((m) => m.CrudList), { loading });
const ModuleViewInner = dynamic(() => import("@/components/modules/module-view").then((m) => m.ModuleView), { loading });

export function LazyCrudList(props: {
  mod: ModuleDef;
  role: Role;
  resource: ResourceDef;
  canManage: boolean;
  allColleges?: boolean;
}) {
  return <CrudListInner {...props} />;
}

export function LazyModuleView(props: { mod: ModuleDef; role: Role }) {
  return <ModuleViewInner {...props} />;
}
