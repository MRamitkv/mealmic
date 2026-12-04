// @vitest-environment jsdom
import { act, cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { TOKEN_KEY } from "../api";
import { emptyNutrients } from "../nutrition";
import type { SpeechErrorEventLike, SpeechRecognitionLike, SpeechResultEventLike } from "../speech";
import { json, renderAt } from "../test-utils";
import { MAX_SILENT_RUNS } from "../useSpeech";
import LogPage from "./LogPage";

class FakeRecognition implements SpeechRecognitionLike {
  static instances: FakeRecognition[] = [];
  lang = "";
  interimResults = false;
  continuous = true;
  maxAlternatives = 0;
  onresult: ((e: SpeechResultEventLike) => void) | null = null;
  onerror: ((e: SpeechErrorEventLike) => void) | null = null;
  onend: (() => void) | null = null;
  started = false;
  stopped = false;
  aborted = false;
  constructor() {
    FakeRecognition.instances.push(this);
  }
  start() {
    this.started = true;
  }
  stop() {
    this.stopped = true;
    this.onend?.();
  }
  abort() {
    this.aborted = true;
  }
  // test helpers
  say(transcript: string, isFinal: boolean) {
    act(() => this.onresult?.({ resultIndex: 0, results: [{ isFinal, 0: { transcript } }] }));
  }
  fail(error: string) {
    act(() => {
      this.onerror?.({ error });
      this.onend?.();
    });
  }
  /** The browser ends the run on its own, as it does at a pause. */
  end() {
    act(() => this.onend?.());
  }
}

const latest = () => FakeRecognition.instances[FakeRecognition.instances.length - 1];
const textBox = () => screen.getByLabelText(/What did you eat/) as HTMLTextAreaElement;
const button = (name: string) => screen.getByRole("button", { name });

let fetchMock: Mock<typeof fetch>;
beforeEach(() => {
  FakeRecognition.instances = [];
  localStorage.setItem(TOKEN_KEY, "tok");
  fetchMock = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
  delete window.SpeechRecognition;
  delete window.webkitSpeechRecognition;
});

async function startSpeaking() {
  const user = userEvent.setup();
  renderAt(<LogPage />, "/log");
  await user.click(button("Speak"));
  return user;
}

describe("LogPage voice input", () => {
  it("hides the mic when the browser has no speech recognition", () => {
    renderAt(<LogPage />, "/log");
    expect(screen.queryByRole("button", { name: "Speak" })).toBeNull();
  });

  it("starts en-US, one phrase, with interim results, and offers Stop and Send (webkit prefix)", async () => {
    window.webkitSpeechRecognition = FakeRecognition;
    await startSpeaking();
    const rec = latest();
    expect([rec.lang, rec.interimResults, rec.continuous, rec.started]).toEqual(["en-US", true, false, true]);
    expect(button("Stop")).toBeTruthy();
    expect(button("Send")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Speak" })).toBeNull();
  });

  it("keeps listening through a pause and appends each phrase to the typed text", async () => {
    window.SpeechRecognition = FakeRecognition;
    const user = userEvent.setup();
    renderAt(<LogPage />, "/log");
    await user.type(textBox(), "2 eggs");
    await user.click(button("Speak"));
    latest().say("and a slice", false);
    expect(screen.getByText("and a slice")).toBeTruthy(); // live words
    expect(textBox().value).toBe("2 eggs");
    latest().say("and a slice of toast", true);
    latest().end(); // the browser stops at the pause
    expect(FakeRecognition.instances).toHaveLength(2); // ... and we start listening again
    expect(latest().started).toBe(true);
    latest().say("with butter", true);
    latest().end();
    expect(textBox().value).toBe("2 eggs and a slice of toast with butter");
    expect(button("Send")).toBeTruthy();
  });

  it("Stop ends listening and keeps words not yet final, for editing", async () => {
    window.SpeechRecognition = FakeRecognition;
    const user = await startSpeaking();
    latest().say("a bowl of oatmeal", false);
    await user.click(button("Stop"));
    expect(latest().stopped).toBe(true);
    expect(textBox().value).toBe("a bowl of oatmeal");
    expect(button("Speak")).toBeTruthy();
    expect(FakeRecognition.instances).toHaveLength(1); // no restart after Stop
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("Send stops listening and estimates with every word said", async () => {
    window.SpeechRecognition = FakeRecognition;
    fetchMock.mockResolvedValueOnce(
      json(200, { text: "x", items: [], totals: emptyNutrients(), disclaimer: "d" }),
    );
    const user = await startSpeaking();
    latest().say("2 eggs", true);
    latest().end();
    latest().say("and toast", false);
    await user.click(button("Send"));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/api\/food\/estimate$/);
    expect(JSON.parse(init.body as string)).toEqual({ text: "2 eggs and toast" });
  });

  it("gives up after a long silence", async () => {
    window.SpeechRecognition = FakeRecognition;
    await startSpeaking();
    for (let i = 0; i < MAX_SILENT_RUNS; i++) latest().fail("no-speech");
    expect(FakeRecognition.instances).toHaveLength(MAX_SILENT_RUNS);
    expect(screen.getByText(/Stopped listening after a long pause/)).toBeTruthy();
    expect(button("Speak")).toBeTruthy();
  });

  it("explains a blocked microphone and does not retry", async () => {
    window.SpeechRecognition = FakeRecognition;
    await startSpeaking();
    latest().fail("not-allowed");
    expect(screen.getByText(/Microphone access is blocked/)).toBeTruthy();
    expect(FakeRecognition.instances).toHaveLength(1);
    expect(button("Speak")).toBeTruthy();
  });

  it("stops the microphone when leaving the page", async () => {
    window.SpeechRecognition = FakeRecognition;
    const user = userEvent.setup();
    const { unmount } = renderAt(<LogPage />, "/log");
    await user.click(button("Speak"));
    unmount();
    expect(FakeRecognition.instances[0].aborted).toBe(true);
  });
});
