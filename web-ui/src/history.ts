import { addDays } from "./time";
import type { Nutrients, Targets } from "./types";

export type View = "day" | "week" | "month";
export const VIEWS: { value: View; label: string }[] = [
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
];

export type Metric = "calories" | "protein_g" | "carbs_g" | "fat_g";
export const METRICS: { value: Metric; label: string; unit: string }[] = [
  { value: "calories", label: "Calories", unit: "kcal" },
  { value: "protein_g", label: "Protein", unit: "g" },
  { value: "carbs_g", label: "Carbs", unit: "g" },
  { value: "fat_g", label: "Fat", unit: "g" },
];

export function metricInfo(m: Metric) {
  return METRICS.find((x) => x.value === m)!;
}

export function metricValue(totals: Nutrients, m: Metric): number {
  return totals[m];
}

export function metricTarget(targets: Targets | null, m: Metric): number | null {
  return targets ? targets[m] : null;
}

function parts(day: string): [number, number, number] {
  const [y, m, d] = day.split("-").map(Number);
  return [y, m, d];
}

const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

/** Monday-to-Sunday week containing `day`. */
export function weekRange(day: string): { start: string; end: string } {
  const [y, m, d] = parts(day);
  const sinceMonday = (new Date(y, m - 1, d).getDay() + 6) % 7; // getDay(): 0 = Sunday
  const start = addDays(day, -sinceMonday);
  return { start, end: addDays(start, 6) };
}

export function monthRange(day: string): { start: string; end: string } {
  const [y, m] = parts(day);
  const last = new Date(y, m, 0).getDate();
  return { start: iso(y, m, 1), end: iso(y, m, last) };
}

/** Same day-of-month `n` months away, clamped to the month's length (Jan 31 + 1 -> Feb 28). */
export function addMonths(day: string, n: number): string {
  const [y, m, d] = parts(day);
  const target = new Date(y, m - 1 + n, 1);
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  return iso(target.getFullYear(), target.getMonth() + 1, Math.min(d, last));
}

export function shift(view: View, day: string, direction: 1 | -1): string {
  if (view === "day") return addDays(day, direction);
  if (view === "week") return addDays(day, 7 * direction);
  return addMonths(day, direction);
}

/** Round axis maximum and evenly spaced ticks (about 4 steps), so tick labels are clean numbers. */
export function niceTicks(maxValue: number): number[] {
  if (!(maxValue > 0)) return [0];
  const rough = maxValue / 4;
  const pow = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((f) => f * pow).find((s) => s >= rough)!;
  const top = Math.ceil(maxValue / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= top + step / 2; v += step) ticks.push(Math.round(v * 1000) / 1000);
  return ticks;
}

/**
 * Circle diameter whose AREA is proportional to the value (diameter ~ sqrt), so a day with twice
 * the calories looks twice as big, not four times. Non-zero values get at least `minD` to stay visible.
 */
export function circleDiameter(value: number, maxValue: number, maxD: number, minD = 8): number {
  if (!(value > 0) || !(maxValue > 0)) return 0;
  return Math.max(minD, maxD * Math.sqrt(Math.min(value, maxValue) / maxValue));
}

export function formatValue(v: number, m: Metric): string {
  return m === "calories" ? Math.round(v).toLocaleString() : (Math.round(v * 10) / 10).toLocaleString();
}

/** What a week chart or month calendar plots: one value per day, plus how many entries made it. */
export type SeriesPoint = { date: string; value: number; count: number };
export type SeriesInfo = { label: string; unit: string; format: (v: number) => string };
