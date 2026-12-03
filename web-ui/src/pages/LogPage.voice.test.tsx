// @vitest-environment jsdom
import { act, cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { SpeechErrorEventLike, SpeechRecognitionLike, SpeechResultEventLike } from "../speech";
import { renderAt } from "../test-utils";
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
  end() {
    act(() => this.onend?.());
  }
}

const textBox = () => screen.getByLabelText(/What did you eat/) as HTMLTextAreaElement;

beforeEach(() => {
  FakeRecognition.instances = [];
});
afterEach(() => {
  cleanup();
  delete window.SpeechRecognition;
  delete window.webkitSpeechRecognition;
});

describe("LogPage voice input", () => {
  it("hides the mic when the browser has no speech recognition", () => {
    renderAt(<LogPage />, "/log");
    expect(screen.queryByRole("button", { name: "Speak" })).toBeNull();
  });

  it("starts en-US, one phrase, with interim results (webkit prefix)", async () => {
    window.webkitSpeechRecognition = FakeRecognition;
    const user = userEvent.setup();
    renderAt(<LogPage />, "/log");
    await user.click(screen.getByRole("button", { name: "Speak" }));
    const rec = FakeRecognition.instances[0];
    expect([rec.lang, rec.interimResults, rec.continuous, rec.started]).toEqual(["en-US", true, false, true]);
    expect(screen.getByRole("button", { name: "Stop" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("shows interim words and appends the final transcript to the typed text", async () => {
    window.SpeechRecognition = FakeRecognition;
    const user = userEvent.setup();
    renderAt(<LogPage />, "/log");
    await user.type(textBox(), "2 eggs");
    await user.click(screen.getByRole("button", { name: "Speak" }));
    const rec = FakeRecognition.instances[0];
    rec.say("and a slice", false);
    expect(screen.getByText("and a slice")).toBeTruthy();
    expect(textBox().value).toBe("2 eggs");
    rec.say("and a slice of toast", true);
    rec.end();
    expect(textBox().value).toBe("2 eggs and a slice of toast");
    expect(screen.getByRole("button", { name: "Speak" })).toBeTruthy();
  });

  it("Stop ends listening", async () => {
    window.SpeechRecognition = FakeRecognition;
    const user = userEvent.setup();
    renderAt(<LogPage />, "/log");
    await user.click(screen.getByRole("button", { name: "Speak" }));
    await user.click(screen.getByRole("button", { name: "Stop" }));
    expect(FakeRecognition.instances[0].stopped).toBe(true);
    expect(screen.getByRole("button", { name: "Speak" })).toBeTruthy();
  });

  it("explains a blocked microphone", async () => {
    window.SpeechRecognition = FakeRecognition;
    const user = userEvent.setup();
    renderAt(<LogPage />, "/log");
    await user.click(screen.getByRole("button", { name: "Speak" }));
    FakeRecognition.instances[0].fail("not-allowed");
    expect(screen.getByText(/Microphone access is blocked/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Speak" })).toBeTruthy();
  });

  it("stops the microphone when leaving the page", async () => {
    window.SpeechRecognition = FakeRecognition;
    const user = userEvent.setup();
    const { unmount } = renderAt(<LogPage />, "/log");
    await user.click(screen.getByRole("button", { name: "Speak" }));
    unmount();
    expect(FakeRecognition.instances[0].aborted).toBe(true);
  });
});
