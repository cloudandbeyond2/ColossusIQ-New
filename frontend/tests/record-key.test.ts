import { expect, it } from "vitest";
import { recordKey } from "@/components/crud/record-key";

it("keeps a user's roles and colleges distinct across list updates", () => {
  const user = { id: "USR-1003", role: "Faculty", collegeId: "COL-1001", createdAt: "", updatedAt: "", version: 1 };
  const rows = [user, { ...user, role: "HOD" }, { ...user, collegeId: "COL-1002" }];
  const keys = rows.map((row) => recordKey("users", row));
  expect(new Set(keys).size).toBe(rows.length);
  expect(recordKey("users", { ...user, version: 2 })).toBe(keys[0]);
  expect(recordKey("staff", { ...user, id: "EMP-1003" })).toBe("EMP-1003");
});
