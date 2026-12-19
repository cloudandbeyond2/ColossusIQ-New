import Link from "next/link";
import { getLicenseStatus, licenseEnforced } from "@/lib/license/service";

/** Slim notice shown on every page when the licence is close to expiry or in its read-only grace period. */
export async function LicenseBanner() {
  if (!licenseEnforced()) return null;
  const s = await getLicenseStatus();
  if (s.state !== "expiring" && s.state !== "grace") return null;
  return (
    <div role="status" className={`px-4 py-2 text-center text-xs font-medium ${s.state === "grace" ? "bg-rose text-white" : "bg-amber text-white"}`}>
      {s.message}{" "}
      <Link href="/activate" className="underline underline-offset-2">
        Enter activation key
      </Link>
    </div>
  );
}
