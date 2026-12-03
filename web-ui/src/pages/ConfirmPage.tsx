import { useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { appApi, errorMessage } from "../api";
import Disclaimer from "../components/Disclaimer";
import FormError from "../components/FormError";
import ItemsEditor from "../components/ItemsEditor";
import TotalsGrid from "../components/TotalsGrid";
import type { ConfirmState, LogState } from "../draft";
import { rowItem, rowsFromItems, rowsProblem } from "../items";
import { MEAL_LABELS } from "../meal";
import { totals } from "../nutrition";
import { formatWhen } from "../time";
import type { EntryResponse, FoodItem } from "../types";

export default function ConfirmPage() {
  const navigate = useNavigate();
  const state = useLocation().state as ConfirmState | null;
  const [rows, setRows] = useState(() => rowsFromItems(state?.estimate.items ?? []));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!state) return <Navigate to="/log" replace />;
  const draft = state;
  const validItems = rows.map(rowItem).filter((i): i is FoodItem => i !== null);

  function backToLog() {
    const back: LogState = { text: draft.estimate.text, eatenAtLocal: draft.eatenAtLocal, mealType: draft.mealType };
    navigate("/log", { state: back });
  }

  async function save() {
    const problem = rowsProblem(rows);
    if (problem) return setError(problem);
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
        <ItemsEditor rows={rows} onChange={setRows} />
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
