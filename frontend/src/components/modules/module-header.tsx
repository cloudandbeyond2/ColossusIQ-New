"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import type { ModuleDef } from "@/config/modules";
import type { Role } from "@/lib/auth/roles";
import { Notice } from "@/components/ui/notices";
import { Fi, ModuleIcon } from "@/components/ui/icon";
import { usePrefs } from "@/components/providers";
import { tGroup, tModule } from "@/lib/i18n/dict";
import { usesProUi } from "@/lib/portal-theme";

const compactHeaders: Record<string, { icon?: string; description?: string }> = {
  "notifications-config": { icon: "bell", description: "Choose how and when to notify people on campus, send a test or review delivery history." },
  "student-fees": { icon: "credit-card", description: "Track app fee payments and review outstanding balances for the academic year." },
  "early-warning": {},
  "notice-board": { icon: "megaphone", description: "Campus announcements, deadlines and updates." },
  events: { icon: "calendar", description: "Browse workshops, celebrations and academic dates." },
  "college-website": { icon: "globe", description: "Edit your college homepage and preview changes before publishing." },
  "roles-permissions": { icon: "shield-check", description: "Compare role permissions and review account and module access." },
};

const institutionHeaders: typeof compactHeaders = {
  "aicte-compliance": { icon: "shield-check", description: "Approval standards, statutory committees and follow-up actions." },
  "placement-board": { icon: "target", description: "Review student scores, identify skill gaps and shortlist eligible students for placement drives." },
  "exam-prep-studio": { icon: "magic-wand" },
  admissions: { icon: "graduation-cap", description: "Track applications from enquiry to enrolment and review each applicant’s progress." },
  users: { icon: "users-alt", description: "Manage accounts, roles and sign-in access for your college." },
  staff: { icon: "id-badge", description: "Find staff by name, employee ID or department and review their employment status." },
};

/** Super Admin wording: the same modules, described at university scope. */
const adminHeaders: typeof compactHeaders = {
  colleges: { icon: "building", description: "Every college in the university: status, plan, intake and the module areas each one can use." },
  users: { icon: "users-alt", description: "Accounts, roles and sign-in access across the university and its colleges." },
  "notice-board": { icon: "megaphone", description: "University announcements, deadlines and updates published to colleges." },
  "roles-permissions": { icon: "shield-check", description: "Compare what each role can open, and review account and module access." },
};

/** Recruiter wording: hiring language for the talent workspace. */
const recruiterHeaders: typeof compactHeaders = {
  "talent-search": { icon: "users-alt", description: "Find verified students by skill, department, readiness and CGPA, preview their profile and shortlist them for a role." },
  shortlists: { icon: "square-kanban", description: "Track shortlisted candidates through each hiring stage, schedule interviews and record assessment scores." },
  "recruiter-interviews": { icon: "calendar-clock", description: "Today’s and upcoming interview panels, meeting details and the feedback each round still needs." },
};

/** Incubation Head wording: venture-building language for the innovation cell. */
const incubationHeaders: typeof compactHeaders = {
  "incubation-pipeline": { icon: "rocket", description: "Move ventures from idea to incubation, run panel reviews and track readiness, mentors and seed grants for each cohort." },
  startups: { icon: "bulb", description: "The cell’s startup portfolio: stage, legal status, funding, pilots and IP for every venture, with milestone updates." },
  mentors: { icon: "handshake", description: "Industry, alumni and faculty mentors: availability, the ventures each one guides and the sessions they have logged." },
  "funding-readiness": { icon: "coins", description: "Score each startup on six investor dimensions, verify diligence documents and plan the steps to its next round." },
  hackathons: { icon: "trophy", description: "Hackathons for the campus: problem statements, registered teams, judging and results." },
  alumni: { icon: "users-alt", description: "Alumni mentors, speakers and advisors who can support ventures in the cell." },
  "notice-board": { icon: "megaphone", description: "Campus announcements, deadlines and updates for the innovation cell." },
};

