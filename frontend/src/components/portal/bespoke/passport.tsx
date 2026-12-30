"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowRight, Filter, Search, X } from "@/components/ui/fi-icons";
import { LoadError } from "@/components/ui/load-error";
import { Badge, Button, Card, Progress, Skeleton, inputClass } from "@/components/ui/primitives";
import { apiFetch } from "@/lib/api/client";
import { PassportOverview } from "@/lib/api/passport-schemas";
import { cn } from "@/lib/utils";

export function PassportModule() {
  const q = useQuery({
    queryKey: ["student-passport"],
    queryFn: () => apiFetch("/api/v1/passport", PassportOverview),
    staleTime: 30_000,
  });

  const [selectedTag, setSelectedTag] = useState<string>("All");
  const [searchQuery, setSearchQuery] = useState<string>("");

  const tags = useMemo(() => {
    if (!q.data) return ["All"];
    return ["All", ...q.data.sections.map((s) => s.tag)];
  }, [q.data]);

  const filteredSections = useMemo(() => {
    if (!q.data) return [];
    const term = searchQuery.toLowerCase().trim();
    return q.data.sections.filter((s) => {
      if (selectedTag !== "All" && s.tag !== selectedTag) return false;
      if (!term) return true;
      const haystack = `${s.title} ${s.description} ${s.tag} ${s.meta}`.toLowerCase();
      return haystack.includes(term);
    });
  }, [q.data, selectedTag, searchQuery]);

  if (q.isPending) return <Skeleton className="h-96" />;
  if (q.isError) return <LoadError error={q.error} onRetry={() => void q.refetch()} />;

  const data = q.data;

  return (
    <div className="space-y-4">
      {/* Controls Bar: Category Filter & Search */}
      <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-3 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-1.5 pl-1 text-xs font-semibold text-ink-3">
            <Filter className="size-3.5" />
            Category:
          </span>
          <div className="flex flex-wrap gap-1.5">
            {tags.map((tag) => {
              const isSelected = selectedTag === tag;
              const count = tag === "All" ? data.sections.length : data.sections.filter((s) => s.tag === tag).length;
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setSelectedTag(tag)}
                  className={cn(
                    "cursor-pointer rounded-lg px-2.5 py-1 text-xs font-medium transition-colors",
                    isSelected
                      ? "bg-brand text-white shadow-xs"
                      : "bg-surface-2 text-ink-2 hover:bg-surface-3 hover:text-ink",
                  )}
                >
                  {tag}
                  <span
                    className={cn(
                      "ml-1.5 rounded-full px-1.5 py-0.5 text-[10px]",
                      isSelected ? "bg-white/20 text-white" : "bg-surface text-ink-3",
                    )}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="relative min-w-50 sm:w-60">
          <input
            type="text"
            aria-label="Search passport"
            placeholder="Search passport..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className={cn(inputClass, "h-8 py-1 pl-8 pr-7 text-xs")}
          />
          <Search className="pointer-events-none absolute left-2.5 top-2.5 size-3.5 text-ink-3" />
          {searchQuery ? (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setSearchQuery("")}
              className="absolute right-2 top-2 rounded p-0.5 text-ink-3 hover:text-ink"
            >
              <X className="size-3" />
            </button>
          ) : null}
        </div>
      </div>

      {/* Grid */}
      {filteredSections.length === 0 ? (
        <Card className="border-dashed border-line p-8 text-center">
          <p className="text-sm font-medium text-ink">No passport items match this filter.</p>
          <p className="mt-1 text-xs text-ink-3">Try choosing &quot;All&quot; or clearing the search query.</p>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setSelectedTag("All");
              setSearchQuery("");
            }}
            className="mt-3 text-xs"
          >
            Reset Filters
          </Button>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filteredSections.map((sec) => (
            <Link key={sec.id} href={sec.href} className="group block h-full rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-brand">
              <Card className="flex h-full flex-col p-5 transition-all group-hover:border-brand/40 group-hover:shadow-lg">
                <div className="flex items-start justify-between gap-2">
                  <Badge tone={sec.tone}>{sec.tag}</Badge>
                  {sec.meta ? (
                    <span className="rounded-md border border-teal/20 bg-teal-soft/60 px-2 py-0.5 text-xs font-semibold text-teal">
                      {sec.meta}
                    </span>
                  ) : null}
                </div>

                <h3 className="mt-3 font-sans text-base font-semibold text-ink group-hover:text-brand transition-colors">
                  {sec.title}
                </h3>
                <p className="mt-1 flex-1 text-sm text-ink-2">{sec.description}</p>

                <Progress value={sec.progress} tone={sec.tone} className="mt-4" label={`${sec.title} progress`} />

                <div className="mt-3 flex items-center justify-end gap-1 text-xs font-medium text-ink-3 group-hover:text-brand transition-colors">
                  <span>{sec.moduleLabel}</span>
                  <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
