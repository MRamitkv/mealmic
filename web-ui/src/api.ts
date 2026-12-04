import { APP_URL, AUTH_URL } from "./config";

export const TOKEN_KEY = "mealmic_token";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

type RequestOptions = {
  method?: string;
  body?: unknown;
  signal?: AbortSignal;
  /** Retry when the service is unreachable or overloaded. Defaults to true except for POST, which may not be safe to repeat. */
  retry?: boolean;
};

export const UNAVAILABLE_MESSAGE = "MealMic isn't available right now. Please try again in a few minutes.";
/** Statuses that mean the service (or something in front of it) is down or overloaded, not that the request is wrong. */
const RETRY_STATUSES = new Set([502, 503, 504]);
/** Waits before each retry; two retries in all. */
let retryDelaysMs = [500, 1500];

/** For tests: retry without waiting. */
export function setRetryDelays(ms: number[]): void {
  retryDelaysMs = ms;
}

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const t = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(t);
      reject(signal!.reason);
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

let unauthorizedHandler: () => void = () => window.location.assign("/login");

/** Called when a request that carried a token comes back 401 (expired or invalid session). */
export function setUnauthorizedHandler(handler: () => void): void {
  unauthorizedHandler = handler;
}

async function toApiError(r: Response): Promise<ApiError> {
  let detail: unknown;
  try {
    detail = ((await r.json()) as { detail?: unknown }).detail;
  } catch {
    detail = undefined;
  }
  if (detail && typeof detail === "object" && !Array.isArray(detail)) {
    const d = detail as { code?: unknown; message?: unknown };
    if (typeof d.code === "string" && typeof d.message === "string") return new ApiError(r.status, d.code, d.message);
  }
  if (Array.isArray(detail) && detail.length > 0) {
    // FastAPI's default 422 body: [{loc, msg, ...}]
    const first = detail[0] as { msg?: unknown; loc?: unknown };
    const field = Array.isArray(first.loc) ? String(first.loc[first.loc.length - 1]) : "";
    const msg = typeof first.msg === "string" ? first.msg.replace(/^Value error, /, "") : "Invalid input.";
    return new ApiError(r.status, "VALIDATION_ERROR", field && field !== "body" ? `${field}: ${msg}` : msg);
  }
  // A gateway or overload page with no API error body: the service itself is not answering.
  if (RETRY_STATUSES.has(r.status)) return new ApiError(r.status, "SERVICE_UNAVAILABLE", UNAVAILABLE_MESSAGE);
  return new ApiError(r.status, "HTTP_ERROR", `Request failed (HTTP ${r.status}).`);
}

export async function request<T>(base: string, path: string, opts: RequestOptions = {}): Promise<T> {
  const token = localStorage.getItem(TOKEN_KEY);
  const headers: Record<string, string> = {};
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;

  const method = opts.method ?? "GET";
  const retry = opts.retry ?? method !== "POST";
  const send = () =>
    fetch(`${base}${path}`, {
      method,
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      signal: opts.signal,
    });

  let r: Response | null = null;
  for (let attempt = 0; ; attempt++) {
    try {
      r = await send();
    } catch (e) {
      if (opts.signal?.aborted) throw e;
      r = null; // unreachable: retry like a 503
    }
    if ((r && !RETRY_STATUSES.has(r.status)) || !retry || attempt >= retryDelaysMs.length) break;
    await wait(retryDelaysMs[attempt], opts.signal);
  }
  if (!r) throw new ApiError(0, "NETWORK_ERROR", `${UNAVAILABLE_MESSAGE} Check your internet connection too.`);

  // Only a request that carried a token means "session expired". A 401 from login itself is a wrong password.
  if (r.status === 401 && token) {
    localStorage.removeItem(TOKEN_KEY);
    unauthorizedHandler();
    throw new ApiError(401, "UNAUTHORIZED", "Your session has expired. Please sign in again.");
  }
  if (!r.ok) throw await toApiError(r);
  if (r.status === 204) return undefined as T;
  return (await r.json()) as T;
}

export const authApi = <T>(path: string, opts?: RequestOptions) => request<T>(AUTH_URL, path, opts);
export const appApi = <T>(path: string, opts?: RequestOptions) => request<T>(APP_URL, path, opts);

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  return e instanceof Error ? e.message : String(e);
}
