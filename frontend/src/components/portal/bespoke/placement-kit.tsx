import type { DriveStatus } from "@/lib/api/drive-schemas";
import type { EmployerTier, MouStatus } from "@/lib/api/employer-schemas";
import type { PlacementJobItem } from "@/lib/api/jobs-schemas";
import type { Tone } from "@/lib/api/schemas";
import { cn } from "@/lib/utils";

/* Shared look for the Placement Officer screens: drive, employer, job and readiness states. */

export const DRIVE_STATUS_META: Record<DriveStatus, { tone: Tone; icon: string; hint: string }> = {
  Draft: { tone: "neutral", icon: "pencil", hint: "Hidden from planning counts until opened" },
  Open: { tone: "teal", icon: "check-circle", hint: "Taking registrations" },
  Closed: { tone: "amber", icon: "lock", hint: "Registrations closed" },
  Completed: { tone: "sky", icon: "badge-check", hint: "Drive held" },
  Cancelled: { tone: "rose", icon: "cross-circle", hint: "Called off" },
};

export const READINESS_STATUS_TONE: Record<string, Tone> = {
  "Placement ready": "teal",
  "Almost ready": "amber",
  "Needs work": "rose",
};

export const EMPLOYER_TIER_TONE: Record<EmployerTier, Tone> = {
  "Tier-1 Partner": "brand",
  "Preferred Recruiter": "teal",
  Active: "sky",
  Prospect: "amber",
  Inactive: "neutral",
};

export const MOU_TONE: Record<MouStatus, Tone> = {
  "Active MoU": "teal",
  "Under Renewal": "amber",
  "In Discussion": "sky",
  None: "neutral",
};

export const JOB_CATEGORY_META: Record<PlacementJobItem["category"], { label: string; tone: Tone; icon: string }> = {
  "campus-drive": { label: "Campus drive", tone: "brand", icon: "school" },
  "industry-job": { label: "Full-time", tone: "teal", icon: "briefcase" },
  internship: { label: "Internship", tone: "amber", icon: "graduation-cap" },
};

const asDate = (iso: string) => new Date(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T00:00:00` : iso);

/** "Mon, 5 Jan 2027", or "—" for an empty or unreadable date. */
export function dayText(iso: string): string {
  if (!iso) return "—";
  const d = asDate(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}

/** "₹12 LPA", or "—" when no package is recorded. */
export function lpa(n: number | null | undefined): string {
  if (!n) return "—";
  return `₹${Number.isInteger(n) ? n : n.toFixed(1)} LPA`;
}

/** A small calendar tile: month above, day number below. */
export function DateTile({ iso, tone = "brand", className }: { iso: string; tone?: Tone; className?: string }) {
  const d = asDate(iso);
  const valid = Boolean(iso) && !Number.isNaN(d.getTime());
  return (
    <span
      className={cn(
        "grid w-12 shrink-0 overflow-hidden rounded-xl border text-center leading-none",
        tone === "neutral" ? "border-line bg-surface-2/60" : "border-brand/15 bg-brand-soft/50",
        className,
      )}
      aria-hidden
    >
      <span className={cn("py-1 text-[10px] font-semibold uppercase tracking-wider", tone === "neutral" ? "text-ink-3" : "text-brand")}>
        {valid ? d.toLocaleDateString("en-IN", { month: "short" }) : "TBA"}
      </span>
      <span className="pb-1.5 text-lg font-semibold tabular-nums text-ink">{valid ? d.getDate() : "–"}</span>
    </span>
  );
}

/** Registered → shortlisted → offers, as three numbers with a thin conversion bar. */
export function FunnelBar({ registered, shortlisted, offers, className }: { registered: number; shortlisted: number; offers: number; className?: string }) {
  const max = Math.max(registered, 1);
  const steps = [
    { label: "Registered", n: registered, cls: "bg-sky" },
    { label: "Shortlisted", n: shortlisted, cls: "bg-amber" },
    { label: "Offers", n: offers, cls: "bg-teal" },
  ];
  return (
    <div className={cn("grid grid-cols-3 gap-2", className)}>
      {steps.map((s) => (
        <div key={s.label} className="min-w-0">
          <p className="flex items-baseline justify-between gap-1 text-[11px] text-ink-3">
            <span className="truncate">{s.label}</span>
            <span className="text-sm font-semibold tabular-nums text-ink">{s.n}</span>
          </p>
          <span className="mt-1 block h-1 overflow-hidden rounded-full bg-surface-2">
            <span className={cn("block h-full rounded-full", s.cls)} style={{ width: `${Math.min(100, (s.n / max) * 100)}%` }} />
          </span>
        </div>
      ))}
    </div>
  );
}
