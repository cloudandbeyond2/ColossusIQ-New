import "server-only";
import { RESOURCES, type RecordValue, type ResourceRecord } from "@/config/resources";
import { ALL_COLLEGES } from "@/config/tenancy";
import { can, type Role } from "@/lib/auth/roles";
import { dataBackend, getStore } from "@/lib/data";

export const EVENT_TYPES = [
  "Seminar",
  "Workshop",
  "Hackathon",
  "Cultural",
  "Sports",
  "Alumni",
  "Social service",
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export const EVENT_STATUSES = ["Draft", "Published", "Completed", "Cancelled"] as const;
export type EventStatus = (typeof EVENT_STATUSES)[number];

export interface CalEvent {
  id: string;
  title: string;
  type: EventType;
  status: EventStatus;
  date: string;
  time?: string;
  venue?: string;
  organizer?: string;
  capacity?: number;
  registered?: number;
  registrationOpen?: boolean;
  description?: string;
  collegeId?: string;
}

const TYPE_ALIASES: Record<string, EventType> = {
  academic: "Seminar",
  exam: "Seminar",
  holiday: "Cultural",
  other: "Seminar",
  "social service": "Social service",
};

const STATUS_ALIASES: Record<string, EventStatus> = {
  upcoming: "Published",
  ongoing: "Published",
};

function normalizeType(value: unknown): EventType {
  if (typeof value === "string") {
    const trimmed = value.trim();
    if ((EVENT_TYPES as readonly string[]).includes(trimmed)) return trimmed as EventType;
    const mapped = TYPE_ALIASES[trimmed.toLowerCase()];
    if (mapped) return mapped;
  }
  return "Seminar";
}

function normalizeStatus(value: unknown): EventStatus {
  if (typeof value === "string") {
    const trimmed = value.trim();
    if ((EVENT_STATUSES as readonly string[]).includes(trimmed)) return trimmed as EventStatus;
    const mapped = STATUS_ALIASES[trimmed.toLowerCase()];
    if (mapped) return mapped;
  }
  return "Published";
}

function toCalEvent(rec: ResourceRecord): CalEvent {
  return {
    id: rec.id,
    title: String(rec.title ?? ""),
    type: normalizeType(rec.type),
    status: normalizeStatus(rec.status),
    date: String(rec.date ?? ""),
    time: typeof rec.startTime === "string" && rec.startTime ? rec.startTime : undefined,
    venue: typeof rec.venue === "string" && rec.venue ? rec.venue : undefined,
    organizer: typeof rec.organiser === "string" && rec.organiser ? rec.organiser : undefined,
    capacity: typeof rec.capacity === "number" ? rec.capacity : Number(rec.capacity ?? 0),
    registered: typeof rec.registered === "number" ? rec.registered : Number(rec.registered ?? 0),
    registrationOpen: rec.registrationOpen !== false,
    description: typeof rec.description === "string" && rec.description ? rec.description : undefined,
    collegeId: rec.collegeId ?? undefined,
  };
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function normalizeTime(value: unknown): string {
  if (typeof value !== "string") return "09:00";
  const trimmed = value.trim();
  return /^\d{2}:\d{2}/.test(trimmed) ? trimmed.slice(0, 5) : "09:00";
}

function normalizeCapacity(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n >= 1 ? Math.round(n) : 100;
}

export async function listEvents(scope?: string, role?: Role): Promise<{ events: CalEvent[]; total: number }> {
  const eventsRes = RESOURCES.events!;
  const targetScope = scope && scope !== ALL_COLLEGES ? scope : ALL_COLLEGES;
  // In memory mode, collegeId can be null for university-wide test events; in Postgres, scope is enforced by RLS/query.
  const rows =
    dataBackend() === "memory" && targetScope !== ALL_COLLEGES
      ? (await getStore().records.all(eventsRes, ALL_COLLEGES)).filter((r) => !r.collegeId || r.collegeId === targetScope)
      : await getStore().records.all(eventsRes, targetScope);

  const canSeeDrafts = !role || can(role, "events:manage");
  const events = rows
    .map(toCalEvent)
    .filter((e) => canSeeDrafts || e.status !== "Draft");

  return { events, total: events.length };
}

export type CreateEventInput = Partial<CalEvent> & {
  category?: string;
  startTime?: string;
  organiser?: string;
  expectedAttendance?: number;
};

export async function createEvent(item: CreateEventInput, collegeId?: string): Promise<CalEvent> {
  const eventsRes = RESOURCES.events!;
  const data: Record<string, RecordValue> = {
    title: typeof item.title === "string" && item.title.trim() ? item.title.trim().slice(0, 100) : "New Event",
    type: normalizeType(item.type ?? item.category),
    date: typeof item.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(item.date) ? item.date : todayIso(),
    startTime: normalizeTime(item.time ?? item.startTime),
    venue: typeof item.venue === "string" && item.venue.trim() ? item.venue.trim().slice(0, 80) : "Campus",
    organiser:
      typeof item.organizer === "string" && item.organizer.trim()
        ? item.organizer.trim().slice(0, 80)
        : typeof item.organiser === "string" && item.organiser.trim()
          ? item.organiser.trim().slice(0, 80)
          : "Administration",
    capacity: normalizeCapacity(item.capacity ?? item.expectedAttendance),
    registrationOpen: item.registrationOpen !== false,
    status: normalizeStatus(item.status),
    description: typeof item.description === "string" ? item.description.slice(0, 1500) : "",
  };

  const created = await getStore().records.create(eventsRes, data, collegeId ?? null);
  return toCalEvent(created);
}

export async function updateEvent(id: string, item: CreateEventInput, scope?: string): Promise<CalEvent | null> {
  const eventsRes = RESOURCES.events!;
  const existing = await getStore().records.get(eventsRes, id);
  if (!existing) return null;
  if (scope && scope !== ALL_COLLEGES && existing.collegeId && existing.collegeId !== scope) return null;

  const merged: Record<string, RecordValue> = {
    title: typeof item.title === "string" && item.title.trim() ? item.title.trim().slice(0, 100) : String(existing.title ?? "New Event"),
    type: item.type !== undefined || item.category !== undefined ? normalizeType(item.type ?? item.category) : normalizeType(existing.type),
    date: typeof item.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(item.date) ? item.date : String(existing.date ?? todayIso()),
    startTime:
      item.time !== undefined || item.startTime !== undefined
        ? normalizeTime(item.time ?? item.startTime)
        : normalizeTime(existing.startTime),
    venue: typeof item.venue === "string" && item.venue.trim() ? item.venue.trim().slice(0, 80) : String(existing.venue ?? "Campus"),
    organiser:
      typeof item.organizer === "string" && item.organizer.trim()
        ? item.organizer.trim().slice(0, 80)
        : typeof item.organiser === "string" && item.organiser.trim()
          ? item.organiser.trim().slice(0, 80)
          : String(existing.organiser ?? "Administration"),
    capacity:
      item.capacity !== undefined || item.expectedAttendance !== undefined
        ? normalizeCapacity(item.capacity ?? item.expectedAttendance)
        : normalizeCapacity(existing.capacity),
    registrationOpen: item.registrationOpen !== undefined ? item.registrationOpen !== false : existing.registrationOpen !== false,
    status: item.status !== undefined ? normalizeStatus(item.status) : normalizeStatus(existing.status),
    description: item.description !== undefined ? String(item.description).slice(0, 1500) : String(existing.description ?? ""),
  };

  const updated = await getStore().records.update(eventsRes, id, merged, existing.version);
  if (!updated || updated === "stale") return null;
  return toCalEvent(updated);
}

export async function deleteEvent(id: string, scope?: string): Promise<boolean> {
  const eventsRes = RESOURCES.events!;
  const existing = await getStore().records.get(eventsRes, id);
  if (!existing) return false;
  if (scope && scope !== ALL_COLLEGES && existing.collegeId && existing.collegeId !== scope) return false;
  return getStore().records.delete(eventsRes, id);
}
