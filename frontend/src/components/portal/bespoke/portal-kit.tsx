"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { Tone } from "@/lib/api/schemas";
import { ApiError } from "@/lib/api/client";
import { Fi } from "@/components/ui/icon";
import { Button, IconChip, inputClass, toneBar, toneForScore } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

/*
 * Shared building blocks for the refreshed portals (Recruiter, Incubation Head): stat tiles, avatars, score meters,
 * centred dialogs, confirmations, toasts, list toolbars and drawer sections, so every screen behaves the same way.
 */

const AVATAR_TONES = ["bg-brand-soft text-brand", "bg-teal-soft text-teal", "bg-sky-soft text-sky", "bg-amber-soft text-amber", "bg-gold-soft text-gold", "bg-rose-soft text-rose"];

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : (parts[0]?.[1] ?? ""))).toUpperCase();
}

/** Initials in a soft tile; the colour is stable for a name so the same person or venture always looks the same. */
export function PersonAvatar({ name, size = "md", className }: { name: string; size?: "sm" | "md" | "lg"; className?: string }) {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  return (
    <span
      aria-hidden
      className={cn(
        "grid shrink-0 place-items-center rounded-xl font-semibold",
        size === "sm" ? "size-8 text-[11px]" : size === "lg" ? "size-12 text-base" : "size-10 text-xs",
        AVATAR_TONES[hash % AVATAR_TONES.length],
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}

/** A score out of 100 (or a percentage) with a slim meter coloured by band. */
export function ScoreMeter({ value, suffix = "%", className, label }: { value: number; suffix?: string; className?: string; label?: string }) {
  const v = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div className={cn("flex min-w-24 items-center gap-2", className)}>
      <span className="w-10 shrink-0 text-right text-sm font-semibold tabular-nums text-ink">
        {v}
        <span className="text-[11px] font-normal text-ink-3">{suffix}</span>
      </span>
      <span
        className="h-1.5 min-w-12 flex-1 overflow-hidden rounded-full bg-surface-2 ring-1 ring-inset ring-line"
        role="meter"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={v}
        aria-label={label ?? `${v}${suffix}`}
      >
        <span className={cn("block h-full rounded-full", toneBar[toneForScore(v)])} style={{ width: `${v}%` }} />
      </span>
    </div>
  );
}

/** Dashboard tile. With `href` it is a link; with `onClick` it is a filter toggle (`active` marks the applied one). */
export function StatTile({
  label,
  value,
  note,
  tone,
  icon,
  href,
  onClick,
  active,
}: {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  tone: Tone;
  icon: string;
  href?: string;
  onClick?: () => void;
  active?: boolean;
}) {
  const body = (
    <>
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 text-xs font-medium leading-snug text-ink-2 [overflow-wrap:anywhere]">
          {label}
          {href ? <Fi name="arrow-right" className="ml-1 inline-flex text-[11px] text-brand motion-safe:transition-transform group-hover:translate-x-1" /> : null}
        </p>
        <IconChip tone={tone} className="size-9! rounded-lg! text-[15px]!">
          <Fi name={icon} />
        </IconChip>
      </div>
      <p className="mt-1 text-[26px] font-semibold leading-none tracking-tight text-ink tabular-nums [overflow-wrap:anywhere]">{value}</p>
      {note ? (
        <p className="mt-2.5 flex items-center gap-1.5 text-xs leading-5 text-ink-3">
          <span className={cn("size-1.5 shrink-0 rounded-full", toneBar[tone])} aria-hidden />
          <span className="min-w-0 [overflow-wrap:anywhere]">{note}</span>
        </p>
      ) : null}
    </>
  );
  const cls = cn("p-kpi group block min-w-0 p-4 text-left", active && "ring-2 ring-brand/40");
  if (href) {
    return (
      <Link href={href} className={cls}>
        {body}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button type="button" onClick={onClick} aria-pressed={active} className={cn(cls, "w-full cursor-pointer")}>
        {body}
      </button>
    );
  }
  return <div className={cls}>{body}</div>;
}

/** Section heading used above cards on the dashboard and list pages. */
export function SectionTitle({ id, title, subtitle, action }: { id?: string; title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
      <div>
        <h2 id={id} className="text-base font-semibold tracking-tight text-ink">
          {title}
        </h2>
        {subtitle ? <p className="mt-0.5 text-xs text-ink-3">{subtitle}</p> : null}
      </div>
      {action}
    </div>
  );
}

/**
 * Centred modal dialog for short forms and confirmations, built on <dialog>: focus stays inside, Escape or a click
 * on the backdrop closes it. Children render only while open, so a form starts fresh every time.
 */
/**
 * A bare modal for content that brings its own header: a native dialog, so focus stays inside, Escape closes it and
 * the page behind can't be clicked. Mount it only while it should show; it opens itself.
 */
export function DialogShell({ onClose, label, width = "max-w-lg", className, children }: { onClose: () => void; label: string; width?: string; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={label}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className={cn(
        "m-auto max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-line bg-surface p-0 text-ink shadow-2xl backdrop:bg-[rgb(10_14_25/0.42)] backdrop:backdrop-blur-[2px] open:animate-[fade-up_0.25s_ease_both]",
        width,
      )}
    >
      <div className={cn("max-h-[calc(100dvh-2rem)] overflow-y-auto p-6", className)}>{children}</div>
    </dialog>
  );
}

/**
 * Modal layer for screens that draw their own panel: focus stays inside and Escape closes it.
 * A click outside does not, so a half-filled form isn't lost. Mount it only while open.
 */
export function DialogLayer({ onClose, label, children }: { onClose: () => void; label: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={label}
      onClose={onClose}
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-y-auto border-0 bg-transparent p-0 text-ink backdrop:bg-[rgb(10_14_25/0.42)] backdrop:backdrop-blur-[2px] open:animate-[fade-up_0.25s_ease_both]"
    >
      <div className="flex min-h-full items-center justify-center p-4">{children}</div>
    </dialog>
  );
}

export function FormDialog({
  open,
  onClose,
  title,
  description,
  icon,
  tone = "brand",
  size = "md",
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  icon: string;
  tone?: Tone;
  size?: "sm" | "md" | "lg";
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className={cn(
        "m-auto max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-line bg-surface p-0 text-ink shadow-2xl backdrop:bg-[rgb(10_14_25/0.42)] backdrop:backdrop-blur-[2px] open:animate-[fade-up_0.25s_ease_both]",
        size === "sm" ? "max-w-md" : size === "lg" ? "max-w-2xl" : "max-w-lg",
      )}
    >
      {open ? (
        <div className="flex max-h-[calc(100dvh-2rem)] flex-col">
          <div className="flex items-start gap-3 border-b border-line px-5 py-4">
            <IconChip tone={tone} className="size-10! shrink-0 rounded-xl! text-base!">
              <Fi name={icon} />
            </IconChip>
            <div className="min-w-0 flex-1">
              <h2 id={titleId} className="text-base font-semibold leading-snug text-ink">
                {title}
              </h2>
              {description ? <p className="mt-0.5 text-xs leading-5 text-ink-3">{description}</p> : null}
            </div>
            <button type="button" onClick={onClose} className="p-icon-action -mr-1 shrink-0" aria-label="Close">
              <Fi name="cross-small" className="text-base" />
            </button>
          </div>
          {children}
        </div>
      ) : null}
    </dialog>
  );
}

/** Scrolling body and sticky footer for a FormDialog form. */
export const dialogBodyClass = "min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-5";
export const dialogFooterClass = "flex flex-wrap items-center justify-end gap-2 border-t border-line bg-surface-2/40 px-5 py-3.5";

/** Labelled group of fields inside a long dialog form ("Founder", "Traction", "Links"). */
export function FormSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="space-y-3.5 border-t border-line pt-4 first:border-t-0 first:pt-0">
      <legend className="eyebrow float-left mb-3 w-full">{title}</legend>
      <div className="clear-both space-y-3.5">{children}</div>
    </fieldset>
  );
}

