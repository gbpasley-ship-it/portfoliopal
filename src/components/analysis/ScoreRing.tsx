/** Circular 0–100 gauge for the diversification score. */
export function ScoreRing({ score, size = 96, label }: { score: number; size?: number; label?: string }) {
  const stroke = Math.max(6, Math.round(size / 11));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(100, score)) / 100;
  const color = score >= 70 ? "var(--color-up)" : score >= 40 ? "var(--color-warn)" : "var(--color-down)";
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={`Diversification score ${score} out of 100${label ? `, ${label}` : ""}`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--color-border)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${c * pct} ${c}`}
          style={{ transition: "stroke-dasharray 600ms ease" }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center">
        <div className="text-center leading-none">
          <span className="tnum font-semibold text-[color:var(--color-text)]" style={{ fontSize: size * 0.3 }}>
            {score}
          </span>
          <span className="block text-[color:var(--color-faint)]" style={{ fontSize: Math.max(9, size * 0.11) }}>
            / 100
          </span>
        </div>
      </div>
    </div>
  );
}
