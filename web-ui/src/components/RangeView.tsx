import { useEffect, useState } from "react";
import { appApi, errorMessage } from "../api";
import { METRICS, formatValue, metricInfo, metricTarget, metricValue, monthRange, weekRange, type Metric } from "../history";
import type { RangeSummaryResponse } from "../types";
import Disclaimer from "./Disclaimer";
import MonthCalendar from "./MonthCalendar";
import RangeTable from "./RangeTable";
import WeekChart from "./WeekChart";

type Props = {
  view: "week" | "month";
  day: string;
  metric: Metric;
  today: string;
  onPick: (day: string) => void;
  onMetric: (metric: Metric) => void;
};

export default function RangeView({ view, day, metric, today, onPick, onMetric }: Props) {
  const { start, end } = view === "week" ? weekRange(day) : monthRange(day);
  const [data, setData] = useState<RangeSummaryResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    appApi<RangeSummaryResponse>(`/api/food/summaries?start=${start}&end=${end}`, { signal: controller.signal })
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

  // While a new range loads, keep the previous chart dimmed instead of flashing.
  const stale = data.start !== start || data.end !== end;
  const info = metricInfo(metric);
  const logged = data.days.filter((d) => d.entry_count > 0);
  const total = data.days.reduce((s, d) => s + metricValue(d.totals, metric), 0);
  const avg = logged.length ? total / logged.length : 0;
  const target = metricTarget(data.targets, metric);
  const points = data.days.map((d) => ({ date: d.date, value: metricValue(d.totals, metric), count: d.entry_count }));
  const series = { label: info.label, unit: info.unit, format: (v: number) => formatValue(v, metric) };

  return (
    <section className={`card${stale ? " stale" : ""}`} aria-busy={stale}>
      <p className="range-stats">
        <span>
          Average <strong>{formatValue(avg, metric)}</strong> {info.unit}/day
          <span className="muted"> on {logged.length} logged day{logged.length === 1 ? "" : "s"}</span>
        </span>
        {target !== null && (
          <span className="muted">
            {view === "week" && <span className="line-key" aria-hidden="true" />}
            Target {formatValue(target, metric)} {info.unit}
          </span>
        )}
      </p>
      {view === "week" ? (
        <WeekChart points={points} info={series} target={target} today={today} onPick={onPick} />
      ) : (
        <MonthCalendar points={points} info={series} today={today} onPick={onPick} />
      )}
      <RangeTable days={data.days} start={data.start} end={data.end} />
      <div className="segmented metric-pick" role="radiogroup" aria-label="Measure">
        {METRICS.map((m) => (
          <button key={m.value} type="button" role="radio" aria-checked={metric === m.value} onClick={() => onMetric(m.value)}>
            {m.label}
          </button>
        ))}
      </div>
      <Disclaimer />
    </section>
  );
}
