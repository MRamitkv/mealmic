import { VIEWS, monthRange, shift, weekRange, type View } from "../history";
import { formatDay, isValidDay } from "../time";

function title(view: View, day: string, today: string): string {
  if (view === "day") return day === today ? "Today" : formatDay(day);
  if (view === "week") {
    const { start, end } = weekRange(day);
    if (start <= today && today <= end) return "This week";
    const fmt = (d: string) => {
      const [y, m, dd] = d.split("-").map(Number);
      return new Date(y, m - 1, dd).toLocaleDateString(undefined, { month: "short", day: "numeric" });
    };
    return `${fmt(start)} – ${fmt(end)}`;
  }
  const { start } = monthRange(day);
  const [y, m] = start.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" });
}

type Props = {
  view: View;
  day: string;
  today: string;
  heading?: string; // e.g. "Exercise", shown next to the view switch
  onView: (v: View) => void;
  onDay: (d: string) => void;
};

/** Day/Week/Month switch, prev/next and a date picker (shared by the food and exercise pages). */
export default function HistoryNav({ view, day, today, heading, onView, onDay }: Props) {
  return (
    <>
      <div className="toolbar" role="group" aria-label="Choose what to show">
        <div className="segmented" role="radiogroup" aria-label="View">
          {VIEWS.map((v) => (
            <button key={v.value} type="button" role="radio" aria-checked={view === v.value} onClick={() => onView(v.value)}>
              {v.label}
            </button>
          ))}
        </div>
        {heading && <span className="page-label">{heading}</span>}
      </div>
      <div className="day-nav">
        <button type="button" className="link" onClick={() => onDay(shift(view, day, -1))} aria-label={`Previous ${view}`}>
          ‹ Prev
        </button>
        <h1>{title(view, day, today)}</h1>
        <button type="button" className="link" onClick={() => onDay(shift(view, day, 1))} aria-label={`Next ${view}`}>
          Next ›
        </button>
        <label className="date-pick">
          <span className="visually-hidden">Date</span>
          <input type="date" value={day} onChange={(e) => isValidDay(e.target.value) && onDay(e.target.value)} />
        </label>
        {day !== today && (
          <button type="button" className="link" onClick={() => onDay(today)}>
            Today
          </button>
        )}
      </div>
    </>
  );
}
