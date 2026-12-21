"use client";

import { Info, ShieldCheck, Sparkles, X } from "@/components/ui/fi-icons";
import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Notice({
  children,
  tone = "sky",
  className,
  dismissible = false,
  dismissKey,
}: {
  children: ReactNode;
  tone?: "sky" | "amber" | "teal";
  className?: string;
  dismissible?: boolean;
  dismissKey?: string;
}) {
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (!dismissKey) return;
    try {
      if (window.sessionStorage.getItem(dismissKey) === "1") {
        setDismissed(true);
      }
    } catch {
      // ignore storage errors
    }
  }, [dismissKey]);

  if (dismissed) return null;

  const styles = {
    sky: "border-sky/30 bg-sky-soft text-ink",
    amber: "border-amber/30 bg-amber-soft text-ink",
    teal: "border-teal/30 bg-teal-soft text-ink",
  }[tone];
  const Icon = tone === "teal" ? ShieldCheck : Info;

  const close = () => {
    setDismissed(true);
    if (dismissKey) {
      try {
        window.sessionStorage.setItem(dismissKey, "1");
      } catch {
        // ignore storage errors
      }
    }
  };

  return (
    <div className={cn("ui-notice flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm", `ui-notice-${tone}`, styles, className)} role="note">
      <div className="flex min-w-0 flex-1 gap-3">
        <Icon className="ui-notice-icon mt-0.5 size-4 shrink-0" aria-hidden />
        <div className="min-w-0">{children}</div>
      </div>
      {dismissible ? (
        <button
          type="button"
          onClick={close}
          aria-label="Dismiss notice"
          title="Dismiss"
          className="mt-0.5 shrink-0 rounded-md p-1 text-ink-3 transition-colors hover:bg-black/5 hover:text-ink"
        >
          <X className="size-3.5" aria-hidden />
        </button>
      ) : null}
    </div>
  );
}

/** Label shown on every AI output so users never mistake it for verified or final information. */
export function AiLabel({ confidence, className }: { confidence?: number; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs text-ink-3", className)}>
      <Sparkles className="size-3.5 text-gold" aria-hidden />
      AI-generated — verify important details
      {typeof confidence === "number" ? <span className="ml-1 rounded bg-surface-2 px-1.5 py-0.5 font-medium text-ink-2">confidence {Math.round(confidence * 100)}%</span> : null}
    </span>
  );
}
