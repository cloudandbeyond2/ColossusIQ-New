"use client";

import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { apiFetch } from "@/lib/api/client";
import { ModuleAccessMine } from "@/lib/api/module-control-schemas";

export const MODULE_ACCESS_KEY = ["module-access"] as const;

/** Order-independent signature of a list of module slugs. */
export function accessSignature(slugs: readonly string[]): string {
  return [...slugs].sort().join(",");
}

/**
 * Keeps the portal menu in step with Module Control. The menu is built on the server when the layout renders and
 * client navigation reuses it, so a module switched on or off by the Super Admin would otherwise only show after a
 * full reload. This asks every 30 s (and when the tab regains focus) which modules are off for the role; if that
 * differs from what the menu was built with, the server layout is refreshed (client state is kept).
 */
export function useModuleAccessSync(renderedSignature: string) {
  const router = useRouter();
  // The server state we last refreshed for: refresh once per change, never in a loop.
  const requested = useRef<string | null>(null);
  const { data } = useQuery({
    queryKey: MODULE_ACCESS_KEY,
    queryFn: () => apiFetch("/api/v1/module-access", ModuleAccessMine),
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    staleTime: 10_000,
    retry: false,
  });
  const serverSignature = data ? accessSignature(data.blocked) : null;

  useEffect(() => {
    if (serverSignature === null || serverSignature === renderedSignature) {
      requested.current = null;
      return;
    }
    if (requested.current === serverSignature) return;
    requested.current = serverSignature;
    router.refresh();
  }, [serverSignature, renderedSignature, router]);
}
