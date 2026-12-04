import { useRef, useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { appApi, errorMessage } from "../api";
import FormError from "../components/FormError";
import VoiceControls from "../components/VoiceControls";
import type { ConfirmState, LogState } from "../draft";
import { MEAL_LABELS, MEAL_TYPES, fromDateTimeLocalValue, mealTypeForHour, toDateTimeLocalValue } from "../meal";
import { appendTranscript } from "../speech";
import { toLocalIso } from "../time";
import type { EstimateResponse, MealType } from "../types";
import { useSpeech } from "../useSpeech";

const MAX_TEXT = 500;

export default function LogPage() {
  const navigate = useNavigate();
  const back = useLocation().state as LogState | null;
  const [text, setText] = useState(back?.text ?? "");
  // Lazy initial values: read the clock once, not on every render.
  const [eatenAtLocal, setEatenAtLocal] = useState(() => back?.eatenAtLocal ?? toDateTimeLocalValue(new Date()));
  const [mealType, setMealType] = useState<MealType>(() => back?.mealType ?? mealTypeForHour(new Date().getHours()));
  const [mealTouched, setMealTouched] = useState(back !== null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const speech = useSpeech({ onFinal: (t) => setText((prev) => appendTranscript(prev, t, MAX_TEXT)) });

  function onTimeChange(value: string) {
    setEatenAtLocal(value);
    const d = fromDateTimeLocalValue(value);
    if (d && !mealTouched) setMealType(mealTypeForHour(d.getHours())); // auto-fill until the user picks one
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    // Submitting while listening waits for the last words first.
    if (speech.listening) return speech.stopThen(() => formRef.current?.requestSubmit());
    const trimmed = text.trim();
    if (!trimmed) {
      setError("Describe what you ate, for example: 2 eggs and a slice of toast.");
      return;
    }
    const when = fromDateTimeLocalValue(eatenAtLocal);
    if (!when) {
      setError("Choose when you ate.");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const estimate = await appApi<EstimateResponse>("/api/food/estimate", { method: "POST", body: { text: trimmed }, retry: true });
      const state: ConfirmState = { estimate, eatenAt: toLocalIso(when), eatenAtLocal, mealType };
      navigate("/confirm", { state });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h1>Log a meal</h1>
      <form ref={formRef} onSubmit={onSubmit} className="card" noValidate>
        <label>
          What did you eat?
          <textarea
            rows={3}
            maxLength={MAX_TEXT}
            placeholder="2 eggs and a slice of toast"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <span className="hint">
            {text.length}/{MAX_TEXT}
          </span>
        </label>
        {speech.supported && (
          <VoiceControls
            listening={speech.listening}
            interim={speech.interim}
            idleHint="Or tap Speak and say it."
            listeningHint="Listening... take your time. Tap Send when you're done."
            onStart={speech.start}
            onStop={speech.stop}
            onSend={() => formRef.current?.requestSubmit()}
          />
        )}
        {speech.error && <p className="error">{speech.error}</p>}
        <div className="row">
          <label>
            When
            <input type="datetime-local" value={eatenAtLocal} onChange={(e) => onTimeChange(e.target.value)} />
          </label>
          <label>
            Meal
            <select
              value={mealType}
              onChange={(e) => {
                setMealType(e.target.value as MealType);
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
        <FormError message={error} />
        <button type="submit" disabled={busy}>
          {busy ? "Estimating..." : "Estimate nutrition"}
        </button>
      </form>
    </>
  );
}
