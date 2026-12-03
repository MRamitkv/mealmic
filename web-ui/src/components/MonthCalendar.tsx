import { circleDiameter, type SeriesInfo, type SeriesPoint } from "../history";

type Props = { points: SeriesPoint[]; info: SeriesInfo; today: string; onPick: (day: string) => void };

const MAX_D = 38; // px, the largest day's circle

export default function MonthCalendar({ points, info, today, onPick }: Props) {
  const values = points.map((p) => p.value);
  const max = Math.max(0, ...values);
  const first = points[0]?.date;
  const [y, m] = (first ?? "2000-01-01").split("-").map(Number);
  const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7; // blank cells before the 1st (weeks start Monday)
  const weekdays = Array.from({ length: 7 }, (_, i) =>
    new Date(2026, 10, 30 + i).toLocaleDateString(undefined, { weekday: "short" }),
  ); // Nov 30 2026 is a Monday
  const maxPoint = max > 0 ? points[values.indexOf(max)] : null;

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
        {points.map((pt) => {
          const size = circleDiameter(pt.value, max, MAX_D);
          const dayNum = Number(pt.date.slice(8));
          const long = new Date(y, m - 1, dayNum).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
          return (
            <button
              key={pt.date}
              type="button"
              role="gridcell"
              className={`cal-day${pt.date === today ? " is-today" : ""}`}
              onClick={() => onPick(pt.date)}
              aria-label={`${long}: ${info.format(pt.value)} ${info.unit}${pt.count === 0 ? " (nothing logged)" : ""}`}
            >
              <span className="cal-num">{dayNum}</span>
              {size > 0 && <span className="dot" style={{ width: size, height: size }} data-testid={`dot-${pt.date}`} />}
              <span className="tip" role="tooltip">
                <strong>
                  {info.format(pt.value)} {info.unit}
                </strong>
                <span>{long}</span>
              </span>
            </button>
          );
        })}
      </div>
      <figcaption className="hint">
        Bigger circle = more {info.label.toLowerCase()}.
        {maxPoint && ` Highest: ${info.format(max)} ${info.unit} on ${Number(maxPoint.date.slice(8))}.`}
      </figcaption>
    </figure>
  );
}
