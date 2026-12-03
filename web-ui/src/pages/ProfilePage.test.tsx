// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { TOKEN_KEY } from "../api";
import type { ProfileResponse } from "../types";
import ProfilePage from "./ProfilePage";

const PROFILE: ProfileResponse = {
  user_id: "u1",
  display_name: "Amit",
  first_name: "Amit",
  middle_name: null,
  last_name: "Vishwakarma",
  age: 30,
  sex: "male",
  height_ft: 5,
  height_in: 10,
  weight_lb: 180,
  activity_level: "moderate",
  goal: "maintain",
  targets: { calories: 2763, protein_g: 173, carbs_g: 345, fat_g: 77, fiber_g: 39, sugar_g_max: 69, saturated_fat_g_max: 31 },
  updated_at: "2026-12-03T00:00:00Z",
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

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

const renderPage = () =>
  render(
    <MemoryRouter>
      <ProfilePage />
    </MemoryRouter>,
  );

describe("ProfilePage", () => {
  it("shows an empty form for a new user (404 PROFILE_NOT_FOUND)", async () => {
    fetchMock.mockResolvedValueOnce(json(404, { detail: { code: "PROFILE_NOT_FOUND", message: "No profile yet." } }));
    renderPage();
    expect(await screen.findByRole("button", { name: "Save profile" })).toBeTruthy();
    expect((screen.getByLabelText("Age") as HTMLInputElement).value).toBe("");
    expect(screen.queryByText("Your daily targets")).toBeNull();
  });

  it("loads an existing profile and shows its targets", async () => {
    fetchMock.mockResolvedValueOnce(json(200, PROFILE));
    renderPage();
    expect(await screen.findByText("Your daily targets")).toBeTruthy();
    expect((screen.getByLabelText("Weight (lb)") as HTMLInputElement).value).toBe("180");
    expect((screen.getByLabelText("Goal") as HTMLSelectElement).value).toBe("maintain");
    expect((screen.getByLabelText("Last name") as HTMLInputElement).value).toBe("Vishwakarma");
    expect((screen.getByLabelText(/Middle name/) as HTMLInputElement).value).toBe("");
    expect(screen.getByText("2,763")).toBeTruthy();
  });

  it("saves with PUT and shows targets for a new user", async () => {
    const user = userEvent.setup();
    fetchMock
      .mockResolvedValueOnce(json(404, { detail: { code: "PROFILE_NOT_FOUND", message: "No profile yet." } }))
      .mockResolvedValueOnce(json(200, PROFILE));
    renderPage();
    await screen.findByRole("button", { name: "Save profile" });
    await user.type(screen.getByLabelText("First name"), "Amit");
    await user.type(screen.getByLabelText("Last name"), "Vishwakarma");
    await user.type(screen.getByLabelText("Age"), "30");
    await user.selectOptions(screen.getByLabelText("Sex"), "male");
    await user.type(screen.getByLabelText("Height (ft)"), "5");
    await user.type(screen.getByLabelText("Height (in)"), "10");
    await user.type(screen.getByLabelText("Weight (lb)"), "180");
    await user.selectOptions(screen.getByLabelText("Activity level"), "moderate");
    await user.selectOptions(screen.getByLabelText("Goal"), "maintain");
    await user.click(screen.getByRole("button", { name: "Save profile" }));

    expect(await screen.findByText("Saved.")).toBeTruthy();
    expect(screen.getByText("Your daily targets")).toBeTruthy();
    const [url, init] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(url).toMatch(/\/api\/profile$/);
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body as string)).toEqual({
      first_name: "Amit", middle_name: null, last_name: "Vishwakarma",
      age: 30, sex: "male", height_ft: 5, height_in: 10, weight_lb: 180, activity_level: "moderate", goal: "maintain",
    });
  });

  it("blocks invalid input without calling the API", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(json(200, PROFILE));
    renderPage();
    await screen.findByText("Your daily targets");
    await user.clear(screen.getByLabelText("Height (ft)"));
    await user.type(screen.getByLabelText("Height (ft)"), "9");
    await user.click(screen.getByRole("button", { name: "Save profile" }));
    expect(screen.getByRole("alert").textContent).toContain("Height (ft)");
    expect(fetchMock).toHaveBeenCalledTimes(1); // only the initial GET
  });

  it("shows server errors", async () => {
    const user = userEvent.setup();
    fetchMock
      .mockResolvedValueOnce(json(200, PROFILE))
      .mockResolvedValueOnce(json(422, { detail: [{ loc: ["body", "weight_lb"], msg: "Input should be less than or equal to 700" }] }));
    renderPage();
    await screen.findByText("Your daily targets");
    await user.click(screen.getByRole("button", { name: "Save profile" }));
    expect((await screen.findByRole("alert")).textContent).toBe("weight_lb: Input should be less than or equal to 700");
  });

  it("shows a load error for other failures", async () => {
    fetchMock.mockResolvedValueOnce(new Response("boom", { status: 500 }));
    renderPage();
    expect((await screen.findByText(/Could not load your profile/)).textContent).toContain("HTTP 500");
  });
});
