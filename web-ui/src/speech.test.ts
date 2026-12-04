import { describe, expect, it } from "vitest";
import { appendTranscript, isFatalSpeechError, speechErrorMessage } from "./speech";

describe("isFatalSpeechError", () => {
  it("keeps listening through silence and our own abort", () => {
    expect(isFatalSpeechError("no-speech")).toBe(false);
    expect(isFatalSpeechError("aborted")).toBe(false);
    expect(isFatalSpeechError("not-allowed")).toBe(true);
    expect(isFatalSpeechError("network")).toBe(true);
  });
});

describe("appendTranscript", () => {
  it.each([
    ["", "two eggs", "two eggs"],
    ["2 eggs", "and toast", "2 eggs and toast"],
    ["2 eggs  ", "  and   toast ", "2 eggs and toast"],
    ["2 eggs", "   ", "2 eggs"],
  ])("%j + %j -> %j", (text, spoken, expected) => {
    expect(appendTranscript(text, spoken)).toBe(expected);
  });

  it("caps the result at the max length", () => {
    expect(appendTranscript("a".repeat(495), "bbbbbbbbbb")).toHaveLength(500);
  });
});

describe("speechErrorMessage", () => {
  it("is silent for our own abort", () => {
    expect(speechErrorMessage("aborted")).toBeNull();
  });

  it("explains permission and silence", () => {
    expect(speechErrorMessage("not-allowed")).toContain("blocked");
    expect(speechErrorMessage("no-speech")).toContain("Didn't catch that");
    expect(speechErrorMessage("weird")).toContain("type instead");
  });
});
