import { apiFetch } from "./client";
import { RecordList } from "./schemas";

/** Collect every page before showing client-side filters, totals or exports. */
export async function loadRecordPages(resource: "courses" | "rotations", signal?: AbortSignal) {
  const items: RecordList["items"] = [];
  const seen = new Set<string>();
  for (let page = 1; page <= 1000; page++) {
    const result = await apiFetch(`/api/v1/records/${resource}?page=${page}&pageSize=50`, RecordList, { signal });
    if (result.page !== page || result.items.some((item) => seen.has(item.id))) {
      throw new Error("The list changed during loading. Refresh to try again.");
    }
    for (const item of result.items) seen.add(item.id);
    items.push(...result.items);
    if (items.length >= result.total) return { items, total: result.total };
    if (!result.items.length) break;
  }
  throw new Error("The server returned an incomplete list. Refresh to try again.");
}
