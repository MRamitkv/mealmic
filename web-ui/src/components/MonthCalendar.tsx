import { circleDiameter, formatValue, metricInfo, metricValue, type Metric } from "../history";
import type { DaySummary } from "../types";

type Props = { days: DaySummary[]; metric: Metric; today: string; onPick: (day: string) => void };

const MAX_D = 38; // px, the largest day's circle

export default function MonthCalendar({ days, metric, today, onPick }: Props) {
  const info = metricInfo(metric);
  const values = days.map((d) => metricValue(d.totals, metric));
  const max = Math.max(0, ...values);
  const first = days[0]?.date;
  const [y, m] = (first ?? "2000-01-01").split("-").map(Number);
  const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7; // blank cells before the 1st (weeks start Monday)
  const weekdays = Array.from({ length: 7 }, (_, i) =>
    new Date(2026, 10, 30 + i).toLocaleDateString(undefined, { weekday: "short" }),
  ); // Nov 30 2026 is a Monday
  const maxDay = max > 0 ? days[values.indexOf(max)] : null;

  return (
    <figure className="month-cal" aria-label={`${info.label} per day`}>
      <div className="cal-grid" role="grid">
        {weekdays.map((w) => (
          <span key={w} className="cal-head" role="columnheader">
            {w}
          </span>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          <span key={`blank-${i}`} className="cal-blank" />
        ))}
        {days.map((d, i) => {
          const v = values[i];
          const size = circleDiameter(v, max, MAX_D);
          const dayNum = Number(d.date.slice(8));
          const long = new Date(y, m - 1, dayNum).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
          return (
            <button
              key={d.date}
              type="button"
              role="gridcell"
              className={`cal-day${d.date === today ? " is-today" : ""}`}
              onClick={() => onPick(d.date)}
              aria-label={`${long}: ${formatValue(v, metric)} ${info.unit}${d.entry_count === 0 ? " (nothing logged)" : ""}`}
            >
              <span className="cal-num">{dayNum}</span>
              {size > 0 && <span className="dot" style={{ width: size, height: size }} data-testid={`dot-${d.date}`} />}
              <span className="tip" role="tooltip">
                <strong>
                  {formatValue(v, metric)} {info.unit}
                </strong>
                <span>{long}</span>
              </span>
            </button>
          );
        })}
      </div>
      <figcaption className="hint">
        Bigger circle = more {info.label.toLowerCase()}.
        {maxDay && ` Highest: ${formatValue(max, metric)} ${info.unit} on ${Number(maxDay.date.slice(8))}.`}
      </figcaption>
    </figure>
  );
}
