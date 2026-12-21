import { expect, it, vi } from "vitest";
import { pgRecords } from "@/lib/data/postgres/records";
import { RESOURCES } from "@/config/resources";
import { recordPathId } from "@/components/crud/record-key";

vi.mock("server-only", () => ({}));
const tx = vi.hoisted(() => ({
  roleAssignment: { findFirst: vi.fn(), findMany: vi.fn(), update: vi.fn(), delete: vi.fn(), count: vi.fn() },
  user: { updateMany: vi.fn() },
}));
vi.mock("@/lib/data/postgres/db", async (original) => ({
  ...await original<object>(), db: () => tx, requestScope: () => "COL-1001",
}));
vi.mock("@/lib/data/postgres/lookups", async (original) => ({
  ...await original<object>(), collegeByPublic: async () => ({ id: "college", stream: "engineering" }),
  collegePublic: async () => "COL-1001", collegeUuid: async () => "college",
}));

it("routes the second role through get, update and delete without guessing an assignment", async () => {
  const res = RESOURCES.users!;
  const user = { publicId: "USR-1003", createdAt: new Date(), updatedAt: new Date(), version: 1, status: "Active" };
  const id = "11111111-2222-4333-8444-555555555555";
  const row = { id, user, userId: "account", role: "hod", collegeId: "college" };
  tx.roleAssignment.findMany.mockResolvedValue([{ ...row, id: "first", role: "faculty" }, row]);
  tx.roleAssignment.findFirst.mockImplementation(({ where }) =>
    where.id === id && where.collegeId === "college" ? row : null);
  tx.user.updateMany.mockResolvedValue({ count: 1 });
  tx.roleAssignment.count.mockResolvedValue(1);
  const target = recordPathId({ id: user.publicId, assignmentId: id });
  expect(await pgRecords.get(res, user.publicId)).toBeUndefined();
  expect(await pgRecords.get(res, target)).toMatchObject({ id: user.publicId, role: "HOD", assignmentId: id });
  expect(await pgRecords.get(res, "RA-22222222-2222-4333-8444-555555555555")).toBeUndefined();
  await pgRecords.update(res, target, { role: "HOD", fullName: "Test", status: "Active" }, 1);
  expect(tx.roleAssignment.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id } }));
  expect(tx.user.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: row.userId, version: 1 } }));
  expect(await pgRecords.delete(res, target)).toBe(true);
  expect(tx.roleAssignment.delete).toHaveBeenCalledWith({ where: { id } });
});