/** Placement Officer wording: campus-hiring language for the Training & Placement Office. */
const placementHeaders: typeof compactHeaders = {
  drives: { icon: "calendar-check", description: "Schedule campus drives, set who is eligible and record registrations, shortlists and offers after each one." },
  jobs: { icon: "briefcase", description: "Corporate openings and internships matched to student readiness, CGPA and department, with the eligible candidates for each role." },
  employers: { icon: "building", description: "Recruiter relationships: partnership tier, MoU status, contacts and three-year hiring outcomes for every company." },
  "placement-board": { icon: "target", description: "Every student’s readiness total, gaps and status. Filter, shortlist and export eligible students for a drive." },
  "placement-analytics": { icon: "chart-line-up", description: "Offers, packages, readiness and department-wise placement against this year’s targets." },
  students: { icon: "users-alt", description: "Student profiles, departments and readiness for placement planning." },
  reports: { icon: "file-chart-line", description: "Placement and readiness reports to generate, download and schedule." },
  "issued-certificates": { icon: "diploma", description: "Certificates issued to students, with grade, marks and verification status." },
  alumni: { icon: "users-alt", description: "Alumni mentors, speakers and recruiters who can help students prepare for placements." },
  "notice-board": { icon: "megaphone", description: "Campus announcements, deadlines and updates for the placement office." },
};

const roleHeaders: Partial<Record<Role, typeof compactHeaders>> = { admin: adminHeaders, recruiter: recruiterHeaders, incubation: incubationHeaders, placement: placementHeaders };

