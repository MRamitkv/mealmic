import { useEffect, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { appApi, errorMessage } from "../api";
import Disclaimer from "../components/Disclaimer";
import ProgressBar from "../components/ProgressBar";
import TotalsGrid from "../components/TotalsGrid";
import { MEAL_LABELS, MEAL_TYPES } from "../meal";
import { addDays, formatDay, formatTime, isValidDay, todayLocal } from "../time";
import type { EntryResponse, SummaryResponse } from "../types";

type Data = { day: string; summary: SummaryResponse; entries: EntryResponse[] };

export default function TodayPage() {
  const [params, setParams] = useSearchParams();
  const saved = useLocation().state as { savedId?: string } | null;
  const raw = params.get("date");
  const day = isValidDay(raw) ? raw : todayLocal();
  const today = todayLocal();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);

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
  }, [day]);

  const go = (d: string) => setParams(d === today ? {} : { date: d });
  const current = data?.day === day ? data : null; // never show another day's numbers while loading

  return (
    <>
      <div className="day-nav">
        <button type="button" className="link" onClick={() => go(addDays(day, -1))} aria-label="Previous day">
          ‹ Prev
        </button>
        <h1>{day === today ? "Today" : formatDay(day)}</h1>
        <button type="button" className="link" onClick={() => go(addDays(day, 1))} aria-label="Next day">
          Next ›
        </button>
        <label className="date-pick">
          <span className="visually-hidden">Date</span>
          <input type="date" value={day} onChange={(e) => isValidDay(e.target.value) && go(e.target.value)} />
        </label>
        {day !== today && (
          <button type="button" className="link" onClick={() => go(today)}>
            Today
          </button>
        )}
      </div>

      {saved?.savedId && (
        <p className="notice" role="status">
          Saved.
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
            <Disclaimer />
          </section>

          {current.entries.length === 0 ? (
            <p className="muted">
              Nothing logged {day === today ? "today" : "on this day"}. <Link to="/log">Log a meal</Link>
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
                      <li key={e.id} className={e.id === saved?.savedId ? "highlight" : undefined}>
                        <Link to={`/entries/${e.id}`}>
                          <span className="muted">{formatTime(e.eaten_at)}</span> {e.raw_text}
                        </Link>
                        <strong className="num">{e.totals.calories} kcal</strong>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })
          )}
          <p>
            <Link to="/log">+ Log a meal</Link>
          </p>
        </>
      )}
    </>
  );
}
