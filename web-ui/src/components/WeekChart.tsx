import { niceTicks, type SeriesInfo, type SeriesPoint } from "../history";

type Props = {
  points: SeriesPoint[];
  info: SeriesInfo;
  target: number | null;
  today: string;
  onPick: (day: string) => void;
};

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

export default function WeekChart({ points, info, target, today, onPick }: Props) {
  const values = points.map((p) => p.value);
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
            aria-label={`Target ${info.format(target)} ${info.unit}`}
          />
        )}
        <div className="columns">
          {points.map((pt) => {
            const p = dayParts(pt.date);
            const label = `${p.long}: ${info.format(pt.value)} ${info.unit}${pt.count === 0 ? " (nothing logged)" : ""}`;
            return (
              <button key={pt.date} type="button" className="col" onClick={() => onPick(pt.date)} aria-label={label}>
                {pt.value > 0 && <span className="wbar" style={{ height: Math.max(2, y(pt.value)) }} data-testid={`bar-${pt.date}`} />}
                <span className="tip" role="tooltip">
                  <strong>
                    {info.format(pt.value)} {info.unit}
                  </strong>
                  <span>{p.long}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <div className="xlabels" aria-hidden="true">
        {points.map((pt) => {
          const p = dayParts(pt.date);
          return (
            <span key={pt.date} className={pt.date === today ? "is-today" : undefined}>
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
