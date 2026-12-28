import Link from "next/link";
import { AlertCircle, CalendarClock, ChevronDown, ChevronRight, Clock } from "lucide-react";
import { TONES, type Tone, type Urgency } from "./gestao-core";

/**
 * Peças visuais da gestão (V3, docs/ESPEC_V3_FUNIL_GESTAO.md §5): resumo por situação com contagem (e valor),
 * cartões compactos com a cor da situação, seções recolhíveis e cartões de detalhe recolhidos. Sem estado (servidor).
 */

export type ChipItem = {
  key: string;
  label: string;
  count: number;
  href: string;
  active: boolean;
  tone: Tone;
  /** Segunda linha curta (ex.: soma em R$). */
  detail?: string | null;
};

/** Situações com a contagem, em "pastilhas" que quebram linha (nada sai da tela nem precisa arrastar). */
export function StatusChips({ items, label, testId }: { items: ChipItem[]; label: string; testId?: string }) {
  return (
    <nav aria-label={label} data-testid={testId}>
      <ul className="flex flex-wrap gap-2">
        {items.map((c) => (
          <li key={c.key} className="min-w-0">
            <Link
              href={c.href}
              aria-current={c.active ? "page" : undefined}
              data-chip={c.key}
              className={`flex min-h-11 min-w-0 max-w-full flex-col justify-center rounded-2xl border px-3 py-1.5 transition active:scale-[0.97] ${
                c.active ? "border-navy bg-navy text-white shadow-card" : "border-line/70 bg-white text-ink hover:border-navy/30"
              } ${c.count === 0 && !c.active ? "opacity-60" : ""}`}
            >
              <span className="flex items-center gap-1.5 text-sm font-semibold">
                <span aria-hidden className={`size-2.5 shrink-0 rounded-full ${c.active ? "bg-white" : TONES[c.tone].bar}`} />
                <span className="truncate">{c.label}</span>
                <span className={`rounded-full px-1.5 text-xs font-extrabold tabular-nums ${c.active ? "bg-white/20" : "bg-tint"}`}>{c.count}</span>
              </span>
              {c.detail && <span className={`mt-0.5 block truncate text-[11px] font-semibold tabular-nums ${c.active ? "text-white/85" : "text-muted"}`}>{c.detail}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Barra única com a proporção de cada situação (visão rápida de "como está hoje"). */
export function StatusBar({ segments }: { segments: { key: string; label: string; count: number; tone: Tone }[] }) {
  const total = segments.reduce((s, x) => s + x.count, 0);
  if (!total) return null;
  return (
    <div
      role="img"
      aria-label={`Distribuição: ${segments
        .filter((s) => s.count)
        .map((s) => `${s.label} ${s.count}`)
        .join(", ")}`}
      className="flex h-2.5 w-full overflow-hidden rounded-full bg-tint"
    >
      {segments
        .filter((s) => s.count > 0)
        .map((s) => (
          <span key={s.key} className={`h-full ${TONES[s.tone].bar}`} style={{ width: `${(s.count / total) * 100}%` }} />
        ))}
    </div>
  );
}

const URGENCY_ICON = { atrasado: AlertCircle, hoje: AlertCircle, breve: CalendarClock, futuro: CalendarClock, sem_prazo: Clock, encerrado: Clock } as const;

export function UrgencyText({ urgency, className = "" }: { urgency: Urgency; className?: string }) {
  const Icon = URGENCY_ICON[urgency.level];
  return (
    <span className={`inline-flex min-w-0 items-center gap-1 text-xs font-semibold ${TONES[urgency.tone].text} ${className}`}>
      <Icon size={13} aria-hidden className="shrink-0" />
      <span className="truncate">{urgency.label}</span>
    </span>
  );
}

/** Cartão compacto da lista: faixa colorida da situação, título, cliente, urgência e valor; ação ao lado. */
export function GestaoCard({
  href,
  tone,
  code,
  badges,
  title,
  subtitle,
  urgency,
  right,
  action,
}: {
  href: string;
  tone: Tone;
  code: string;
  badges?: React.ReactNode;
  title: string;
  subtitle?: string | null;
  urgency: Urgency;
  right?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <li>
      <div className="flex min-w-0 overflow-hidden rounded-2xl border border-line/70 bg-white shadow-card">
        <span aria-hidden className={`w-1.5 shrink-0 ${TONES[tone].bar}`} />
        <Link href={href} className="block min-w-0 flex-1 px-3 py-2.5 transition active:bg-surface">
          <span className="flex min-w-0 flex-wrap items-center gap-1.5">
            <span className="font-mono text-[11px] font-semibold text-muted">{code}</span>
            {badges}
          </span>
          <span className="mt-0.5 line-clamp-2 break-words text-[15px] font-bold leading-snug text-ink">{title}</span>
          {subtitle && <span className="block truncate text-xs text-muted">{subtitle}</span>}
          <span className="mt-1.5 flex min-w-0 items-center justify-between gap-2">
            <UrgencyText urgency={urgency} />
            {right && <span className="shrink-0 text-right text-sm font-extrabold tabular-nums text-navy">{right}</span>}
          </span>
        </Link>
        {action}
      </div>
    </li>
  );
}

/** Seção recolhível por situação (cabeçalho com cor, contagem e soma). */
export function StatusSection({
  label,
  tone,
  count,
  detail,
  open,
  moreHref,
  moreCount,
  children,
}: {
  label: string;
  tone: Tone;
  count: number;
  detail?: string | null;
  open: boolean;
  moreHref?: string;
  moreCount?: number;
  children: React.ReactNode;
}) {
  return (
    <details className="group" open={open || undefined}>
      <summary className="flex min-h-12 cursor-pointer items-center gap-2 rounded-2xl px-1">
        <span aria-hidden className={`size-3 shrink-0 rounded-full ${TONES[tone].bar}`} />
        <span className="min-w-0 truncate text-base font-extrabold text-ink">{label}</span>
        <span className="rounded-full bg-tint px-2 text-xs font-extrabold tabular-nums text-ink">{count}</span>
        {detail && <span className="ml-auto truncate text-xs font-bold tabular-nums text-muted">{detail}</span>}
        <ChevronDown size={18} aria-hidden className={`${detail ? "" : "ml-auto"} shrink-0 text-muted transition group-open:rotate-180`} />
      </summary>
      <ul className="mt-1 space-y-2 pb-3">{children}</ul>
      {moreHref && moreCount ? (
        <Link href={moreHref} className="mb-3 flex min-h-11 items-center justify-center gap-1 rounded-2xl border border-dashed border-line text-sm font-bold text-navy">
          Ver mais {moreCount} <ChevronRight size={16} aria-hidden />
        </Link>
      ) : null}
    </details>
  );
}

/** Cartão recolhido do detalhe (o que é secundário fica fechado; abre com um toque). */
export function DetailSection({
  title,
  meta,
  open = false,
  children,
  testId,
  id,
}: {
  title: string;
  meta?: React.ReactNode;
  open?: boolean;
  children: React.ReactNode;
  testId?: string;
  id?: string;
}) {
  return (
    <details id={id} className="group scroll-mt-24 rounded-3xl border border-line/70 bg-white shadow-card" open={open || undefined} data-testid={testId}>
      <summary className="flex min-h-14 cursor-pointer items-center justify-between gap-3 px-4 sm:px-5">
        <span className="min-w-0">
          <span className="block text-[15px] font-bold text-ink">{title}</span>
          {meta && <span className="block truncate text-xs text-muted">{meta}</span>}
        </span>
        <ChevronDown size={20} aria-hidden className="shrink-0 text-muted transition group-open:rotate-180" />
      </summary>
      <div className="border-t border-line/70 p-4 sm:p-5">{children}</div>
    </details>
  );
}

/** Ações principais grandes (grade de botões com ícone). */
export const ACTION_GRID = "grid grid-cols-2 gap-2 sm:grid-cols-4";
export function actionTileCls(primary = false): string {
  return `flex min-h-[4.5rem] w-full flex-col items-center justify-center gap-1 rounded-2xl px-2 py-2 text-center text-sm font-bold leading-tight transition active:scale-[0.97] ${
    primary ? "bg-navy text-white shadow-card hover:bg-navy-700" : "border border-line/70 bg-white text-ink shadow-card hover:border-navy/30"
  }`;
}
