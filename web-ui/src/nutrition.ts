import type { FoodItem, Nutrients } from "./types";

export const NUTRIENT_FIELDS: (keyof Nutrients)[] = [
  "calories",
  "protein_g",
  "carbs_g",
  "fat_g",
  "fiber_g",
  "sugar_g",
  "saturated_fat_g",
  "sodium_mg",
  "potassium_mg",
  "calcium_mg",
  "iron_mg",
  "vitamin_a_mcg",
  "vitamin_c_mg",
  "vitamin_d_mcg",
  "vitamin_b12_mcg",
];

export const MAX_NUTRIENT_VALUE = 10000;
export const MAX_QUANTITY = 5000;
export const MAX_ITEMS = 20;

/** Same rule as app-service: calories whole, grams 1 decimal, mg and mcg whole; half-up. */
export function roundNutrient(field: keyof Nutrients, value: number): number {
  const factor = field.endsWith("_g") ? 10 : 1;
  return Math.floor(value * factor + 0.5) / factor;
}

export function emptyNutrients(): Nutrients {
  return Object.fromEntries(NUTRIENT_FIELDS.map((f) => [f, 0])) as Nutrients;
}

export function totals(items: FoodItem[]): Nutrients {
  const out = emptyNutrients();
  for (const f of NUTRIENT_FIELDS) out[f] = roundNutrient(f, items.reduce((sum, i) => sum + i.nutrients[f], 0));
  return out;
}

/**
 * The estimate's nutrients are for the full stated quantity, so a new quantity scales them linearly
 * from the ORIGINAL estimate (never from an already-scaled value, which would drift with rounding).
 */
export function scaleItem(base: FoodItem, quantity: number): FoodItem {
  const ratio = base.quantity > 0 ? quantity / base.quantity : 0;
  const nutrients = emptyNutrients();
  for (const f of NUTRIENT_FIELDS) nutrients[f] = roundNutrient(f, Math.min(base.nutrients[f] * ratio, MAX_NUTRIENT_VALUE));
  return { ...base, quantity, nutrients };
}

export function formatUnit(unit: string, quantity: number): string {
  const label = unit === "fl_oz" ? "fl oz" : unit;
  if (quantity === 1 || ["g", "ml", "oz", "fl_oz", "tbsp", "tsp"].includes(unit)) return label;
  return `${label}s`; // piece -> pieces, slice -> slices, cup -> cups
}
