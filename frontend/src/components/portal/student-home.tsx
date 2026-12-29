"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { ArrowRight, BookOpen, CalendarClock, Flame, GraduationCap, Sparkles, Target, Trophy } from "lucide-react";
import { z } from "zod";
import { apiFetch } from "@/lib/api/client";
import { AssignmentList } from "@/lib/api/assignments-schemas";
import { StudentCourseSummary } from "@/lib/api/learning-schemas";
import { StudentDashboard } from "@/lib/api/schemas";
import { usePrefs } from "@/components/providers";
import { usePortalNavigation } from "@/components/shell/app-shell";
import { SafeMarkdown } from "@/components/ui/safe-markdown";
import { AiLabel } from "@/components/ui/notices";
import { LoadError } from "@/components/ui/load-error";
import { Badge, Card, CardBody, CardHeader, LinkButton, Progress, toneForScore } from "@/components/ui/primitives";
import { TemplateSkeleton } from "@/components/modules/shared";
import { cn } from "@/lib/utils";
import { dueText, LIST_KEY } from "./bespoke/assignments-shared";
import { NoticeStrip } from "./notice-strip";

const COURSE_PATH = "/student/courses";
const ASSIGNMENT_PATH = "/student/assignments";
const KIND_TONE: Record<string, string> = { class: "bg-brand", study: "bg-sky", project: "bg-gold", career: "bg-teal" };

