/**
 * V3 — Gestão visual de Orçamentos e Demandas (docs/ESPEC_V3_FUNIL_GESTAO.md §5): regras de apresentação, sem React e
 * sem banco, para poderem ser testadas sozinhas (tests/unit/v3-gestao.test.ts).
 *   • urgência (prazo da demanda, validade da proposta) e ordenação dos cartões;
 *   • contagem por situação e soma dos valores congelados nas revisões (decimal exato, nunca ponto flutuante);
 *   • navegação dos formulários em etapas.
 * Nada aqui calcula preço: os valores somados são os totais já gravados pelo motor AUDDOC011 em cada revisão.
 */
import Decimal from "decimal.js";
import { DEMAND_STATUS, waitingHours, waitingLabel, type DemandStatus } from "@/lib/demands/labels";
import { formatDay, todaySaoPaulo } from "@/lib/format";
import type { QuoteStatus } from "@/lib/pricing/labels";

// ---------------------------------------------------------------------------------------------------------------
// Cores por situação
// ---------------------------------------------------------------------------------------------------------------

export type Tone = "green" | "blue" | "navy" | "warn" | "ok" | "danger" | "slate" | "muted";

/** Classes fixas (o Tailwind só gera as classes que encontra escritas por inteiro). */
export const TONES: Record<Tone, { bar: string; soft: string; text: string }> = {
  green: { bar: "bg-green", soft: "bg-green/15", text: "text-green-dark" },
  blue: { bar: "bg-blue", soft: "bg-blue/10", text: "text-navy" },
  navy: { bar: "bg-navy", soft: "bg-navy/10", text: "text-navy" },
  warn: { bar: "bg-warn", soft: "bg-warn/10", text: "text-warn" },
  ok: { bar: "bg-ok", soft: "bg-ok/10", text: "text-ok" },
  danger: { bar: "bg-danger", soft: "bg-danger/10", text: "text-danger" },
  slate: { bar: "bg-soft", soft: "bg-soft/10", text: "text-ink" },
  muted: { bar: "bg-line", soft: "bg-surface", text: "text-muted" },
};

export const QUOTE_TONE: Record<QuoteStatus, Tone> = {
  rascunho: "slate",
  revisada: "blue",
  emitida: "navy",
  aceita: "ok",
  recusada: "danger",
  cancelada: "muted",
};

export const DEMAND_TONE: Record<DemandStatus, Tone> = {
  recebida: "green",
  em_analise: "blue",
  aguardando_cliente: "warn",
  proposta_enviada: "navy",
  aceita: "ok",
  em_execucao: "ok",
  entregue: "ok",
  encerrada: "muted",
  nao_viavel: "muted",
  cancelada: "muted",
};

/** Situações do orçamento ainda em andamento (aparecem primeiro e abertas na tela). */
export const QUOTE_OPEN: readonly QuoteStatus[] = ["rascunho", "revisada", "emitida"];

// ---------------------------------------------------------------------------------------------------------------
// Datas e urgência
// ---------------------------------------------------------------------------------------------------------------

const utc = (day: string) => Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)));

/** Dias corridos de `today` até `day` (datas "AAAA-MM-DD", sem fuso): negativo = já passou. */
export function daysUntil(day: string, today: string): number {
  return Math.round((utc(day) - utc(today)) / 86_400_000);
}

/** Dia (AAAA-MM-DD, fuso de São Paulo) de um instante gravado no banco. */
export function dayOf(iso: string): string {
  return todaySaoPaulo(new Date(iso));
}

export type UrgencyLevel = "atrasado" | "hoje" | "breve" | "futuro" | "sem_prazo" | "encerrado";
export type Urgency = { level: UrgencyLevel; days: number | null; label: string; tone: Tone };

/** Até quantos dias o prazo conta como "vence logo" (amarelo). */
export const SOON_DAYS = 3;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function levelOf(days: number): UrgencyLevel {
  if (days < 0) return "atrasado";
  if (days === 0) return "hoje";
  if (days <= SOON_DAYS) return "breve";
  return "futuro";
}

const LEVEL_TONE: Record<UrgencyLevel, Tone> = {
  atrasado: "danger",
  hoje: "danger",
  breve: "warn",
  futuro: "muted",
  sem_prazo: "muted",
  encerrado: "muted",
};

/** Texto curto do prazo (demanda) ou da validade (proposta emitida). */
export function deadlineUrgency(day: string, today: string, kind: "prazo" | "validade"): Urgency {
  const days = daysUntil(day, today);
  const level = levelOf(days);
  const noun = kind === "prazo" ? "Prazo" : "Validade";
  let label: string;
  if (days < 0) label = `${noun} venceu há ${plural(-days, "dia", "dias")}`;
  else if (days === 0) label = `${noun} vence hoje`;
  else if (days === 1) label = `${noun} vence amanhã`;
  else if (days <= 7) label = `${noun} vence em ${days} dias`;
  else label = kind === "prazo" ? `Prazo ${formatDay(day)}` : `Válida até ${formatDay(day)}`;
  return { level, days, label, tone: LEVEL_TONE[level] };
}

