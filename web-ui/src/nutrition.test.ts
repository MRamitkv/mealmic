import { describe, expect, it } from "vitest";
import { emptyNutrients, formatUnit, roundNutrient, scaleItem, totals } from "./nutrition";
import type { FoodItem } from "./types";

const egg = (calories: number, protein_g: number, quantity = 2): FoodItem => ({
  name: "egg",
  quantity,
  unit: "piece",
  nutrients: { ...emptyNutrients(), calories, protein_g, sodium_mg: 124.4 },
});

describe("roundNutrient", () => {
  it("matches the server's rounding", () => {
    expect(roundNutrient("calories", 218.5)).toBe(219); // half-up, not banker's
    expect(roundNutrient("protein_g", 14.95)).toBeCloseTo(15.0);
    expect(roundNutrient("sodium_mg", 124.4)).toBe(124);
    expect(roundNutrient("vitamin_d_mcg", 2.5)).toBe(3);
  });
});

describe("totals", () => {
  it("sums and rounds every field", () => {
    const t = totals([egg(156, 12.6), { ...egg(79, 2.7, 1), name: "toast" }]);
    expect(t.calories).toBe(235);
    expect(t.protein_g).toBeCloseTo(15.3);
    expect(t.sodium_mg).toBe(249);
    expect(t.fat_g).toBe(0);
  });

  it("is all zeros for no items", () => {
    expect(totals([])).toEqual(emptyNutrients());
  });
});

describe("scaleItem", () => {
  it("scales linearly from the original estimate", () => {
    const base = egg(156, 12.6, 2);
    const three = scaleItem(base, 3);
    expect(three.quantity).toBe(3);
    expect(three.nutrients.calories).toBe(234);
    expect(three.nutrients.protein_g).toBeCloseTo(18.9);
    expect(scaleItem(base, 2)).toEqual({ ...base, nutrients: { ...base.nutrients, sodium_mg: 124 } });
  });

  it("caps each nutrient at 10000 like the API", () => {
    expect(scaleItem(egg(9000, 1, 1), 5).nutrients.calories).toBe(10000);
  });

  it("gives zeros for quantity 0 or a zero base", () => {
    expect(scaleItem(egg(156, 12.6), 0).nutrients.calories).toBe(0);
    expect(scaleItem(egg(156, 12.6, 0), 2).nutrients.calories).toBe(0);
  });
});

describe("formatUnit", () => {
  it.each([
    ["piece", 2, "pieces"], ["piece", 1, "piece"], ["slice", 3, "slices"], ["g", 200, "g"],
    ["fl_oz", 12, "fl oz"], ["serving", 2, "servings"], ["tbsp", 2, "tbsp"],
  ])("%s x %i -> %s", (unit, q, label) => {
    expect(formatUnit(unit, q)).toBe(label);
  });
});
