import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ApiError, appApi, errorMessage } from "../api";
import FormError from "../components/FormError";
import { MAX_DURATION, parseDuration, type ExerciseConfirmState, type ExerciseLogState } from "../exercise";
import { fromDateTimeLocalValue, toDateTimeLocalValue } from "../meal";
import { toLocalIso } from "../time";
import type { ExerciseEstimateResponse } from "../types";

export default function ExerciseLogPage() {
  const navigate = useNavigate();
  const back = useLocation().state as ExerciseLogState | null;
  const [text, setText] = useState(back?.text ?? "");
  const [duration, setDuration] = useState(back?.duration ?? "");
  const [whenLocal, setWhenLocal] = useState(() => back?.performedAtLocal ?? toDateTimeLocalValue(new Date()));
  const [error, setError] = useState<string | null>(null);
  const [needsProfile, setNeedsProfile] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return setError("Describe the activity, for example: brisk walk or swimming laps.");
    const minutes = parseDuration(duration);
    if (minutes === null) return setError(`Duration must be a whole number of minutes from 1 to ${MAX_DURATION}.`);
    const when = fromDateTimeLocalValue(whenLocal);
    if (!when) return setError("Choose when you exercised.");
    setError(null);
    setNeedsProfile(false);
    setBusy(true);
    try {
      const estimate = await appApi<ExerciseEstimateResponse>("/api/exercise/estimate", {
        method: "POST",
        body: { text: trimmed, duration_min: minutes },
      });
      const state: ExerciseConfirmState = { estimate, performedAt: toLocalIso(when), performedAtLocal: whenLocal };
      navigate("/exercise/confirm", { state });
    } catch (err) {
      setNeedsProfile(err instanceof ApiError && err.code === "PROFILE_REQUIRED");
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h1>Log exercise</h1>
      <form onSubmit={onSubmit} className="card" noValidate>
        <label>
          What did you do?
          <input maxLength={500} placeholder="brisk walk, swimming laps, weight training..." value={text} onChange={(e) => setText(e.target.value)} />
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
        <FormError message={error} />
        {needsProfile && (
          <p>
            <Link to="/profile">Set up your profile</Link>
          </p>
        )}
        <button type="submit" disabled={busy}>
          {busy ? "Estimating..." : "Estimate calories burned"}
        </button>
      </form>
      <p className="hint">Calories burned are estimated from the activity, its duration and your profile (age, sex, height, weight).</p>
    </>
  );
}
