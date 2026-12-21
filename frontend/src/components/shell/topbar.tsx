"use client";

import { useKeyedState, useStoredValue } from "@/components/ui/client-state";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { z } from "zod";
import { usePrefs } from "@/components/providers";
import { apiFetch } from "@/lib/api/client";
import { Notification } from "@/lib/api/schemas";
import { signOut } from "@/lib/auth/client";
import type { Role } from "@/lib/auth/roles";
import { LANG_LABEL, LANGS, isLang, tRole } from "@/lib/i18n/dict";
import { cn } from "@/lib/utils";
import { toneBar } from "@/components/ui/primitives";
import { CommandPalette } from "./command-palette";
import { Fi } from "@/components/ui/icon";

export function Topbar({
  role,
  name,
  roleLabel,
  collegeName,
  departmentName = null,
  canChat,
  onMentor,
  menuButton,
  collegeSwitcher,
  loginPath = "/login",
}: {
  role: Role;
  name: string;
  roleLabel: string;
  collegeName: string;
  departmentName?: string | null;
  canChat: boolean;
  onMenu?: () => void;
  onMentor: () => void;
  menuButton: ReactNode;
  collegeSwitcher?: ReactNode;
  loginPath?: string;
}) {
  const { t, theme, toggleTheme, lang, setLang } = usePrefs();
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const initials = name
    .replace(/^(Dr\.|Prof\.|Mr\.|Ms\.)\s*/, "")
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("");

  return (
    <header className="app-topbar sticky top-0 z-30 border-b border-line bg-surface/90 backdrop-blur-md supports-[backdrop-filter]:bg-surface/80 print:hidden">
      <div className="flex min-h-14 flex-wrap items-center gap-x-2 gap-y-0 px-3 py-1.5 sm:px-6 lg:px-8">
        {menuButton}
        <div className="mr-2 min-w-0 max-w-44 flex-1 lg:flex-none">
          {!collegeSwitcher ? <p className="truncate text-sm font-semibold text-ink" title={collegeName}>{collegeName}</p> : null}
          <p className="truncate text-[11px] font-medium text-ink-3">{tRole(role, lang, roleLabel)}</p>
        </div>
        {collegeSwitcher ? <div className="order-3 mt-1 w-full sm:order-none sm:mt-0 sm:w-auto">{collegeSwitcher}</div> : null}
        <button
          type="button"
          onClick={() => setPaletteOpen(true)}
          className="app-topbar-search flex size-9 shrink-0 items-center justify-center gap-2.5 rounded-lg border border-line bg-surface-2/50 text-left text-xs text-ink-3 transition-all hover:border-ink-3/40 hover:bg-surface xl:ml-3 xl:h-9 xl:w-auto xl:min-w-0 xl:max-w-md xl:flex-1 xl:justify-start xl:px-3"
          aria-label={t("nav.search")}
        >
          <Fi name="search" className="shrink-0 text-sm" />
          <span className="hidden truncate xl:inline">{t("nav.search")}</span>
          <kbd className="ml-auto hidden shrink-0 rounded border border-line bg-surface px-1.5 py-0.5 text-[10px] font-medium text-ink-3 xl:inline">Ctrl K</kbd>
        </button>

        <div className="ml-auto flex items-center gap-1">
          {canChat ? (
            <button onClick={onMentor} aria-label={t("nav.mentor")} className="app-icon-btn hidden h-10 items-center gap-2 rounded-lg border border-line px-3 text-sm font-medium text-brand hover:bg-brand-soft md:inline-flex">
              <Fi name="sparkles" />
              <span className="hidden 2xl:inline">{t("nav.mentor")}</span>
            </button>
          ) : null}

          <label className="sr-only" htmlFor="lang-select">
            {t("nav.language")}
          </label>
          <select
            id="lang-select"
            value={lang}
            onChange={(e) => isLang(e.target.value) && setLang(e.target.value)}
            className="hidden h-10 rounded-lg border-0 bg-transparent px-2 text-sm text-ink-2 hover:bg-surface-2 sm:block"
          >
            {LANGS.map((l) => (
              <option key={l} value={l} className="bg-surface text-ink">
                {LANG_LABEL[l]}
              </option>
            ))}
          </select>

          <button onClick={toggleTheme} className="app-icon-btn flex size-10 items-center justify-center rounded-xl text-ink-2 hover:bg-surface-2" aria-label={t("nav.theme")}>
            <Fi name={theme === "dark" ? "sun" : "moon"} className="text-lg" />
          </button>

          <NotificationsMenu label={t("nav.notifications")} role={role} />

          <UserMenu name={name} roleLabel={roleLabel} departmentName={departmentName} initials={initials} signOutLabel={t("nav.signout")} role={role} loginPath={loginPath} />
        </div>
      </div>
      {paletteOpen ? <CommandPalette role={role} onClose={() => setPaletteOpen(false)} /> : null}
    </header>
  );
}

