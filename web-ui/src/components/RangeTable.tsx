import { downloadCsv, rangeCsv } from "../csv";
import { formatDay } from "../time";
import type { DaySummary } from "../types";

/** Every value the charts show, without needing hover; also downloadable as CSV. */
export default function RangeTable({ days, start, end }: { days: DaySummary[]; start: string; end: string }) {
  return (
    <div className="range-table-wrap">
      <details className="range-table">
        <summary>Show as table</summary>
        <table>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col" className="num">Calories</th>
              <th scope="col" className="num">Protein (g)</th>
              <th scope="col" className="num">Carbs (g)</th>
              <th scope="col" className="num">Fat (g)</th>
              <th scope="col" className="num">Entries</th>
            </tr>
          </thead>
          <tbody>
            {days.map((d) => (
              <tr key={d.date}>
                <th scope="row">{formatDay(d.date)}</th>
                <td className="num">{d.totals.calories.toLocaleString()}</td>
                <td className="num">{d.totals.protein_g}</td>
                <td className="num">{d.totals.carbs_g}</td>
                <td className="num">{d.totals.fat_g}</td>
                <td className="num">{d.entry_count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
      <button type="button" className="secondary small" onClick={() => downloadCsv(`mealmic-${start}-to-${end}.csv`, rangeCsv(days))}>
        Export CSV
      </button>
    </div>
  );
}
