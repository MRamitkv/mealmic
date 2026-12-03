import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ApiError, appApi, errorMessage } from "../api";
import Disclaimer from "../components/Disclaimer";
import FormError from "../components/FormError";
import ItemsEditor from "../components/ItemsEditor";
import TotalsGrid from "../components/TotalsGrid";
import { rowItem, rowsFromItems, rowsProblem, type ItemRow } from "../items";
import { MEAL_LABELS, MEAL_TYPES, fromDateTimeLocalValue, toDateTimeLocalValue } from "../meal";
import { formatUnit, totals } from "../nutrition";
import { formatWhen, toLocalIso } from "../time";
import type { EntryResponse, FoodItem, MealType } from "../types";

type Edit = { text: string; whenLocal: string; meal: MealType; rows: ItemRow[]; rowsTouched: boolean };

function editFrom(e: EntryResponse): Edit {
  return {
    text: e.raw_text,
    whenLocal: toDateTimeLocalValue(new Date(e.eaten_at)),
    meal: e.meal_type,
    rows: rowsFromItems(e.items),
    rowsTouched: false,
  };
}

export default function EntryPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [entry, setEntry] = useState<EntryResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    appApi<EntryResponse>(`/api/food/entries/${id}`, { signal: controller.signal })
      .then(setEntry)
      .catch((e: unknown) => {
        if (controller.signal.aborted) return;
        if (e instanceof ApiError && (e.code === "ENTRY_NOT_FOUND" || e.status === 422)) setNotFound(true);
        else setLoadError(errorMessage(e));
      });
    return () => controller.abort();
  }, [id]);

  if (notFound)
    return (
      <>
        <h1>Entry not found</h1>
        <p>
          <Link to="/today">Back to Today</Link>
        </p>
      </>
    );
  if (loadError) return <p className="error">Could not load this entry: {loadError}</p>;
  if (!entry) return <p className="muted">Loading...</p>;
  const current = entry;

  /** Only what changed. New text with untouched items lets the server re-estimate. */
  function buildUpdate(ed: Edit): Record<string, unknown> | string {
    const body: Record<string, unknown> = {};
    const text = ed.text.trim();
    if (!text) return "Describe what you ate.";
    if (text.length > 500) return "Keep the description under 500 characters.";
    const when = fromDateTimeLocalValue(ed.whenLocal);
    if (!when) return "Choose when you ate.";
    if (ed.whenLocal !== toDateTimeLocalValue(new Date(current.eaten_at))) body.eaten_at = toLocalIso(when);
    if (ed.meal !== current.meal_type) body.meal_type = ed.meal;
    if (ed.rowsTouched) {
      const problem = rowsProblem(ed.rows);
      if (problem) return problem;
      body.items = ed.rows.map(rowItem);
      if (text !== current.raw_text) body.raw_text = text;
    } else if (text !== current.raw_text) {
      body.raw_text = text;
    }
    return body;
  }

  async function save() {
    if (!edit) return;
    const body = buildUpdate(edit);
    if (typeof body === "string") return setError(body);
    if (Object.keys(body).length === 0) {
      setEdit(null);
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const updated = await appApi<EntryResponse>(`/api/food/entries/${current.id}`, { method: "PUT", body });
      setEntry(updated);
      setEdit(null);
      setSaved(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm("Delete this entry? This cannot be undone.")) return;
    setBusy(true);
    try {
      await appApi<void>(`/api/food/entries/${current.id}`, { method: "DELETE" });
      navigate(`/today?date=${current.entry_date}`, { replace: true });
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  const backLink = (
    <p>
      <Link to={`/today?date=${current.entry_date}`}>‹ Back to day</Link>
    </p>
  );

  if (edit) {
    const previewItems = edit.rows.map(rowItem).filter((i): i is FoodItem => i !== null);
    const textChanged = edit.text.trim() !== current.raw_text;
    return (
      <>
        {backLink}
        <h1>Edit entry</h1>
        <section className="card">
          <label>
            Description
            <textarea rows={2} maxLength={500} value={edit.text} onChange={(e) => setEdit({ ...edit, text: e.target.value })} />
            {textChanged && !edit.rowsTouched && (
              <span className="hint">Saving will re-estimate the items from this new description.</span>
            )}
          </label>
          <div className="row">
            <label>
              When
              <input type="datetime-local" value={edit.whenLocal} onChange={(e) => setEdit({ ...edit, whenLocal: e.target.value })} />
            </label>
            <label>
              Meal
              <select value={edit.meal} onChange={(e) => setEdit({ ...edit, meal: e.target.value as MealType })}>
                {MEAL_TYPES.map((m) => (
                  <option key={m} value={m}>
                    {MEAL_LABELS[m]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <ItemsEditor rows={edit.rows} onChange={(rows) => setEdit({ ...edit, rows, rowsTouched: true })} />
          <TotalsGrid totals={totals(previewItems)} />
          <Disclaimer />
        </section>
        <FormError message={error} />
        <div className="actions">
          <button type="button" onClick={save} disabled={busy}>
            {busy ? "Saving..." : "Save changes"}
          </button>
          <button
            type="button"
            className="link"
            onClick={() => {
              setEdit(null);
              setError(null);
            }}
          >
            Cancel
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      {backLink}
      <h1>{current.raw_text}</h1>
      <p className="muted">
        {MEAL_LABELS[current.meal_type]} · {formatWhen(current.eaten_at)}
      </p>
      {saved && (
        <p className="notice" role="status">
          Saved.
        </p>
      )}
      <section className="card">
        <ul className="entries">
          {current.items.map((it, i) => (
            <li key={i}>
              {it.name} <span className="muted">{it.quantity} {formatUnit(it.unit, it.quantity)}</span>
              <strong className="num">{it.nutrients.calories} kcal</strong>
            </li>
          ))}
        </ul>
        <TotalsGrid totals={current.totals} />
        <Disclaimer />
      </section>
      <FormError message={error} />
      <div className="actions">
        <button
          type="button"
          onClick={() => {
            setEdit(editFrom(current));
            setSaved(false);
          }}
          disabled={busy}
        >
          Edit
        </button>
        <button type="button" className="danger" onClick={remove} disabled={busy}>
          Delete
        </button>
      </div>
    </>
  );
}
