import type { ActivityLevel, Goal, ProfileRequest, ProfileResponse, Sex } from "./types";

export const ACTIVITY_OPTIONS: { value: ActivityLevel; label: string }[] = [
  { value: "sedentary", label: "Sedentary (little or no exercise)" },
  { value: "light", label: "Light (1-3 days a week)" },
  { value: "moderate", label: "Moderate (3-5 days a week)" },
  { value: "active", label: "Active (6-7 days a week)" },
  { value: "very_active", label: "Very active (hard daily exercise or physical job)" },
];

export const GOAL_OPTIONS: { value: Goal; label: string }[] = [
  { value: "lose", label: "Lose weight" },
  { value: "maintain", label: "Maintain weight" },
  { value: "gain", label: "Gain weight" },
];

/** Form state is kept as strings so partially typed numbers are not lost. */
export type ProfileForm = {
  first_name: string;
  middle_name: string;
  last_name: string;
  age: string;
  sex: Sex | "";
  height_ft: string;
  height_in: string;
  weight_lb: string;
  activity_level: ActivityLevel | "";
  goal: Goal | "";
};

export const EMPTY_FORM: ProfileForm = {
  first_name: "",
  middle_name: "",
  last_name: "",
  age: "",
  sex: "",
  height_ft: "",
  height_in: "",
  weight_lb: "",
  activity_level: "",
  goal: "",
};

export function formFromProfile(p: ProfileResponse): ProfileForm {
  return {
    first_name: p.first_name ?? "",
    middle_name: p.middle_name ?? "",
    last_name: p.last_name ?? "",
    age: String(p.age),
    sex: p.sex,
    height_ft: String(p.height_ft),
    height_in: String(p.height_in),
    weight_lb: String(p.weight_lb),
    activity_level: p.activity_level,
    goal: p.goal,
  };
}

function num(raw: string): number | null {
  const s = raw.trim();
  if (s === "") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Same limits as app-service (section 7). Returns the request body, or a message for the first problem. */
const MAX_NAME = 50;
const cleanName = (s: string) => s.split(/\s+/).filter(Boolean).join(" ");

export function parseProfileForm(f: ProfileForm): { ok: true; value: ProfileRequest } | { ok: false; error: string } {
  const first = cleanName(f.first_name);
  const middle = cleanName(f.middle_name);
  const last = cleanName(f.last_name);
  if (!first) return { ok: false, error: "Enter your first name." };
  if (!last) return { ok: false, error: "Enter your last name." };
  if ([first, middle, last].some((n) => n.length > MAX_NAME)) return { ok: false, error: `Names must be at most ${MAX_NAME} characters.` };
  const age = num(f.age);
  if (age === null || !Number.isInteger(age) || age < 13 || age > 100) return { ok: false, error: "Age must be a whole number from 13 to 100." };
  if (!f.sex) return { ok: false, error: "Choose a sex." };
  const ft = num(f.height_ft);
  if (ft === null || !Number.isInteger(ft) || ft < 3 || ft > 8) return { ok: false, error: "Height (ft) must be a whole number from 3 to 8." };
  const inch = f.height_in.trim() === "" ? 0 : num(f.height_in);
  if (inch === null || inch < 0 || inch > 11.9) return { ok: false, error: "Height (in) must be from 0 to 11.9." };
  const lb = num(f.weight_lb);
  if (lb === null || lb < 50 || lb > 700) return { ok: false, error: "Weight must be from 50 to 700 lb." };
  if (!f.activity_level) return { ok: false, error: "Choose an activity level." };
  if (!f.goal) return { ok: false, error: "Choose a goal." };
  return {
    ok: true,
    value: {
      first_name: first,
      middle_name: middle || null,
      last_name: last,
      age,
      sex: f.sex,
      height_ft: ft,
      height_in: inch,
      weight_lb: lb,
      activity_level: f.activity_level,
      goal: f.goal,
    },
  };
}
