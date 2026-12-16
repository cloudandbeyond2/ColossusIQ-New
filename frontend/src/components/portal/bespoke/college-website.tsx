"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { z } from "zod";
import { WEBSITE, emptyValues, recordSchema, type FieldDef, type RecordValue } from "@/config/resources";
import { apiFetch, ApiError } from "@/lib/api/client";
import { FieldInput } from "@/components/crud/fields";
import { TemplateSkeleton } from "@/components/modules/shared";
import { Fi } from "@/components/ui/icon";
import { Button, Card, EmptyState, LinkButton, Spinner } from "@/components/ui/primitives";
import { CollegeOptions } from "@/lib/api/schemas";
import { mediaUrl } from "@/lib/media";
import { cn } from "@/lib/utils";

const SiteResponse = z.object({
  collegeId: z.string(),
  site: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.array(z.string()), z.null()])),
});

export function CollegeWebsiteModule() {
  const { data, isLoading, error } = useQuery({ queryKey: ["college-website"], queryFn: () => apiFetch("/api/v1/website", SiteResponse) });
  if (isLoading) return <TemplateSkeleton />;
  if (error || !data)
    return (
      <EmptyState
        title={error instanceof ApiError && error.code === "choose_college" ? "Choose a college first" : "Could not load the website"}
        body={error instanceof ApiError ? error.message : undefined}
      />
    );
  return <Editor key={data.collegeId} collegeId={data.collegeId} site={data.site} />;
}

const sections = [
  { id: "Hero", title: "Banner", icon: "picture" },
  { id: "About", title: "About", icon: "book-open-cover" },
  { id: "Contact", title: "Contact", icon: "marker" },
] as const;

type Values = Record<string, RecordValue>;
type Section = typeof sections[number]["id"];

function formValues(site: Values): Values {
  const defaults = emptyValues(WEBSITE);
  return Object.fromEntries(WEBSITE.fields.map((f) => [f.name, site[f.name] ?? defaults[f.name] ?? null]));
}

