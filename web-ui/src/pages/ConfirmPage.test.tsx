// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { TOKEN_KEY } from "../api";
import type { ConfirmState } from "../draft";
import { emptyNutrients } from "../nutrition";
import { json, renderAt } from "../test-utils";
import ConfirmPage from "./ConfirmPage";

const DRAFT: ConfirmState = {
  estimate: {
    text: "2 eggs and a slice of toast",
    items: [
      { name: "egg", quantity: 2, unit: "piece", nutrients: { ...emptyNutrients(), calories: 156, protein_g: 12.6 } },
      { name: "toast", quantity: 1, unit: "slice", nutrients: { ...emptyNutrients(), calories: 79, protein_g: 2.7 } },
    ],
    totals: { ...emptyNutrients(), calories: 235, protein_g: 15.3 },
    disclaimer: "Values are rough AI estimates.",
  },
  eatenAt: "2026-12-02T08:15:00-05:00",
  eatenAtLocal: "2026-12-02T08:15",
  mealType: "breakfast",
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
const total = () => screen.getByTestId("total-calories").textContent;

describe("ConfirmPage", () => {
  it("redirects to /log without a draft", () => {
    renderAt(<ConfirmPage />, "/confirm");
    expect(probe().path).toBe("/log");
  });

  it("shows items, totals and the disclaimer", () => {
    renderAt(<ConfirmPage />, "/confirm", DRAFT);
    expect((screen.getByLabelText("Name of item 1") as HTMLInputElement).value).toBe("egg");
    expect(total()).toBe("235");
    expect(screen.getByText("Values are rough AI estimates.")).toBeTruthy();
  });

  it("rescales from the original estimate as the quantity changes", async () => {
    const user = userEvent.setup();
    renderAt(<ConfirmPage />, "/confirm", DRAFT);
    const qty = screen.getByLabelText("Quantity of egg");
    await user.clear(qty);
    await user.type(qty, "3");
    expect(total()).toBe("313"); // 234 + 79
    await user.clear(qty);
    await user.type(qty, "2");
    expect(total()).toBe("235"); // back to the original, no drift
  });

  it("removes items", async () => {
    const user = userEvent.setup();
    renderAt(<ConfirmPage />, "/confirm", DRAFT);
    await user.click(screen.getAllByRole("button", { name: "Remove" })[1]);
    expect(total()).toBe("156");
  });

  it("saves the edited entry and goes to /today", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(json(201, { id: "e1", entry_date: "2026-12-02" }));
    renderAt(<ConfirmPage />, "/confirm", DRAFT);
    const name = screen.getByLabelText("Name of item 1");
    await user.clear(name);
    await user.type(name, "scrambled eggs ");
    const qty = screen.getByLabelText("Quantity of scrambled eggs");
    await user.clear(qty);
    await user.type(qty, "3");
    await user.click(screen.getByRole("button", { name: "Save entry" }));

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/api\/food\/entries$/);
    const body = JSON.parse(init.body as string);
    expect(body.raw_text).toBe("2 eggs and a slice of toast");
    expect(body.eaten_at).toBe("2026-12-02T08:15:00-05:00");
    expect(body.meal_type).toBe("breakfast");
    expect(body.items).toHaveLength(2);
    expect(body.items[0]).toMatchObject({ name: "scrambled eggs", quantity: 3, unit: "piece" });
    expect(body.items[0].nutrients.calories).toBe(234);
    expect(body.items[0].nutrients.protein_g).toBeCloseTo(18.9);
    expect(probe()).toEqual({ path: "/today", state: { savedId: "e1", date: "2026-12-02" } });
  });

  it.each([["0"], ["5001"], ["abc"]])("blocks quantity %s", async (q) => {
    const user = userEvent.setup();
    renderAt(<ConfirmPage />, "/confirm", DRAFT);
    const qty = screen.getByLabelText("Quantity of egg");
    await user.clear(qty);
    await user.type(qty, q);
    await user.click(screen.getByRole("button", { name: "Save entry" }));
    expect(screen.getByRole("alert").textContent).toContain('Check "egg"');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("blocks saving with no items", async () => {
    const user = userEvent.setup();
    renderAt(<ConfirmPage />, "/confirm", DRAFT);
    for (const b of screen.getAllByRole("button", { name: "Remove" })) await user.click(b);
    await user.click(screen.getByRole("button", { name: "Save entry" }));
    expect(screen.getByRole("alert").textContent).toContain("at least one item");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("Back returns to /log with the form values", async () => {
    const user = userEvent.setup();
    renderAt(<ConfirmPage />, "/confirm", DRAFT);
    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(probe()).toEqual({
      path: "/log",
      state: { text: "2 eggs and a slice of toast", eatenAtLocal: "2026-12-02T08:15", mealType: "breakfast" },
    });
  });

  it("shows the time and meal from /log in editable fields", () => {
    renderAt(<ConfirmPage />, "/confirm", DRAFT);
    expect((screen.getByLabelText("When") as HTMLInputElement).value).toBe("2026-12-02T08:15");
    expect((screen.getByLabelText("Meal") as HTMLSelectElement).value).toBe("breakfast");
  });

  it("saves a changed meal", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(json(201, { id: "e1", entry_date: "2026-12-02" }));
    renderAt(<ConfirmPage />, "/confirm", DRAFT);
    await user.selectOptions(screen.getByLabelText("Meal"), "lunch");
    await user.click(screen.getByRole("button", { name: "Save entry" }));
    const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string);
    expect(body.meal_type).toBe("lunch");
    expect(body.eaten_at).toBe("2026-12-02T08:15:00-05:00"); // untouched time is sent exactly as /log made it
  });

  it("a new time is sent with an offset and the automatic meal follows it", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(json(201, { id: "e1", entry_date: "2026-12-02" }));
    renderAt(<ConfirmPage />, "/confirm", { ...DRAFT, eatenAtLocal: "2026-12-03T03:22", eatenAt: "2026-12-03T03:22:00-05:00", mealType: "snack" });
    const when = screen.getByLabelText("When");
    await user.clear(when);
    await user.type(when, "2026-12-03T08:00");
    expect((screen.getByLabelText("Meal") as HTMLSelectElement).value).toBe("breakfast");
    await user.click(screen.getByRole("button", { name: "Save entry" }));
    const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string);
    expect(body.eaten_at).toMatch(/^2026-12-03T08:00:00[+-]\d{2}:\d{2}$/);
    expect(body.meal_type).toBe("breakfast");
  });

  it("a meal the user picked (here or on /log) does not follow the time", async () => {
    const user = userEvent.setup();
    // 08:15 would be breakfast, so "dinner" was a deliberate choice on /log
    renderAt(<ConfirmPage />, "/confirm", { ...DRAFT, mealType: "dinner" });
    const when = screen.getByLabelText("When");
    await user.clear(when);
    await user.type(when, "2026-12-02T12:30");
    expect((screen.getByLabelText("Meal") as HTMLSelectElement).value).toBe("dinner");
  });

  it("an empty time blocks saving", async () => {
    const user = userEvent.setup();
    renderAt(<ConfirmPage />, "/confirm", DRAFT);
    await user.clear(screen.getByLabelText("When"));
    await user.click(screen.getByRole("button", { name: "Save entry" }));
    expect(screen.getByRole("alert").textContent).toBe("Choose when you ate.");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("Back carries the edited time and meal", async () => {
    const user = userEvent.setup();
    renderAt(<ConfirmPage />, "/confirm", DRAFT);
    const when = screen.getByLabelText("When");
    await user.clear(when);
    await user.type(when, "2026-12-02T19:00");
    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(probe().state).toEqual({ text: "2 eggs and a slice of toast", eatenAtLocal: "2026-12-02T19:00", mealType: "dinner" });
  });

  it("shows server errors and stays on the page", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(json(502, { detail: { code: "AI_UNAVAILABLE", message: "Try again." } }));
    renderAt(<ConfirmPage />, "/confirm", DRAFT);
    await user.click(screen.getByRole("button", { name: "Save entry" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Try again.");
    expect(screen.getByRole("button", { name: "Save entry" })).toBeTruthy();
  });

  it("adds a missing item from a typed description and saves it with the entry", async () => {
    const user = userEvent.setup();
    const banana = { name: "banana", quantity: 1, unit: "piece", nutrients: { ...emptyNutrients(), calories: 105 } };
    fetchMock.mockResolvedValueOnce(json(200, { text: "1 banana", items: [banana], totals: banana.nutrients, disclaimer: "d" }));
    fetchMock.mockResolvedValueOnce(json(201, { id: "e1", entry_date: "2026-12-02" }));
    renderAt(<ConfirmPage />, "/confirm", DRAFT);
    await user.type(screen.getByLabelText("Missing something?"), "1 banana");
    await user.click(screen.getByRole("button", { name: "Add item" }));

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/api\/food\/estimate$/);
    expect(JSON.parse(init.body as string)).toEqual({ text: "1 banana" });
    expect((await screen.findByLabelText("Name of item 3") as HTMLInputElement).value).toBe("banana");
    expect(total()).toBe("340"); // 235 + 105
    expect((screen.getByLabelText("Missing something?") as HTMLInputElement).value).toBe("");

    // The added row is editable like the others and has its own key.
    await user.click(screen.getAllByRole("button", { name: "Remove" })[0]);
    expect(total()).toBe("184");
    await user.click(screen.getByRole("button", { name: "Save entry" }));
    const body = JSON.parse((fetchMock.mock.calls[1][1] as RequestInit).body as string);
    expect(body.raw_text).toBe("2 eggs and a slice of toast; added: 1 banana");
    expect(body.items.map((i: { name: string }) => i.name)).toEqual(["toast", "banana"]);
  });

  it("asks for a description before adding, and shows estimate errors", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(json(422, { detail: { code: "NOT_FOOD", message: "That doesn't look like food." } }));
    renderAt(<ConfirmPage />, "/confirm", DRAFT);
    await user.click(screen.getByRole("button", { name: "Add item" }));
    expect(screen.getByRole("alert").textContent).toContain("Type the missing item");
    expect(fetchMock).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText("Missing something?"), "a rock");
    await user.click(screen.getByRole("button", { name: "Add item" }));
    expect((await screen.findByRole("alert")).textContent).toBe("That doesn't look like food.");
    expect(screen.getAllByRole("button", { name: "Remove" })).toHaveLength(2);
  });
});
