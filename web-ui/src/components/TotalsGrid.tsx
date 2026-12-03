import type { Nutrients } from "../types";

const FIELDS: { key: keyof Nutrients; label: string; unit: string }[] = [
  { key: "calories", label: "Calories", unit: "" },
  { key: "protein_g", label: "Protein", unit: " g" },
  { key: "carbs_g", label: "Carbs", unit: " g" },
  { key: "fat_g", label: "Fat", unit: " g" },
  { key: "fiber_g", label: "Fiber", unit: " g" },
  { key: "sugar_g", label: "Sugar", unit: " g" },
  { key: "sodium_mg", label: "Sodium", unit: " mg" },
];

export default function TotalsGrid({ totals }: { totals: Nutrients }) {
  return (
    <dl className="totals" aria-label="Totals">
      {FIELDS.map((f) => (
        <div key={f.key}>
          <dt>{f.label}</dt>
          <dd data-testid={f.key === "calories" ? "total-calories" : undefined}>
            {totals[f.key]}
            {f.unit}
          </dd>
        </div>
      ))}
    </dl>
  );
}
