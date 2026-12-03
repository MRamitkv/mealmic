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
import type { ExerciseEntry } from "../types";

export default function ExerciseConfirmPage() {
  const navigate = useNavigate();
  const state = useLocation().state as ExerciseConfirmState | null;
  const [activity, setActivity] = useState(state?.estimate.activity ?? "");
  const [duration, setDuration] = useState(String(state?.estimate.duration_min ?? ""));
  const [whenLocal, setWhenLocal] = useState(state?.performedAtLocal ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!state) return <Navigate to="/exercise/log" replace />;
  const est = state.estimate;
  const minutes = parseDuration(duration);
  const calories = minutes === null ? null : scaleCalories(est.calories_burned, est.duration_min, minutes);

  function backToLog() {
    const back: ExerciseLogState = { text: est.text, duration, performedAtLocal: whenLocal || state!.performedAtLocal };
    navigate("/exercise/log", { state: back });
  }

  async function save() {
    const name = activity.trim();
    if (!name) return setError("Give the activity a name.");
    if (minutes === null || calories === null) return setError(`Duration must be a whole number of minutes from 1 to ${MAX_DURATION}.`);
    const when = fromDateTimeLocalValue(whenLocal);
    if (!when) return setError("Choose when you exercised.");
    setError(null);
    setBusy(true);
    try {
      const entry = await appApi<ExerciseEntry>("/api/exercise/entries", {
        method: "POST",
        body: {
          raw_text: est.text,
          activity: name,
          duration_min: minutes,
          met: est.met,
          intensity: est.intensity,
          calories_burned: calories,
          performed_at: whenLocal === state!.performedAtLocal ? state!.performedAt : toLocalIso(when),
        },
      });
      navigate(`/exercise${entry.entry_date === toLocalIso(new Date()).slice(0, 10) ? "" : `?date=${entry.entry_date}`}`, {
        replace: true,
        state: { savedId: entry.id },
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
      <section className="card">
        <label>
          Activity
          <input maxLength={100} value={activity} onChange={(e) => setActivity(e.target.value)} />
        </label>
        <div className="row">
          <label>
            Duration (minutes)
            <input inputMode="numeric" value={duration} onChange={(e) => setDuration(e.target.value)} />
          </label>
          <label>
            When
            <input type="datetime-local" value={whenLocal} onChange={(e) => setWhenLocal(e.target.value)} />
          </label>
        </div>
        <dl className="totals">
          <div>
            <dt>Calories burned</dt>
            <dd data-testid="confirm-calories">{calories === null ? "-" : `${calories.toLocaleString()} kcal`}</dd>
          </div>
          <div>
            <dt>Intensity</dt>
            <dd>{INTENSITY_LABELS[est.intensity]}</dd>
          </div>
          <div>
            <dt>MET</dt>
            <dd>{est.met}</dd>
          </div>
        </dl>
        <p className="hint">{EXERCISE_DISCLAIMER}</p>
      </section>
      <FormError message={error} />
      <div className="actions">
        <button type="button" onClick={save} disabled={busy}>
          {busy ? "Saving..." : "Save exercise"}
        </button>
        <button type="button" className="link" onClick={backToLog}>
          Back
        </button>
      </div>
    </>
  );
}
