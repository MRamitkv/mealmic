import { useState, type FormEvent } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { appApi, errorMessage } from "../api";
import Disclaimer from "../components/Disclaimer";
import FormError from "../components/FormError";
import ItemsEditor from "../components/ItemsEditor";
import TotalsGrid from "../components/TotalsGrid";
import type { ConfirmState, LogState } from "../draft";
import { appendRows, rawTextWithAdditions, rowItem, rowsFromItems, rowsProblem } from "../items";
import { MEAL_LABELS, MEAL_TYPES, fromDateTimeLocalValue, mealTypeForHour } from "../meal";
import { MAX_ITEMS, totals } from "../nutrition";
import { toLocalIso } from "../time";
import type { EntryResponse, EstimateResponse, FoodItem, MealType } from "../types";

export default function ConfirmPage() {
  const navigate = useNavigate();
  const state = useLocation().state as ConfirmState | null;
  const [rows, setRows] = useState(() => rowsFromItems(state?.estimate.items ?? []));
  const [whenLocal, setWhenLocal] = useState(state?.eatenAtLocal ?? "");
  const [meal, setMeal] = useState<MealType>(state?.mealType ?? "snack");
  // The meal follows the time only while it is still the automatic choice for that time.
  const [mealTouched, setMealTouched] = useState(() => {
    const d = state ? fromDateTimeLocalValue(state.eatenAtLocal) : null;
    return !d || state?.mealType !== mealTypeForHour(d.getHours());
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [addText, setAddText] = useState("");
  const [added, setAdded] = useState<string[]>([]); // descriptions of items added here, saved with the entry
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  if (!state) return <Navigate to="/log" replace />;
  const draft = state;
  const validItems = rows.map(rowItem).filter((i): i is FoodItem => i !== null);

  function onTimeChange(value: string) {
    setWhenLocal(value);
    const d = fromDateTimeLocalValue(value);
    if (d && !mealTouched) setMeal(mealTypeForHour(d.getHours()));
  }

  function backToLog() {
    const back: LogState = { text: draft.estimate.text, eatenAtLocal: whenLocal || draft.eatenAtLocal, mealType: meal };
    navigate("/log", { state: back });
  }

  async function addItem(e: FormEvent) {
    e.preventDefault();
    const trimmed = addText.trim();
    if (!trimmed) return setAddError("Type the missing item, for example: 1 banana.");
    if (rows.length >= MAX_ITEMS) return setAddError(`A meal can have at most ${MAX_ITEMS} items.`);
    setAddError(null);
    setAdding(true);
    try {
      const est = await appApi<EstimateResponse>("/api/food/estimate", { method: "POST", body: { text: trimmed }, retry: true });
      if (est.items.length === 0) return setAddError(`No food found in "${trimmed}". Try naming it differently.`);
      setRows((prev) => appendRows(prev, est.items.slice(0, MAX_ITEMS - prev.length)));
      setAdded((prev) => [...prev, trimmed]);
      setAddText("");
    } catch (err) {
      setAddError(errorMessage(err));
    } finally {
      setAdding(false);
    }
  }

  async function save() {
    const problem = rowsProblem(rows);
    if (problem) return setError(problem);
    const when = fromDateTimeLocalValue(whenLocal);
    if (!when) return setError("Choose when you ate.");
    // Unchanged time: send exactly what /log computed; otherwise the new local time with its offset.
    const eatenAt = whenLocal === draft.eatenAtLocal ? draft.eatenAt : toLocalIso(when);
    setError(null);
    setBusy(true);
    try {
      const entry = await appApi<EntryResponse>("/api/food/entries", {
        method: "POST",
        body: { raw_text: rawTextWithAdditions(draft.estimate.text, added), items: validItems, eaten_at: eatenAt, meal_type: meal },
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
      <p className="muted">“{draft.estimate.text}”</p>
      <section className="card">
        <div className="row">
          <label>
            When
            <input type="datetime-local" value={whenLocal} onChange={(e) => onTimeChange(e.target.value)} />
          </label>
          <label>
            Meal
            <select
              value={meal}
              onChange={(e) => {
                setMeal(e.target.value as MealType);
                setMealTouched(true);
              }}
            >
              {MEAL_TYPES.map((m) => (
                <option key={m} value={m}>
                  {MEAL_LABELS[m]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <ItemsEditor rows={rows} onChange={setRows} />
        <form className="add-item" onSubmit={addItem} noValidate>
          <label>
            Missing something?
            <input
              maxLength={200}
              placeholder="1 banana"
              value={addText}
              onChange={(e) => setAddText(e.target.value)}
            />
          </label>
          <button type="submit" className="secondary" disabled={adding}>
            {adding ? "Adding..." : "Add item"}
          </button>
        </form>
        <FormError message={addError} />
        <TotalsGrid totals={totals(validItems)} />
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
