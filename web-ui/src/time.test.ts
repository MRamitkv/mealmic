import { afterEach, describe, expect, it, vi } from "vitest";
import { addDays, isValidDay, toLocalIso, todayLocal } from "./time";

function fakeDate(local: [number, number, number, number, number], offsetMinutesEastOfUtc: number): Date {
  const [y, mo, d, h, mi] = local;
  return {
    getFullYear: () => y,
    getMonth: () => mo - 1,
    getDate: () => d,
    getHours: () => h,
    getMinutes: () => mi,
    getTimezoneOffset: () => -offsetMinutesEastOfUtc,
  } as unknown as Date;
}

describe("toLocalIso", () => {
  it("keeps the local wall time and a negative offset (New York)", () => {
    expect(toLocalIso(fakeDate([2026, 12, 2, 19, 30], -300))).toBe("2026-12-02T19:30:00-05:00");
  });

  it("formats half-hour positive offsets (India)", () => {
    expect(toLocalIso(fakeDate([2026, 1, 5, 8, 5], 330))).toBe("2026-01-05T08:05:00+05:30");
  });

  it("uses +00:00 for UTC", () => {
    expect(toLocalIso(fakeDate([2026, 6, 30, 0, 0], 0))).toBe("2026-06-30T00:00:00+00:00");
  });

  it("does not move a late dinner to the next UTC day", () => {
    expect(toLocalIso(fakeDate([2026, 12, 2, 23, 30], -300)).slice(0, 10)).toBe("2026-12-02");
  });
});

describe("todayLocal", () => {
  afterEach(() => vi.useRealTimers());

  it("returns YYYY-MM-DD", () => {
    expect(todayLocal()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});


describe("addDays", () => {
  it.each([
    ["2026-12-02", 1, "2026-12-03"],
    ["2026-12-31", 1, "2027-01-01"],
    ["2026-03-01", -1, "2026-02-28"],
    ["2028-03-01", -1, "2028-02-29"],
    ["2026-12-02", -7, "2026-11-25"],
  ])("%s %+i -> %s", (day, n, expected) => {
    expect(addDays(day, n)).toBe(expected);
  });
});

describe("isValidDay", () => {
  it.each([["2026-12-02", true], ["2026-02-30", false], ["2026-13-01", false], ["12/02/2026", false], ["", false], [null, false]])(
    "%s -> %s",
    (day, ok) => {
      expect(isValidDay(day)).toBe(ok);
    },
  );
});
