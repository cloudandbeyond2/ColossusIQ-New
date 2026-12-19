import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { rateLimit } from "@/lib/api/mock/rate-limit";
import { activateLicense, summarize } from "@/lib/license/service";

export const dynamic = "force-dynamic";

const Body = z.object({ key: z.string().min(20).max(4000) }).strict();

function sameOrigin(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host === req.headers.get("host");
  } catch {
    return false;
  }
}

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "bad_origin" }, { status: 403 });
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  const rl = rateLimit(`license:${ip}`, 8, 15 * 60_000);
  if (!rl.ok) return NextResponse.json({ error: "rate_limited", message: "Too many attempts. Try again later." }, { status: 429, headers: { "Retry-After": String(rl.retryAfter) } });

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ error: "bad_request", message: "Invalid request." }, { status: 400 });
  }
  const parsed = Body.safeParse(json);
  if (!parsed.success) return NextResponse.json({ error: "bad_request", message: "Paste the full activation key." }, { status: 400 });

  const result = await activateLicense(parsed.data.key);
  return NextResponse.json({ ok: result.ok, ...summarize(result.status) }, { status: result.ok ? 200 : 422 });
}
