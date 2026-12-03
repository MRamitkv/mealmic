import { describe, expect, it } from "vitest";
import { addMonths, circleDiameter, monthRange, niceTicks, shift, weekRange } from "./history";

describe("weekRange (Monday start)", () => {
  it.each([
    ["2026-12-02", "2026-11-30", "2026-12-06"], // Wednesday
    ["2026-11-30", "2026-11-30", "2026-12-06"], // Monday
    ["2026-12-06", "2026-11-30", "2026-12-06"], // Sunday is the LAST day of the week
    ["2027-01-01", "2026-12-28", "2027-01-03"], // across a year
  ])("%s -> %s..%s", (day, start, end) => {
    expect(weekRange(day)).toEqual({ start, end });
  });
});

describe("monthRange", () => {
  it.each([
    ["2026-12-15", "2026-12-01", "2026-12-31"],
    ["2026-02-10", "2026-02-01", "2026-02-28"],
    ["2028-02-10", "2028-02-01", "2028-02-29"],
  ])("%s -> %s..%s", (day, start, end) => {
    expect(monthRange(day)).toEqual({ start, end });
  });
});

describe("addMonths / shift", () => {
  it("clamps to the month length", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2026-12-15", 1)).toBe("2027-01-15");
    expect(addMonths("2026-01-15", -1)).toBe("2025-12-15");
  });

  it("moves by the view's unit", () => {
    expect(shift("day", "2026-12-31", 1)).toBe("2027-01-01");
    expect(shift("week", "2026-12-02", -1)).toBe("2026-11-25");
    expect(shift("month", "2026-03-31", -1)).toBe("2026-02-28");
  });
});

describe("niceTicks", () => {
  it.each([
    [2763, [0, 1000, 2000, 3000]],
    [3100, [0, 1000, 2000, 3000, 4000]],
    [173, [0, 50, 100, 150, 200]],
    [77, [0, 20, 40, 60, 80]],
    [9, [0, 2.5, 5, 7.5, 10]],
  ])("%d -> %j", (max, ticks) => {
    expect(niceTicks(max)).toEqual(ticks);
  });

  it("handles zero", () => {
    expect(niceTicks(0)).toEqual([0]);
  });
});

describe("circleDiameter (area-proportional)", () => {
  it("doubles the area, not the diameter, for twice the value", () => {
    const big = circleDiameter(2000, 2000, 40);
    const half = circleDiameter(1000, 2000, 40);
    expect(big).toBe(40);
    expect((half / big) ** 2).toBeCloseTo(0.5);
  });

  it("is 0 for no data and at least the minimum for small values", () => {
    expect(circleDiameter(0, 2000, 40)).toBe(0);
    expect(circleDiameter(1, 2000, 40)).toBe(8);
    expect(circleDiameter(5, 0, 40)).toBe(0);
  });
});