/** "hoje", "ontem", "há 5 dias". */
export function agoText(day: string, today: string): string {
  const d = -daysUntil(day, today);
  if (d <= 0) return "hoje";
  if (d === 1) return "ontem";
  return `há ${d} dias`;
}

type DemandLike = { status: DemandStatus; due_on: string | null; received_on: string; status_changed_at: string };

/** Urgência da demanda: prazo vencido/vencendo, aguardando o cliente há mais de 48 h, ou há quanto tempo chegou. */
export function demandUrgency(d: DemandLike, today: string, now: number): Urgency {
  if (!DEMAND_STATUS[d.status].open) return { level: "encerrado", days: null, label: `Recebida em ${formatDay(d.received_on)}`, tone: "muted" };
  if (d.due_on) return deadlineUrgency(d.due_on, today, "prazo");
  const waiting = waitingHours(d, now);
  if (waiting !== null) return { level: "sem_prazo", days: null, label: waitingLabel(waiting), tone: "warn" };
  return { level: "sem_prazo", days: null, label: `Recebida ${agoText(d.received_on, today)}`, tone: "muted" };
}

const RANK: Record<UrgencyLevel, number> = { atrasado: 0, hoje: 1, breve: 2, futuro: 3, sem_prazo: 4, encerrado: 5 };

/**
 * Ordem dos cartões de demanda: prazo vencido (o mais atrasado primeiro) → vence hoje → vence logo → demais prazos →
 * sem prazo (aguardando o cliente há mais de 48 h primeiro; depois a que chegou há mais tempo) → encerradas (recentes primeiro).
 */
export function sortDemandsByUrgency<T extends DemandLike & { demand_code?: string }>(rows: readonly T[], today: string, now: number): T[] {
  const keyed = rows.map((r) => ({ r, u: demandUrgency(r, today, now), w: waitingHours(r, now) }));
  keyed.sort((a, b) => {
    const ra = RANK[a.u.level];
    const rb = RANK[b.u.level];
    if (ra !== rb) return ra - rb;
    if (a.u.days !== null && b.u.days !== null && a.u.days !== b.u.days) return a.u.days - b.u.days;
    if (a.u.level === "sem_prazo") {
      if ((a.w !== null) !== (b.w !== null)) return a.w !== null ? -1 : 1;
      if (a.w !== null && b.w !== null && a.w !== b.w) return b.w - a.w;
      if (a.r.received_on !== b.r.received_on) return a.r.received_on < b.r.received_on ? -1 : 1;
    }
    if (a.u.level === "encerrado" && a.r.received_on !== b.r.received_on) return a.r.received_on > b.r.received_on ? -1 : 1;
    return (a.r.demand_code ?? "").localeCompare(b.r.demand_code ?? "");
  });
  return keyed.map((k) => k.r);
}

/** Revisão vigente da cotação, como vem do banco (só o administrador lê; para o operador vem vazia). */
export type RevisionInfo = {
  revision_number: number;
  status: string;
  total_once: string | null;
  total_monthly: string | null;
  valid_until: string | null;
  emitted_at: string | null;
} | null;

type QuoteLike = { status: QuoteStatus; updated_at: string; quote_code?: string; revision: RevisionInfo; due_on: string | null };

/** Revisão que vale para a situação atual (a substituída de um rascunho reaberto não conta). */
function liveRevision(q: { status: QuoteStatus; revision: RevisionInfo }): RevisionInfo {
  if (!q.revision || q.revision.status === "substituida" || q.status === "rascunho") return null;
  return q.revision;
}

/**
 * Urgência do orçamento: proposta emitida → validade; rascunho/revisada → prazo pretendido da demanda; sem prazo →
 * há quanto tempo está parado; aceita/recusada/cancelada → encerrado.
 */
export function quoteUrgency(q: QuoteLike, today: string): Urgency {
  if (!QUOTE_OPEN.includes(q.status)) return { level: "encerrado", days: null, label: `Atualizado em ${formatDay(dayOf(q.updated_at))}`, tone: "muted" };
  const rev = liveRevision(q);
  if (q.status === "emitida" && rev?.valid_until) return deadlineUrgency(rev.valid_until, today, "validade");
  if (q.due_on) return deadlineUrgency(q.due_on, today, "prazo");
  return { level: "sem_prazo", days: null, label: `Atualizado ${agoText(dayOf(q.updated_at), today)}`, tone: "muted" };
}

/**
 * Ordem dos cartões de orçamento: validade/prazo vencido → vence hoje → vence logo → demais → sem prazo (parado há mais
 * tempo primeiro) → encerrados (mais recentes primeiro).
 */