function useClickOutside(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close]);
  return ref;
}

function resolveNotificationTarget(n: Notification, role: Role): string {
  if (n.href) return n.href;
  const id = n.id.toLowerCase();
  const title = n.title.toLowerCase();

  if (id.startsWith("notice-") || title.includes("notice") || title.includes("announcement")) {
    const noticeId = id.startsWith("notice-") ? n.id.replace(/^notice-/, "") : "";
    return noticeId ? `/${role}/notice-board?id=${encodeURIComponent(noticeId)}` : `/${role}/notice-board`;
  }
  if (id.startsWith("asn-graded-")) {
    const asnId = n.id.replace(/^asn-graded-/, "");
    return `/${role}/assignments?tab=done&id=${encodeURIComponent(asnId)}`;
  }
  if (id.startsWith("asn-") || title.includes("assignment") || title.includes("marked:")) {
    const asnId = id.startsWith("asn-") ? n.id.replace(/^asn-/, "") : "";
    return asnId ? `/${role}/assignments?tab=todo&id=${encodeURIComponent(asnId)}` : `/${role}/assignments`;
  }
  if (id.startsWith("cal-") || title.includes("calendar") || title.includes("today:") || title.includes("tomorrow:") || title.includes("event")) {
    return `/${role}/academic-calendar`;
  }
  if (id.startsWith("fee-") || title.includes("fee") || title.includes("dues")) {
    return role === "student" ? "/student/fee-payment" : `/${role}/student-fees`;
  }
  if (id.startsWith("exp-") || title.includes("experience") || title.includes("passport")) {
    return `/${role}/experience`;
  }
  if (title.includes("exam")) {
    return `/${role}/academic-calendar`;
  }
  if (title.includes("evaluation") || title.includes("evaluated")) {
    return role === "faculty" || role === "hod" ? `/${role}/assignments` : `/${role}`;
  }
  if (title.includes("mentor") || title.includes("study plan")) {
    return role === "student" ? "/student/mentor" : `/${role}`;
  }
  if (title.includes("skill booster")) {
    return `/${role}/skill-booster`;
  }
  if (title.includes("security") || title.includes("sign-in") || title.includes("password")) {
    return `/${role}/profile`;
  }
  return `/${role}`;
}

