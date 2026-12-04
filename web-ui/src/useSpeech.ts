import { useCallback, useEffect, useRef, useState } from "react";
import { getSpeechRecognition, isFatalSpeechError, speechErrorMessage, type SpeechRecognitionLike } from "./speech";

type Options = { onFinal: (transcript: string) => void };

/** Runs in a row that hear nothing before listening gives up (Chrome ends a silent run after about 8 s). */
export const MAX_SILENT_RUNS = 4;
/** How long to wait for the browser to deliver the last words after stop() before giving up on them. */
const STOP_TIMEOUT_MS = 2000;

/**
 * Speech recognition that keeps listening until the user taps Stop or Send.
 *
 * Each browser run is one phrase (`continuous = false`), which ends at a pause; we start a new run right away,
 * so a pause to think does not end the session. One-phrase runs avoid Chrome on Android repeating earlier
 * words in continuous mode.
 */
export function useSpeech({ onFinal }: Options) {
  const [supported] = useState(() => getSpeechRecognition() !== null);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState<string | null>(null);
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const wantRef = useRef(false); // true from start() until stop(), a fatal error, or too long a silence
  const interimRef = useRef("");
  const silentRunsRef = useRef(0);
  const stopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onFinalRef = useRef(onFinal);
  const afterStopRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    onFinalRef.current = onFinal;
  }, [onFinal]);

  const finish = useCallback(() => {
    if (stopTimerRef.current) clearTimeout(stopTimerRef.current);
    stopTimerRef.current = null;
    wantRef.current = false;
    recRef.current = null;
    interimRef.current = "";
    setInterim("");
    setListening(false);
  }, []);

  const run = useCallback(function runOnce() {
    const Ctor = getSpeechRecognition();
    if (!Ctor) return finish();
    const rec = new Ctor();
    let heard = false;
    rec.lang = "en-US";
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    rec.onresult = (e) => {
      let partial = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) onFinalRef.current(r[0].transcript);
        else partial += r[0].transcript;
      }
      heard = true;
      interimRef.current = partial;
      setInterim(partial);
    };
    rec.onerror = (e) => {
      if (!isFatalSpeechError(e.error)) return; // silence or our own abort: the onend handler decides
      wantRef.current = false;
      setError(speechErrorMessage(e.error));
    };
    rec.onend = () => {
      if (recRef.current !== rec) return; // a run we already gave up on
      // Words still pending when the run ended (for example on stop) are kept, not lost.
      if (interimRef.current.trim()) onFinalRef.current(interimRef.current);
      interimRef.current = "";
      setInterim("");
      silentRunsRef.current = heard ? 0 : silentRunsRef.current + 1;
      if (wantRef.current && silentRunsRef.current >= MAX_SILENT_RUNS) {
        wantRef.current = false;
        setError("Stopped listening after a long pause. Tap Speak to go on.");
      }
      if (wantRef.current) runOnce();
      else finish();
    };
    recRef.current = rec;
    try {
      rec.start();
    } catch {
      setError("Could not start voice input. You can type instead.");
      finish();
    }
  }, [finish]);

  useEffect(
    () => () => {
      // Stop the mic if the page goes away.
      wantRef.current = false;
      if (stopTimerRef.current) clearTimeout(stopTimerRef.current);
      const rec = recRef.current;
      recRef.current = null;
      rec?.abort();
    },
    [],
  );

  const start = useCallback(() => {
    if (!getSpeechRecognition() || wantRef.current) return;
    wantRef.current = true;
    silentRunsRef.current = 0;
    interimRef.current = "";
    setError(null);
    setInterim("");
    setListening(true);
    run();
  }, [run]);

  const stop = useCallback(() => {
    const rec = recRef.current;
    wantRef.current = false;
    if (!rec) return;
    // If the browser never reports the end, keep what was heard and finish anyway.
    stopTimerRef.current = setTimeout(() => {
      if (recRef.current !== rec) return;
      if (interimRef.current.trim()) onFinalRef.current(interimRef.current);
      rec.abort();
      finish();
    }, STOP_TIMEOUT_MS);
    rec.stop();
  }, [finish]);

  // Runs after the render that ends listening, so the last words are already in the caller's state.
  useEffect(() => {
    const then = afterStopRef.current;
    if (listening || !then) return;
    afterStopRef.current = null;
    then();
  }, [listening]);

  /** Stops listening, waits for the last words, then calls `then` (for example to submit the form). */
  const stopThen = useCallback(
    (then: () => void) => {
      if (!recRef.current) return then();
      afterStopRef.current = then;
      stop();
    },
    [stop],
  );

  return { supported, listening, interim, error, start, stop, stopThen };
}
