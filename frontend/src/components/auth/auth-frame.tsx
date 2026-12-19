import Link from "next/link";
import { BookOpenCheck, ShieldCheck, Sparkles } from "lucide-react";
import { Logo } from "@/components/ui/logo";

export function AuthFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh bg-bg lg:grid-cols-[1fr_1.15fr]">
      <aside className="relative hidden border-r border-white/10 bg-[#141d42] p-12 text-white lg:flex lg:flex-col">
        <Link href="/" className="relative inline-flex items-center gap-2.5">
          <span className="rounded-lg bg-white/95 p-1">
            <Logo compact />
          </span>
          <span className="font-serif text-xl font-semibold tracking-tight">
            Colossus<span className="text-amber-400">IQ</span>.ai
          </span>
        </Link>
        <div className="relative mt-auto max-w-lg">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-amber-400">Higher-Education OS</p>
          <p className="mt-3 font-serif text-4xl font-semibold leading-tight tracking-tight text-white">
            From classroom to career — with an AI mentor for every student.
          </p>
          <ul className="mt-8 space-y-4 border-t border-white/10 pt-6 text-sm text-slate-300">
            <li className="flex gap-3">
              <Sparkles className="size-5 shrink-0 text-amber-400" /> Personal AI mentor, tutor, planner and interview coach
            </li>
            <li className="flex gap-3">
              <BookOpenCheck className="size-5 shrink-0 text-amber-400" /> Answers grounded in your institution&apos;s approved documents
            </li>
            <li className="flex gap-3">
              <ShieldCheck className="size-5 shrink-0 text-amber-400" /> Tenant-isolated, MFA-protected and audit-logged
            </li>
          </ul>
        </div>
        <p className="relative mt-12 text-xs text-slate-400">© {new Date().getFullYear()} ColossusIQ.ai · Built for Indian higher education</p>
      </aside>
      <main id="main" className="flex items-center justify-center bg-surface px-4 py-10 sm:px-8">
        <div className="w-full max-w-md animate-fade-up">
          <Link href="/" className="mb-8 inline-block lg:hidden">
            <Logo />
          </Link>
          {children}
        </div>
      </main>
    </div>
  );
}
