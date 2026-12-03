import { describe, expect, it } from "vitest";
import { toCsv } from "./csv";

describe("toCsv", () => {
  it("joins rows with CRLF and ends with one", () => {
    expect(toCsv([["a", 1], ["b", 2.5]])).toBe("a,1\r\nb,2.5\r\n");
  });

  it("quotes commas, quotes and newlines", () => {
    expect(toCsv([['eggs, toast', 'say "hi"', "two\nlines"]])).toBe('"eggs, toast","say ""hi""","two\nlines"\r\n');
  });

  it("neutralises spreadsheet formulas in text but not negative numbers", () => {
    expect(toCsv([["=SUM(A1)", "+1", "@x", -5]])).toBe("'=SUM(A1),'+1,'@x,-5\r\n");
  });
});
