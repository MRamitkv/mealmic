import { useEffect, useState } from "react";
import { APP_URL } from "./config";

type HelloState =
  | { status: "loading" }
  | { status: "ok"; data: unknown }
  | { status: "error"; message: string };

export default function App() {
  const [hello, setHello] = useState<HelloState>({ status: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${APP_URL}/api/hello`, { signal: controller.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        setHello({ status: "ok", data: await r.json() });
      })
      .catch((e: unknown) => {
        if (controller.signal.aborted) return;
        setHello({ status: "error", message: e instanceof Error ? e.message : String(e) });
      });
    return () => controller.abort();
  }, []);

  return (
    <main>
      <h1>MealMic</h1>
      <p className="muted">
        app-service: <code>{APP_URL}</code>
      </p>
      {hello.status === "loading" && <p className="muted">Calling /api/hello...</p>}
      {hello.status === "error" && (
        <p className="error">
          Could not reach /api/hello: {hello.message}. Check that app-service is running and that CORS_ORIGINS
          includes this page's origin.
        </p>
      )}
      {hello.status === "ok" && <pre>{JSON.stringify(hello.data, null, 2)}</pre>}
    </main>
  );
}
