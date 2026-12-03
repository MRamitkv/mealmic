import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { appApi, errorMessage } from "../api";
import { MEAL_LABELS, MEAL_TYPES } from "../meal";
import { formatTime } from "../time";
import type { EntryResponse, ExerciseRangeResponse, SummaryResponse } from "../types";
import Disclaimer from "./Disclaimer";
import ProgressBar from "./ProgressBar";
import TotalsGrid from "./TotalsGrid";

type Data = { day: string; summary: SummaryResponse; entries: EntryResponse[] };

export default function DayView({ day, isToday, savedId }: { day: string; isToday: boolean; savedId?: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [burned, setBurned] = useState<{ day: string; kcal: number; min: number } | null>(null);

  // Exercise is optional context: if it fails to load, the food view still works.
  useEffect(() => {
    const controller = new AbortController();
    appApi<ExerciseRangeResponse>(`/api/exercise/summaries?start=${day}&end=${day}`, { signal: controller.signal })
      .then((r) => setBurned({ day, kcal: r.days[0]?.calories_burned ?? 0, min: r.days[0]?.duration_min ?? 0 }))
      .catch(() => setBurned(null));
    return () => controller.abort();
  }, [day]);

  useEffect(() => {
    const controller = new AbortController();
    const opts = { signal: controller.signal };
    Promise.all([
      appApi<SummaryResponse>(`/api/food/summary?date=${day}`, opts),
      appApi<EntryResponse[]>(`/api/food/entries?date=${day}`, opts),
    ])
      .then(([summary, entries]) => {
        setData({ day, summary, entries });
        setError(null);
      })
      .catch((e: unknown) => {
        if (!controller.signal.aborted) setError(errorMessage(e));
      });
    return () => controller.abort();
  }, [day, reload]);

  async function remove(e: EntryResponse) {
    if (!window.confirm(`Delete "${e.raw_text}"? This cannot be undone.`)) return;
    setDeleting(e.id);
    try {
      await appApi<void>(`/api/food/entries/${e.id}`, { method: "DELETE" });
      setNotice("Entry deleted.");
      setReload((n) => n + 1);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setDeleting(null);
    }
  }

  const current = data?.day === day ? data : null; // never show another day's numbers while loading

  return (
    <>
      {savedId && !notice && (
        <p className="notice" role="status">
          Saved.
        </p>
      )}
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {error && <p className="error">Could not load this day: {error}</p>}
      {!current && !error && <p className="muted">Loading...</p>}

      {current && (
        <>
          <section className="card" aria-label="Totals">
            {current.summary.targets ? (
              <>
                <ProgressBar label="Calories" value={current.summary.totals.calories} target={current.summary.targets.calories} unit="kcal" />
                <ProgressBar label="Protein" value={current.summary.totals.protein_g} target={current.summary.targets.protein_g} unit="g" />
                <ProgressBar label="Carbs" value={current.summary.totals.carbs_g} target={current.summary.targets.carbs_g} unit="g" />
                <ProgressBar label="Fat" value={current.summary.totals.fat_g} target={current.summary.targets.fat_g} unit="g" />
              </>
            ) : (
              <>
                <TotalsGrid totals={current.summary.totals} />
                <p className="muted">
                  <Link to="/profile">Set up your profile</Link> to see daily targets.
                </p>
              </>
            )}
            {burned?.day === day && burned.kcal > 0 && (
              <p className="burned" data-testid="burned-line">
                <Link to={isToday ? "/exercise" : `/exercise?date=${day}`}>
                  Burned {burned.kcal.toLocaleString()} kcal from exercise ({burned.min} min)
                </Link>
                <span className="muted">
                  {" "}
                  · Net {(current.summary.totals.calories - burned.kcal).toLocaleString()} kcal
                </span>
              </p>
            )}
            <Disclaimer />
          </section>

          {current.entries.length === 0 ? (
            <p className="muted">
              Nothing logged {isToday ? "today" : "on this day"}.
            </p>
          ) : (
            MEAL_TYPES.map((meal) => {
              const items = current.entries.filter((e) => e.meal_type === meal);
              if (items.length === 0) return null;
              return (
                <section key={meal} className="meal" aria-labelledby={`meal-${meal}`}>
                  <h2 id={`meal-${meal}`}>
                    {MEAL_LABELS[meal]} <span className="muted num">{current.summary.by_meal[meal]} kcal</span>
                  </h2>
                  <ul className="entries">
                    {items.map((e) => (
                      <li key={e.id} className={e.id === savedId ? "highlight" : undefined}>
                        <Link to={`/entries/${e.id}`}>
                          <span className="muted">{formatTime(e.eaten_at)}</span> {e.raw_text}
                        </Link>
                        <strong className="num">{e.totals.calories} kcal</strong>
                        <button
                          type="button"
                          className="icon-btn"
                          onClick={() => remove(e)}
                          disabled={deleting === e.id}
                          aria-label={`Delete ${e.raw_text}`}
                          title="Delete"
                        >
                          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" focusable="false">
                            <path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
                          </svg>
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })
          )}
          <p>
            <Link to="/log" className="button">
              + Log a meal
            </Link>
          </p>
        </>
      )}
    </>
  );
}
