import type { Targets } from "../types";

const ROWS: { key: keyof Targets; label: string; unit: string }[] = [
  { key: "calories", label: "Calories", unit: "kcal" },
  { key: "protein_g", label: "Protein", unit: "g" },
  { key: "carbs_g", label: "Carbs", unit: "g" },
  { key: "fat_g", label: "Fat", unit: "g" },
  { key: "fiber_g", label: "Fiber", unit: "g" },
  { key: "sugar_g_max", label: "Sugar (max)", unit: "g" },
  { key: "saturated_fat_g_max", label: "Saturated fat (max)", unit: "g" },
];

export default function TargetsCard({ targets }: { targets: Targets }) {
  return (
    <section className="card" aria-labelledby="targets-heading">
      <h2 id="targets-heading">Your daily targets</h2>
      <dl className="targets">
        {ROWS.map((r) => (
          <div key={r.key}>
            <dt>{r.label}</dt>
            <dd>
              {targets[r.key].toLocaleString()} <span className="muted">{r.unit}</span>
            </dd>
          </div>
        ))}
      </dl>
      <p className="hint">
        Estimated with the Mifflin-St Jeor formula for your activity level and goal. General guidance, not medical advice.
      </p>
    </section>
  );
}
