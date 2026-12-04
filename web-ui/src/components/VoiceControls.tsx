type Props = {
  listening: boolean;
  interim: string;
  /** Another field is using the mic: Speak is disabled here. */
  busyElsewhere?: boolean;
  /** Text shown next to Speak while idle; omit for none. */
  idleHint?: string;
  /** Text shown while listening, until the first words come in. */
  listeningHint: string;
  /** What the field is, for screen readers ("the answer: How long did you walk?"). */
  subject?: string;
  onStart: () => void;
  onStop: () => void;
  onSend: () => void;
};

/** Speak while idle; Stop (keep the words to edit) and Send (submit them) while listening, with live words. */
export default function VoiceControls(p: Props) {
  const about = p.subject ? `: ${p.subject}` : "";
  if (!p.listening) {
    return (
      <div className="voice">
        <button
          type="button"
          className="secondary"
          disabled={p.busyElsewhere}
          aria-label={p.subject ? `Speak${about}` : undefined}
          onClick={p.onStart}
        >
          Speak
        </button>
        {p.idleHint && <span className="hint">{p.idleHint}</span>}
      </div>
    );
  }
  return (
    <div className="voice listening">
      <span className="live" aria-live="polite">
        <span className="dot" aria-hidden="true" />
        {p.interim || p.listeningHint}
      </span>
      <div className="voice-actions">
        <button type="button" className="secondary" aria-label={p.subject ? `Stop${about}` : undefined} onClick={p.onStop}>
          Stop
        </button>
        <button type="button" aria-label={p.subject ? `Send${about}` : undefined} onClick={p.onSend}>
          Send
        </button>
      </div>
    </div>
  );
}
