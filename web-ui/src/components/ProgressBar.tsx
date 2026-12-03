type Props = { label: string; value: number; target: number; unit: string };

export default function ProgressBar({ label, value, target, unit }: Props) {
  const pct = target > 0 ? Math.round((value / target) * 100) : 0;
  const over = value > target;
  return (
    <div className="progress">
      <div className="progress-label">
        <span>{label}</span>
        <span className="num">
          {value.toLocaleString()} / {target.toLocaleString()} {unit}
        </span>
      </div>
      <div
        className={`bar${over ? " over" : ""}`}
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={target}
        aria-valuenow={value}
        aria-valuetext={`${value} of ${target} ${unit} (${pct}%)`}
      >
        <span style={{ width: `${Math.min(pct, 100)}%` }} />
      </div>
    </div>
  );
}
