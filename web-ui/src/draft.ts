import type { EstimateResponse, MealType } from "./types";

/** Passed from /log to /confirm through router state (plain JSON, no Date objects). */
export type ConfirmState = {
  estimate: EstimateResponse;
  eatenAt: string; // local ISO with offset, from toLocalIso()
  eatenAtLocal: string; // datetime-local value, so "Back" can restore the form
  mealType: MealType;
};

/** Passed back from /confirm to /log so the form is not lost. */
export type LogState = { text: string; eatenAtLocal: string; mealType: MealType };
