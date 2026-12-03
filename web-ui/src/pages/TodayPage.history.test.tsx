// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { TOKEN_KEY } from "../api";
import { emptyNutrients } from "../nutrition";
import { json } from "../test-utils";
import type { DaySummary, EntryResponse } from "../types";
import TodayPage from "./TodayPage";

const TARGETS = { calories: 2000, protein_g: 150, carbs_g: 250, fat_g: 60, fiber_g: 28, sugar_g_max: 50, saturated_fat_g_max: 22 };
const q = (url: string, key: string) => new RegExp(`[?&]${key}=([^&]+)`).exec(url)?.[1] ?? null;

function daysBetween(start: string, end: string, value: (d: string) => number): DaySummary[] {
  const out: DaySummary[] = [];
  const [y, m, d] = start.split("-").map(Number);
  for (let i = 0; ; i++) {
    const dt = new Date(y, m - 1, d + i);
    const iso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
    const cal = value(iso);
    out.push({ date: iso, totals: { ...emptyNutrients(), calories: cal, protein_g: cal / 20 }, by_meal: { breakfast: cal, lunch: 0, dinner: 0, snack: 0 }, entry_count: cal > 0 ? 1 : 0 });
    if (iso === end) return out;
  }
}

// Dec 2026: 1000 kcal on the 1st, 4000 on the 2nd, 2000 on the 3rd, nothing else.
const CALORIES: Record<string, number> = { "2026-12-01": 1000, "2026-12-02": 4000, "2026-12-03": 2000 };

const ENTRY: EntryResponse = {
  id: "e1", raw_text: "2 eggs", meal_type: "breakfast", eaten_at: "2026-12-02T13:15:00Z", entry_date: "2026-12-02",
  items: [], totals: { ...emptyNutrients(), calories: 156 }, created_at: "", updated_at: "",
};

