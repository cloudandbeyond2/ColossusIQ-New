import { NextResponse } from "next/server";
import { getLicenseStatus, getRequestCode, licenseEnforced, summarize } from "@/lib/license/service";

export const dynamic = "force-dynamic";

/** Public: licence state + this server's request code (needed before anyone can sign in). Reveals nothing secret. */
export async function GET() {
  const status = await getLicenseStatus();
  return NextResponse.json({ enforced: licenseEnforced(), ...summarize(status), requestCode: await getRequestCode() });
}
