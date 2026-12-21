import type { Metadata } from "next";
import { getSession } from "@/lib/auth/server";
import { portalPath } from "@/lib/auth/routes";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AuthFrame } from "@/components/auth/auth-frame";
import { LoginForm } from "@/components/auth/login-form";

export const metadata: Metadata = { title: "Sign in", robots: { index: false } };

export default async function LoginPage() {
  const session = await getSession();
  if (session?.mfa) redirect(portalPath(session.role));
  return (
    <AuthFrame>
      <Suspense>
        <LoginForm />
      </Suspense>
    </AuthFrame>
  );
}
