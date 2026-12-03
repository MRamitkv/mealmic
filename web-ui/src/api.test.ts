// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { ApiError, TOKEN_KEY, request, setUnauthorizedHandler } from "./api";

function jsonResponse(status: number, body?: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

let fetchMock: Mock<typeof fetch>;
let onUnauthorized: Mock<() => void>;

beforeEach(() => {
  localStorage.clear();
  fetchMock = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", fetchMock);
  onUnauthorized = vi.fn<() => void>();
  setUnauthorizedHandler(onUnauthorized);
});

afterEach(() => vi.unstubAllGlobals());

async function caught(p: Promise<unknown>): Promise<ApiError> {
  try {
    await p;
  } catch (e) {
    return e as ApiError;
  }
  throw new Error("expected the request to fail");
}

describe("request", () => {
  it("sends JSON and the stored token", async () => {
    localStorage.setItem(TOKEN_KEY, "tok");
    fetchMock.mockResolvedValue(jsonResponse(200, { ok: true }));
    await expect(request("https://x", "/api/a", { method: "PUT", body: { a: 1 } })).resolves.toEqual({ ok: true });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://x/api/a");
    expect(init.method).toBe("PUT");
    expect(init.body).toBe('{"a":1}');
    expect(init.headers).toEqual({ "Content-Type": "application/json", Authorization: "Bearer tok" });
  });

  it("sends no auth header or content type when not needed", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, {}));
    await request("https://x", "/health");
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(init.headers).toEqual({});
    expect(init.method).toBe("GET");
  });

  it("maps {detail:{code,message}} to ApiError", async () => {
    fetchMock.mockResolvedValue(jsonResponse(409, { detail: { code: "EMAIL_TAKEN", message: "Taken." } }));
    const e = await caught(request("https://x", "/api/auth/register", { method: "POST", body: {} }));
    expect(e).toBeInstanceOf(ApiError);
    expect([e.status, e.code, e.message]).toEqual([409, "EMAIL_TAKEN", "Taken."]);
  });

  it("maps FastAPI 422 lists to VALIDATION_ERROR with the field name", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(422, { detail: [{ loc: ["body", "password"], msg: "Value error, Password must be 8-72 bytes." }] }),
    );
    const e = await caught(request("https://x", "/r", { method: "POST", body: {} }));
    expect([e.code, e.message]).toEqual(["VALIDATION_ERROR", "password: Password must be 8-72 bytes."]);
  });

  it("handles non-JSON error bodies", async () => {
    fetchMock.mockResolvedValue(new Response("Internal Server Error", { status: 500 }));
    const e = await caught(request("https://x", "/r"));
    expect([e.status, e.code]).toEqual([500, "HTTP_ERROR"]);
  });

  it("401 WITHOUT a token (wrong password on login) is a normal error, no logout", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(401, { detail: { code: "INVALID_CREDENTIALS", message: "Invalid email or password." } }),
    );
    const e = await caught(request("https://x", "/api/auth/login", { method: "POST", body: {} }));
    expect(e.code).toBe("INVALID_CREDENTIALS");
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it("401 WITH a token clears it and calls the unauthorized handler", async () => {
    localStorage.setItem(TOKEN_KEY, "expired");
    fetchMock.mockResolvedValue(jsonResponse(401, { detail: { code: "UNAUTHORIZED", message: "Sign in required." } }));
    const e = await caught(request("https://x", "/api/me"));
    expect(e.code).toBe("UNAUTHORIZED");
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
    expect(onUnauthorized).toHaveBeenCalledOnce();
  });

  it("returns undefined for 204", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    await expect(request("https://x", "/d", { method: "DELETE" })).resolves.toBeUndefined();
  });

  it("turns network failures into NETWORK_ERROR", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    const e = await caught(request("https://x", "/r"));
    expect([e.status, e.code]).toEqual([0, "NETWORK_ERROR"]);
  });

  it("rethrows aborts unchanged", async () => {
    const controller = new AbortController();
    controller.abort();
    const abortError = new DOMException("aborted", "AbortError");
    fetchMock.mockRejectedValue(abortError);
    await expect(request("https://x", "/r", { signal: controller.signal })).rejects.toBe(abortError);
  });
});
