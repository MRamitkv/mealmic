import { useLocation } from "react-router-dom";
import ExerciseDayView from "../components/ExerciseDayView";
import ExerciseRangeView from "../components/ExerciseRangeView";
import HistoryNav from "../components/HistoryNav";
import { EXERCISE_METRICS } from "../exercise";
import { useHistoryParams } from "../useHistoryParams";

const METRIC_KEYS = EXERCISE_METRICS.map((m) => m.value);

export default function ExercisePage() {
  const saved = useLocation().state as { savedId?: string } | null;
  const { today, day, view, metric, go } = useHistoryParams(METRIC_KEYS);
  return (
    <>
      <HistoryNav view={view} day={day} today={today} heading="Exercise" onView={(v) => go({ view: v })} onDay={(d) => go({ day: d })} />
      {view === "day" ? (
        <ExerciseDayView day={day} isToday={day === today} savedId={saved?.savedId} />
      ) : (
        <ExerciseRangeView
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