function NotificationsMenu({ label, role }: { label: string; role: Role }) {
  const [open, setOpen] = useState(false);
  const ref = useClickOutside(open, () => setOpen(false));
  const router = useRouter();
  const qc = useQueryClient();

  const { data } = useQuery({
    queryKey: ["notifications"],
    queryFn: () => apiFetch("/api/v1/notifications", z.array(Notification)),
  });

  const unread = data?.filter((n) => n.unread).length ?? 0;

  const handleNotificationClick = async (n: Notification) => {
    setOpen(false);

    // Optimistically mark as read so notification badge decreases immediately
    if (n.unread) {
      qc.setQueryData<Notification[]>(["notifications"], (prev) => {
        if (!prev) return [];
        return prev.map((item) => (item.id === n.id ? { ...item, unread: false } : item));
      });

      try {
        await apiFetch(`/api/v1/notifications/${encodeURIComponent(n.id)}/read`, z.object({ ok: z.boolean() }), { method: "POST" });
      } catch {
        // Non-blocking
      }

      void qc.invalidateQueries({ queryKey: ["notifications"] });
      void qc.invalidateQueries({ queryKey: ["notice-board"] });
    }

    const targetHref = resolveNotificationTarget(n, role);
    if (targetHref) {
      router.push(targetHref);
    }
  };

  const handleMarkAllRead = async () => {
    qc.setQueryData<Notification[]>(["notifications"], (prev) => {
      if (!prev) return [];
      return prev.map((item) => ({ ...item, unread: false }));
    });

    try {
      await apiFetch("/api/v1/notifications/read-all", z.object({ ok: z.boolean() }), { method: "POST" });
    } catch {
      // Non-blocking
    }

    void qc.invalidateQueries({ queryKey: ["notifications"] });
    void qc.invalidateQueries({ queryKey: ["notice-board"] });
  };

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        className="app-icon-btn relative flex size-10 items-center justify-center rounded-xl text-ink-2 hover:bg-surface-2 transition-colors"
        aria-label={`${label} (${unread} unread)`}
        aria-expanded={open}
      >
        <Fi name="bell" className="text-lg" />
        {unread > 0 ? (
          <span className="absolute right-1.5 top-1.5 flex size-4 items-center justify-center rounded-full bg-rose text-[10px] font-bold text-white shadow-sm ring-2 ring-surface">
            {unread}
          </span>
        ) : null}
      </button>
      {open ? (
        <div className="app-popover absolute right-0 mt-2 w-84 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl z-50">
          <div className="flex items-center justify-between border-b border-line px-4 py-3 bg-surface/90 backdrop-blur">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-ink">{label}</span>
              {unread > 0 ? (
                <span className="rounded-full bg-rose-soft px-2 py-0.5 text-[11px] font-semibold text-rose">
                  {unread} new
                </span>
              ) : null}
            </div>
            {unread > 0 ? (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="text-xs font-medium text-brand hover:underline"
              >
                Mark all read
              </button>
            ) : null}
          </div>

          <ul className="max-h-96 overflow-y-auto divide-y divide-line/60">
            {(data ?? []).length === 0 ? (
              <li className="px-4 py-8 text-center text-sm text-ink-3">
                <Fi name="bell" className="mx-auto mb-2 text-2xl text-ink-3/40" />
                <p>No notifications</p>
              </li>
            ) : (
              (data ?? []).map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => handleNotificationClick(n)}
                    className={cn(
                      "group flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-2 focus:bg-surface-2 focus:outline-none cursor-pointer",
                      n.unread ? "bg-brand-soft/10" : "opacity-85",
                    )}
                  >
                    <span
                      className={cn(
                        "mt-1.5 size-2 shrink-0 rounded-full transition-all",
                        n.unread ? cn(toneBar[n.tone], "ring-2 ring-current/20 scale-110") : "bg-line",
                      )}
                      aria-hidden
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <p className={cn("text-sm transition-colors", n.unread ? "font-semibold text-ink" : "font-medium text-ink-2")}>
                          {n.title}
                        </p>
                        <Fi name="chevron-right" className="shrink-0 text-xs text-ink-3 opacity-0 transition-opacity group-hover:opacity-100" />
                      </div>
                      <p className="mt-0.5 text-xs text-ink-2 line-clamp-2 leading-relaxed">{n.body}</p>
                      <div className="mt-1 flex items-center justify-between text-[11px] text-ink-3">
                        <span>{n.when}</span>
                        {n.unread ? <span className="font-semibold text-brand text-[10px] uppercase tracking-wider">Unread</span> : null}
                      </div>
                    </div>
                  </button>
                </li>
              ))
            )}
          </ul>

          <div className="border-t border-line bg-surface-2/40 px-3 py-2 text-center">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                router.push(`/${role}/notice-board`);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-brand hover:underline"
            >
              <Fi name="megaphone" className="text-xs" />
              Open notice board
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

const AVATAR_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
const MAX_AVATAR_BYTES = 2 * 1024 * 1024;