export function sortQuotesByUrgency<T extends QuoteLike>(rows: readonly T[], today: string): T[] {
  const keyed = rows.map((r) => ({ r, u: quoteUrgency(r, today) }));
  keyed.sort((a, b) => {
    const ra = RANK[a.u.level];
    const rb = RANK[b.u.level];
    if (ra !== rb) return ra - rb;
    if (a.u.days !== null && b.u.days !== null && a.u.days !== b.u.days) return a.u.days - b.u.days;
    if (a.r.updated_at !== b.r.updated_at) {
      const older = a.r.updated_at < b.r.updated_at ? -1 : 1;
      return a.u.level === "encerrado" ? -older : older;
    }
    return (a.r.quote_code ?? "").localeCompare(b.r.quote_code ?? "");
  });
  return keyed.map((k) => k.r);
}

/**
 * Situações para onde a demanda pode ir (todas menos a atual — exatamente o que change_demand_status aceita), só
 * organizadas na ordem do AUDDOC009: próximas etapas, voltar e encerrar (ou reabrir, se já estiver encerrada).
 */
export function demandStatusGroups(current: DemandStatus): { title: string; keys: DemandStatus[] }[] {
  const keys = Object.keys(DEMAND_STATUS) as DemandStatus[];
  const pos = keys.indexOf(current);
  const others = keys.filter((k) => k !== current);
  const isOpen = DEMAND_STATUS[current].open;
  const next = others.filter((k) => DEMAND_STATUS[k].open && keys.indexOf(k) > pos);
  const back = others.filter((k) => DEMAND_STATUS[k].open && keys.indexOf(k) < pos);
  const closed = others.filter((k) => !DEMAND_STATUS[k].open);
  const groups = isOpen
    ? [
        { title: "Avançar para", keys: next },
        { title: "Voltar para", keys: back },
        { title: "Encerrar", keys: closed },
      ]
    : [
        { title: "Reabrir em", keys: back },
        { title: "Encerrar como", keys: closed },
      ];
  return groups.filter((g) => g.keys.length > 0);
}

// ---------------------------------------------------------------------------------------------------------------
// Contagens e somas
// ---------------------------------------------------------------------------------------------------------------

/** Quantos registros há em cada situação (todas as chaves aparecem, mesmo com zero). */
export function countByStatus<K extends string>(rows: readonly { status: K }[], keys: readonly K[]): Record<K, number> {
  const out = Object.fromEntries(keys.map((k) => [k, 0])) as Record<K, number>;
  for (const r of rows) if (r.status in out) out[r.status] += 1;
  return out;
}

/** Agrupa na ordem das chaves, só as situações com registros. */
export function groupByStatus<K extends string, T extends { status: K }>(rows: readonly T[], keys: readonly K[]): { key: K; rows: T[] }[] {
  return keys.map((key) => ({ key, rows: rows.filter((r) => r.status === key) })).filter((g) => g.rows.length > 0);
}

/** Valor congelado na revisão vigente: único e mensal (nunca somados entre si). */
export function quoteValue(q: { status: QuoteStatus; revision: RevisionInfo }): { once: string | null; monthly: string | null } {
  const rev = liveRevision(q);
  return { once: rev?.total_once ?? null, monthly: rev?.total_monthly ?? null };
}

export type StatusTotal = { count: number; once: string | null; monthly: string | null };

/** Soma exata (decimal) de valores em reais vindos do banco ("1234.56"); null quando não há nenhum valor. */
export function sumMoney(values: readonly (string | null | undefined)[]): string | null {
  const present = values.filter((v): v is string => v !== null && v !== undefined && v !== "");
  if (!present.length) return null;
  return present.reduce((acc, v) => acc.plus(new Decimal(v)), new Decimal(0)).toFixed(2);
}

/** Contagem e soma (única e mensal, separadas) por situação do orçamento. */
export function totalsByQuoteStatus(rows: readonly { status: QuoteStatus; revision: RevisionInfo }[], keys: readonly QuoteStatus[]): Record<QuoteStatus, StatusTotal> {
  const out = {} as Record<QuoteStatus, StatusTotal>;
  for (const k of keys) {
    const list = rows.filter((r) => r.status === k).map(quoteValue);
    out[k] = { count: list.length, once: sumMoney(list.map((v) => v.once)), monthly: sumMoney(list.map((v) => v.monthly)) };
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Formulário em etapas
// ---------------------------------------------------------------------------------------------------------------

export function clampStep(i: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(Math.max(0, Math.trunc(i)), total - 1);
}

/** Primeiro passo que contém um campo com erro devolvido pelo servidor (null se nenhum campo for de passo algum). */
export function firstStepWithError(fieldsByStep: readonly (readonly string[])[], errors: Record<string, string> | undefined | null): number | null {
  if (!errors) return null;
  const bad = Object.keys(errors).filter((k) => errors[k]);
  if (!bad.length) return null;
  const i = fieldsByStep.findIndex((fields) => fields.some((f) => bad.includes(f)));
  return i >= 0 ? i : null;
}

/** Percentual da barra de progresso (passo 1 de 4 = 25%). */
export function stepProgress(current: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round(((clampStep(current, total) + 1) / total) * 100);
}

/** "1 demanda", "3 demandas". */
export function countLabel(n: number, one: string, many: string): string {
  return plural(n, one, many);
}
