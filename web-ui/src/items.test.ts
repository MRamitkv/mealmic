import { describe, expect, it } from "vitest";
import { appendRows, rawTextWithAdditions, rowsFromItems } from "./items";
import { emptyNutrients } from "./nutrition";
import type { FoodItem } from "./types";

const item = (name: string): FoodItem => ({ name, quantity: 1, unit: "piece", nutrients: emptyNutrients() });

describe("appendRows", () => {
  it("gives added rows keys after the largest existing key", () => {
    const rows = rowsFromItems([item("a"), item("b"), item("c")]).filter((r) => r.key !== 1); // keys 0, 2
    expect(appendRows(rows, [item("d"), item("e")]).map((r) => [r.key, r.name])).toEqual([
      [0, "a"],
      [2, "c"],
      [3, "d"],
      [4, "e"],
    ]);
  });

  it("starts at 0 with no rows", () => {
    expect(appendRows([], [item("a")])[0].key).toBe(0);
  });
});

describe("rawTextWithAdditions", () => {
  it("keeps the original text when nothing was added", () => {
    expect(rawTextWithAdditions("2 eggs", [])).toBe("2 eggs");
  });

  it("lists additions and caps the length", () => {
    expect(rawTextWithAdditions("2 eggs", ["1 banana", "coffee"])).toBe("2 eggs; added: 1 banana, coffee");
    expect(rawTextWithAdditions("a".repeat(495), ["banana"])).toHaveLength(500);
  });
});
