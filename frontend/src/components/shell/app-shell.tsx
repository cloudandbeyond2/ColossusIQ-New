"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Building2, Landmark, Layers, Star, UserRound } from "lucide-react";
import { Logo } from "@/components/ui/logo";
import { Fi, ModuleIcon } from "@/components/ui/icon";
import type { IconName } from "@/config/modules";
import type { Role } from "@/lib/auth/roles";
import { cn } from "@/lib/utils";
import { usePrefs } from "@/components/providers";
import { tGroup, tModule, tRole } from "@/lib/i18n/dict";
import { Topbar } from "./topbar";
import { IdleGuard } from "./idle-guard";
import { MentorDrawer } from "./mentor-drawer";
import { CollegeSwitcher } from "./college-switcher";
import { useModuleAccessSync } from "./module-access-sync";
import { usesProUi } from "@/lib/portal-theme";

type NavItem = { slug: string; title: string; icon: IconName; phase: string };
export interface NavGroup {
  group: string;
  items: NavItem[];
}

const PortalNavigation = createContext<NavGroup[]>([]);
export function usePortalNavigation() {
  return useContext(PortalNavigation);
}

const EMPTY_SHORTCUTS = '{"recent":[]}';
const SHORTCUTS_EVENT = "portal-shortcuts";
const STUDENT_FAVORITES = ["courses", "assignments", "academic-calendar"];
const MAX_RECENT = 8;

type Shortcuts = { favorites?: string[]; recent: string[] };

function readShortcutSnapshot(key: string) {
  try {
    return localStorage.getItem(key) ?? EMPTY_SHORTCUTS;
  } catch {
    return EMPTY_SHORTCUTS;
  }
}

function parseShortcuts(snapshot: string): Shortcuts {
  const slugs = (value: unknown): string[] | undefined =>
    Array.isArray(value) ? [...new Set(value.filter((item): item is string => typeof item === "string"))] : undefined;
  try {
    const value = JSON.parse(snapshot);
    return { favorites: slugs(value?.favorites), recent: slugs(value?.recent)?.slice(0, MAX_RECENT) ?? [] };
  } catch {
    return { recent: [] };
  }
}

function saveShortcuts(key: string, value: Shortcuts) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    window.dispatchEvent(new Event(SHORTCUTS_EVENT));
  } catch {
    // Navigation remains available when browser storage is unavailable.
  }
}

function subscribeToShortcuts(update: () => void) {
  window.addEventListener(SHORTCUTS_EVENT, update);
  window.addEventListener("storage", update);
  return () => {
    window.removeEventListener(SHORTCUTS_EVENT, update);
    window.removeEventListener("storage", update);
  };
}

