import type { DaySummary } from "./types";

/** RFC 4180 CSV. Cells that a spreadsheet would run as a formula (= + - @) are prefixed with ' . */
export function toCsv(rows: (string | number)[][]): string {
  const cell = (v: string | number) => {
    let s = String(v);
    if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}

/** Saves text as a file in the browser. The BOM makes Excel read the file as UTF-8. */
export function downloadCsv(filename: string, csv: string): void {
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

const RANGE_HEADER = ["Date", "Day", "Calories", "Protein (g)", "Carbs (g)", "Fat (g)", "Fiber (g)", "Sugar (g)", "Sodium (mg)", "Entries"];

/** The week/month table as CSV, one row per day, with a few more nutrients than the on-screen table. */
export function rangeCsv(days: DaySummary[]): string {
  return toCsv([
    RANGE_HEADER,
    ...days.map((d) => {
      const [y, m, dd] = d.date.split("-").map(Number);
      const weekday = new Date(y, m - 1, dd).toLocaleDateString("en-US", { weekday: "long" });
      const t = d.totals;
      return [d.date, weekday, t.calories, t.protein_g, t.carbs_g, t.fat_g, t.fiber_g, t.sugar_g, t.sodium_mg, d.entry_count];
    }),
  ]);
}