/** A mutation's error inside a dialog body. */
export function FormError({ error, fallback }: { error: unknown; fallback: string }) {
  if (!error) return null;
  return (
    <p role="alert" className="flex items-start gap-2 rounded-xl border border-rose/25 bg-rose-soft/70 px-3.5 py-2.5 text-sm text-ink">
      <Fi name="exclamation" className="mt-0.5 shrink-0 text-rose" /> {errorText(error, fallback)}
    </p>
  );
}

export function errorText(err: unknown, fallback: string): string {
  return err instanceof ApiError || err instanceof Error ? err.message || fallback : fallback;
}

/** Confirmation for a destructive action, replacing the browser's confirm() box. */
export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  body,
  confirmLabel,
  cancelLabel = "Keep it",
  busy,
  icon = "trash",
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  body: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  busy?: boolean;
  icon?: string;
}) {
  return (
    <FormDialog open={open} onClose={onClose} title={title} icon={icon} tone="rose" size="sm">
      <div className="px-5 py-4 text-sm leading-6 text-ink-2">{body}</div>
      <div className={dialogFooterClass}>
        <Button variant="secondary" onClick={onClose} disabled={busy}>
          {cancelLabel}
        </Button>
        <Button variant="danger" onClick={onConfirm} disabled={busy}>
          <Fi name={busy ? "spinner" : icon} className={busy ? "animate-spin" : undefined} /> {confirmLabel}
        </Button>
      </div>
    </FormDialog>
  );
}