export function ModuleHeader({
  mod,
  role,
  actions,
  crumbs = [],
  title,
  description,
}: {
  mod: ModuleDef;
  role: Role;
  actions?: ReactNode;
  /** Extra breadcrumb levels for inner pages (e.g. "New application"). */
  crumbs?: Array<{ label: string; href?: string }>;
  title?: string;
  description?: string;
}) {
  const { t, lang } = usePrefs();
  const localizedGroup = tGroup(mod.group, lang);
  const localizedTitle = title ?? tModule(mod.slug, mod.title, lang);
  const trail = [
    { label: t("nav.home"), href: `/${role}` },
    { label: localizedGroup },
    { label: localizedTitle, href: crumbs.length ? `/${role}/${mod.slug}` : undefined },
    ...crumbs,
  ];

  // Principal, Super Admin, Recruiter and Incubation Head portals: one calm page header everywhere (no gradient banner or grid texture),
  // so every module, record and form page opens the same way: breadcrumb, icon, title, summary, then actions.
  if (usesProUi(role)) {
    const meta = roleHeaders[role]?.[mod.slug] ?? institutionHeaders[mod.slug] ?? compactHeaders[mod.slug];
    const summary = description ?? meta?.description ?? mod.description;
    return (
      <header className="pro-page-header mb-6">
        <nav aria-label="Breadcrumb" className="mb-3 flex flex-wrap items-center gap-1 text-xs text-ink-3">
          {trail.map((c, i) => (
            <span key={`${c.label}-${i}`} className="inline-flex items-center gap-1">
              {i > 0 ? <Fi name="angle-small-right" className="text-[11px] text-ink-3/70" /> : null}
              {c.href ? (
                <Link href={c.href} className="rounded px-0.5 font-medium text-ink-2 transition-colors hover:text-brand">
                  {i === 0 ? <Fi name="home" className="mr-1 text-[11px]" /> : null}
                  {c.label}
                </Link>
              ) : (
                <span className={i === trail.length - 1 ? "font-semibold text-ink" : ""} aria-current={i === trail.length - 1 ? "page" : undefined}>
                  {c.label}
                </span>
              )}
            </span>
          ))}
        </nav>
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex min-w-0 items-start gap-3.5">
            <span className="pro-page-icon grid size-11 shrink-0 place-items-center rounded-xl bg-brand-soft text-lg text-brand">
              {meta?.icon ? <Fi name={meta.icon} /> : <ModuleIcon name={mod.icon} />}
            </span>
            <div className="min-w-0">
              <h1 className="text-[22px] font-semibold leading-tight tracking-tight text-ink [overflow-wrap:anywhere] sm:text-2xl">{localizedTitle}</h1>
              {summary ? <p className="mt-1 max-w-3xl text-sm leading-relaxed text-ink-2">{summary}</p> : null}
            </div>
          </div>
          {actions ? <div className="pro-page-actions flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
        </div>
        {mod.notice && !crumbs.length ? (
          <Notice tone="amber" className="mt-4">
            {mod.notice}
          </Notice>
        ) : null}
      </header>
    );
  }

  const compact = compactHeaders[mod.slug];
  if (compact && !crumbs.length) {
    return (
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <nav aria-label="Breadcrumb" className="mb-2 flex items-center gap-2 text-xs text-ink-2">
            <Link href={`/${role}`} className="hover:underline">{t("nav.home")}</Link>
            <Fi name="angle-small-right" />
            {localizedGroup}
          </nav>
          <div className="flex items-center gap-3">
            {compact.icon && (
              <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-brand-gradient text-xl text-white shadow-sm">
                <Fi name={compact.icon} />
              </span>
            )}
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-[28px]">{localizedTitle}</h1>
              <p className="mt-1 text-sm text-ink-2">
                {mod.notice ?? description ?? compact.description ?? mod.description}
              </p>
            </div>
          </div>
        </div>
        {actions}
      </header>
    );
  }

  return (
    <>
      <section className="bg-hero-glow relative mb-6 overflow-hidden rounded-3xl px-5 py-6 text-white shadow-lg shadow-brand/20 sm:px-8 sm:py-7">
        <div className="pointer-events-none absolute inset-0 opacity-[0.08] [background-image:linear-gradient(to_right,#fff_1px,transparent_1px),linear-gradient(to_bottom,#fff_1px,transparent_1px)] [background-size:28px_28px]" aria-hidden />
        <ModuleIcon name={mod.icon} className="pointer-events-none absolute -bottom-6 right-4 text-[140px] text-white/[0.06]" />
        <nav aria-label="Breadcrumb" className="relative mb-4 flex flex-wrap items-center gap-1.5 text-xs text-white/65">
          {trail.map((c, i) => (
            <span key={`${c.label}-${i}`} className="inline-flex items-center gap-1.5">
              {i > 0 ? <Fi name="angle-small-right" className="text-[11px] text-white/40" /> : null}
              {c.href ? (
                <Link href={c.href} className="hover:text-white hover:underline">
                  {c.label}
                </Link>
              ) : (
                <span className={i === trail.length - 1 ? "font-medium text-white" : ""} aria-current={i === trail.length - 1 ? "page" : undefined}>
                  {c.label}
                </span>
              )}
            </span>
          ))}
        </nav>
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-start gap-4">
            <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-white/15 text-2xl text-gold ring-1 ring-white/20 backdrop-blur">
              <ModuleIcon name={mod.icon} solid />
            </span>
            <div className="min-w-0">
              <div className="mb-1 flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-wider text-white/85">{localizedGroup}</span>
                <span className={mod.phase === "MVP" ? "rounded-full bg-teal/90 px-2.5 py-0.5 text-[11px] font-semibold text-white" : "rounded-full bg-gold/90 px-2.5 py-0.5 text-[11px] font-semibold text-[#1b2233]"}>
                  {mod.phase}
                </span>
              </div>
              <h1 className="text-2xl font-semibold leading-tight sm:text-[28px]">{localizedTitle}</h1>
              <p className="mt-1.5 max-w-3xl text-sm text-white/75 sm:text-[15px]">{description ?? mod.description}</p>
            </div>
          </div>
          {actions ? <div className="flex shrink-0 flex-wrap gap-2">{actions}</div> : null}
        </div>
      </section>
      {mod.notice ? (
        <Notice tone="amber" className="mb-6">
          {mod.notice}
        </Notice>
      ) : null}
    </>
  );
}