function UserMenu({ name, roleLabel, departmentName, initials, signOutLabel, role, loginPath }: { name: string; roleLabel: string; departmentName?: string | null; initials: string; signOutLabel: string; role: Role; loginPath: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const ref = useClickOutside(open, () => setOpen(false));
  const storageKey = `ciq_avatar:${role}:${name.trim().toLowerCase()}`;
  const dept = departmentName ? (departmentName.startsWith("Department of") ? departmentName : `Dept of ${departmentName}`) : null;

  const storedAvatar = useStoredValue("localStorage", storageKey);
  const [avatar, setAvatarUrl] = useKeyedState<string | null | undefined>(storageKey, undefined);
  const avatarUrl = avatar === undefined ? storedAvatar : avatar;

  function onFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    setPhotoError(null);
    if (!file) return;
    if (!AVATAR_TYPES.has(file.type)) {
      setPhotoError("Please choose a PNG, JPEG, or WebP image.");
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      setPhotoError("Image must be 2 MB or smaller.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : null;
      if (!result) return;
      try {
        localStorage.setItem(storageKey, result);
        setAvatarUrl(result);
      } catch {
        setPhotoError("Could not save photo in browser storage.");
      }
    };
    reader.readAsDataURL(file);
  }

  function removePhoto() {
    setPhotoError(null);
    try {
      localStorage.removeItem(storageKey);
    } catch {
      // ignore storage errors
    }
    setAvatarUrl(null);
  }

  return (
    <div className="relative" ref={ref}>
      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="sr-only"
        onChange={onFileChange}
        aria-label="Upload profile photo"
      />

      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={cn(
          "app-user-btn flex items-center gap-2 rounded-full border p-1 pr-2 transition-all duration-150",
          open ? "border-brand/40 bg-surface-2" : "border-transparent hover:border-line hover:bg-surface-2",
        )}
        aria-expanded={open}
        aria-label="Account menu"
      >
        <span className="app-avatar relative flex size-8 items-center justify-center overflow-hidden rounded-full bg-brand-gradient text-xs font-semibold text-white shadow-xs ring-2 ring-surface">
          {avatarUrl ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img src={avatarUrl} alt={name} className="size-full object-cover" />
          ) : (
            initials
          )}
          <span className="absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full bg-teal ring-2 ring-surface" aria-hidden />
        </span>
        <Fi name="angle-small-down" className={cn("text-xs text-ink-3 transition-transform duration-150", open && "rotate-180 text-ink")} />
      </button>

      {open ? (
        <div className="app-popover animate-fade-up absolute right-0 z-50 mt-2 w-80 overflow-hidden rounded-2xl border border-line bg-surface shadow-xl">
          {/* Identity Header */}
          <div className="border-b border-line bg-surface-2/45 p-4">
            <div className="flex items-start gap-3">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                title="Change profile photo"
                className="group relative flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-brand-gradient text-sm font-bold text-white shadow-xs ring-1 ring-line"
              >
                {avatarUrl ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img src={avatarUrl} alt={name} className="size-full object-cover" />
                ) : (
                  initials
                )}
                <span className="absolute inset-0 flex items-center justify-center bg-black/45 text-white opacity-0 transition-opacity group-hover:opacity-100">
                  <Fi name="camera" className="text-sm" />
                </span>
              </button>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-ink">{name}</p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center rounded-md bg-brand-soft px-1.5 py-0.5 text-[10.5px] font-semibold text-brand">
                    {roleLabel}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-md bg-teal-soft px-1.5 py-0.5 text-[10.5px] font-semibold text-teal">
                    <Fi name="shield-check" className="text-[10px]" /> MFA verified
                  </span>
                </div>
                {dept ? <p className="mt-1.5 text-[11.5px] leading-snug text-ink-3">{dept}</p> : null}
              </div>
            </div>
            {photoError ? (
              <p className="mt-2.5 rounded-lg bg-rose-soft/80 px-2.5 py-1.5 text-[11px] font-medium text-rose" role="alert">
                {photoError}
              </p>
            ) : null}
          </div>

          {/* Quick Actions */}
          <div className="space-y-0.5 p-1.5">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink"
            >
              <Fi name="camera" className="text-sm text-ink-3" />
              <span>{avatarUrl ? "Change profile photo" : "Update profile photo"}</span>
            </button>
            {avatarUrl ? (
              <button
                type="button"
                onClick={removePhoto}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-ink-3 transition-colors hover:bg-surface-2 hover:text-rose"
              >
                <Fi name="trash" className="text-sm" />
                <span>Remove photo</span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                router.push(`/${role}`);
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink"
            >
              <Fi name="house-chimney" className="text-sm text-ink-3" />
              <span>Dashboard</span>
            </button>
          </div>

          {/* Sign Out */}
          <div className="border-t border-line p-1.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                void signOut("user", loginPath);
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-rose transition-colors hover:bg-rose-soft/70 disabled:opacity-60"
              data-role={role}
            >
              <Fi name="sign-out-alt" className="text-sm" />
              <span>{signOutLabel}</span>
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
