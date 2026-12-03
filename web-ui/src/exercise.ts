import { toCsv } from "./csv";
import type { ExerciseDay, ExerciseEstimateResponse, Intensity } from "./types";

export const EXERCISE_DISCLAIMER = "Calories burned are rough AI estimates.";
export const MAX_DURATION = 600;

export type ExerciseMetric = "calories_burned" | "duration_min";
export const EXERCISE_METRICS: { value: ExerciseMetric; label: string; unit: string }[] = [
  { value: "calories_burned", label: "Calories burned", unit: "kcal" },
  { value: "duration_min", label: "Minutes", unit: "min" },
];

export const INTENSITY_LABELS: Record<Intensity, string> = { light: "Light", moderate: "Moderate", vigorous: "Vigorous" };

/** Whole minutes from 1 to 600, or null. */
export function parseDuration(raw: string): number | null {
  const s = raw.trim();
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  return n >= 1 && n <= MAX_DURATION ? n : null;
}

/** Calories scale with time at the same intensity; always from the ORIGINAL estimate, half-up like the server. */
export function scaleCalories(baseCalories: number, baseMinutes: number, minutes: number): number {
  if (baseMinutes <= 0) return 0;
  return Math.min(Math.floor((baseCalories * minutes) / baseMinutes + 0.5), 10000);
}

export function formatMinutes(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** Passed from /exercise/log to /exercise/confirm in router state. */
export type ExerciseConfirmState = {
  estimate: ExerciseEstimateResponse;
  performedAt: string; // local ISO with offset
  performedAtLocal: string; // datetime-local value
};

export type ExerciseLogState = { text: string; performedAtLocal: string };

/** The server keeps at most this many answers; older ones are dropped first. */
export const MAX_ANSWERS = 3;
export const MAX_ANSWER_LENGTH = 200;

export function exerciseCsv(days: ExerciseDay[]): string {
  return toCsv([
    ["Date", "Day", "Calories burned", "Minutes", "Entries"],
    ...days.map((d) => {
      const [y, m, dd] = d.date.split("-").map(Number);
      const weekday = new Date(y, m - 1, dd).toLocaleDateString("en-US", { weekday: "long" });
      return [d.date, weekday, d.calories_burned, d.duration_min, d.entry_count];
    }),
  ]);
}
