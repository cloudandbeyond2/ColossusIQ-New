import type { Tone } from "@/lib/api/schemas";
import type { IncubationStage } from "@/lib/api/incubation-schemas";
import type { IncorporationStatus, PatentStatus, StartupStage } from "@/lib/api/startup-schemas";
import type { MentorAvailability, MentorType } from "@/lib/api/mentor-network-schemas";
import type { ReadinessTier } from "@/lib/api/funding-readiness-schemas";

/*
 * Incubation Head vocabulary: one colour and icon for each pipeline stage, startup stage, domain, readiness tier and
 * mentor status, so the dashboard, Pipeline, Startups, Mentors and Funding Readiness screens all read the same way.
 */

export const VENTURE_STAGE_META: Record<IncubationStage, { tone: Tone; icon: string; short: string }> = {
  Idea: { tone: "neutral", icon: "bulb", short: "Idea" },
  Validation: { tone: "sky", icon: "flask", short: "Validation" },
  "Business Model & MVP": { tone: "amber", icon: "layers", short: "Model & MVP" },
  "Prototyping & Mentorship": { tone: "brand", icon: "chalkboard-user", short: "Prototyping" },
  "Incubation Review": { tone: "rose", icon: "gavel", short: "In review" },
  Incubated: { tone: "teal", icon: "rocket-lunch", short: "Incubated" },
};

export const STARTUP_STAGE_META: Record<StartupStage, { tone: Tone; icon: string }> = {
  Ideation: { tone: "neutral", icon: "bulb" },
  "Early Prototype": { tone: "sky", icon: "flask" },
  "MVP Live": { tone: "brand", icon: "rocket-lunch" },
  "Commercial Pilot": { tone: "amber", icon: "handshake" },
  "Growth & Scaling": { tone: "teal", icon: "chart-line-up" },
};

export const STARTUP_STATUS_TONE: Record<"Active" | "Graduated" | "On Hold", Tone> = {
  Active: "teal",
  Graduated: "brand",
  "On Hold": "amber",
};

export const INCORPORATION_ICON: Record<IncorporationStatus, string> = {
  "Registered Private Limited": "bank",
  LLP: "document-signed",
  "DPIIT Recognized": "badge-check",
  "Student Pre-Incubation": "graduation-cap",
  "Campus IP Spin-off": "copyright",
};

export const PATENT_TONE: Record<PatentStatus, Tone> = {
  "Not Applicable": "neutral",
  "In Drafting": "neutral",
  "Filed (Provisional)": "sky",
  Published: "brand",
  Granted: "teal",
};

const DOMAIN_TONES: Record<string, Tone> = {
  AgriTech: "teal",
  HealthTech: "rose",
  "CleanTech & IoT": "sky",
  "AI & DeepTech": "brand",
  EdTech: "amber",
  "FinTech & Web3": "gold",
  "Robotics & Hardware": "neutral",
};

export function domainTone(domain: string): Tone {
  return DOMAIN_TONES[domain] ?? "brand";
}

export const TIER_META: Record<ReadinessTier, { tone: Tone; short: string }> = {
  "Early Stage / Grant Ready": { tone: "neutral", short: "Grant ready" },
  "Incubation Seed Ready": { tone: "amber", short: "Seed ready" },
  "Angel / Pre-Series A Ready": { tone: "sky", short: "Angel ready" },
  "Institutional VC Ready": { tone: "teal", short: "VC ready" },
};

/** Same bands the server uses when it stores a score. */
export function tierFor(score: number): ReadinessTier {
  if (score >= 90) return "Institutional VC Ready";
  if (score >= 75) return "Angel / Pre-Series A Ready";
  if (score >= 60) return "Incubation Seed Ready";
  return "Early Stage / Grant Ready";
}

export const MENTOR_TYPE_TONE: Record<MentorType, Tone> = {
  "Industry Founder": "brand",
  "Alumni Leader": "teal",
  "Faculty Specialist": "sky",
  "Investor / VC": "amber",
  "Legal & IP Expert": "rose",
};

export const AVAILABILITY_META: Record<MentorAvailability, { tone: Tone; icon: string }> = {
  Available: { tone: "teal", icon: "check-circle" },
  Busy: { tone: "amber", icon: "hourglass-end" },
  "On Sabbatical": { tone: "neutral", icon: "umbrella-beach" },
};

/** Panel verdicts offered in a venture review (the server stores the text as sent). */
export const REVIEW_VERDICTS: ReadonlyArray<{ value: string; label: string; hint: string; icon: string; tone: Tone }> = [
  { value: "Approved for Incubation", label: "Approve for incubation", hint: "Admit the venture to the cell", icon: "badge-check", tone: "teal" },
  { value: "Recommended for Grant", label: "Recommend a seed grant", hint: "Ready for grant funding", icon: "hand-holding-usd", tone: "gold" },
  { value: "Needs Iteration", label: "Needs iteration", hint: "More prototyping and validation first", icon: "refresh", tone: "amber" },
  { value: "Deferred", label: "Defer to next cohort", hint: "Revisit in a later intake", icon: "time-past", tone: "neutral" },
];

export function verdictTone(verdict: string | undefined): Tone {
  return REVIEW_VERDICTS.find((v) => v.value === verdict)?.tone ?? "neutral";
}

export function isReviewed(verdict: string | undefined): verdict is string {
  return Boolean(verdict && verdict !== "Pending Review");
}