type ToastState = { id: number; tone: "ok" | "error"; text: string };

/** Short-lived confirmation in the corner. `show(text)` for success, `show(text, "error")` for a failure. */
export function useToast() {
  const [toast, setToast] = useState<ToastState | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const show = (text: string, tone: ToastState["tone"] = "ok") => {
    if (timer.current) clearTimeout(timer.current);
    setToast({ id: Date.now(), tone, text });
    timer.current = setTimeout(() => setToast(null), tone === "error" ? 6000 : 4000);
  };
  const dismiss = () => setToast(null);
  return { toast, show, dismiss };
}

export function Toast({ toast, onDismiss }: { toast: ToastState | null; onDismiss: () => void }) {
  return toast ? <ToastCard key={toast.id} toast={toast} onDismiss={onDismiss} /> : null;
}

/** Shown as a popover so the message sits above an open preview or dialog instead of behind it. */
function ToastCard({ toast, onDismiss }: { toast: ToastState; onDismiss: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el && "showPopover" in el && !el.matches(":popover-open")) el.showPopover();
  }, []);
  const ok = toast.tone === "ok";
  return (
    <div
      ref={ref}
      popover="manual"
      role={ok ? "status" : "alert"}
      className={cn(
        "animate-fade-up fixed bottom-5 left-auto right-5 top-auto z-[60] m-0 flex max-w-[min(26rem,calc(100vw-2.5rem))] items-start gap-3 rounded-xl border bg-surface px-4 py-3 text-sm text-ink shadow-xl",
        ok ? "border-teal/30" : "border-rose/30",
      )}
    >
      <Fi name={ok ? "check-circle" : "exclamation"} className={cn("mt-0.5 shrink-0 text-base", ok ? "text-teal" : "text-rose")} />
      <span className="min-w-0 flex-1 leading-5">{toast.text}</span>
      <button type="button" onClick={onDismiss} className="p-icon-action -my-1 -mr-1 shrink-0" aria-label="Dismiss">
        <Fi name="cross-small" />
      </button>
    </div>
  );
}

/** Removable chip showing one applied filter. */
export function FilterChip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-brand/20 bg-brand-soft py-0.5 pl-2.5 pr-1 text-xs font-medium text-brand">
      {label}
      <button type="button" onClick={onRemove} className="grid size-5 place-items-center rounded-full hover:bg-brand/15" aria-label={`Remove filter ${label}`}>
        <Fi name="cross-small" className="text-[10px]" />
      </button>
    </span>
  );
}

/** Compact select for a list toolbar; tinted while a value other than "all" is applied. */
export function FilterSelect({
  id,
  label,
  value,
  onChange,
  options,
  allLabel,
  allValue = "All",
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: ReadonlyArray<string | { value: string; label: string }>;
  allLabel: string;
  allValue?: string;
}) {
  return (
    <>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn(inputClass, "h-9 w-auto! max-w-56 py-0 text-xs", value !== allValue && "border-brand/40! bg-brand-soft/40!")}
      >
        <option value={allValue}>{allLabel}</option>
        {options.map((o) => {
          const opt = typeof o === "string" ? { value: o, label: o } : o;
          return (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          );
        })}
      </select>
    </>
  );
}

/** Search box with a leading icon and a clear button. */
export function SearchField({ id, label, value, onChange, placeholder, className }: { id: string; label: string; value: string; onChange: (v: string) => void; placeholder: string; className?: string }) {
  return (
    <div className={cn("relative min-w-0", className)}>
      <Fi name="search" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-ink-3" />
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <input id={id} type="search" value={value} maxLength={80} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className={cn(inputClass, "h-10 py-0 pl-9! pr-9!")} />
      {value ? (
        <button type="button" onClick={() => onChange("")} className="absolute right-1.5 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-lg text-ink-3 hover:bg-surface-2 hover:text-ink" aria-label="Clear search">
          <Fi name="cross-small" />
        </button>
      ) : null}
    </div>
  );
}

/** Icon-only segmented switch between layouts (table, board, cards). */
export function ViewToggle<V extends string>({ value, onChange, options, label = "Layout" }: { value: V; onChange: (v: V) => void; options: ReadonlyArray<{ id: V; label: string; icon: string }>; label?: string }) {
  return (
    <div className="p-segment shrink-0" role="tablist" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" role="tab" aria-selected={value === o.id} onClick={() => onChange(o.id)} aria-label={o.label} title={o.label}>
          <Fi name={o.icon} />
        </button>
      ))}
    </div>
  );
}

