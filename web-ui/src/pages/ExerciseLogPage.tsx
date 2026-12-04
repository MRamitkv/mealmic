import { useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ApiError, appApi, errorMessage } from "../api";
import FormError from "../components/FormError";
import VoiceControls from "../components/VoiceControls";
import { MAX_ANSWERS, MAX_ANSWER_LENGTH, type ExerciseConfirmState, type ExerciseLogState } from "../exercise";
import { fromDateTimeLocalValue, toDateTimeLocalValue } from "../meal";
import { appendTranscript } from "../speech";
import { toLocalIso } from "../time";
import type { ExerciseAnswer, ExerciseEstimateResponse } from "../types";
import { useSpeech } from "../useSpeech";

const MAX_TEXT = 500;
type Target = "text" | number; // where the next spoken phrase goes: the description or a question's answer

export default function ExerciseLogPage() {
  const navigate = useNavigate();
  const back = useLocation().state as ExerciseLogState | null;
  const [text, setText] = useState(back?.text ?? "");
  const [whenLocal, setWhenLocal] = useState(() => back?.performedAtLocal ?? toDateTimeLocalValue(new Date()));
  const [questions, setQuestions] = useState<string[]>([]);
  const [replies, setReplies] = useState<string[]>([]);
  const [answered, setAnswered] = useState<ExerciseAnswer[]>([]); // earlier rounds, sent again with the next one
  const [error, setError] = useState<string | null>(null);
  const [needsProfile, setNeedsProfile] = useState(false);
  const [busy, setBusy] = useState(false);
  const [target, setTarget] = useState<Target>("text");
  const formRef = useRef<HTMLFormElement>(null);
  const speech = useSpeech({
    onFinal: (t) => {
      if (target === "text") setText((prev) => appendTranscript(prev, t, MAX_TEXT));
      else setReplies((prev) => prev.map((r, i) => (i === target ? appendTranscript(r, t, MAX_ANSWER_LENGTH) : r)));
    },
  });

  function speakInto(t: Target) {
    setTarget(t);
    speech.start();
  }

  const send = () => formRef.current?.requestSubmit();

  function onTextChange(value: string) {
    setText(value);
    // A new description starts over: earlier questions may no longer apply.
    setQuestions([]);
    setReplies([]);
    setAnswered([]);
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    // Submitting while listening waits for the last words first.
    if (speech.listening) return speech.stopThen(send);
    const trimmed = text.trim();
    if (!trimmed) return setError("Say or type what you did, for example: walked 2 miles, or 30 minutes of yoga.");
    if (questions.length && replies.some((r) => !r.trim())) return setError("Answer each question, so nothing has to be guessed.");
    const when = fromDateTimeLocalValue(whenLocal);
    if (!when) return setError("Choose when you exercised.");
    const answers = [...answered, ...questions.map((q, i) => ({ question: q, answer: replies[i].trim() }))].slice(-MAX_ANSWERS);
    setError(null);
    setNeedsProfile(false);
    setBusy(true);
    try {
      const estimate = await appApi<ExerciseEstimateResponse>("/api/exercise/estimate", {
        method: "POST",
        body: { text: trimmed, answers },
        retry: true, // an estimate saves nothing, so repeating it is safe
      });
      if (estimate.questions.length) {
        setAnswered(answers);
        setQuestions(estimate.questions);
        setReplies(estimate.questions.map(() => ""));
        return;
      }
      const state: ExerciseConfirmState = { estimate, performedAt: toLocalIso(when), performedAtLocal: whenLocal };
      navigate("/exercise/confirm", { state });
    } catch (err) {
      setNeedsProfile(err instanceof ApiError && err.code === "PROFILE_REQUIRED");
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const listeningFor = (t: Target) => speech.listening && target === t;

  return (
    <>
      <h1>Log exercise</h1>
      <form ref={formRef} onSubmit={onSubmit} className="card" noValidate>
        <label>
          What did you do?
          <textarea
            rows={3}
            maxLength={MAX_TEXT}
            placeholder="walked 2 miles, then 3 sets of 15 pushups"
            value={text}
            onChange={(e) => onTextChange(e.target.value)}
          />
          <span className="hint">
            {text.length}/{MAX_TEXT}
          </span>
        </label>
        {speech.supported && (
          <VoiceControls
            listening={listeningFor("text")}
            busyElsewhere={speech.listening}
            interim={speech.interim}
            idleHint="Or tap Speak and say it."
            listeningHint="Listening... take your time. Tap Send when you're done."
            onStart={() => speakInto("text")}
            onStop={speech.stop}
            onSend={send}
          />
        )}
        {questions.length > 0 && (
          <fieldset className="questions">
            <legend>A few details, so nothing is guessed</legend>
            {questions.map((q, i) => (
              <div key={`${i}-${q}`}>
                <label>
                  {q}
                  <input
                    maxLength={MAX_ANSWER_LENGTH}
                    value={replies[i]}
                    onChange={(e) => setReplies((prev) => prev.map((r, j) => (j === i ? e.target.value : r)))}
                  />
                </label>
                {speech.supported && (
                  <VoiceControls
                    listening={listeningFor(i)}
                    busyElsewhere={speech.listening}
                    interim={speech.interim}
                    listeningHint="Listening..."
                    subject={`the answer: ${q}`}
                    onStart={() => speakInto(i)}
                    onStop={speech.stop}
                    onSend={send}
                  />
                )}
              </div>
            ))}
          </fieldset>
        )}
        {speech.error && <p className="error">{speech.error}</p>}
        <label>
          When
          <input type="datetime-local" value={whenLocal} onChange={(e) => setWhenLocal(e.target.value)} />
        </label>
        <FormError message={error} />
        {needsProfile && (
          <p>
            <Link to="/profile">Set up your profile</Link>
          </p>
        )}
        <button type="submit" disabled={busy}>
          {busy ? "Estimating..." : questions.length ? "Send answers" : "Estimate calories burned"}
        </button>
      </form>
      <p className="hint">
        Say it the way you would tell a friend. If something needed for the estimate is missing, such as how long you
        walked, you'll be asked instead of it being guessed. Calories use your profile (age, sex, height, weight).
      </p>
    </>
  );
}
