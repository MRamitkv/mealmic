import { useLocation, useSearchParams } from "react-router-dom";
import DayView from "../components/DayView";
import RangeView from "../components/RangeView";
import { METRICS, VIEWS, monthRange, shift, weekRange, type Metric, type View } from "../history";
import { formatDay, isValidDay, todayLocal } from "../time";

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

const UNIT_LABEL: Record<View, string> = { day: "day", week: "week", month: "month" };

export default function TodayPage() {
  const [params, setParams] = useSearchParams();
  const saved = useLocation().state as { savedId?: string } | null;
  const today = todayLocal();
  const rawDay = params.get("date");
  const day = isValidDay(rawDay) ? rawDay : today;
  const rawView = params.get("view");
  const view: View = rawView === "week" || rawView === "month" ? rawView : "day";
  const rawMetric = params.get("metric");
  const metric: Metric = METRICS.some((m) => m.value === rawMetric) ? (rawMetric as Metric) : "calories";

  // Keep the URL short: leave out defaults (today, day view, calories).
  function go(next: Partial<{ day: string; view: View; metric: Metric }>) {
    const d = next.day ?? day;
    const v = next.view ?? view;
    const m = next.metric ?? metric;
    const p: Record<string, string> = {};
    if (d !== today) p.date = d;
    if (v !== "day") p.view = v;
    if (m !== "calories") p.metric = m;
    setParams(p);
  }

  return (
    <>
      <div className="toolbar" role="group" aria-label="Choose what to show">
        <div className="segmented" role="radiogroup" aria-label="View">
          {VIEWS.map((v) => (
            <button key={v.value} type="button" role="radio" aria-checked={view === v.value} onClick={() => go({ view: v.value })}>
              {v.label}
            </button>
          ))}
        </div>
        {view !== "day" && (
          <div className="segmented" role="radiogroup" aria-label="Measure">
            {METRICS.map((m) => (
              <button key={m.value} type="button" role="radio" aria-checked={metric === m.value} onClick={() => go({ metric: m.value })}>
                {m.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="day-nav">
        <button type="button" className="link" onClick={() => go({ day: shift(view, day, -1) })} aria-label={`Previous ${UNIT_LABEL[view]}`}>
          ‹ Prev
        </button>
        <h1>{title(view, day, today)}</h1>
        <button type="button" className="link" onClick={() => go({ day: shift(view, day, 1) })} aria-label={`Next ${UNIT_LABEL[view]}`}>
          Next ›
        </button>
        <label className="date-pick">
          <span className="visually-hidden">Date</span>
          <input type="date" value={day} onChange={(e) => isValidDay(e.target.value) && go({ day: e.target.value })} />
        </label>
        {day !== today && (
          <button type="button" className="link" onClick={() => go({ day: today })}>
            Today
          </button>
        )}
      </div>

      {view === "day" ? (
        <DayView day={day} isToday={day === today} savedId={saved?.savedId} />
      ) : (
        <RangeView view={view} day={day} metric={metric} today={today} onPick={(d) => go({ day: d, view: "day" })} />
      )}
    </>
  );
}
