// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { TOKEN_KEY } from "../api";
import type { ExerciseConfirmState } from "../exercise";
import { emptyNutrients } from "../nutrition";
import { json, renderAt } from "../test-utils";
import type { ExerciseEntry } from "../types";
import DayView from "../components/DayView";
import ExerciseConfirmPage from "./ExerciseConfirmPage";
import ExerciseEntryPage from "./ExerciseEntryPage";
import ExerciseLogPage from "./ExerciseLogPage";
import ExercisePage from "./ExercisePage";

const RUN: ExerciseEntry = {
  id: "x1", raw_text: "ran in the park", activity: "running, 6 mph", duration_min: 30, met: 9.8, intensity: "vigorous",
  calories_burned: 400, performed_at: "2026-12-02T12:00:00Z", entry_date: "2026-12-02", created_at: "", updated_at: "",
};
const WALK: ExerciseEntry = { ...RUN, id: "x2", activity: "walking", duration_min: 45, met: 3.5, intensity: "light", calories_burned: 214 };
const q = (url: string, key: string) => new RegExp(`[?&]${key}=([^&]+)`).exec(url)?.[1] ?? null;
const bodyOf = (i: number) => JSON.parse((fetchMock.mock.calls[i][1] as RequestInit).body as string);
const probe = () => JSON.parse(screen.getByTestId("probe").textContent!);

