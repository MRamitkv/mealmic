// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { TOKEN_KEY } from "../api";
import { emptyNutrients } from "../nutrition";
import { json, renderAt } from "../test-utils";
import type { EntryResponse } from "../types";
import EntryPage from "./EntryPage";

const ENTRY: EntryResponse = {
  id: "e1",
  raw_text: "2 eggs and toast",
  eaten_at: "2026-12-02T13:15:00Z",
  entry_date: "2026-12-02",
  meal_type: "breakfast",
  items: [
    { name: "egg", quantity: 2, unit: "piece", nutrients: { ...emptyNutrients(), calories: 156 } },
    { name: "toast", quantity: 1, unit: "slice", nutrients: { ...emptyNutrients(), calories: 79 } },
  ],
  totals: { ...emptyNutrients(), calories: 235 },
  created_at: "2026-12-02T13:15:00Z",
  updated_at: "2026-12-02T13:15:00Z",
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
  vi.restoreAllMocks();
  localStorage.clear();
});

const open = async () => {
  fetchMock.mockResolvedValueOnce(json(200, ENTRY));
  renderAt(<EntryPage />, "/entries/e1", undefined, "/entries/:id");
  await screen.findByRole("heading", { name: "2 eggs and toast" });
};
const putBody = () => {
  const [url, init] = fetchMock.mock.calls[1] as [string, RequestInit];
  expect(url).toMatch(/\/api\/food\/entries\/e1$/);
  expect(init.method).toBe("PUT");
  return JSON.parse(init.body as string);
};
const probe = () => JSON.parse(screen.getByTestId("probe").textContent!);

describe("EntryPage", () => {
  it("shows the entry with items, totals and the disclaimer", async () => {
    await open();
    expect(screen.getByText("egg")).toBeTruthy();
    expect(screen.getByTestId("total-calories").textContent).toBe("235");
    expect(screen.getByText("Values are rough AI estimates.")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Back to day/ }).getAttribute("href")).toBe("/today?date=2026-12-02");
  });

  it("shows not found for 404", async () => {
    fetchMock.mockResolvedValueOnce(json(404, { detail: { code: "ENTRY_NOT_FOUND", message: "Entry not found." } }));
    renderAt(<EntryPage />, "/entries/x", undefined, "/entries/:id");
    expect(await screen.findByRole("heading", { name: "Entry not found" })).toBeTruthy();
  });

  it("meal-only edit sends only meal_type", async () => {
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole("button", { name: "Edit" }));
    await user.selectOptions(screen.getByLabelText("Meal"), "lunch");
    fetchMock.mockResolvedValueOnce(json(200, { ...ENTRY, meal_type: "lunch" }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(putBody()).toEqual({ meal_type: "lunch" });
    expect(await screen.findByRole("status")).toBeTruthy();
    expect(screen.getByText(/Lunch ·/)).toBeTruthy();
  });

  it("new text with untouched items sends only raw_text (server re-estimates)", async () => {
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole("button", { name: "Edit" }));
    const text = screen.getByLabelText(/Description/);
    await user.clear(text);
    await user.type(text, "a bowl of oatmeal");
    expect(screen.getByText(/re-estimate the items/)).toBeTruthy();
    fetchMock.mockResolvedValueOnce(json(200, { ...ENTRY, raw_text: "a bowl of oatmeal" }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(putBody()).toEqual({ raw_text: "a bowl of oatmeal" });
  });

  it("edited items are sent as items (no re-estimate)", async () => {
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole("button", { name: "Edit" }));
    const qty = screen.getByLabelText("Quantity of egg");
    await user.clear(qty);
    await user.type(qty, "3");
    await user.click(screen.getAllByRole("button", { name: "Remove" })[1]);
    fetchMock.mockResolvedValueOnce(json(200, ENTRY));
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    const body = putBody();
    expect(Object.keys(body)).toEqual(["items"]);
    expect(body.items).toHaveLength(1);
    expect(body.items[0]).toMatchObject({ name: "egg", quantity: 3 });
    expect(body.items[0].nutrients.calories).toBe(234);
  });

  it("time change sends eaten_at in local time with an offset", async () => {
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole("button", { name: "Edit" }));
    const when = screen.getByLabelText("When");
    await user.clear(when);
    await user.type(when, "2026-12-05T19:30");
    fetchMock.mockResolvedValueOnce(json(200, ENTRY));
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(putBody()).toEqual({ eaten_at: expect.stringMatching(/^2026-12-05T19:30:00[+-]\d{2}:\d{2}$/) });
  });

  it("saving without changes does not call the API", async () => {
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole("button", { name: "Edit" }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Edit" })).toBeTruthy();
  });

  it("delete asks first, then goes back to that day", async () => {
    const user = userEvent.setup();
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    await open();
    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(fetchMock).toHaveBeenCalledTimes(1); // cancelled
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect((fetchMock.mock.calls[1][1] as RequestInit).method).toBe("DELETE");
    expect(confirmSpy).toHaveBeenCalledTimes(2);
    expect(probe().path).toBe("/today");
  });
});
