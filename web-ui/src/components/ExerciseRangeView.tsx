import { useEffect, useState } from "react";
import { appApi, errorMessage } from "../api";
import { downloadCsv } from "../csv";
import { EXERCISE_DISCLAIMER, EXERCISE_METRICS, exerciseCsv, formatMinutes, type ExerciseMetric } from "../exercise";
import { monthRange, weekRange } from "../history";
import { formatDay } from "../time";
import type { ExerciseRangeResponse } from "../types";
import MonthCalendar from "./MonthCalendar";
import WeekChart from "./WeekChart";

type Props = {
  view: "week" | "month";
  day: string;
  metric: ExerciseMetric;
  today: string;
  onPick: (day: string) => void;
  onMetric: (m: ExerciseMetric) => void;
};

export default function ExerciseRangeView({ view, day, metric, today, onPick, onMetric }: Props) {
  const { start, end } = view === "week" ? weekRange(day) : monthRange(day);
  const [data, setData] = useState<ExerciseRangeResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    appApi<ExerciseRangeResponse>(`/api/exercise/summaries?start=${start}&end=${end}`, { signal: controller.signal })
      .then((r) => {
        setData(r);
        setError(null);
      })
      .catch((e: unknown) => {
        if (!controller.signal.aborted) setError(errorMessage(e));
      });
    return () => controller.abort();
  }, [start, end]);

  if (error) return <p className="error">Could not load this {view}: {error}</p>;
  if (!data) return <p className="muted">Loading...</p>;

  const stale = data.start !== start || data.end !== end;
  const info = EXERCISE_METRICS.find((m) => m.value === metric)!;
  const points = data.days.map((d) => ({ date: d.date, value: d[metric], count: d.entry_count }));
  const series = { label: info.label, unit: info.unit, format: (v: number) => Math.round(v).toLocaleString() };
  const active = data.days.filter((d) => d.entry_count > 0);
  const totalKcal = data.days.reduce((s, d) => s + d.calories_burned, 0);
  const totalMin = data.days.reduce((s, d) => s + d.duration_min, 0);

  return (
    <section className={`card${stale ? " stale" : ""}`} aria-busy={stale}>
      <p className="range-stats">
        <span>
          Burned <strong>{totalKcal.toLocaleString()}</strong> kcal in <strong>{formatMinutes(totalMin)}</strong>
        </span>
        <span className="muted">
          {active.length} active day{active.length === 1 ? "" : "s"}
        </span>
      </p>
      {view === "week" ? (
        <WeekChart points={points} info={series} target={null} today={today} onPick={onPick} />
      ) : (
        <MonthCalendar points={points} info={series} today={today} onPick={onPick} />
      )}
      <div className="range-table-wrap">
        <details className="range-table">
          <summary>Show as table</summary>
          <table>
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col" className="num">Calories burned</th>
                <th scope="col" className="num">Minutes</th>
                <th scope="col" className="num">Activities</th>
              </tr>
            </thead>
            <tbody>
              {data.days.map((d) => (
                <tr key={d.date}>
                  <th scope="row">{formatDay(d.date)}</th>
                  <td className="num">{d.calories_burned.toLocaleString()}</td>
                  <td className="num">{d.duration_min}</td>
                  <td className="num">{d.entry_count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
        <button
          type="button"
          className="secondary small"
          onClick={() => downloadCsv(`mealmic-exercise-${data.start}-to-${data.end}.csv`, exerciseCsv(data.days))}
        >
          Export CSV
        </button>
      </div>
      <div className="segmented metric-pick" role="radiogroup" aria-label="Measure">
        {EXERCISE_METRICS.map((m) => (
          <button key={m.value} type="button" role="radio" aria-checked={metric === m.value} onClick={() => onMetric(m.value)}>
            {m.label}
          </button>
        ))}
      </div>
      <p className="hint">{EXERCISE_DISCLAIMER}</p>
    </section>
  );
}
