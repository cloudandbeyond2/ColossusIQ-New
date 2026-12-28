import "server-only";
import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import type { SavedTeachingPack, SavedTeachingPackSummary, TeachingPack } from "@/lib/api/teaching-schemas";
import { dataBackend } from "@/lib/data";
import { db } from "@/lib/data/postgres/db";
import { collegeByPublic } from "@/lib/data/postgres/lookups";
import { sharedState } from "./global-state";

interface MemPack extends SavedTeachingPack {
  collegeId: string;
  authorSub: string;
}

const memPacks = sharedState("teaching.packs", () => new Map<string, MemPack>());

function toSummary(r: {
  id: string;
  topic: string;
  department: string;
  courseCode: string | null;
  courseTitle: string | null;
  chapterIndex: number | null;
  minutes: number;
  updatedAt: Date | string;
}): SavedTeachingPackSummary {
  return {
    id: r.id,
    topic: r.topic,
    department: r.department,
    courseCode: r.courseCode,
    courseTitle: r.courseTitle,
    chapterIndex: r.chapterIndex,
    minutes: r.minutes,
    updatedAt: typeof r.updatedAt === "string" ? r.updatedAt : r.updatedAt.toISOString(),
  };
}

export async function listSavedTeachingPacks(collegePublicId: string, authorSub: string): Promise<SavedTeachingPackSummary[]> {
  if (dataBackend() !== "postgres") {
    return [...memPacks.values()]
      .filter((p) => p.collegeId === collegePublicId && p.authorSub === authorSub)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map(toSummary);
  }

  const college = await collegeByPublic(collegePublicId);
  if (!college) return [];
  const rows = await db().savedTeachingPack.findMany({
    where: { collegeId: college.id, authorSub },
    orderBy: { updatedAt: "desc" },
    take: 50,
    select: {
      id: true,
      topic: true,
      department: true,
      courseCode: true,
      courseTitle: true,
      chapterIndex: true,
      minutes: true,
      updatedAt: true,
    },
  });
  return rows.map(toSummary);
}

export async function getSavedTeachingPack(collegePublicId: string, authorSub: string, id: string): Promise<SavedTeachingPack | null> {
  if (dataBackend() !== "postgres") {
    const hit = memPacks.get(id);
    if (!hit || hit.collegeId !== collegePublicId || hit.authorSub !== authorSub) return null;
    return { ...toSummary(hit), pack: structuredClone(hit.pack) };
  }

  const college = await collegeByPublic(collegePublicId);
  if (!college) return null;
  const r = await db().savedTeachingPack.findFirst({
    where: { id, collegeId: college.id, authorSub },
  });
  if (!r) return null;
  return {
    ...toSummary(r),
    pack: r.pack as unknown as TeachingPack,
  };
}

export async function saveTeachingPack(collegePublicId: string, authorSub: string, pack: TeachingPack): Promise<string | null> {
  const now = new Date();
  if (dataBackend() !== "postgres") {
    // Upsert by same course/chapter or topic+department for this faculty member
    const existing = [...memPacks.values()].find(
      (p) =>
        p.collegeId === collegePublicId &&
        p.authorSub === authorSub &&
        (pack.source.courseId
          ? p.pack.source.courseId === pack.source.courseId && p.pack.source.chapterIndex === pack.source.chapterIndex
          : p.topic.toLowerCase() === pack.topic.toLowerCase() && p.department === pack.department),
    );
    const id = existing?.id ?? randomUUID();
    memPacks.set(id, {
      id,
      collegeId: collegePublicId,
      authorSub,
      topic: pack.topic,
      department: pack.department,
      courseCode: pack.source.code ?? null,
      courseTitle: pack.source.courseTitle ?? null,
      chapterIndex: pack.source.chapterIndex ?? null,
      minutes: pack.outline.minutes,
      updatedAt: now.toISOString(),
      pack: structuredClone(pack),
    });
    return id;
  }

  const college = await collegeByPublic(collegePublicId);
  if (!college) return null;

  const existing = await db().savedTeachingPack.findFirst({
    where: pack.source.courseId
      ? {
          collegeId: college.id,
          authorSub,
          courseId: pack.source.courseId,
          chapterIndex: pack.source.chapterIndex ?? null,
        }
      : {
          collegeId: college.id,
          authorSub,
          courseId: null,
          topic: pack.topic,
          department: pack.department,
        },
    select: { id: true },
  });

  if (existing) {
    await db().savedTeachingPack.update({
      where: { id: existing.id },
      data: {
        minutes: pack.outline.minutes,
        pack: pack as unknown as Prisma.InputJsonValue,
        updatedAt: now,
      },
    });
    return existing.id;
  }

  const created = await db().savedTeachingPack.create({
    data: {
      collegeId: college.id,
      authorSub,
      courseId: pack.source.courseId ?? null,
      courseCode: pack.source.code ?? null,
      courseTitle: pack.source.courseTitle ?? null,
      chapterIndex: pack.source.chapterIndex ?? null,
      topic: pack.topic,
      department: pack.department,
      minutes: pack.outline.minutes,
      pack: pack as unknown as Prisma.InputJsonValue,
      createdAt: now,
      updatedAt: now,
    },
    select: { id: true },
  });
  return created.id;
}

export async function deleteSavedTeachingPack(collegePublicId: string, authorSub: string, id: string): Promise<boolean> {
  if (dataBackend() !== "postgres") {
    const hit = memPacks.get(id);
    if (!hit || hit.collegeId !== collegePublicId || hit.authorSub !== authorSub) return false;
    return memPacks.delete(id);
  }

  const college = await collegeByPublic(collegePublicId);
  if (!college) return false;
  const res = await db().savedTeachingPack.deleteMany({
    where: { id, collegeId: college.id, authorSub },
  });
  return res.count > 0;
}