export function AppShell({
  role,
  roleLabel,
  name,
  userId,
  departmentName = null,
  universityName,
  collegeName,
  collegeScope,
  logoUrl = "",
  isSuperAdmin,
  nav,
  canChat,
  accessSignature = "",
  children,
}: {
  role: Role;
  roleLabel: string;
  name: string;
  userId: string;
  departmentName?: string | null;
  universityName: string;
  collegeName: string;
  collegeScope: string;
  logoUrl?: string;
  isSuperAdmin: boolean;
  nav: NavGroup[];
  canChat: boolean;
  accessSignature?: string;
  children: ReactNode;
}) {
  useModuleAccessSync(accessSignature);
  const pathname = usePathname();
  const loginPath = isSuperAdmin || collegeScope === "all" ? "/login" : `/colleges/${collegeScope}/login`;
  const mobileDialog = useRef<HTMLDialogElement>(null);
  const [mentorOpen, setMentorOpen] = useState(false);
  const modules = new Map(nav.flatMap((group) => group.items.map((item) => [item.slug, item] as const)));
  const currentSlug = pathname.split("/")[2];
  const currentModule = currentSlug && modules.has(currentSlug) ? currentSlug : undefined;
  const storageKey = `colossusiq:shortcuts:${JSON.stringify([userId, role, collegeScope])}`;
  const snapshot = useSyncExternalStore(subscribeToShortcuts, () => readShortcutSnapshot(storageKey), () => EMPTY_SHORTCUTS);
  const shortcuts = parseShortcuts(snapshot);
  const defaultFavorites = role === "student" ? STUDENT_FAVORITES : [];
  const favorites = shortcuts.favorites ?? defaultFavorites;
  const recent = shortcuts.recent.filter((slug) => slug !== currentModule && !favorites.includes(slug));

  useEffect(() => {
    if (!currentModule) return;
    const stored = parseShortcuts(readShortcutSnapshot(storageKey));
    if (stored.recent[0] === currentModule) return;
    stored.recent = [currentModule, ...stored.recent.filter((slug) => slug !== currentModule)].slice(0, MAX_RECENT);
    saveShortcuts(storageKey, stored);
  }, [currentModule, storageKey]);

  useEffect(() => {
    mobileDialog.current?.close();
  }, [pathname]);

  // Mirror the theme on <html> so dialogs portalled to <body> pick it up too.
  const proUi = usesProUi(role);
  useEffect(() => {
    if (!proUi) return;
    const root = document.documentElement;
    root.dataset.ui = "pro";
    return () => {
      delete root.dataset.ui;
    };
  }, [proUi]);

  useEffect(() => {
    const dialog = mobileDialog.current;
    if (!dialog) return;
    const desktop = window.matchMedia("(min-width: 64rem)");
    const closeOnDesktop = () => { if (desktop.matches) dialog.close(); };
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, []);

  function toItems(slugs: string[]) {
    return slugs.flatMap((slug) => {
      const item = modules.get(slug);
      return item ? [item] : [];
    });
  }

  function toggleFavorite(slug: string) {
    const stored = parseShortcuts(readShortcutSnapshot(storageKey));
    const previous = stored.favorites ?? defaultFavorites;
    stored.favorites = previous.includes(slug) ? previous.filter((item) => item !== slug) : [...previous, slug];
    saveShortcuts(storageKey, stored);
  }

  const sidebarProps = {
    role, roleLabel, departmentName, universityName, collegeName, logoUrl, nav, pathname,
    favorites: toItems(favorites),
    recent: toItems(recent).slice(0, 3),
    onToggleFavorite: toggleFavorite,
  };

  return (
    <PortalNavigation.Provider value={nav}>
      <div className="app-shell flex min-h-dvh bg-bg print:block print:min-h-0" data-ui={proUi ? "pro" : undefined}>
        <aside className="app-sidebar sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-white/[0.08] bg-[#23234d] text-white lg:flex xl:w-64 print:hidden" aria-label="Primary">
          <SidebarContent {...sidebarProps} />
        </aside>

        <dialog
          ref={mobileDialog}
          className="app-sidebar app-sidebar-mobile fixed inset-y-0 left-0 m-0 h-dvh max-h-none w-[85%] max-w-xs overflow-hidden bg-[#23234d] text-white backdrop:bg-black/60 print:hidden"
          aria-label="Navigation"
          onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}
        >
          <div className="flex h-full flex-col">
            <button
              type="button"
              className="absolute right-3 top-4 flex size-11 items-center justify-center rounded-lg text-white/80 hover:bg-white/10 hover:text-white"
              onClick={() => mobileDialog.current?.close()}
              aria-label="Close navigation"
            >
              <Fi name="cross-small" className="text-lg" />
            </button>
            <SidebarContent {...sidebarProps} onNavigate={() => mobileDialog.current?.close()} />
          </div>
        </dialog>

        <div className="flex min-w-0 flex-1 flex-col print:block">
          <Topbar
            role={role}
            name={name}
            roleLabel={roleLabel}
            departmentName={departmentName}
            collegeName={collegeName}
            canChat={canChat}
            collegeSwitcher={isSuperAdmin ? <CollegeSwitcher scope={collegeScope} collegeName={collegeName} /> : null}
            loginPath={loginPath}
            onMentor={() => setMentorOpen(true)}
            menuButton={
              <button
                type="button"
                className="flex size-10 shrink-0 items-center justify-center rounded-lg text-ink-2 hover:bg-surface-2 lg:hidden"
                onClick={() => mobileDialog.current?.showModal()}
                aria-label="Open navigation"
                aria-haspopup="dialog"
              >
                <Fi name="menu-burger" className="text-lg" />
              </button>
            }
          />
          <main id="main" className="app-main mx-auto w-full min-w-0 max-w-[1400px] flex-1 px-4 py-6 sm:px-6 lg:px-8 print:max-w-none print:p-0">
            {children}
          </main>
          <footer className="app-footer border-t border-line px-4 py-4 text-center text-xs text-ink-3 sm:px-6 print:hidden">
            {universityName} · {collegeName} · Powered by ColossusIQ.ai · AI suggestions are reviewed by people for high-impact decisions
          </footer>
        </div>

        {canChat ? <MentorDrawer open={mentorOpen} onClose={() => setMentorOpen(false)} role={role} /> : null}
        <IdleGuard loginPath={loginPath} />
      </div>
    </PortalNavigation.Provider>
  );
}