let fetchMock: Mock<typeof fetch>;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2027, 5, 15, 12, 0));
  localStorage.setItem(TOKEN_KEY, "tok");
  fetchMock = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("log exercise", () => {
  it("sends text and duration, then goes to confirm with the draft", async () => {
    const user = userEvent.setup();
    const est = { text: "ran", activity: "running", duration_min: 30, met: 9.8, intensity: "vigorous", calories_burned: 400, disclaimer: "" };
    fetchMock.mockResolvedValueOnce(json(200, est));
    renderAt(<ExerciseLogPage />, "/exercise/log");
    await user.type(screen.getByLabelText("What did you do?"), " ran ");
    await user.type(screen.getByLabelText("Duration (minutes)"), "30");
    const when = screen.getByLabelText("When");
    await user.clear(when);
    await user.type(when, "2026-12-02T07:00");
    await user.click(screen.getByRole("button", { name: "Estimate calories burned" }));
    expect(String(fetchMock.mock.calls[0][0])).toMatch(/\/api\/exercise\/estimate$/);
    expect(bodyOf(0)).toEqual({ text: "ran", duration_min: 30 });
    const p = probe();
    expect(p.path).toBe("/exercise/confirm");
    expect(p.state.estimate).toEqual(est);
    expect(p.state.performedAt).toMatch(/^2026-12-02T07:00:00[+-]\d{2}:\d{2}$/);
  });

  it.each([["", "30", "Describe the activity"], ["walk", "0", "Duration must be"], ["walk", "1.5", "Duration must be"]])(
    "validates text %j / duration %j",
    async (text, duration, msg) => {
      const user = userEvent.setup();
      renderAt(<ExerciseLogPage />, "/exercise/log");
      if (text) await user.type(screen.getByLabelText("What did you do?"), text);
      await user.type(screen.getByLabelText("Duration (minutes)"), duration);
      await user.click(screen.getByRole("button", { name: "Estimate calories burned" }));
      expect(screen.getByRole("alert").textContent).toContain(msg);
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it("links to the profile when the server needs one", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(json(422, { detail: { code: "PROFILE_REQUIRED", message: "Set up your profile first." } }));
    renderAt(<ExerciseLogPage />, "/exercise/log");
    await user.type(screen.getByLabelText("What did you do?"), "walk");
    await user.type(screen.getByLabelText("Duration (minutes)"), "30");
    await user.click(screen.getByRole("button", { name: "Estimate calories burned" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Set up your profile first.");
    expect(screen.getByRole("link", { name: "Set up your profile" }).getAttribute("href")).toBe("/profile");
  });
});

describe("confirm exercise", () => {
  const DRAFT: ExerciseConfirmState = {
    estimate: { text: "ran", activity: "running, 6 mph", duration_min: 30, met: 9.8, intensity: "vigorous", calories_burned: 400, disclaimer: "" },
    performedAt: "2026-12-02T07:00:00-05:00",
    performedAtLocal: "2026-12-02T07:00",
  };

  it("redirects to /exercise/log without a draft", () => {
    renderAt(<ExerciseConfirmPage />, "/exercise/confirm");
    expect(probe().path).toBe("/exercise/log");
  });

  it("rescales calories with the duration and saves the entry", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(json(201, { ...RUN, id: "new", entry_date: "2026-12-02" }));
    renderAt(<ExerciseConfirmPage />, "/exercise/confirm", DRAFT);
    expect(screen.getByTestId("confirm-calories").textContent).toBe("400 kcal");
    const dur = screen.getByLabelText("Duration (minutes)");
    await user.clear(dur);
    await user.type(dur, "45");
    expect(screen.getByTestId("confirm-calories").textContent).toBe("600 kcal");
    await user.click(screen.getByRole("button", { name: "Save exercise" }));
    expect(bodyOf(0)).toEqual({
      raw_text: "ran", activity: "running, 6 mph", duration_min: 45, met: 9.8, intensity: "vigorous",
      calories_burned: 600, performed_at: "2026-12-02T07:00:00-05:00",
    });
    expect(probe()).toEqual({ path: "/exercise", state: { savedId: "new" } });
  });
});

describe("exercise dashboard", () => {
  function Probe() {
    return <span data-testid="search">{useLocation().search}</span>;
  }
  const renderDash = (search: string) =>
    render(
      <MemoryRouter initialEntries={[`/exercise${search}`]}>
        <Routes>
          <Route path="/exercise" element={<><ExercisePage /><Probe /></>} />
        </Routes>
      </MemoryRouter>,
    );

  it("day view lists entries with totals and deletes in place", async () => {
    const user = userEvent.setup();
    let entries = [RUN, WALK];
    fetchMock.mockImplementation((_u, init) => {
      if (init?.method === "DELETE") {
        entries = [WALK];
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      return Promise.resolve(json(200, entries));
    });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    renderDash("?date=2026-12-02");
    expect((await screen.findByTestId("burned")).textContent).toBe("614 kcal");
    expect(screen.getByText("1 h 15 min")).toBeTruthy();
    expect(screen.getByRole("link", { name: "+ Log exercise" }).getAttribute("href")).toBe("/exercise/log");
    await user.click(screen.getByRole("button", { name: "Delete running, 6 mph" }));
    expect(await screen.findByText("Entry deleted.")).toBeTruthy();
    expect((await screen.findByTestId("burned")).textContent).toBe("214 kcal");
  });

  it("week view charts calories burned (no target) and switches to minutes", async () => {
    const user = userEvent.setup();
    fetchMock.mockImplementation((u) => {
      const start = q(String(u), "start")!;
      const end = q(String(u), "end")!;
      const day = (d: string, c: number, m: number) => ({ date: d, calories_burned: c, duration_min: m, entry_count: c ? 1 : 0 });
      const days = ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"].map((d) =>
        d === "2026-12-01" ? day(d, 400, 30) : d === "2026-12-02" ? day(d, 200, 60) : day(d, 0, 0),
      );
      return Promise.resolve(json(200, { start, end, days }));
    });
    renderDash("?date=2026-12-02&view=week");
    await screen.findByTestId("bar-2026-12-01");
    expect(q(String(fetchMock.mock.calls[0][0]), "start")).toBe("2026-11-30");
    expect(screen.queryByTestId("target-line")).toBeNull();
    const h = (d: string) => parseFloat((screen.getByTestId(`bar-${d}`) as HTMLElement).style.height);
    expect(h("2026-12-01") / h("2026-12-02")).toBeCloseTo(2);
    expect(screen.getByText(/Burned/).textContent).toContain("600");
    await user.click(screen.getByRole("radio", { name: "Minutes" }));
    expect(screen.getByTestId("search").textContent).toBe("?date=2026-12-02&view=week&metric=duration_min");
    expect(h("2026-12-02") / h("2026-12-01")).toBeCloseTo(2);
    expect(screen.getByRole("button", { name: /Dec(ember)? 2: 60 min/ })).toBeTruthy();
  });
});

describe("exercise entry page", () => {
  it("duration-only edit sends only duration_min; delete returns to the day", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(json(200, RUN));
    renderAt(<ExerciseEntryPage />, "/exercise/entries/x1", undefined, "/exercise/entries/:id");
    await screen.findByRole("heading", { name: "running, 6 mph" });
    await user.click(screen.getByRole("button", { name: "Edit" }));
    const dur = screen.getByLabelText("Duration (minutes)");
    await user.clear(dur);
    await user.type(dur, "60");
    expect(screen.getByText("800 kcal")).toBeTruthy(); // preview
    fetchMock.mockResolvedValueOnce(json(200, { ...RUN, duration_min: 60, calories_burned: 800 }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(bodyOf(1)).toEqual({ duration_min: 60 });
    expect(await screen.findByRole("status")).toBeTruthy();

    vi.spyOn(window, "confirm").mockReturnValue(true);
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect((fetchMock.mock.calls[2][1] as RequestInit).method).toBe("DELETE");
    expect(probe().path).toBe("/exercise");
  });

  it("a new description is sent alone so the server re-estimates", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(json(200, RUN));
    renderAt(<ExerciseEntryPage />, "/exercise/entries/x1", undefined, "/exercise/entries/:id");
    await screen.findByRole("heading", { name: "running, 6 mph" });
    await user.click(screen.getByRole("button", { name: "Edit" }));
    const text = screen.getByLabelText(/Description/);
    await user.clear(text);
    await user.type(text, "swam laps");
    expect(screen.getByText(/re-estimate calories burned/)).toBeTruthy();
    fetchMock.mockResolvedValueOnce(json(200, RUN));
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(bodyOf(1)).toEqual({ raw_text: "swam laps" });
  });
});

describe("food day view shows exercise", () => {
  it("shows calories burned and net calories, linking to the exercise day", async () => {
    fetchMock.mockImplementation((u) => {
      const url = String(u);
      if (url.includes("/api/exercise/summaries"))
        return Promise.resolve(json(200, { start: "2026-12-02", end: "2026-12-02", days: [{ date: "2026-12-02", calories_burned: 400, duration_min: 30, entry_count: 1 }] }));
      if (url.includes("/summary"))
        return Promise.resolve(json(200, { date: "2026-12-02", targets: null, totals: { ...emptyNutrients(), calories: 1500 }, by_meal: { breakfast: 0, lunch: 0, dinner: 0, snack: 0 }, entry_count: 0 }));
      return Promise.resolve(json(200, []));
    });
    renderAt(<DayView day="2026-12-02" isToday={false} />, "/today");
    const line = await screen.findByTestId("burned-line");
    expect(line.textContent).toContain("Burned 400 kcal from exercise (30 min)");
    expect(line.textContent).toContain("Net 1,100 kcal");
    expect(screen.getByRole("link", { name: /Burned 400 kcal/ }).getAttribute("href")).toBe("/exercise?date=2026-12-02");
  });

  it("hides the line when nothing was burned or exercise fails to load", async () => {
    fetchMock.mockImplementation((u) => {
      const url = String(u);
      if (url.includes("/api/exercise/")) return Promise.resolve(new Response("boom", { status: 500 }));
      if (url.includes("/summary"))
        return Promise.resolve(json(200, { date: "2026-12-02", targets: null, totals: emptyNutrients(), by_meal: { breakfast: 0, lunch: 0, dinner: 0, snack: 0 }, entry_count: 0 }));
      return Promise.resolve(json(200, []));
    });
    renderAt(<DayView day="2026-12-02" isToday={false} />, "/today");
    expect(await screen.findByText(/Nothing logged on this day/)).toBeTruthy();
    expect(screen.queryByTestId("burned-line")).toBeNull();
  });
});
