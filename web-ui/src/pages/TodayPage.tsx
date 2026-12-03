import { useEffect, useState } from "react";
import { appApi, errorMessage } from "../api";
import { useAuth } from "../auth";
import type { User } from "../types";

// Placeholder until slice 3.4; it proves the stored token works against app-service.
export default function TodayPage() {
  const { user } = useAuth();
  const [me, setMe] = useState<User | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    appApi<User>("/api/me", { signal: controller.signal })
      .then(setMe)
      .catch((e: unknown) => {
        if (!controller.signal.aborted) setError(errorMessage(e));
      });
    return () => controller.abort();
  }, []);

  return (
    <>
      <h1>Hi, {user?.display_name}</h1>
      <p className="muted">Your daily summary arrives in slice 3.4.</p>
      {error && <p className="error">{error}</p>}
      {me && (
        <p className="muted">
          Signed in to app-service as <strong>{me.email}</strong>.
        </p>
      )}
    </>
  );
}
