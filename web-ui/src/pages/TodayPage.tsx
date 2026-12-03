import { useLocation } from "react-router-dom";
import DayView from "../components/DayView";
import HistoryNav from "../components/HistoryNav";
import RangeView from "../components/RangeView";
import { METRICS } from "../history";
import { useHistoryParams } from "../useHistoryParams";

const METRIC_KEYS = METRICS.map((m) => m.value);

export default function TodayPage() {
  const saved = useLocation().state as { savedId?: string } | null;
  const { today, day, view, metric, go } = useHistoryParams(METRIC_KEYS);

  return (
    <>
      <HistoryNav view={view} day={day} today={today} onView={(v) => go({ view: v })} onDay={(d) => go({ day: d })} />
      {view === "day" ? (
        <DayView day={day} isToday={day === today} savedId={saved?.savedId} />
      ) : (
        <RangeView
          view={view}
          day={day}
          metric={metric}
          today={today}
          onPick={(d) => go({ day: d, view: "day" })}
          onMetric={(m) => go({ metric: m })}
        />
      )}
    </>
  );
}
