// @vitest-environment jsdom
import { act, cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { TOKEN_KEY } from "../api";
import type { SpeechErrorEventLike, SpeechRecognitionLike, SpeechResultEventLike } from "../speech";
import { json, renderAt } from "../test-utils";
import ExerciseLogPage from "./ExerciseLogPage";

class FakeRecognition implements SpeechRecognitionLike {
  static instances: FakeRecognition[] = [];
  lang = "";
  interimResults = false;
  continuous = false;
  maxAlternatives = 0;
  onresult: ((e: SpeechResultEventLike) => void) | null = null;
  onerror: ((e: SpeechErrorEventLike) => void) | null = null;
  onend: (() => void) | null = null;
  constructor() {
    FakeRecognition.instances.push(this);
  }
  start() {}
  stop() {
    this.onend?.();
  }
  abort() {}
  say(transcript: string) {
    act(() => this.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript } }] }));
  }
}

const latest = () => FakeRecognition.instances[FakeRecognition.instances.length - 1];
const bodyOf = (i: number) => JSON.parse((fetchMock.mock.calls[i][1] as RequestInit).body as string);

let fetchMock: Mock<typeof fetch>;
beforeEach(() => {
  FakeRecognition.instances = [];
  window.SpeechRecognition = FakeRecognition;
  localStorage.setItem(TOKEN_KEY, "tok");
  fetchMock = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
  delete window.SpeechRecognition;
});

describe("ExerciseLogPage voice input", () => {
  it("Send submits the description, then a spoken answer is sent with Send", async () => {
    const user = userEvent.setup();
    fetchMock
      .mockResolvedValueOnce(json(200, { text: "went for a walk", questions: ["How long did you walk?"], activities: [], disclaimer: "" }))
      .mockResolvedValueOnce(json(200, { text: "went for a walk", questions: ["Was it brisk?"], activities: [], disclaimer: "" }));
    renderAt(<ExerciseLogPage />, "/exercise/log");
    await user.click(screen.getByRole("button", { name: "Speak" }));
    latest().say("went for a walk");
    await user.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(bodyOf(0)).toEqual({ text: "went for a walk", answers: [] });

    const answerSpeak = await screen.findByRole("button", { name: "Speak: the answer: How long did you walk?" });
    await user.click(answerSpeak);
    expect((screen.getByRole("button", { name: "Speak" }) as HTMLButtonElement).disabled).toBe(true); // one mic at a time
    latest().say("about 45 minutes");
    await user.click(screen.getByRole("button", { name: "Send: the answer: How long did you walk?" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(bodyOf(1).answers).toEqual([{ question: "How long did you walk?", answer: "about 45 minutes" }]);
  });
});
