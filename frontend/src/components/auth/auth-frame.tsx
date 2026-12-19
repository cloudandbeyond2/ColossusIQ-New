import Link from "next/link";
import { ArrowLeft, BookOpenCheck, ShieldCheck, Sparkles } from "lucide-react";
import { Logo } from "@/components/ui/logo";

const STATS = [
  { value: "70+", label: "Modules" },
  { value: "30+", label: "AI Agents" },
  { value: "5", label: "Streams" },
  { value: "MFA", label: "Protected" },
];

export function AuthFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh bg-bg lg:grid-cols-[1.05fr_1fr]">
      {/* Left Editorial Panel */}
      <aside className="relative hidden flex-col justify-between overflow-hidden border-r border-white/10 bg-[#141d42] p-10 text-white lg:flex xl:p-14">
        {/* Subtle ruled grid texture */}
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.045] [background-image:linear-gradient(to_right,#fff_1px,transparent_1px),linear-gradient(to_bottom,#fff_1px,transparent_1px)] [background-size:40px_40px]"
          aria-hidden
        />

        {/* Top Bar */}
        <div className="relative flex items-center justify-between gap-4">
          <Link href="/" className="inline-flex items-center gap-2.5 transition-opacity hover:opacity-90">
            <span className="rounded-lg bg-white/95 p-1 shadow-xs">
              <Logo compact />
            </span>
            <span className="font-serif text-xl font-semibold tracking-tight">
              Colossus<span className="text-[#e0b453]">IQ</span>.ai
            </span>
          </Link>
          <span className="rounded-full border border-white/15 bg-white/[0.06] px-3 py-1 text-[11px] font-medium text-white/80">
            Higher-Education OS
          </span>
        </div>

        {/* Center Content */}
        <div className="relative my-auto max-w-lg py-10">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#e0b453]">
            Unified Campus Platform
          </p>
          <h2 className="mt-3 font-serif text-4xl font-semibold leading-[1.15] tracking-tight text-white xl:text-[42px]">
            From classroom to career — with an AI mentor for every student.
          </h2>

          {/* Compact Stats Grid */}
          <div className="mt-8 grid grid-cols-4 divide-x divide-white/10 overflow-hidden rounded-xl border border-white/12 bg-white/[0.04]">
            {STATS.map((s) => (
              <div key={s.label} className="px-3 py-3 text-center">
                <p className="text-lg font-bold tracking-tight text-white tabular-nums">{s.value}</p>
                <p className="mt-0.5 text-[10.5px] text-white/60">{s.label}</p>
              </div>
            ))}
          </div>

          <ul className="mt-8 space-y-3.5 text-sm text-white/80">
            <li className="flex items-start gap-3">
              <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md bg-[#e0b453]/15 text-[#e0b453]">
                <Sparkles className="size-3.5" />
              </span>
              <span>Personal AI mentor, tutor, planner and interview coach</span>
            </li>
            <li className="flex items-start gap-3">
              <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md bg-[#e0b453]/15 text-[#e0b453]">
                <BookOpenCheck className="size-3.5" />
              </span>
              <span>Answers grounded in your institution&apos;s approved documents</span>
            </li>
            <li className="flex items-start gap-3">
              <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md bg-[#e0b453]/15 text-[#e0b453]">
                <ShieldCheck className="size-3.5" />
              </span>
              <span>Tenant-isolated, MFA-protected and audit-logged</span>
            </li>
          </ul>
        </div>

        {/* Footer */}
        <div className="relative flex items-center justify-between border-t border-white/10 pt-5 text-xs text-white/50">
          <span>© {new Date().getFullYear()} ColossusIQ.ai</span>
          <span>Built for Indian higher education</span>
        </div>
      </aside>

      {/* Right Form Panel */}
      <main id="main" className="flex flex-col justify-between bg-bg px-4 py-8 sm:px-8">
        <div className="mx-auto flex w-full max-w-[460px] items-center justify-between">
          <Link href="/" className="lg:hidden">
            <Logo />
          </Link>
          <Link
            href="/"
            className="ml-auto inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-ink-3 transition-colors hover:bg-surface-2 hover:text-ink"
          >
            <ArrowLeft className="size-3.5" /> Back to home
          </Link>
        </div>

        <div className="animate-fade-up mx-auto my-auto w-full max-w-[460px] py-6">
          <div className="rounded-2xl border border-line bg-surface p-6 shadow-card sm:p-8">
            {children}
          </div>
        </div>

        <p className="mx-auto w-full max-w-[460px] text-center text-[11px] text-ink-3">
          Protected by Argon2id, MFA, and tenant-level isolation.
        </p>
      </main>
    </div>
  );
}