/** "Showing 1–6 of 20" with previous/next and page numbers. */
export function Pager({
  page,
  pageSize,
  total,
  noun,
  onPage,
}: {
  page: number;
  pageSize: number;
  total: number;
  noun: string;
  onPage: (p: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total === 0) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 text-xs text-ink-3">
      <p>
        Showing <span className="font-semibold text-ink">{(page - 1) * pageSize + 1}</span>–
        <span className="font-semibold text-ink">{Math.min(page * pageSize, total)}</span> of <span className="font-semibold text-ink">{total}</span> {noun}
      </p>
      {pages > 1 ? (
        <nav aria-label="Pagination" className="flex items-center gap-1">
          <button type="button" className="p-icon-action" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page">
            <Fi name="angle-left" />
          </button>
          {Array.from({ length: pages }, (_, i) => i + 1).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => onPage(p)}
              aria-current={p === page ? "page" : undefined}
              className={cn(
                "grid h-8 min-w-8 place-items-center rounded-lg px-2 text-xs font-semibold tabular-nums transition-colors",
                p === page ? "bg-brand text-white" : "text-ink-2 hover:bg-surface-2",
              )}
            >
              {p}
            </button>
          ))}
          <button type="button" className="p-icon-action" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page">
            <Fi name="angle-right" />
          </button>
        </nav>
      ) : null}
    </div>
  );
}

/** Scrolling body and sticky footer for a SideDrawer preview. */
export const drawerBodyClass = "min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5";
export const drawerFooterClass = "flex flex-wrap items-center gap-2 border-t border-line bg-surface-2/40 px-5 py-3.5";

/** Row of small label/value tiles at the top of a preview. */
export function Glance({ items }: { items: ReadonlyArray<[string, ReactNode]> }) {
  return (
    <div className={cn("grid gap-2.5", items.length >= 4 ? "grid-cols-2" : "grid-cols-3")}>
      {items.map(([label, value]) => (
        <div key={label} className="min-w-0 rounded-xl border border-line bg-surface-2/50 px-3 py-2.5">
          <p className="text-xs text-ink-3">{label}</p>
          <p className="mt-1 truncate text-base font-semibold tabular-nums text-ink">{value}</p>
        </div>
      ))}
    </div>
  );
}

/** Key/value list inside a preview ("Department", "Cohort"). Empty values are skipped. */
export function DetailList({ rows }: { rows: ReadonlyArray<[string, ReactNode]> }) {
  const shown = rows.filter(([, v]) => v !== "" && v !== null && v !== undefined);
  return (
    <dl className="divide-y divide-line overflow-hidden rounded-xl border border-line text-sm">
      {shown.map(([label, value]) => (
        <div key={label} className="grid grid-cols-[8.5rem_1fr] gap-3 px-3.5 py-2.5">
          <dt className="text-ink-3">{label}</dt>
          <dd className="min-w-0 text-ink [overflow-wrap:anywhere]">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Vertical stage tracker: completed steps ticked, the current one highlighted. */
export function StageStepper({ steps, current }: { steps: readonly string[]; current: number }) {
  return (
    <ol className="space-y-0">
      {steps.map((st, i) => {
        const done = i < current;
        const now = i === current;
        return (
          <li key={st} className="relative flex gap-3 pb-3 last:pb-0">
            {i < steps.length - 1 ? <span className={cn("absolute left-[11px] top-6 h-[calc(100%-1rem)] w-px", done ? "bg-teal" : "bg-line")} aria-hidden /> : null}
            <span
              className={cn(
                "relative z-[1] grid size-6 shrink-0 place-items-center rounded-full border text-[10px]",
                done ? "border-teal bg-teal text-white" : now ? "border-brand bg-brand text-white" : "border-line bg-surface text-ink-3",
              )}
              aria-hidden
            >
              {done ? <Fi name="check" /> : i + 1}
            </span>
            <span className={cn("pt-0.5 text-sm", now ? "font-semibold text-ink" : done ? "text-ink-2" : "text-ink-3")}>
              {st}
              {now ? <span className="sr-only"> (current stage)</span> : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** External link shown as a small secondary button (pitch deck, demo, website, profile). */
export function LinkChip({ href, icon, children }: { href: string; icon: string; children: ReactNode }) {
  const url = safeExternalUrl(href);
  if (!url) return null;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-2 transition-colors hover:border-brand/30 hover:text-brand">
      <Fi name={icon} /> {children}
      <Fi name="arrow-up-right-from-square" className="text-[10px] text-ink-3" />
    </a>
  );
}

/** An http(s) URL to open in a new tab, or null. Bare domains ("drive.google.com/…") get https://; other schemes are dropped. */
export function safeExternalUrl(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  if (/^https?:\/\//i.test(s)) return s;
  if (/[:\s]/.test(s)) return null;
  try {
    return new URL(`https://${s}`).hostname.includes(".") ? `https://${s}` : null;
  } catch {
    return null;
  }
}

export function shortDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}
