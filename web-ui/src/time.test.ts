import { afterEach, describe, expect, it, vi } from "vitest";
import { toLocalIso, todayLocal } from "./time";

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