export function StudentHome() {
  const { t, lang } = usePrefs();
  const enabledModules = new Set(usePortalNavigation().flatMap(({ items }) => items.map(({ slug }) => slug)));
  const canOpenCourses = enabledModules.has("courses");
  const canOpenAssignments = enabledModules.has("assignments");
  const { data, isPending, error, refetch } = useQuery({
    queryKey: ["student-dashboard"],
    queryFn: () => apiFetch("/api/v1/students/me/dashboard", StudentDashboard),
  });
  const courses = useQuery({
    queryKey: ["my-courses"],
    queryFn: () => apiFetch("/api/v1/learning-courses", z.array(StudentCourseSummary)),
    enabled: canOpenCourses,
  });
  const assignments = useQuery({
    queryKey: LIST_KEY,
    queryFn: () => apiFetch("/api/v1/assignments", AssignmentList),
    enabled: canOpenAssignments,
  });

  if (isPending) return <TemplateSkeleton />;
  if (!data) return <LoadError error={error} onRetry={() => void refetch()} />;

  const now = new Date();
  const hour = now.getHours();
  const greet = hour < 12 ? t("home.morning") : hour < 17 ? t("home.afternoon") : t("home.evening");
  const deptDistinct = data.department && (!data.degree || !data.degree.toLowerCase().includes(data.department.toLowerCase())) ? data.department : undefined;
  const academicContext = [data.degree, deptDistinct, data.semester ? t("home.semester", { n: data.semester }) : data.year].filter(Boolean);
  const date = now.toLocaleDateString(`${lang}-IN`, { weekday: "long", day: "numeric", month: "long" });
  const unfinished = courses.data?.filter((item) => item.completedLessons < item.lessons) ?? [];
  const course = unfinished.find((item) => item.completedLessons > 0) ?? unfinished[0];
  const courseHref = course ? `${COURSE_PATH}?course=${encodeURIComponent(course.id)}` : COURSE_PATH;
  const coursePct = course && course.lessons > 0 ? Math.round((course.completedLessons / course.lessons) * 100) : 0;
  const dueNext = (assignments.data ?? [])
    .filter((assignment) => assignment.status === "Open" && !assignment.mine)
    .sort((a, b) => (a.dueAt ?? "9").localeCompare(b.dueAt ?? "9"))
    .slice(0, 4);

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 border-b border-line pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <p className="text-xs font-medium uppercase tracking-wider text-ink-3">{date}</p>
          <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">{greet}, {data.name}</h1>
          {academicContext.length ? (
            <p className="flex items-center gap-2 text-sm text-ink-2">
              <GraduationCap className="size-4 shrink-0 text-brand" aria-hidden />
              <span>{academicContext.join(" · ")}</span>
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {data.rollNo ? <Badge tone="neutral" className="px-2.5 py-1">Roll {data.rollNo}</Badge> : null}
          <Badge tone="rose" className="px-2.5 py-1">
            <Flame className="size-3.5" aria-hidden /> {data.streak}d streak
          </Badge>
          <Badge tone="gold" className="px-2.5 py-1">
            <Trophy className="size-3.5" aria-hidden /> {data.xp.toLocaleString(`${lang}-IN`)} XP
          </Badge>
        </div>
      </header>

      <NoticeStrip role="student" />

      {/* Row 1: Primary focus — Continue learning & Today's schedule */}
      <div className={cn("grid gap-4", canOpenCourses && "lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]")}>
        {canOpenCourses ? (
          <section aria-labelledby="student-continue" className="flex min-w-0 flex-col rounded-xl border border-brand/20 bg-brand-soft p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 id="student-continue" className="flex items-center gap-2 text-sm font-semibold text-brand">
                <BookOpen className="size-4 shrink-0" aria-hidden /> {t("home.continue")}
              </h2>
              {course ? <Badge tone="brand">{coursePct}%</Badge> : null}
            </div>
            {course ? (
              <div className="mt-3">
                <p className="break-words text-xl font-semibold leading-snug text-ink sm:text-2xl">{course.title}</p>
                <p className="mt-1.5 text-sm tabular-nums text-ink-2">
                  {t("home.lessonProgress", { done: course.completedLessons, total: course.lessons })}
                </p>
                <Progress
                  value={coursePct}
                  label={t("home.lessonProgress", { done: course.completedLessons, total: course.lessons })}
                  className="mt-2.5 max-w-sm"
                />
              </div>
            ) : (
              <p className="mt-3 text-sm text-ink-2" aria-live="polite">
                {courses.isPending ? t("common.loading") : courses.isError ? t("home.courseUnavailable") : t("home.noLessons")}
              </p>
            )}
            <div className="mt-auto pt-5">
              <LinkButton
                href={courseHref}
                className="max-w-full whitespace-normal rounded-lg bg-brand bg-none text-on-brand shadow-none hover:bg-brand-strong"
              >
                {course ? t(course.completedLessons > 0 ? "home.resumeLesson" : "home.startCourse") : t("home.myCourses")}
                <ArrowRight className="size-4 shrink-0" aria-hidden />
              </LinkButton>
            </div>
          </section>
        ) : null}

        <Card className="flex min-w-0 flex-col shadow-none">
          <CardHeader
            title={<span id="student-today" className="flex items-center gap-2">{t("home.today")} {data.today.length > 0 ? <Badge tone="neutral">{data.today.length}</Badge> : null}</span>}
            action={enabledModules.has("daily-plan") ? <LinkButton href="/student/daily-plan" variant="ghost" size="sm">{t("home.plan")}</LinkButton> : null}
          />
          <CardBody className="flex-1 pt-3">
            {data.today.length ? (
              <ol className="divide-y divide-line">
                {data.today.map((item, i) => (
                  <li key={`${item.time}-${i}`} className="flex min-w-0 items-start gap-3 py-2 text-sm first:pt-0 last:pb-0">
                    <span className="min-w-11 shrink-0 font-medium tabular-nums text-ink-2">{item.time}</span>
                    <span className={cn("mt-2 size-2 shrink-0 rounded-full", KIND_TONE[item.kind] ?? "bg-ink-3")} aria-hidden />
                    <span className="min-w-0 break-words text-ink">{item.title}</span>
                  </li>
                ))}
              </ol>
            ) : <p className="text-sm text-ink-3">No activities scheduled for today.</p>}
          </CardBody>
        </Card>
      </div>

      {/* Row 2: Deadlines & Upcoming events side-by-side */}
      <div className={cn("grid gap-4", canOpenAssignments && "lg:grid-cols-2")}>
        {canOpenAssignments ? (
          <Card className="flex flex-col shadow-none">
            <CardHeader
              title={<span id="student-due-next">{t("home.dueNext")}</span>}
              action={<LinkButton href={ASSIGNMENT_PATH} variant="ghost" size="sm">{t("home.allAssignments")}</LinkButton>}
            />
            <CardBody className="flex-1 pt-3">
              {dueNext.length > 0 ? (
                <ul className="divide-y divide-line">
                  {dueNext.map((assignment) => {
                    const deadline = dueText(assignment, now.getTime());
                    const due = assignment.due || deadline.text;
                    return (
                      <li key={assignment.id}>
                        <Link
                          href={`${ASSIGNMENT_PATH}?id=${encodeURIComponent(assignment.id)}`}
                          className="group -mx-2 flex items-center justify-between gap-3 rounded-lg px-2 py-2.5 text-sm transition-colors hover:bg-surface-2"
                        >
                          <span className="min-w-0 truncate font-medium text-ink group-hover:text-brand">{assignment.title}</span>
                          <span className="flex shrink-0 items-center gap-2 text-xs tabular-nums text-ink-2">
                            {deadline.overdue ? <Badge tone="rose">{t("home.overdue")}</Badge> : null}
                            <span className={cn(deadline.overdue && "font-medium text-rose")}>
                              {assignment.dueAt ? <time dateTime={assignment.dueAt}>{due}</time> : due}
                            </span>
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="text-sm text-ink-3" aria-live="polite">
                  {assignments.isPending ? t("common.loading") : assignments.isError ? t("home.assignmentsUnavailable") : t("home.noAssignments")}
                </p>
              )}
            </CardBody>
          </Card>
        ) : null}

        <Card className="flex flex-col shadow-none">
          <CardHeader
            title="Upcoming"
            action={enabledModules.has("academic-calendar") ? <LinkButton href="/student/academic-calendar" variant="ghost" size="sm">Calendar</LinkButton> : null}
          />
          <CardBody className="flex-1 pt-3">
            {data.upcoming.length ? (
              <ul className="divide-y divide-line">
                {data.upcoming.map((item, i) => (
                  <li key={`${item.title}-${i}`} className="flex items-center justify-between gap-3 py-2.5 text-sm first:pt-0 last:pb-0">
                    <span className="min-w-0 truncate font-medium text-ink">{item.title}</span>
                    <Badge tone={item.when.startsWith("Today") || item.when.startsWith("Tomorrow") || item.when.startsWith("in ") ? "brand" : "neutral"}>
                      {item.when}
                    </Badge>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-ink-3">No upcoming events.</p>}
          </CardBody>
        </Card>
      </div>

      {/* Row 3: AI Mentor guidance & Weak topics to fix */}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
        <Card className="flex flex-col shadow-none">
          <CardHeader
            title={<span className="flex items-center gap-2"><Sparkles className="size-4 text-brand" aria-hidden /> Your AI Mentor</span>}
            subtitle={t("home.priorities", { n: data.priorities })}
          />
          <CardBody className="flex flex-1 flex-col justify-between gap-3 pt-3">
            <SafeMarkdown>{data.recommendation}</SafeMarkdown>
            <AiLabel />
          </CardBody>
        </Card>

        <Card className="flex flex-col shadow-none">
          <CardHeader
            title="Weak topics to fix"
            subtitle={data.examCountdown.exam === "No upcoming exam scheduled" ? `${data.examCountdown.syllabusCovered}% of syllabus covered` : `Exam in ${data.examCountdown.days} days · ${data.examCountdown.syllabusCovered}% of syllabus covered`}
            action={<LinkButton href="/student/mock-tests" size="sm">Take adaptive test</LinkButton>}
          />
          <CardBody className="flex-1 pt-3">
            {data.weakTopics.length === 0 ? (
              <div className="rounded-xl border border-dashed border-line p-5 text-center">
                <p className="text-sm font-medium text-ink">No weak topics identified yet</p>
                <p className="mt-1 text-xs text-ink-3">
                  Complete course quizzes and module assessments to generate personalized diagnostic focus areas.
                </p>
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-3">
                {data.weakTopics.map((w, i) => (
                  <div key={`${w.subject}-${w.topic}-${i}`} className="flex flex-col justify-between rounded-xl border border-line bg-surface-2/40 p-3.5">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <Target className="size-3.5 shrink-0 text-rose" aria-hidden />
                        <p className="truncate text-[11px] font-semibold uppercase tracking-wide text-ink-3">{w.subject}</p>
                      </div>
                      <p className="mt-1.5 line-clamp-2 text-sm font-medium text-ink">{w.topic}</p>
                    </div>
                    <div className="mt-3 flex items-center gap-2">
                      <Progress value={w.mastery} tone={toneForScore(w.mastery)} label={`${w.topic} mastery`} />
                      <span className="text-xs font-medium tabular-nums text-ink-2">{w.mastery}%</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      {/* Row 4: Progress meters */}
      <div className="grid gap-4 md:grid-cols-3">
        <MeterCard title="Academic" items={[["Semester progress", data.academic.semesterProgress], ["Exam readiness", data.academic.examReadiness]]} href="/student/academic-tracker" />
        <MeterCard title="Skills" items={[["Technical", data.skills.technical], ["Communication", data.skills.communication], ["Interview", data.skills.interview]]} href="/student/skill-graph" />
        <MeterCard title="Career" items={[["Career readiness", data.careerReadiness]]} href="/student/readiness" footer="Readiness is shown per dimension — see the full breakdown." />
      </div>

      {/* Row 5: Project & Activity summary */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="shadow-none">
          <CardHeader title="Project" action={<Badge tone="gold">AI Review</Badge>} />
          <CardBody>
            <p className="font-medium text-ink">{data.project.name}</p>
            <div className="mt-3 flex items-center gap-3">
              <Progress value={data.project.progress} tone="gold" label="Project progress" />
              <span className="text-sm tabular-nums text-ink-2">{data.project.progress}%</span>
            </div>
            {enabledModules.has("projects") ? (
              <Link href="/student/projects" className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-brand hover:underline">
                Open Project Hub <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            ) : null}
          </CardBody>
        </Card>
        <Card className="shadow-none">
          <CardHeader title="Activity and exams" />
          <CardBody className="grid grid-cols-3 gap-3">
            <Stat icon={<Flame className="size-4 text-rose" aria-hidden />} label="Learning streak" value={`${data.streak} days`} />
            <Stat icon={<Trophy className="size-4 text-amber" aria-hidden />} label="XP" value={data.xp.toLocaleString(`${lang}-IN`)} />
            <Stat icon={<CalendarClock className="size-4 text-brand" aria-hidden />} label={data.examCountdown.exam} value={data.examCountdown.exam === "No upcoming exam scheduled" ? "—" : `${data.examCountdown.days} days`} />
          </CardBody>
        </Card>
      </div>
    </div>
  );
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="min-w-0 space-y-1">
      {icon}
      <p className="text-lg font-semibold tabular-nums text-ink">{value}</p>
      <p className="break-words text-xs text-ink-3">{label}</p>
    </div>
  );
}

function MeterCard({ title, items, href, footer }: { title: string; items: Array<[string, number]>; href: string; footer?: string }) {
  return (
    <Card>
      <CardHeader title={title} action={<Link href={href} className="text-xs font-medium text-brand hover:underline">Details</Link>} />
      <CardBody className="space-y-4">
        {items.map(([label, v]) => (
          <div key={label}>
            <div className="mb-1 flex justify-between text-sm">
              <span className="text-ink-2">{label}</span>
              <span className="font-semibold tabular-nums text-ink">{v}%</span>
            </div>
            <Progress value={v} tone={toneForScore(v)} label={label} />
          </div>
        ))}
        {footer ? <p className="text-xs text-ink-3">{footer}</p> : null}
      </CardBody>
    </Card>
  );
}
