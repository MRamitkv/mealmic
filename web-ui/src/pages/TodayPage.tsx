import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { appApi, errorMessage } from "../api";
import { useAuth } from "../auth";
import Disclaimer from "../components/Disclaimer";
import { MEAL_LABELS } from "../meal";
import { todayLocal } from "../time";
import type { EntryResponse } from "../types";

// Interim view until slice 3.4 (date picker, targets, progress bars, grouping, edit/delete).
export default function TodayPage() {
  const { user } = useAuth();
  const saved = useLocation().state as { savedId?: string } | null;
  const [entries, setEntries] = useState<EntryResponse[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    appApi<EntryResponse[]>(`/api/food/entries?date=${todayLocal()}`, { signal: controller.signal })
      .then(setEntries)
      .catch((e: unknown) => {
        if (!controller.signal.aborted) setError(errorMessage(e));
      });
    return () => controller.abort();
  }, []);

  return (
    <>
      <h1>Hi, {user?.display_name}</h1>
      {saved?.savedId && (
        <p className="notice" role="status">
          Saved.
        </p>
      )}
      {error && <p className="error">{error}</p>}
      {entries === null && !error && <p className="muted">Loading today...</p>}
      {entries?.length === 0 && (
        <p className="muted">
          Nothing logged today. <Link to="/log">Log a meal</Link>
        </p>
      )}
      {entries && entries.length > 0 && (
        <section className="card">
          <ul className="entries">
            {entries.map((e) => (
              <li key={e.id} className={e.id === saved?.savedId ? "highlight" : undefined}>
                <span className="muted">{MEAL_LABELS[e.meal_type]}</span> {e.raw_text}
                <strong className="num">{e.totals.calories} kcal</strong>
              </li>
            ))}
          </ul>
          <Disclaimer />
        </section>
      )}
    </>
  );
}
