import { expect, it, vi } from "vitest";
import { createElement as h, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/v1/[...path]/route";
import { modulesForRole } from "@/config/modules";
import { findResource } from "@/config/resources";
import { SESSION_COOKIE, signSession } from "@/lib/auth/session";
import { BespokeSwitch } from "@/components/portal/bespoke-switch";
import { CrudList } from "@/components/crud/crud-list";
import { hasBespoke } from "@/components/portal/bespoke";
import { InstitutionHome } from "@/components/portal/institution-home";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({}),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/institution",
  useParams: () => ({ role: "institution" }),
}));

// Resolve the real lazy components between renders, without running a browser.
const imports = vi.hoisted(() => [] as Promise<void>[]);
vi.mock("next/dynamic", () => ({
  default: (load: () => Promise<ComponentType<object>>) => {
    let Component: ComponentType<object> | undefined;
    return (props: object) => {
      if (Component) return h(Component, props);
      imports.push(load().then((loaded) => { Component = loaded; }));
      return null;
    };
  },
}));

for (const mod of [null, ...modulesForRole("institution")]) {
  it(`renders principal ${mod?.slug ?? "home"} with its initial GET responses`, async () => {
    expect(process.env.DATA_BACKEND).toBe("memory");
    const college = mod?.streams?.includes("medical") ? "COL-1006"
      : mod?.streams?.includes("artsScience") ? "COL-1002" : "COL-1001";
    const token = await signSession({
      sub: `demo-institution-${college}`, role: "institution", name: "Test Principal",
      tenant: "uni-tntu", college, mfa: true, exp: 9e9,
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const requests: string[] = [];
    vi.stubGlobal("fetch", async (url: string, options: RequestInit = {}) => {
      if (!url.startsWith("/api/v1/") || (options.method ?? "GET") !== "GET") throw Error("Unexpected request");
      const req = new NextRequest("http://localhost" + url);
      req.cookies.set(SESSION_COOKIE, token);
      const path = req.nextUrl.pathname.slice("/api/v1/".length).split("/");
      requests.push(url);
      return GET(req, { params: Promise.resolve({ path }) });
    });
    try {
      const page = !mod ? h(InstitutionHome)
        : hasBespoke(mod.slug) || mod.template === "bespoke" ? h(BespokeSwitch, { slug: mod.slug, role: "institution" })
        : h(CrudList, { mod, role: "institution", canManage: true, resource: findResource(mod.resource)! });
      for (let pass = 0; pass < 10; pass++) {
        const html = renderToStaticMarkup(h(QueryClientProvider, { client }, page));
        if (imports.length) {
          await Promise.all(imports.splice(0));
          continue;
        }
        const pending = client.getQueryCache().getAll().filter((q) =>
          q.state.status === "pending" && (q.options as { enabled?: boolean }).enabled !== false && q.options.queryFn);
        if (!pending.length) {
          expect(requests.length).toBeGreaterThan(0);
          expect(html).not.toBe("");
          expect(html).not.toMatch(/Failed to load|Something went wrong/i);
          if (!mod) {
            const cards = html.split('aria-label="College overview"')[1]?.split("</section>")[0] ?? "";
            expect(cards.match(/href="\/institution\//g)).toHaveLength(8);
          }
          return;
        }
        for (const query of pending) await query.fetch();
      }
      throw Error("The module did not finish loading");
    } finally {
      client.clear();
      vi.unstubAllGlobals();
    }
  }, 30_000);
}
