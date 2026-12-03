// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { TOKEN_KEY } from "../api";
import { emptyNutrients } from "../nutrition";
import { json, renderAt } from "../test-utils";
import LogPage from "./LogPage";

const ESTIMATE = {
  text: "2 eggs and toast",
  items: [{ name: "egg", quantity: 2, unit: "piece", nutrients: { ...emptyNutrients(), calories: 156 } }],
  totals: { ...emptyNutrients(), calories: 156 },
  disclaimer: "Values are rough AI estimates.",
};

let fetchMock: Mock<typeof fetch>;
beforeEach(() => {
  localStorage.setItem(TOKEN_KEY, "tok");
  fetchMock = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

const probe = () => JSON.parse(screen.getByTestId("probe").textContent!);

describe("LogPage", () => {
  it("auto-fills the meal from the time until the user picks one", async () => {
    const user = userEvent.setup();
    renderAt(<LogPage />, "/log");
    const when = screen.getByLabelText("When") as HTMLInputElement;
    const meal = screen.getByLabelText("Meal") as HTMLSelectElement;
    await user.clear(when);
    await user.type(when, "2026-12-02T08:15");
    expect(meal.value).toBe("breakfast");
    await user.clear(when);
    await user.type(when, "2026-12-02T19:30");
    expect(meal.value).toBe("dinner");
    await user.selectOptions(meal, "snack");
    await user.clear(when);
    await user.type(when, "2026-12-02T12:00");
    expect(meal.value).toBe("snack"); // user choice wins
  });

  it("estimates and goes to /confirm with the draft", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(json(200, ESTIMATE));
    renderAt(<LogPage />, "/log");
    await user.type(screen.getByLabelText(/What did you eat/), "  2 eggs and toast ");
    const when = screen.getByLabelText("When");
    await user.clear(when);
    await user.type(when, "2026-12-02T23:30");
    await user.click(screen.getByRole("button", { name: "Estimate nutrition" }));

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/api\/food\/estimate$/);
    expect(JSON.parse(init.body as string)).toEqual({ text: "2 eggs and toast" });
    const p = probe();
    expect(p.path).toBe("/confirm");
    expect(p.state.estimate).toEqual(ESTIMATE);
    expect(p.state.mealType).toBe("snack");
    expect(p.state.eatenAtLocal).toBe("2026-12-02T23:30");
    expect(p.state.eatenAt).toMatch(/^2026-12-02T23:30:00[+-]\d{2}:\d{2}$/); // local time with offset, not UTC
  });

  it("shows OUT_OF_SCOPE / NOT_FOOD messages", async () => {
    const user = userEvent.setup();
    const msg = "I can only log food and drinks. Try: '2 eggs and a slice of toast'.";
    fetchMock.mockResolvedValueOnce(json(422, { detail: { code: "NOT_FOOD", message: msg } }));
    renderAt(<LogPage />, "/log");
    await user.type(screen.getByLabelText(/What did you eat/), "my car needs tires");
    await user.click(screen.getByRole("button", { name: "Estimate nutrition" }));
    expect((await screen.findByRole("alert")).textContent).toBe(msg);
    expect(screen.queryByTestId("probe")).toBeNull();
  });

  it("does not call the API for empty text", async () => {
    const user = userEvent.setup();
    renderAt(<LogPage />, "/log");
    await user.click(screen.getByRole("button", { name: "Estimate nutrition" }));
    expect(screen.getByRole("alert").textContent).toContain("Describe what you ate");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("restores the form when coming back from /confirm", () => {
    renderAt(<LogPage />, "/log", { text: "oatmeal", eatenAtLocal: "2026-12-02T07:00", mealType: "snack" });
    expect((screen.getByLabelText(/What did you eat/) as HTMLTextAreaElement).value).toBe("oatmeal");
    expect((screen.getByLabelText("When") as HTMLInputElement).value).toBe("2026-12-02T07:00");
    expect((screen.getByLabelText("Meal") as HTMLSelectElement).value).toBe("snack");
  });
});
