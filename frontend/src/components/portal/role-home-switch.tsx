"use client";

import dynamic from "next/dynamic";
import type { Role } from "@/lib/auth/roles";
import { TemplateSkeleton } from "@/components/modules/shared";

const StudentHome = dynamic(() => import("./student-home").then((m) => m.StudentHome), {
  loading: () => <TemplateSkeleton />,
});
const UniversityHome = dynamic(() => import("./university-home").then((m) => m.UniversityHome), {
  loading: () => <TemplateSkeleton />,
});
const InstitutionHome = dynamic(() => import("./institution-home").then((m) => m.InstitutionHome), {
  loading: () => <TemplateSkeleton />,
});
const RecruiterHome = dynamic(() => import("./recruiter-home").then((m) => m.RecruiterHome), {
  loading: () => <TemplateSkeleton />,
});
const IncubationHome = dynamic(() => import("./incubation-home").then((m) => m.IncubationHome), {
  loading: () => <TemplateSkeleton />,
});
const PlacementHome = dynamic(() => import("./placement-home").then((m) => m.PlacementHome), {
  loading: () => <TemplateSkeleton />,
});
const HodHome = dynamic(() => import("./hod-home").then((m) => m.HodHome), {
  loading: () => <TemplateSkeleton />,
});
const RoleHomeView = dynamic(() => import("./role-home").then((m) => m.RoleHomeView), {
  loading: () => <TemplateSkeleton />,
});

/** Code-splits each role's home dashboard so one role never downloads every other role's bundle. */
export function RoleHomeSwitch({ role }: { role: Role }) {
  if (role === "student") return <StudentHome />;
  if (role === "admin") return <UniversityHome />;
  if (role === "institution") return <InstitutionHome />;
  if (role === "recruiter") return <RecruiterHome />;
  if (role === "incubation") return <IncubationHome />;
  if (role === "placement") return <PlacementHome />;
  if (role === "hod") return <HodHome />;
  return <RoleHomeView role={role} />;
}
