import { useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { appApi, errorMessage } from "../api";
import FormError from "../components/FormError";
import {
  EXERCISE_DISCLAIMER,
  INTENSITY_LABELS,
  MAX_DURATION,
  parseDuration,
  scaleCalories,
  type ExerciseConfirmState,
  type ExerciseLogState,
} from "../exercise";
import { fromDateTimeLocalValue } from "../meal";
import { toLocalIso } from "../time";
import type { EstimatedActivity, ExerciseEntry } from "../types";

type Row = { original: EstimatedActivity; name: string; duration: string };

export default function ExerciseConfirmPage() {
  const navigate = useNavigate();
  const state = useLocation().state as ExerciseConfirmState | null;
  const [rows, setRows] = useState<Row[]>(
    () => state?.estimate.activities.map((a) => ({ original: a, name: a.activity, duration: String(a.duration_min) })) ?? [],
  );
  const [whenLocal, setWhenLocal] = useState(state?.performedAtLocal ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!state || state.estimate.activities.length === 0) return <Navigate to="/exercise/log" replace />;
  const est = state.estimate;
  // Calories always scale from the ORIGINAL estimate, so editing back and forth does not drift.
  const calories = rows.map((r) => {
    const minutes = parseDuration(r.duration);
    return minutes === null ? null : scaleCalories(r.original.calories_burned, r.original.duration_min, minutes);
  });
  const total = calories.every((c) => c !== null) ? calories.reduce<number>((s, c) => s + (c ?? 0), 0) : null;

  function update(i: number, patch: Partial<Row>) {
    setRows((prev) => prev.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  }

  function backToLog() {
    const back: ExerciseLogState = { text: est.text, performedAtLocal: whenLocal || state!.performedAtLocal };
    navigate("/exercise/log", { state: back });
  }

  async function save() {
    if (rows.length === 0) return setError("Nothing to save. Go back and describe your exercise.");
    if (rows.some((r) => !r.name.trim())) return setError("Give each activity a name.");
    if (calories.some((c) => c === null)) return setError(`Duration must be a whole number of minutes from 1 to ${MAX_DURATION}.`);
    const when = fromDateTimeLocalValue(whenLocal);
    if (!when) return setError("Choose when you exercised.");
    const performedAt = whenLocal === state!.performedAtLocal ? state!.performedAt : toLocalIso(when);
    setError(null);
    setBusy(true);
    try {
      const saved = await appApi<ExerciseEntry[]>("/api/exercise/entries/batch", {
        method: "POST",
        body: {
          entries: rows.map((r, i) => ({
            raw_text: est.text,
            activity: r.name.trim(),
            duration_min: parseDuration(r.duration),
            met: r.original.met,
            intensity: r.original.intensity,
            calories_burned: calories[i],
            performed_at: performedAt,
          })),
        },
      });
      const day = saved[0].entry_date;
      navigate(`/exercise${day === toLocalIso(new Date()).slice(0, 10) ? "" : `?date=${day}`}`, {
        replace: true,
        state: { savedId: saved[0].id },
      });
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <>
      <h1>Confirm exercise</h1>
      <p className="muted">“{est.text}”</p>
      {rows.map((r, i) => (
        <section className="card" key={i} data-testid="activity">
          <label>
            Activity
            <input maxLength={100} value={r.name} onChange={(e) => update(i, { name: e.target.value })} />
          </label>
          <label>
            Duration (minutes)
            <input inputMode="numeric" value={r.duration} onChange={(e) => update(i, { duration: e.target.value })} />
          </label>
          <dl className="totals">
            <div>
              <dt>Calories burned</dt>
              <dd data-testid="activity-calories">{calories[i] === null ? "-" : `${calories[i]!.toLocaleString()} kcal`}</dd>
            </div>
            <div>
              <dt>Intensity</dt>
              <dd>{INTENSITY_LABELS[r.original.intensity]}</dd>
            </div>
            <div>
              <dt>MET</dt>
              <dd>{r.original.met}</dd>
            </div>
          </dl>
          {r.original.assumptions.length > 0 && (
            <div className="assumptions">
              <p className="hint">The AI assumed:</p>
              <ul>
                {r.original.assumptions.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
              <p className="hint">If that's wrong, change the duration, or go Back and say it more precisely.</p>
            </div>
          )}
          {rows.length > 1 && (
            <button type="button" className="link" onClick={() => setRows((prev) => prev.filter((_, j) => j !== i))}>
              Remove this activity
            </button>
          )}
        </section>
      ))}
      <section className="card">
        <label>
          When
          <input type="datetime-local" value={whenLocal} onChange={(e) => setWhenLocal(e.target.value)} />
        </label>
        {rows.length > 1 && (
          <p>
            Total: <strong data-testid="confirm-calories">{total === null ? "-" : `${total.toLocaleString()} kcal`}</strong>
          </p>
        )}
        <p className="hint">{EXERCISE_DISCLAIMER}</p>
      </section>
      <FormError message={error} />
      <div className="actions">
        <button type="button" onClick={save} disabled={busy}>
          {busy ? "Saving..." : rows.length > 1 ? `Save ${rows.length} activities` : "Save exercise"}
        </button>
        <button type="button" className="link" onClick={backToLog}>
          Back
        </button>
      </div>
    </>
  );
}
