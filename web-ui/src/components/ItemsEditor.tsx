import { rowItem, type ItemRow } from "../items";
import { formatUnit } from "../nutrition";

type Props = { rows: ItemRow[]; onChange: (rows: ItemRow[]) => void };

export default function ItemsEditor({ rows, onChange }: Props) {
  const update = (key: number, patch: Partial<ItemRow>) => onChange(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  return (
    <table className="items">
      <thead>
        <tr>
          <th scope="col">Item</th>
          <th scope="col">Amount</th>
          <th scope="col" className="num">
            kcal
          </th>
          <th scope="col">
            <span className="visually-hidden">Remove</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => {
          const item = rowItem(r);
          return (
            <tr key={r.key}>
              <td>
                <input
                  aria-label={`Name of item ${i + 1}`}
                  maxLength={200}
                  value={r.name}
                  onChange={(e) => update(r.key, { name: e.target.value })}
                />
              </td>
              <td className="amount">
                <input
                  aria-label={`Quantity of ${r.name || `item ${i + 1}`}`}
                  inputMode="decimal"
                  value={r.quantity}
                  onChange={(e) => update(r.key, { quantity: e.target.value })}
                />
                <span className="muted">{formatUnit(r.base.unit, Number(r.quantity) || 0)}</span>
              </td>
              <td className="num">{item ? item.nutrients.calories : "-"}</td>
              <td>
                <button type="button" className="link" onClick={() => onChange(rows.filter((x) => x.key !== r.key))}>
                  Remove
                </button>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
