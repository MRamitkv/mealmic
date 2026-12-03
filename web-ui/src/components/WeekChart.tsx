import { formatValue, metricInfo, metricTarget, metricValue, niceTicks, type Metric } from "../history";
import type { DaySummary, Targets } from "../types";

type Props = { days: DaySummary[]; targets: Targets | null; metric: Metric; today: string; onPick: (day: string) => void };

const PLOT_H = 180; // px

function dayParts(day: string) {
  const [y, m, d] = day.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return {
    short: date.toLocaleDateString(undefined, { weekday: "short" }),
    num: d,
    long: date.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" }),
  };
}

export default function WeekChart({ days, targets, metric, today, onPick }: Props) {
  const info = metricInfo(metric);
  const values = days.map((d) => metricValue(d.totals, metric));
  const target = metricTarget(targets, metric);
  const ticks = niceTicks(Math.max(...values, target ?? 0));
  const top = ticks[ticks.length - 1] || 1;
  const y = (v: number) => (v / top) * PLOT_H;

  return (
    <figure className="week-chart" aria-label={`${info.label} per day`}>
      <div className="plot" style={{ height: PLOT_H }}>
        {ticks.map((t) => (
          <div key={t} className="gridline" style={{ bottom: y(t) }}>
            <span className="tick">{t.toLocaleString()}</span>
          </div>
        ))}
        {target !== null && (
          <div
            className="target-line"
            style={{ bottom: y(target) }}
            data-testid="target-line"
            aria-label={`Target ${formatValue(target, metric)} ${info.unit}`}
          />
        )}
        <div className="columns">
          {days.map((d, i) => {
            const p = dayParts(d.date);
            const v = values[i];
            const label = `${p.long}: ${formatValue(v, metric)} ${info.unit}${d.entry_count === 0 ? " (nothing logged)" : ""}`;
            return (
              <button key={d.date} type="button" className="col" onClick={() => onPick(d.date)} aria-label={label}>
                {v > 0 && <span className="wbar" style={{ height: Math.max(2, y(v)) }} data-testid={`bar-${d.date}`} />}
                <span className="tip" role="tooltip">
                  <strong>
                    {formatValue(v, metric)} {info.unit}
                  </strong>
                  <span>{p.long}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <div className="xlabels" aria-hidden="true">
        {days.map((d) => {
          const p = dayParts(d.date);
          return (
            <span key={d.date} className={d.date === today ? "is-today" : undefined}>
              {p.short}
              <br />
              {p.num}
            </span>
          );
        })}
      </div>
    </figure>
  );
}
