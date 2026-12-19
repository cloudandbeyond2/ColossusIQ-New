import type { Metadata } from "next";
import { KeyRound } from "@/components/ui/fi-icons";
import { getLicenseStatus, getRequestCode, licenseEnforced, summarize } from "@/lib/license/service";
import { ActivateForm } from "./activate-form";

export const metadata: Metadata = { title: "Activate ColossusIQ", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function ActivatePage() {
  const status = summarize(await getLicenseStatus());
  const requestCode = await getRequestCode();
  return (
    <main id="main" className="bg-notebook flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-xl">
        <div className="text-center">
          <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-brand-soft text-brand">
            <KeyRound className="size-7" />
          </span>
          <h1 className="mt-5 text-3xl font-semibold text-ink">Activate ColossusIQ</h1>
          <p className="mt-2 text-ink-2">This installation runs offline. Send the request code below to your ColossusIQ provider and enter the activation key they return.</p>
        </div>
        <ActivateForm initial={status} requestCode={requestCode} enforced={licenseEnforced()} />
      </div>
    </main>
  );
}
