import { describe, expect, it } from "vitest";
import { fromDateTimeLocalValue, mealTypeForHour, toDateTimeLocalValue } from "./meal";

describe("mealTypeForHour", () => {
  it.each([
    [3, "snack"], [4, "breakfast"], [10, "breakfast"], [11, "lunch"], [15, "lunch"],
    [16, "snack"], [17, "snack"], [18, "dinner"], [21, "dinner"], [22, "snack"], [0, "snack"],
  ])("%i:00 -> %s", (hour, meal) => {
    expect(mealTypeForHour(hour)).toBe(meal);
  });
});

describe("datetime-local values", () => {
  it("round-trips local wall time", () => {
    const d = new Date(2026, 11, 2, 23, 30);
    expect(toDateTimeLocalValue(d)).toBe("2026-12-02T23:30");
    const back = fromDateTimeLocalValue("2026-12-02T23:30")!;
    expect([back.getFullYear(), back.getMonth(), back.getDate(), back.getHours(), back.getMinutes()]).toEqual([2026, 11, 2, 23, 30]);
  });

  it("rejects bad values", () => {
    expect(fromDateTimeLocalValue("")).toBeNull();
    expect(fromDateTimeLocalValue("yesterday")).toBeNull();
  });
});
