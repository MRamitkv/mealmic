// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { ApiError, TOKEN_KEY, UNAVAILABLE_MESSAGE, request, setUnauthorizedHandler } from "./api";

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

  it("turns HTML 502/503/504 pages into the 'not available' message", async () => {
    fetchMock.mockImplementation(async () => new Response("<html>Service Unavailable</html>", { status: 503 }));
    const e = await caught(request("https://x", "/r"));
    expect([e.status, e.code, e.message]).toEqual([503, "SERVICE_UNAVAILABLE", UNAVAILABLE_MESSAGE]);
  });
});

describe("retries", () => {
  it("retries a GET twice on 503 and network errors, then succeeds", async () => {
    fetchMock
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(new Response("down", { status: 503 }))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true }));
    await expect(request("https://x", "/r")).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("gives up after three attempts with the 'not available' message", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    const e = await caught(request("https://x", "/r"));
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(e.code).toBe("NETWORK_ERROR");
    expect(e.message).toContain(UNAVAILABLE_MESSAGE);
  });

  it("keeps the server's own message for a structured 502 after retrying", async () => {
    fetchMock.mockImplementation(async () =>
      jsonResponse(502, { detail: { code: "AI_UNAVAILABLE", message: "Couldn't estimate nutrition right now." } }),
    );
    const e = await caught(request("https://x", "/api/food/estimate", { method: "POST", body: {}, retry: true }));
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect([e.code, e.message]).toEqual(["AI_UNAVAILABLE", "Couldn't estimate nutrition right now."]);
  });

  it("does not retry a POST unless asked, since it may have been saved", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    const e = await caught(request("https://x", "/api/food/entries", { method: "POST", body: {} }));
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(e.code).toBe("NETWORK_ERROR");
  });

  it.each([400, 404, 422, 429, 500])("does not retry HTTP %i", async (status) => {
    fetchMock.mockImplementation(async () => jsonResponse(status, { detail: { code: "X", message: "x" } }));
    await caught(request("https://x", "/r"));
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("stops retrying when the request is aborted", async () => {
    const controller = new AbortController();
    fetchMock.mockImplementation(async () => {
      controller.abort();
      return new Response("down", { status: 503 });
    });
    await expect(request("https://x", "/r", { signal: controller.signal })).rejects.toBeDefined();
    expect(fetchMock).toHaveBeenCalledOnce();
  });
});
