/** Anel de progresso (tela Hoje): "x de y" no centro; verde quando a meta é batida. Só desenho, sem script. */
export function ProgressRing({ value, total, size = 112, label }: { value: number; total: number; size?: number; label: string }) {
  const stroke = 10;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = total > 0 ? Math.min(1, value / total) : 0;
  const done = total > 0 && value >= total;
  return (
    <div
      className="relative shrink-0"
      style={{ width: size, height: size }}
      role="img"
      aria-label={`${value} de ${total} ${label}`}
      data-testid="anel-progresso"
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--color-tint)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={done ? "var(--color-green-dark)" : "var(--color-green)"}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct)}
          style={{ transition: "stroke-dashoffset 0.6s ease" }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center" aria-hidden>
        <span>
          <span className="block text-[30px] font-extrabold leading-none tabular-nums text-ink">{value}</span>
          <span className="block text-xs font-semibold text-muted">de {total}</span>
        </span>
      </div>
    </div>
  );
}
