import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { isRole, ROLE_META } from "@/lib/auth/roles";
import { RoleHomeSwitch } from "@/components/portal/role-home-switch";

export async function generateMetadata({ params }: { params: Promise<{ role: string }> }): Promise<Metadata> {
  const { role } = await params;
  return { title: isRole(role) ? `${ROLE_META[role].label} home` : "Portal" };
}

export default async function RoleHomePage({ params }: { params: Promise<{ role: string }> }) {
  const { role } = await params;
  if (!isRole(role)) notFound();
  return <RoleHomeSwitch role={role} />;
}
