import { describe, expect, it } from "vitest";
import { EMPTY_FORM, formFromProfile, parseProfileForm, type ProfileForm } from "./profile";
import type { ProfileResponse } from "./types";

const GOOD: ProfileForm = {
  first_name: "Amit",
  middle_name: "",
  last_name: "Vishwakarma",
  age: "30",
  sex: "male",
  height_ft: "5",
  height_in: "10",
  weight_lb: "180",
  activity_level: "moderate",
  goal: "maintain",
};

describe("parseProfileForm", () => {
  it("builds the request body with numbers", () => {
    expect(parseProfileForm(GOOD)).toEqual({
      ok: true,
      value: {
        first_name: "Amit", middle_name: null, last_name: "Vishwakarma",
        age: 30, sex: "male", height_ft: 5, height_in: 10, weight_lb: 180, activity_level: "moderate", goal: "maintain",
      },
    });
  });

  it("cleans names and keeps an optional middle name", () => {
    const r = parseProfileForm({ ...GOOD, first_name: "  Amit ", middle_name: " Kumar ", last_name: "Vishwa   karma" });
    expect(r.ok && [r.value.first_name, r.value.middle_name, r.value.last_name]).toEqual(["Amit", "Kumar", "Vishwa karma"]);
  });

  it("treats blank inches as 0 and accepts decimals", () => {
    const r = parseProfileForm({ ...GOOD, height_in: " ", weight_lb: "180.4" });
    expect(r.ok && r.value.height_in).toBe(0);
    expect(r.ok && r.value.weight_lb).toBe(180.4);
  });

  it.each<[Partial<ProfileForm>, string]>([
    [{ age: "12" }, "Age"],
    [{ age: "101" }, "Age"],
    [{ age: "30.5" }, "Age"],
    [{ age: "" }, "Age"],
    [{ sex: "" }, "sex"],
    [{ height_ft: "9" }, "Height (ft)"],
    [{ height_ft: "2" }, "Height (ft)"],
    [{ height_ft: "5.5" }, "Height (ft)"],
    [{ height_in: "12" }, "Height (in)"],
    [{ height_in: "-1" }, "Height (in)"],
    [{ weight_lb: "49" }, "Weight"],
    [{ weight_lb: "701" }, "Weight"],
    [{ weight_lb: "abc" }, "Weight"],
    [{ activity_level: "" }, "activity"],
    [{ goal: "" }, "goal"],
    [{ first_name: "  " }, "first name"],
    [{ last_name: "" }, "last name"],
    [{ middle_name: "x".repeat(51) }, "at most 50"],
  ])("rejects %o", (patch, fragment) => {
    const r = parseProfileForm({ ...GOOD, ...patch });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toContain(fragment);
  });

  it("rejects the empty form", () => {
    expect(parseProfileForm(EMPTY_FORM).ok).toBe(false);
  });
});

describe("formFromProfile", () => {
  it("round-trips through parseProfileForm", () => {
    const p: ProfileResponse = {
      user_id: "u",
      display_name: "Amit",
      first_name: "Amit",
      middle_name: "Kumar",
      last_name: "Vishwakarma",
      age: 30,
      sex: "male",
      height_ft: 5,
      height_in: 10,
      weight_lb: 180,
      activity_level: "moderate",
      goal: "maintain",
      targets: { calories: 2763, protein_g: 173, carbs_g: 345, fat_g: 77, fiber_g: 39, sugar_g_max: 69, saturated_fat_g_max: 31 },
      updated_at: "2026-12-03T00:00:00Z",
    };
    const r = parseProfileForm(formFromProfile(p));
    expect(r).toEqual({
      ok: true,
      value: {
        first_name: "Amit", middle_name: "Kumar", last_name: "Vishwakarma",
        age: 30, sex: "male", height_ft: 5, height_in: 10, weight_lb: 180, activity_level: "moderate", goal: "maintain",
      },
    });
  });

  it("fills blanks for a profile saved before names existed", () => {
    const old = { ...formFromProfile({} as ProfileResponse) };
    expect([old.first_name, old.middle_name, old.last_name]).toEqual(["", "", ""]);
  });
});
