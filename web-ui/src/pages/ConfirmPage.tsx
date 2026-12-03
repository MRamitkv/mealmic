import { useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { appApi, errorMessage } from "../api";
import Disclaimer from "../components/Disclaimer";
import FormError from "../components/FormError";
import type { ConfirmState, LogState } from "../draft";
import { MEAL_LABELS } from "../meal";
import { MAX_QUANTITY, formatUnit, scaleItem, totals } from "../nutrition";
import type { EntryResponse, FoodItem } from "../types";

type Row = { key: number; base: FoodItem; name: string; quantity: string };

function rowItem(r: Row): FoodItem | null {
  const q = Number(r.quantity);
  if (!Number.isFinite(q) || q <= 0 || q > MAX_QUANTITY) return null;
  return { ...scaleItem(r.base, q), name: r.name.trim() };
}

function formatWhen(localIso: string): string {
  const d = new Date(localIso);
  return d.toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export default function ConfirmPage() {
  const navigate = useNavigate();
  const state = useLocation().state as ConfirmState | null;
  const [rows, setRows] = useState<Row[]>(() =>
    (state?.estimate.items ?? []).map((item, i) => ({ key: i, base: item, name: item.name, quantity: String(item.quantity) })),
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const items = rows.map(rowItem);
  const validItems = items.filter((i): i is FoodItem => i !== null);
  const sum = totals(validItems);

  if (!state) return <Navigate to="/log" replace />;
  const draft = state;

  function update(key: number, patch: Partial<Row>) {
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }

  function backToLog() {
    const back: LogState = { text: draft.estimate.text, eatenAtLocal: draft.eatenAtLocal, mealType: draft.mealType };
    navigate("/log", { state: back });
  }

  async function save() {
    if (rows.length === 0) return setError("Add at least one item, or go back and describe the meal again.");
    const bad = rows.find((r, i) => items[i] === null || !r.name.trim());
    if (bad) return setError(`Check "${bad.name.trim() || "unnamed item"}": it needs a name and a quantity from 0 to ${MAX_QUANTITY}.`);
    setError(null);
    setBusy(true);
    try {
      const entry = await appApi<EntryResponse>("/api/food/entries", {
        method: "POST",
        body: { raw_text: draft.estimate.text, items: validItems, eaten_at: draft.eatenAt, meal_type: draft.mealType },
      });
      navigate("/today", { replace: true, state: { savedId: entry.id, date: entry.entry_date } });
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <>
      <h1>Confirm</h1>
      <p className="muted">
        “{draft.estimate.text}” · {MEAL_LABELS[draft.mealType]} · {formatWhen(draft.eatenAt)}
      </p>
      <section className="card">
        <table className="items">
          <thead>
            <tr>
              <th scope="col">Item</th>
              <th scope="col">Amount</th>
              <th scope="col" className="num">
                kcal
              </th>
              <th scope="col">
                <span className="visually-hidden">Remove</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.key}>
                <td>
                  <input aria-label={`Name of item ${i + 1}`} maxLength={200} value={r.name} onChange={(e) => update(r.key, { name: e.target.value })} />
                </td>
                <td className="amount">
                  <input
                    aria-label={`Quantity of ${r.name || `item ${i + 1}`}`}
                    inputMode="decimal"
                    value={r.quantity}
                    onChange={(e) => update(r.key, { quantity: e.target.value })}
                  />
                  <span className="muted">{formatUnit(r.base.unit, Number(r.quantity) || 0)}</span>
                </td>
                <td className="num">{items[i] ? items[i].nutrients.calories : "-"}</td>
                <td>
                  <button type="button" className="link" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}>
                    Remove
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <dl className="totals" aria-label="Totals">
          <div>
            <dt>Calories</dt>
            <dd data-testid="total-calories">{sum.calories}</dd>
          </div>
          <div>
            <dt>Protein</dt>
            <dd>{sum.protein_g} g</dd>
          </div>
          <div>
            <dt>Carbs</dt>
            <dd>{sum.carbs_g} g</dd>
          </div>
          <div>
            <dt>Fat</dt>
            <dd>{sum.fat_g} g</dd>
          </div>
          <div>
            <dt>Fiber</dt>
            <dd>{sum.fiber_g} g</dd>
          </div>
          <div>
            <dt>Sugar</dt>
            <dd>{sum.sugar_g} g</dd>
          </div>
          <div>
            <dt>Sodium</dt>
            <dd>{sum.sodium_mg} mg</dd>
          </div>
        </dl>
        <Disclaimer />
      </section>
      <FormError message={error} />
      <div className="actions">
        <button type="button" onClick={save} disabled={busy}>
          {busy ? "Saving..." : "Save entry"}
        </button>
        <button type="button" className="link" onClick={backToLog}>
          Back
        </button>
      </div>
    </>
  );
}