function SidebarContent({
  role, roleLabel, departmentName, universityName, collegeName, logoUrl, nav, pathname,
  favorites, recent, onToggleFavorite, onNavigate,
}: {
  role: Role;
  roleLabel: string;
  departmentName?: string | null;
  universityName: string;
  collegeName: string;
  logoUrl: string;
  nav: NavGroup[];
  pathname: string;
  favorites: NavItem[];
  recent: NavItem[];
  onToggleFavorite: (slug: string) => void;
  onNavigate?: () => void;
}) {
  const { t, lang } = usePrefs();
  const home = `/${role}`;
  const idPrefix = useId();
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const favoriteSlugs = new Set(favorites.map((item) => item.slug));
  const shortcuts = [
    { id: "favorites" as const, label: t("nav.favorites"), items: favorites },
    { id: "recent" as const, label: t("nav.recent"), items: recent },
  ];
  const matches = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const activeInFavorites = favorites.some((item) => matches(`${home}/${item.slug}`));

  return (
    <>
      <div className="app-sidebar-head sidebar-scroll max-h-[55dvh] shrink-0 overflow-y-auto px-5 pb-4 pt-5">
        <Link href={home} onNavigate={onNavigate} aria-label="ColossusIQ home">
          <Logo light />
        </Link>
        <div className="app-college-card mt-4 rounded-xl border border-white/15 bg-linear-to-br from-[#40417c] to-[#2d2e59] p-3.5 [overflow-wrap:anywhere]">
          <div className="flex items-center gap-2.5">
            {logoUrl ? (
              <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-lg bg-white p-1">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={logoUrl} alt="" className="size-full object-contain" referrerPolicy="no-referrer" />
              </span>
            ) : (
              <span className="app-college-mark grid size-9 shrink-0 place-items-center rounded-lg bg-amber-400/15 text-amber-300 ring-1 ring-amber-400/25">
                {collegeName === "All colleges" ? <Building2 aria-hidden className="size-4.5" /> : <Landmark aria-hidden className="size-4.5" />}
              </span>
            )}
            <p className="min-w-0 text-balance text-[13px] font-semibold leading-snug text-white">{collegeName}</p>
          </div>
          {universityName && universityName !== collegeName && (
            <p className="mt-2 text-[11.5px] leading-relaxed text-slate-300">{universityName}</p>
          )}
          <div className="mt-2.5 space-y-1 border-t border-white/10 pt-2.5 text-[11.5px] leading-4">
            <p className="flex items-start gap-2 font-medium text-amber-300">
              <UserRound aria-hidden className="mt-px size-3.5 shrink-0" />
              {tRole(role, lang, roleLabel)}
            </p>
            {departmentName && (
              <p className="flex items-start gap-2 text-slate-300">
                <Layers aria-hidden className="mt-px size-3.5 shrink-0" />
                {departmentName}
              </p>
            )}
          </div>
        </div>
      </div>
      <nav className="app-nav sidebar-scroll min-h-0 flex-1 overflow-y-auto px-3 pb-6" aria-label="Modules">
        <NavLink href={home} active={pathname === home} icon="home" label={t("nav.home")} onNavigate={onNavigate} />
        {shortcuts.map(({ id, label, items }) => {
          if (items.length === 0) return null;
          if (favoritesOnly && id !== "favorites") return null;
          return (
            <div className="mt-4" key={id}>
              {id === "favorites" ? (
                <button
                  type="button"
                  onClick={() => setFavoritesOnly((prev) => !prev)}
                  aria-pressed={favoritesOnly}
                  className={cn(
                    "mb-1 flex min-h-9 w-full items-center justify-between rounded-lg px-3 text-left text-xs font-semibold transition-colors",
                    favoritesOnly
                      ? "bg-white/10 text-amber-300"
                      : "text-white/75 hover:bg-white/[0.06] hover:text-white",
                  )}
                >
                  <span className="flex items-center gap-1.5">
                    <Star className={cn("size-3.5", favoritesOnly && "fill-current text-amber-300")} aria-hidden />
                    {label}
                  </span>
                  <span className="text-[10px] font-medium text-white/60">
                    {favoritesOnly ? "Show all" : `${items.length}`}
                  </span>
                </button>
              ) : (
                <p className="app-nav-label px-3 pb-1 text-xs font-medium text-white/70">{label}</p>
              )}
              <ul className="space-y-0.5">
                {items.map((item) => {
                  const href = `${home}/${item.slug}`;
                  return (
                    <li key={item.slug}>
                      <NavLink href={href} active={matches(href)} icon={item.icon} label={tModule(item.slug, item.title, lang)} onNavigate={onNavigate} />
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
        {!favoritesOnly && nav.map((group, index) => {
          const containsActiveModule = group.items.some((item) => matches(`${home}/${item.slug}`));
          const isCollapsed = collapsed[group.group] ?? !((containsActiveModule && !activeInFavorites) || index === 0);
          const id = `${idPrefix}-${index}`;
          return (
            <div key={group.group} className="mt-4">
              <button
                type="button"
                className="app-nav-group flex min-h-10 w-full items-center justify-between rounded-lg px-3 text-left text-xs font-semibold text-white/75 hover:bg-white/[0.06] hover:text-white"
                onClick={() => setCollapsed((current) => ({ ...current, [group.group]: !isCollapsed }))}
                aria-expanded={!isCollapsed}
                aria-controls={id}
              >
                {tGroup(group.group, lang)}
                <Fi name="angle-small-down" className={cn("text-sm transition-transform", isCollapsed && "-rotate-90")} />
              </button>
              <ul id={id} hidden={isCollapsed} className="space-y-0.5">
                {group.items.map((item) => {
                  const href = `${home}/${item.slug}`;
                  const label = tModule(item.slug, item.title, lang);
                  const favorite = favoriteSlugs.has(item.slug);
                  const favoriteLabel = t("nav.favoriteModule", { module: label });
                  return (
                    <li key={item.slug} className="app-nav-row flex items-center">
                      <NavLink href={href} active={matches(href)} icon={item.icon} label={label} onNavigate={onNavigate} />
                      <button
                        type="button"
                        aria-label={favoriteLabel}
                        aria-pressed={favorite}
                        title={favoriteLabel}
                        className={cn("app-nav-fav grid size-10 shrink-0 place-items-center rounded-lg hover:bg-white/10", favorite ? "text-gold" : "text-white/65 hover:text-white")}
                        onClick={() => onToggleFavorite(item.slug)}
                      >
                        <Star className={cn("size-4", favorite && "fill-current")} aria-hidden />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>
    </>
  );
}

function NavLink({ href, active, icon, label, onNavigate }: { href: string; active?: boolean; icon: IconName; label: string; onNavigate?: () => void }) {
  return (
    <Link
      href={href}
      onNavigate={onNavigate}
      title={label}
      aria-current={active ? "page" : undefined}
      className={cn(
        "app-nav-link group relative flex min-h-10 min-w-0 flex-1 items-center gap-2.5 rounded-xl px-3 py-2 text-sm transition-all duration-150",
        active
          ? "bg-[#efb64d] font-semibold text-[#0f172a] shadow-xs"
          : "text-slate-300 hover:bg-white/[0.08] hover:text-white",
      )}
    >
      {active ? <span className="app-nav-indicator absolute" aria-hidden /> : null}
      <ModuleIcon name={icon} solid={active} className={cn("app-nav-icon shrink-0 text-[15px]", active ? "text-[#0f172a]" : "text-slate-400 group-hover:text-white")} />
      <span className="min-w-0 flex-1 truncate">{label}</span>
    </Link>
  );
}
