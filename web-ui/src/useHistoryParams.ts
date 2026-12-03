import { useSearchParams } from "react-router-dom";
import type { View } from "./history";
import { isValidDay, todayLocal } from "./time";

/** View, date and measure kept in the URL; defaults (today, day view, the first measure) are left out. */
export function useHistoryParams<M extends string>(metrics: readonly M[]) {
  const [params, setParams] = useSearchParams();
  const today = todayLocal();
  const rawDay = params.get("date");
  const day = isValidDay(rawDay) ? rawDay : today;
  const rawView = params.get("view");
  const view: View = rawView === "week" || rawView === "month" ? rawView : "day";
  const rawMetric = params.get("metric");
  const metric: M = metrics.includes(rawMetric as M) ? (rawMetric as M) : metrics[0];

  function go(next: Partial<{ day: string; view: View; metric: M }>) {
    const d = next.day ?? day;
    const v = next.view ?? view;
    const m = next.metric ?? metric;
    const p: Record<string, string> = {};
    if (d !== today) p.date = d;
    if (v !== "day") p.view = v;
    if (m !== metrics[0]) p.metric = m;
    setParams(p);
  }

  return { today, day, view, metric, go };
}
