import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { appApi, errorMessage } from "../api";
import { EXERCISE_DISCLAIMER, INTENSITY_LABELS, formatMinutes } from "../exercise";
import { formatTime } from "../time";
import type { ExerciseEntry } from "../types";

type Data = { day: string; entries: ExerciseEntry[] };

export default function ExerciseDayView({ day, isToday, savedId }: { day: string; isToday: boolean; savedId?: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    appApi<ExerciseEntry[]>(`/api/exercise/entries?date=${day}`, { signal: controller.signal })
      .then((entries) => {
        setData({ day, entries });
        setError(null);
      })
      .catch((e: unknown) => {
        if (!controller.signal.aborted) setError(errorMessage(e));
      });
    return () => controller.abort();
  }, [day, reload]);

  async function remove(e: ExerciseEntry) {
    if (!window.confirm(`Delete "${e.activity}"? This cannot be undone.`)) return;
    setDeleting(e.id);
    try {
      await appApi<void>(`/api/exercise/entries/${e.id}`, { method: "DELETE" });
      setNotice("Entry deleted.");
      setReload((n) => n + 1);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setDeleting(null);
    }
  }

  const current = data?.day === day ? data : null;
  const burned = current?.entries.reduce((s, e) => s + e.calories_burned, 0) ?? 0;
  const minutes = current?.entries.reduce((s, e) => s + e.duration_min, 0) ?? 0;

  return (
    <>
      {(notice || savedId) && (
        <p className="notice" role="status">
          {notice ?? "Saved."}
        </p>
      )}
      {error && <p className="error">Could not load this day: {error}</p>}
      {!current && !error && <p className="muted">Loading...</p>}
      {current && (
        <>
          <section className="card" aria-label="Totals">
            <dl className="totals">
              <div>
                <dt>Calories burned</dt>
                <dd data-testid="burned">{burned.toLocaleString()} kcal</dd>
              </div>
              <div>
                <dt>Active time</dt>
                <dd>{formatMinutes(minutes)}</dd>
              </div>
              <div>
                <dt>Activities</dt>
                <dd>{current.entries.length}</dd>
              </div>
            </dl>
            <p className="hint">{EXERCISE_DISCLAIMER}</p>
          </section>
          {current.entries.length === 0 ? (
            <p className="muted">No exercise logged {isToday ? "today" : "on this day"}.</p>
          ) : (
            <ul className="entries">
              {current.entries.map((e) => (
                <li key={e.id} className={e.id === savedId ? "highlight" : undefined}>
                  <Link to={`/exercise/entries/${e.id}`}>
                    <span className="muted">{formatTime(e.performed_at)}</span> {e.activity}{" "}
                    <span className="muted">
                      · {formatMinutes(e.duration_min)} · {INTENSITY_LABELS[e.intensity]}
                    </span>
                  </Link>
                  <strong className="num">{e.calories_burned} kcal</strong>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => remove(e)}
                    disabled={deleting === e.id}
                    aria-label={`Delete ${e.activity}`}
                    title="Delete"
                  >
                    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" focusable="false">
                      <path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
                    </svg>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p>
            <Link to="/exercise/log" className="button">
              + Log exercise
            </Link>
          </p>
        </>
      )}
    </>
  );
}
