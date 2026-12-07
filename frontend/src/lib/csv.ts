/**
 * RFC 4180 CSV with spreadsheet formula-injection protection: any cell starting with
 * = + - @ (or tab / carriage return) is prefixed with an apostrophe so Excel and Sheets treat it as text.
 */
export function csvCell(value: unknown): string {
  let s = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: unknown[][]): string {
  return "\ufeff" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
}

/** Triggers a browser download of a UTF-8 CSV file with formula-injection protection. */
export function downloadCsv(filename: string, rows: unknown[][]): void {
  const csv = toCsv(rows);
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
