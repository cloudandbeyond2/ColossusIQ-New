"use client";

import { useState } from "react";
import type { GalleryData } from "@/lib/api/schemas";
import type { Role } from "@/lib/auth/roles";
import { Fi } from "@/components/ui/icon";
import { Badge, Button, Card, EmptyState, IconChip, LinkButton, Progress } from "@/components/ui/primitives";
import { SideDrawer } from "@/components/ui/side-drawer";
import { DetailList, FilterSelect, Pager, SearchField, ViewToggle, drawerBodyClass, drawerFooterClass } from "@/components/portal/bespoke/portal-kit";

type Item = GalleryData["items"][number];

const PAGE_SIZE = 12;
const VIEWS = [
  { id: "cards", label: "Card view", icon: "apps" },
  { id: "table", label: "Table view", icon: "list" },
] as const;

/** Department labs on the refreshed portals: search, department filter, cards or table, and a quick preview. */
export function GalleryPro({ data, role }: { data: GalleryData; role: Role }) {
  const [search, setSearch] = useState("");
  const [tag, setTag] = useState("All");
  const [view, setView] = useState<(typeof VIEWS)[number]["id"]>("cards");
  const [page, setPage] = useState(1);
  const [preview, setPreview] = useState<Item | null>(null);

  const tags = [...new Set(data.items.map((i) => i.tag))].filter(Boolean).sort((a, b) => a.localeCompare(b));
  const needle = search.trim().toLowerCase();
  const items = data.items.filter((i) => (tag === "All" || i.tag === tag) && (!needle || `${i.title} ${i.description} ${i.tag}`.toLowerCase().includes(needle)));
  const current = Math.min(page, Math.max(1, Math.ceil(items.length / PAGE_SIZE)));
  const paged = items.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);

  const go = (fn: () => void) => {
    fn();
    setPage(1);
  };
  const statusText = (i: Item) => i.meta.replace(/\s*\(PostgreSQL\)/i, "");

  if (!data.items.length) return <EmptyState title="No labs yet" body="Labs appear here once your college has active departments and courses." />;

  return (
    <div className="@container">
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3 sm:p-4">
          <SearchField id="lab-search" label="Search labs" value={search} onChange={(v) => go(() => setSearch(v))} placeholder="Search lab, course or topic…" className="flex-[1_1_16rem] @4xl:max-w-80" />
          {tags.length > 1 ? <FilterSelect id="lab-department" label="Department" value={tag} onChange={(v) => go(() => setTag(v))} allLabel={`All departments (${data.items.length})`} options={tags.map((t) => ({ value: t, label: `${t} (${data.items.filter((i) => i.tag === t).length})` }))} /> : null}
          <span className="ml-auto">
            <ViewToggle value={view} onChange={setView} options={VIEWS} />
          </span>
        </div>

        {items.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No matching labs"
              body="Try another department or search term."
              action={
                <Button
                  variant="secondary"
                  onClick={() =>
                    go(() => {
                      setSearch("");
                      setTag("All");
                    })
                  }
                >
                  <Fi name="rotate-left" /> Reset filters
                </Button>
              }
            />
          </div>
        ) : view === "cards" ? (
          <ul className="grid gap-3 p-3 sm:p-4 @2xl:grid-cols-2 @6xl:grid-cols-3">
            {paged.map((i, n) => (
              <li key={`${i.title}-${i.tag}-${n}`}>
                <button type="button" onClick={() => setPreview(i)} className="group flex h-full w-full flex-col rounded-xl border border-line bg-surface p-4 text-left shadow-xs transition-shadow hover:shadow-md">
                  <span className="flex w-full items-start justify-between gap-3">
                    <IconChip tone={i.tone} className="size-10! rounded-xl!">
                      <Fi name="laptop-code" />
                    </IconChip>
                    {i.meta ? <Badge tone="teal">{statusText(i)}</Badge> : null}
                  </span>
                  <span className="mt-3 block font-semibold leading-snug text-ink group-hover:text-brand">{i.title}</span>
                  <span className="mt-1 line-clamp-2 flex-1 text-sm leading-relaxed text-ink-2">{i.description}</span>
                  <span className="mt-3 block w-full border-t border-line pt-3 text-xs text-ink-3">{i.tag}</span>
                  {typeof i.progress === "number" ? <Progress value={i.progress} tone={i.tone} className="mt-3 w-full" label={`${i.title} progress`} /> : null}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[36rem] text-left text-sm">
              <thead>
                <tr>
                  <th scope="col" className="px-4 py-3">Lab</th>
                  <th scope="col" className="px-4 py-3">Department</th>
                  <th scope="col" className="px-4 py-3">Status</th>
                  <th scope="col" className="px-4 py-3 text-right">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {paged.map((i, n) => (
                  <tr key={`${i.title}-${i.tag}-${n}`}>
                    <td className="max-w-96 px-4 py-3">
                      <button type="button" onClick={() => setPreview(i)} className="block max-w-full truncate text-left font-medium text-ink hover:text-brand">
                        {i.title}
                      </button>
                      <p className="truncate text-xs text-ink-3">{i.description}</p>
                    </td>
                    <td className="px-4 py-3 text-ink-2">{i.tag}</td>
                    <td className="px-4 py-3">{i.meta ? <Badge tone="teal">{statusText(i)}</Badge> : "—"}</td>
                    <td className="px-4 py-3 text-right">
                      <button type="button" className="p-icon-action" onClick={() => setPreview(i)} aria-label={`Preview ${i.title}`} title="Preview">
                        <Fi name="eye" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pager page={current} pageSize={PAGE_SIZE} total={items.length} noun="labs" onPage={setPage} />
      </Card>

      <SideDrawer open={Boolean(preview)} onClose={() => setPreview(null)} label="Lab details" icon="laptop-code" labelledBy="lab-title">
        {preview ? (
          <>
            <div className={drawerBodyClass}>
              <div>
                {preview.meta ? <Badge tone="teal">{statusText(preview)}</Badge> : null}
                <h2 id="lab-title" className="mt-2 text-lg font-semibold leading-snug text-ink [overflow-wrap:anywhere]">
                  {preview.title}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-ink-2">{preview.description}</p>
              </div>
              <DetailList
                rows={[
                  ["Department", preview.tag],
                  ["Progress", typeof preview.progress === "number" ? `${preview.progress}%` : ""],
                ]}
              />
            </div>
            <div className={drawerFooterClass}>
              <LinkButton href={`/${role}/course-management`} variant="secondary">
                <Fi name="book-alt" /> Manage courses
              </LinkButton>
            </div>
          </>
        ) : null}
      </SideDrawer>
    </div>
  );
}
