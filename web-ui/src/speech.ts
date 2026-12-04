// Minimal typing for the Web Speech API, which TypeScript's DOM lib does not include.
export type SpeechResultEventLike = {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
};

export type SpeechErrorEventLike = { error: string };

export interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((e: SpeechResultEventLike) => void) | null;
  onerror: ((e: SpeechErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

export type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

declare global {
  interface Window {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  }
}

/** Chrome (desktop and Android) exposes the prefixed name; return null where unsupported. */
export function getSpeechRecognition(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  return window.SpeechRecognition ?? window.webkitSpeechRecognition ?? null;
}

/** Appends a spoken phrase to the typed text with one space between, capped at `max` characters. */
export function appendTranscript(text: string, transcript: string, max = 500): string {
  const spoken = transcript.replace(/\s+/g, " ").trim();
  if (!spoken) return text;
  const base = text.replace(/\s+$/, "");
  return (base ? `${base} ${spoken}` : spoken).slice(0, max);
}

const ERROR_MESSAGES: Record<string, string> = {
  "not-allowed": "Microphone access is blocked. Allow it in your browser's site settings to use voice.",
  "service-not-allowed": "Microphone access is blocked. Allow it in your browser's site settings to use voice.",
  "no-speech": "Didn't catch that. Tap the mic and try again.",
  "audio-capture": "No microphone was found.",
  network: "Voice input needs an internet connection.",
};

/** Errors that end a listening session. Silence ("no-speech") and our own abort only end one run. */
export function isFatalSpeechError(code: string): boolean {
  return code !== "no-speech" && code !== "aborted";
}

export function speechErrorMessage(code: string): string | null {
  if (code === "aborted") return null; // we stopped it ourselves
  return ERROR_MESSAGES[code] ?? "Voice input stopped unexpectedly. You can type instead.";
}