let fetchMock: Mock<typeof fetch>;
let entries: EntryResponse[];
beforeEach(() => {
  // Pin "today" far from the test dates; fake only Date so user-event's timers keep working.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2027, 5, 15, 12, 0));
  localStorage.setItem(TOKEN_KEY, "tok");
  entries = [ENTRY];
  fetchMock = vi.fn<typeof fetch>((input, init) => {
    const url = String(input);
    if (init?.method === "DELETE") {
      entries = [];
      return Promise.resolve(new Response(null, { status: 204 }));
    }
    if (url.includes("/summaries")) {
      const start = q(url, "start")!;
      const end = q(url, "end")!;
      return Promise.resolve(json(200, { start, end, targets: TARGETS, days: daysBetween(start, end, (d) => CALORIES[d] ?? 0) }));
    }
    if (url.includes("/summary")) {
      const total = entries.reduce((s, e) => s + e.totals.calories, 0);
      return Promise.resolve(json(200, { date: q(url, "date"), targets: TARGETS, totals: { ...emptyNutrients(), calories: total }, by_meal: { breakfast: total, lunch: 0, dinner: 0, snack: 0 }, entry_count: entries.length }));
    }
    return Promise.resolve(json(200, entries));
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

function Search() {
  return <span data-testid="search">{useLocation().search}</span>;
}

const renderAt = (search: string) =>
  render(
    <MemoryRouter initialEntries={[`/today${search}`]}>
      <Routes>
        <Route path="/today" element={<><TodayPage /><Search /></>} />
      </Routes>
    </MemoryRouter>,
  );
const search = () => screen.getByTestId("search").textContent;
const summariesCalls = () => fetchMock.mock.calls.map(([u]) => String(u)).filter((u) => u.includes("/summaries"));

describe("day view: delete from the list", () => {
  it("asks, deletes, and reloads the day", async () => {
    const user = userEvent.setup();
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    renderAt("?date=2026-12-02");
    const del = await screen.findByRole("button", { name: "Delete 2 eggs" });
    await user.click(del);
    expect(fetchMock.mock.calls.some(([, i]) => i?.method === "DELETE")).toBe(false); // cancelled
    await user.click(del);
    expect(confirmSpy).toHaveBeenCalledTimes(2);
    expect(await screen.findByText("Entry deleted.")).toBeTruthy();
    expect(await screen.findByText(/Nothing logged on this day/)).toBeTruthy();
    const [url, init] = fetchMock.mock.calls.find(([, i]) => i?.method === "DELETE")! as [string, RequestInit];
    expect(url).toMatch(/\/api\/food\/entries\/e1$/);
    expect(init.method).toBe("DELETE");
  });
});

describe("week view", () => {
  it("loads the Monday-Sunday week in one request and draws proportional bars with a target line", async () => {
    renderAt("?date=2026-12-02&view=week");
    await screen.findByTestId("bar-2026-12-02");
    expect(summariesCalls()).toHaveLength(1);
    expect(q(summariesCalls()[0], "start")).toBe("2026-11-30");
    expect(q(summariesCalls()[0], "end")).toBe("2026-12-06");
    const h = (d: string) => parseFloat((screen.getByTestId(`bar-${d}`) as HTMLElement).style.height);
    expect(h("2026-12-02") / h("2026-12-01")).toBeCloseTo(4); // bars are linear in value
    expect(screen.queryByTestId("bar-2026-12-04")).toBeNull(); // nothing logged: no bar
    expect(screen.getByTestId("target-line").getAttribute("aria-label")).toBe("Target 2,000 kcal");
    expect(screen.getAllByRole("button", { name: /kcal/ })).toHaveLength(7);
    expect(screen.getByText(/Average/).textContent).toContain("2,333"); // 7000 over 3 logged days
  });

  it("opens a day when its bar is clicked", async () => {
    const user = userEvent.setup();
    renderAt("?date=2026-12-02&view=week");
    await user.click(await screen.findByRole("button", { name: /December 3.*2,000 kcal|Dec 3.*2,000 kcal/ }));
    expect(search()).toBe("?date=2026-12-03");
  });

  it("switches the measure and keeps it in the URL", async () => {
    const user = userEvent.setup();
    renderAt("?date=2026-12-02&view=week");
    await screen.findByTestId("bar-2026-12-02");
    await user.click(within(screen.getByRole("radiogroup", { name: "Measure" })).getByRole("radio", { name: "Protein" }));
    expect(search()).toBe("?date=2026-12-02&view=week&metric=protein_g");
    expect(screen.getByTestId("target-line").getAttribute("aria-label")).toBe("Target 150 g");
    expect(screen.getByRole("button", { name: /Dec(ember)? 2: 200 g/ })).toBeTruthy();
  });

  it("Prev/Next move by a week", async () => {
    const user = userEvent.setup();
    renderAt("?date=2026-12-02&view=week");
    await user.click(await screen.findByRole("button", { name: "Next week" }));
    expect(search()).toBe("?date=2026-12-09&view=week");
  });

  it("has a table view with every day", async () => {
    renderAt("?date=2026-12-02&view=week");
    await screen.findByTestId("bar-2026-12-02");
    const table = screen.getByRole("table");
    expect(within(table).getAllByRole("row")).toHaveLength(8); // header + 7 days
  });
});

describe("measure selector and CSV", () => {
  it("is not in the top row but inside the chart card, under the table", async () => {
    renderAt("?date=2026-12-02&view=week");
    await screen.findByTestId("bar-2026-12-02");
    const measure = screen.getByRole("radiogroup", { name: "Measure" });
    expect(measure.closest(".toolbar")).toBeNull();
    const card = measure.closest(".card")!;
    const tableWrap = card.querySelector(".range-table-wrap")!;
    expect(tableWrap.compareDocumentPosition(measure) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("exports the range as a CSV download", async () => {
    const user = userEvent.setup();
    const created: Blob[] = [];
    vi.stubGlobal("URL", Object.assign(Object.create(URL), URL, {
      createObjectURL: (b: Blob) => { created.push(b); return "blob:x"; },
      revokeObjectURL: () => {},
    }));
    const clicks: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { clicks.push(this.download); });
    renderAt("?date=2026-12-02&view=week");
    await user.click(await screen.findByRole("button", { name: "Export CSV" }));
    expect(clicks).toEqual(["mealmic-2026-11-30-to-2026-12-06.csv"]);
    const text = await created[0].text();
    const lines = text.replace(/^\uFEFF/, "").trim().split("\r\n");
    expect(lines[0]).toBe("Date,Day,Calories,Protein (g),Carbs (g),Fat (g),Fiber (g),Sugar (g),Sodium (mg),Entries");
    expect(lines).toHaveLength(8);
    expect(lines[3]).toBe("2026-12-02,Wednesday,4000,200,0,0,0,0,0,1");
  });
});

describe("month view", () => {
  it("loads the whole month and sizes circles by area", async () => {
    renderAt("?date=2026-12-15&view=month");
    await screen.findByTestId("dot-2026-12-02");
    expect(q(summariesCalls()[0], "start")).toBe("2026-12-01");
    expect(q(summariesCalls()[0], "end")).toBe("2026-12-31");
    const d = (day: string) => parseFloat((screen.getByTestId(`dot-${day}`) as HTMLElement).style.width);
    expect(d("2026-12-02")).toBe(38); // the largest day gets the full size
    expect((d("2026-12-01") / d("2026-12-02")) ** 2).toBeCloseTo(0.25); // a quarter of the calories, a quarter of the area
    expect(screen.queryByTestId("dot-2026-12-10")).toBeNull();
    expect(screen.getAllByRole("gridcell")).toHaveLength(31);
    expect(document.querySelectorAll(".cal-blank")).toHaveLength(1); // Dec 1 2026 is a Tuesday; weeks start Monday
    expect(screen.getAllByRole("columnheader")[0].textContent).toMatch(/^Mon/);
    expect(screen.getByText(/Bigger circle = more calories/).textContent).toContain("Highest: 4,000 kcal on 2");
  });

  it("opens a day from the calendar and Prev moves a month", async () => {
    const user = userEvent.setup();
    renderAt("?date=2026-12-15&view=month");
    await user.click(await screen.findByRole("button", { name: "Previous month" }));
    expect(search()).toBe("?date=2026-11-15&view=month");
    await user.click(await screen.findByRole("gridcell", { name: /(November|Nov) 3:/ }));
    expect(search()).toBe("?date=2026-11-03");
  });
});