function Editor({ collegeId, site }: { collegeId: string; site: Values }) {
  const qc = useQueryClient();
  const { data: options } = useQuery({
    queryKey: ["college-options"],
    queryFn: () => apiFetch("/api/v1/colleges/options", CollegeOptions),
    staleTime: 60_000,
  });
  const college = options?.colleges.find((c) => c.id === collegeId);
  const [section, setSection] = useState<Section>("Hero");
  const [saved, setSaved] = useState(site);
  const [values, setValues] = useState(() => formValues(site));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const dirty = JSON.stringify(values) !== JSON.stringify(formValues(saved));
  const publicPath = `/colleges/${collegeId}`;

  function showErrors(next: Record<string, string>, message: string) {
    setErrors(next);
    setMessage(message);
    const first = WEBSITE.fields.find((field) => next[field.name]);
    if (first) {
      const target = sections.find((s) => s.id === first.section);
      if (target) setSection(target.id);
      requestAnimationFrame(() => {
        const input = document.getElementById(`f-${first.name}`);
        input?.focus({ preventScroll: true });
        input?.scrollIntoView({ block: "center" });
      });
    }
  }

  const save = useMutation({
    mutationFn: (data: Values) => apiFetch("/api/v1/website", SiteResponse, {
      method: "PUT", body: { data, version: Number(saved.version) },
    }),
    onSuccess: (res) => {
      qc.setQueryData(["college-website"], res);
      setSaved(res.site);
      setValues(formValues(res.site));
      setMessage("Changes published to your college website.");
    },
    onError: (e) => {
      if (e instanceof ApiError) showErrors(e.fields, e.message);
      else setMessage("Could not publish changes. Please try again.");
    },
  });

  function renderField(field: FieldDef) {
    return (
      <FieldInput
        key={field.name}
        field={field.name === "heroImage" ? { ...field, label: "Banner image", help: "For best results, use a wide image around 1600 × 800 pixels." }
          : field.name === "tagline" ? { ...field, label: "Tagline" } : field}
        value={values[field.name] ?? null}
        error={errors[field.name]}
        disabled={save.isPending}
        onChange={(value) => {
          setMessage(null);
          setValues((previous) => ({ ...previous, [field.name]: value }));
          setErrors((previous) => {
            const next = { ...previous };
            delete next[field.name];
            return next;
          });
        }}
      />
    );
  }

  return (
    <form
      noValidate
      className="@container space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!dirty || save.isPending) return;
        const parsed = recordSchema(WEBSITE).safeParse(values);
        if (!parsed.success) {
          const next: Record<string, string> = {};
          for (const issue of parsed.error.issues) next[String(issue.path[0])] ??= issue.message;
          showErrors(next, "Check the highlighted fields before publishing.");
          return;
        }
        setErrors({});
        setMessage(null);
        save.mutate(parsed.data as Values);
      }}
    >
      <div className="sticky top-16 z-10 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-surface p-3 shadow-sm @xl:px-4">
        <div className="flex min-w-0 flex-1 items-center gap-2 text-xs text-ink-2 @xl:text-sm">
          <span className={cn("size-2 shrink-0 rounded-full", dirty ? "bg-amber" : "bg-teal")} />
          <span role="status">{save.isPending ? "Publishing…" : dirty ? "Unpublished changes" : "Website is live"}</span>
        </div>
        <Button variant="secondary" className="size-10 px-0! @min-[56rem]:hidden!" aria-label="Jump to preview" title="Jump to preview"
          onClick={() => {
            const preview = document.getElementById("website-preview");
            preview?.focus({ preventScroll: true });
            preview?.scrollIntoView({ block: "start" });
          }}>
          <Fi name="eye" />
        </Button>
        <LinkButton href={publicPath} target="_blank" rel="noopener noreferrer" variant="secondary"
          className="size-10 px-0! @xl:w-auto @xl:px-3!" aria-label="View public page" title="View public page">
          <Fi name="arrow-up-right-from-square" /><span className="hidden @xl:inline">View public page</span>
        </LinkButton>
        <Button type="submit" disabled={!dirty || save.isPending} className="px-3! text-xs! @xl:text-sm!">
          {save.isPending ? <Spinner /> : <Fi name="paper-plane" />} <span>Publish<span className="hidden @xl:inline"> changes</span></span>
        </Button>
        {message && (
          <p role={save.isSuccess ? "status" : "alert"} className={cn("w-full text-sm", save.isSuccess ? "text-teal" : "text-rose")}>
            {message}
          </p>
        )}
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 @min-[56rem]:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-4">
          <Card className="overflow-hidden shadow-none!">
            <nav aria-label="Website sections" className="p-website-sections grid grid-cols-3 gap-1 border-b border-line p-2">
              {sections.map(({ id, title, icon }) => (
                <button key={id} type="button" aria-pressed={section === id} onClick={() => setSection(id)}
                  className={cn("flex flex-wrap items-center justify-center gap-1.5 rounded-xl px-1 py-2.5 text-xs font-semibold @lg:text-sm",
                    section === id ? "bg-brand-soft text-brand" : "text-ink-2 hover:bg-surface-2")}>
                  <Fi name={icon} />{title}
                  {WEBSITE.fields.some((field) => field.section === id && errors[field.name]) && (
                    <span className="text-rose"><Fi name="exclamation" /><span className="sr-only">Contains errors</span></span>
                  )}
                </button>
              ))}
            </nav>
            {sections.map(({ id, title }) => (
              <section key={id} aria-label={title} hidden={section !== id}>
                <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2 sm:p-5 [&_.bg-notebook]:max-h-48">
                  {WEBSITE.fields.filter((f) => f.section === id && f.type !== "toggle").map(renderField)}
                </div>
              </section>
            ))}
          </Card>
          <Card className="space-y-3 p-4 shadow-none! sm:p-5">
            <h2 className="font-semibold text-ink">Campus life</h2>
            {WEBSITE.fields.filter((f) => f.type === "toggle").map((f) => (
              <div key={f.name} className="flex flex-wrap items-center gap-2">
                <div className="min-w-0 flex-[1_1_13rem]">{renderField(f)}</div>
                <Link href={f.name === "showEvents" ? "events" : "gallery"} target="_blank" rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-2 py-2 text-xs font-medium text-brand hover:underline">
                  {f.name === "showEvents" ? "Manage events" : "Manage gallery"} <Fi name="arrow-up-right-from-square" />
                </Link>
              </div>
            ))}
          </Card>
        </div>

        <aside id="website-preview" tabIndex={-1} aria-label="Website preview"
          className="min-w-0 scroll-mt-40 space-y-4 rounded-2xl @min-[56rem]:sticky @min-[56rem]:top-36">
          <Card className="overflow-hidden">
            <div className="flex items-center justify-between gap-2 px-4 py-3">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-ink"><Fi name="eye" /> Live preview</h2>
              <span className="text-xs text-ink-2">{dirty ? "Draft" : "Published"}</span>
            </div>
            <Preview values={values} name={college?.name ?? "College homepage"} section={section} />
          </Card>
          <Card className="divide-y divide-line px-4 shadow-none!">
            {([[publicPath, "College homepage", "globe"], [`${publicPath}/login`, "Student & staff login", "sign-in-alt"]] as const).map(([href, title, icon]) => (
              <Link key={href} href={href} target="_blank" rel="noopener noreferrer"
                className="flex items-center gap-3 py-4 text-sm font-medium text-ink hover:text-brand">
                <Fi name={icon} className="text-brand" />{title}
                <Fi name="arrow-up-right-from-square" className="ml-auto text-xs text-ink-3" />
              </Link>
            ))}
          </Card>
        </aside>
      </div>
    </form>
  );
}

