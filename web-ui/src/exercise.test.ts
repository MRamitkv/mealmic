import { describe, expect, it } from "vitest";
import { exerciseCsv, formatMinutes, parseDuration, scaleCalories } from "./exercise";

describe("parseDuration", () => {
  it.each([["30", 30], [" 45 ", 45], ["1", 1], ["600", 600], ["0", null], ["601", null], ["2.5", null], ["", null], ["abc", null]])(
    "%j -> %j",
    (raw, n) => expect(parseDuration(raw)).toBe(n),
  );
});

describe("scaleCalories", () => {
  it("scales linearly from the original estimate, half-up", () => {
    expect(scaleCalories(400, 30, 45)).toBe(600);
    expect(scaleCalories(400, 30, 30)).toBe(400);
    expect(scaleCalories(401, 30, 15)).toBe(201); // 200.5 -> 201
    expect(scaleCalories(400, 0, 30)).toBe(0);
  });
});

describe("formatMinutes", () => {
  it.each([[45, "45 min"], [60, "1 h"], [95, "1 h 35 min"]])("%i -> %s", (m, s) => expect(formatMinutes(m)).toBe(s));
});

describe("exerciseCsv", () => {
  it("has one row per day", () => {
    const csv = exerciseCsv([
      { date: "2026-12-01", calories_burned: 550, duration_min: 50, entry_count: 2 },
      { date: "2026-12-02", calories_burned: 0, duration_min: 0, entry_count: 0 },
    ]);
    expect(csv).toBe("Date,Day,Calories burned,Minutes,Entries\r\n2026-12-01,Tuesday,550,50,2\r\n2026-12-02,Wednesday,0,0,0\r\n");
  });
});
