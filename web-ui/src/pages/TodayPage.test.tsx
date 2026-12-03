// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { TOKEN_KEY } from "../api";
import { emptyNutrients } from "../nutrition";
import { json } from "../test-utils";
import { todayLocal } from "../time";
import type { EntryResponse, SummaryResponse } from "../types";
import TodayPage from "./TodayPage";

const TARGETS = { calories: 2000, protein_g: 150, carbs_g: 250, fat_g: 60, fiber_g: 28, sugar_g_max: 50, saturated_fat_g_max: 22 };

function entry(id: string, meal: EntryResponse["meal_type"], text: string, calories: number): EntryResponse {
  return {
    id, raw_text: text, meal_type: meal, eaten_at: "2026-12-02T13:15:00Z", entry_date: "2026-12-02",
    items: [], totals: { ...emptyNutrients(), calories }, created_at: "", updated_at: "",
  };
}

function summary(day: string, overrides: Partial<SummaryResponse> = {}): SummaryResponse {
  return {
    date: day, targets: TARGETS, totals: { ...emptyNutrients(), calories: 2300, protein_g: 75, carbs_g: 100, fat_g: 30 },
    by_meal: { breakfast: 300, lunch: 0, dinner: 2000, snack: 0 }, entry_count: 2, ...overrides,
  };
}

// APP_URL is not set under Vitest, so URLs look like "undefined/api/..."; read the query by hand.
const dayOf = (url: string) => /[?&]date=([^&]+)/.exec(url)?.[1] ?? null;

let fetchMock: Mock<typeof fetch>;
beforeEach(() => {
  localStorage.setItem(TOKEN_KEY, "tok");
  fetchMock = vi.fn<typeof fetch>((input) => {
    const url = String(input);
    const day = dayOf(url) ?? "";
    if (url.includes("/summary")) return Promise.resolve(json(200, summary(day)));
    return Promise.resolve(json(200, [entry("b1", "breakfast", "2 eggs", 300), entry("d1", "dinner", "big pasta", 2000)]));
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

const renderToday = (path = "/today", state?: unknown) =>
  render(
    <MemoryRouter initialEntries={[{ pathname: path.split("?")[0], search: path.includes("?") ? `?${path.split("?")[1]}` : "", state }]}>
      <Routes>
        <Route path="/today" element={<TodayPage />} />
      </Routes>
    </MemoryRouter>,
  );

const requestedDays = () => fetchMock.mock.calls.map(([u]) => String(u)).filter((u) => u.includes("/api/food/")).map(dayOf);

describe("TodayPage", () => {
  it("loads today by default and shows progress vs targets", async () => {
    renderToday();
    const cal = await screen.findByRole("progressbar", { name: "Calories" });
    expect(cal.getAttribute("aria-valuenow")).toBe("2300");
    expect(cal.getAttribute("aria-valuemax")).toBe("2000");
    expect(cal.className).toContain("over"); // 115% shows as over target
    expect(screen.getByRole("progressbar", { name: "Protein" }).getAttribute("aria-valuetext")).toBe("75 of 150 g (50%)");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Today");
    expect(requestedDays()).toEqual([todayLocal(), todayLocal()]);
    expect(screen.getByText("Values are rough AI estimates.")).toBeTruthy();
  });

  it("groups entries by meal with meal calories, skipping empty meals, and links to the entry", async () => {
    renderToday("/today?date=2026-12-02");
    const breakfast = (await screen.findByRole("heading", { name: /Breakfast/ })).closest("section")!;
    expect(within(breakfast).getByText(/300 kcal/, { selector: "h2 span" })).toBeTruthy();
    expect(within(breakfast).getByRole("link").getAttribute("href")).toBe("/entries/b1");
    expect(screen.getByRole("heading", { name: /Dinner/ })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: /Lunch/ })).toBeNull();
  });

  it("uses the date from the URL and moves between days", async () => {
    const user = userEvent.setup();
    renderToday("/today?date=2026-12-31");
    await screen.findByRole("progressbar", { name: "Calories" });
    expect(screen.getByRole("heading", { level: 1 }).textContent).not.toBe("Today");
    await user.click(screen.getByRole("button", { name: "Next day" }));
    await screen.findByRole("progressbar", { name: "Calories" });
    await user.click(screen.getByRole("button", { name: "Previous day" }));
    await user.click(screen.getByRole("button", { name: "Previous day" }));
    await screen.findByRole("progressbar", { name: "Calories" });
    expect(requestedDays().filter((_, i) => i % 2 === 0)).toEqual(["2026-12-31", "2027-01-01", "2026-12-31", "2026-12-30"]);
  });

  it("ignores an invalid date in the URL", async () => {
    renderToday("/today?date=2026-02-30");
    await screen.findByRole("progressbar", { name: "Calories" });
    expect(requestedDays()[0]).toBe(todayLocal());
  });

  it("shows totals and a profile link when there are no targets", async () => {
    fetchMock.mockImplementation((input) =>
      Promise.resolve(String(input).includes("/summary") ? json(200, summary("2026-12-02", { targets: null })) : json(200, [])),
    );
    renderToday("/today?date=2026-12-02");
    expect(await screen.findByText("Set up your profile")).toBeTruthy();
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.getByTestId("total-calories").textContent).toBe("2300");
    expect(screen.getByText(/Nothing logged on this day/)).toBeTruthy();
  });

  it("highlights the entry that was just saved", async () => {
    renderToday("/today?date=2026-12-02", { savedId: "d1" });
    const link = await screen.findByRole("link", { name: /big pasta/ });
    expect(link.closest("li")!.className).toBe("highlight");
    expect(screen.getByRole("status").textContent).toBe("Saved.");
  });

  it("shows load errors", async () => {
    fetchMock.mockResolvedValue(new Response("boom", { status: 500 }));
    renderToday();
    expect((await screen.findByText(/Could not load this day/)).textContent).toContain("HTTP 500");
  });
});
