import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ApiError, appApi, errorMessage } from "../api";
import FormError from "../components/FormError";
import { EXERCISE_DISCLAIMER, INTENSITY_LABELS, MAX_DURATION, formatMinutes, parseDuration, scaleCalories } from "../exercise";
import { fromDateTimeLocalValue, toDateTimeLocalValue } from "../meal";
import { formatWhen, toLocalIso } from "../time";
import type { ExerciseEntry } from "../types";

type Edit = { text: string; activity: string; duration: string; whenLocal: string };

export default function ExerciseEntryPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [entry, setEntry] = useState<ExerciseEntry | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    appApi<ExerciseEntry>(`/api/exercise/entries/${id}`, { signal: controller.signal })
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
          <Link to="/exercise">Back to Exercise</Link>
        </p>
      </>
    );
  if (loadError) return <p className="error">Could not load this entry: {loadError}</p>;
  if (!entry) return <p className="muted">Loading...</p>;
  const current = entry;
  const backLink = (
    <p>
      <Link to={`/exercise?date=${current.entry_date}`}>‹ Back to day</Link>
    </p>
  );

  /** Only what changed: new text re-estimates on the server, a new duration rescales calories there. */
  function buildUpdate(ed: Edit): Record<string, unknown> | string {
    const body: Record<string, unknown> = {};
    const text = ed.text.trim();
    if (!text) return "Describe the activity.";
    const activity = ed.activity.trim();
    if (!activity) return "Give the activity a name.";
    const minutes = parseDuration(ed.duration);
    if (minutes === null) return `Duration must be a whole number of minutes from 1 to ${MAX_DURATION}.`;
    const when = fromDateTimeLocalValue(ed.whenLocal);
    if (!when) return "Choose when you exercised.";
    if (text !== current.raw_text) body.raw_text = text;
    if (activity !== current.activity) body.activity = activity;
    if (minutes !== current.duration_min) body.duration_min = minutes;
    if (ed.whenLocal !== toDateTimeLocalValue(new Date(current.performed_at))) body.performed_at = toLocalIso(when);
    return body;
  }

  async function save() {
    if (!edit) return;
    const body = buildUpdate(edit);
    if (typeof body === "string") return setError(body);
    if (Object.keys(body).length === 0) return setEdit(null);
    setError(null);
    setBusy(true);
    try {
      setEntry(await appApi<ExerciseEntry>(`/api/exercise/entries/${current.id}`, { method: "PUT", body }));
      setEdit(null);
      setSaved(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm("Delete this exercise? This cannot be undone.")) return;
    setBusy(true);
    try {
      await appApi<void>(`/api/exercise/entries/${current.id}`, { method: "DELETE" });
      navigate(`/exercise?date=${current.entry_date}`, { replace: true });
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  if (edit) {
    const minutes = parseDuration(edit.duration);
    const textChanged = edit.text.trim() !== current.raw_text;
    const preview = minutes === null ? null : scaleCalories(current.calories_burned, current.duration_min, minutes);
    return (
      <>
        {backLink}
        <h1>Edit exercise</h1>
        <section className="card">
          <label>
            Description
            <input maxLength={500} value={edit.text} onChange={(e) => setEdit({ ...edit, text: e.target.value })} />
            {textChanged && <span className="hint">Saving will re-estimate calories burned from this new description.</span>}
          </label>
          <label>
            Activity name
            <input maxLength={100} value={edit.activity} onChange={(e) => setEdit({ ...edit, activity: e.target.value })} />
          </label>
          <div className="row">
            <label>
              Duration (minutes)
              <input inputMode="numeric" value={edit.duration} onChange={(e) => setEdit({ ...edit, duration: e.target.value })} />
            </label>
            <label>
              When
              <input type="datetime-local" value={edit.whenLocal} onChange={(e) => setEdit({ ...edit, whenLocal: e.target.value })} />
            </label>
          </div>
          {!textChanged && (
            <p className="muted">
              Calories burned: <strong>{preview === null ? "-" : `${preview.toLocaleString()} kcal`}</strong>
            </p>
          )}
        </section>
        <FormError message={error} />
        <div className="actions">
          <button type="button" onClick={save} disabled={busy}>
            {busy ? "Saving..." : "Save changes"}
          </button>
          <button type="button" className="link" onClick={() => { setEdit(null); setError(null); }}>
            Cancel
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      {backLink}
      <h1>{current.activity}</h1>
      <p className="muted">
        {formatWhen(current.performed_at)} · “{current.raw_text}”
      </p>
      {saved && (
        <p className="notice" role="status">
          Saved.
        </p>
      )}
      <section className="card">
        <dl className="totals">
          <div>
            <dt>Calories burned</dt>
            <dd>{current.calories_burned.toLocaleString()} kcal</dd>
          </div>
          <div>
            <dt>Duration</dt>
            <dd>{formatMinutes(current.duration_min)}</dd>
          </div>
          <div>
            <dt>Intensity</dt>
            <dd>{INTENSITY_LABELS[current.intensity]}</dd>
          </div>
          <div>
            <dt>MET</dt>
            <dd>{current.met}</dd>
          </div>
        </dl>
        <p className="hint">{EXERCISE_DISCLAIMER}</p>
      </section>
      <FormError message={error} />
      <div className="actions">
        <button
          type="button"
          onClick={() => {
            setEdit({
              text: current.raw_text,
              activity: current.activity,
              duration: String(current.duration_min),
              whenLocal: toDateTimeLocalValue(new Date(current.performed_at)),
            });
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