function Preview({ values, name, section }: { values: Values; name: string; section: Section }) {
  const text = (key: string) => String(values[key] ?? "").trim();
  const highlights = text("highlights").split("\n").map((line) => line.trim()).filter(Boolean);
  const contacts = [
    ["marker", "address"], ["phone-call", "phone"], ["envelope", "email"], ["clock", "officeHours"],
  ] as const;
  return (
    <div className="border-t border-line text-sm [overflow-wrap:anywhere]">
      {text("announcement") && (
        <p className="bg-gold px-4 py-2 text-center text-xs font-medium text-[#171d30]">
          <Fi name="megaphone" className="mr-2" />{text("announcement")}
        </p>
      )}
      <div className="relative isolate flex min-h-44 flex-col justify-end overflow-hidden bg-[#16234d] p-5 text-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={mediaUrl(values.heroImage) ?? "/campus/campus.svg"} alt="" className="absolute inset-0 -z-20 size-full object-cover" />
        <div className="absolute inset-0 -z-10 bg-linear-to-t from-[#101837]/95 via-[#172452]/65 to-[#172452]/10" />
        <p className="text-xl font-semibold leading-tight">{name}</p>
        {text("tagline") && <p className="mt-2 text-sm text-white/95">{text("tagline")}</p>}
      </div>
      <div className="max-h-72 space-y-3 overflow-y-auto p-5 text-ink-2">
        {section === "Contact" ? (
          <>
            <h3 className="font-semibold text-ink">Contact us</h3>
            {contacts.map(([icon, key]) => text(key) && (
              <p key={key} className="flex items-start gap-2 whitespace-pre-line"><Fi name={icon} className="mt-1 text-brand" />{text(key)}</p>
            ))}
          </>
        ) : (
          <>
            <h3 className="font-semibold text-ink">About us</h3>
            <p className={cn("whitespace-pre-line leading-relaxed", section === "Hero" && "line-clamp-3")}>{text("about")}</p>
            {highlights.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {highlights.map((line, i) => <span key={i} className="max-w-full rounded-lg bg-brand-soft px-2 py-1 text-xs text-brand">{line}</span>)}
              </div>
            )}
            {section === "About" && text("principalMessage") && (
              <div className="border-t border-line pt-3">
                <h3 className="mb-2 font-semibold text-ink">Principal’s message</h3>
                <p className="whitespace-pre-line">{text("principalMessage")}</p>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
