import { MAX_QUANTITY, scaleItem } from "./nutrition";
import type { FoodItem } from "./types";

/** One editable item row. `base` is the item as estimated/saved; quantity edits rescale from it. */
export type ItemRow = { key: number; base: FoodItem; name: string; quantity: string };

export function rowsFromItems(items: FoodItem[]): ItemRow[] {
  return items.map((item, i) => ({ key: i, base: item, name: item.name, quantity: String(item.quantity) }));
}

/** The row as a FoodItem, or null if the quantity is not a number in (0, 5000]. */
export function rowItem(r: ItemRow): FoodItem | null {
  const q = Number(r.quantity);
  if (r.quantity.trim() === "" || !Number.isFinite(q) || q <= 0 || q > MAX_QUANTITY) return null;
  return { ...scaleItem(r.base, q), name: r.name.trim() };
}

/** Message for the first invalid row, or null when every row can be saved. */
export function rowsProblem(rows: ItemRow[]): string | null {
  if (rows.length === 0) return "Add at least one item, or go back and describe the meal again.";
  const bad = rows.find((r) => rowItem(r) === null || !r.name.trim());
  if (bad) return `Check "${bad.name.trim() || "unnamed item"}": it needs a name and a quantity from 0 to ${MAX_QUANTITY}.`;
  return null;
}
