import Decimal from "decimal.js";
import Link from "next/link";
import { AlertTriangle, BellRing, CalendarRange, CheckCircle2, ChevronDown, Circle, CircleDot } from "lucide-react";
import { ChartCard, HBars, MonthlyColumns, SplitBar, type MonthPoint } from "@/components/charts";
import { PageHeader } from "@/components/page";
import { requireAppUser } from "@/lib/auth";
import { ADMIN_ONLY } from "@/lib/permissions";
import { isProduction } from "@/lib/env";
import { todaySaoPaulo } from "@/lib/format";
import { PRESETS, resolvePeriod, type PresetKey } from "@/lib/indicators/period";
import { MONTH_PRESETS, TARGETS } from "@/lib/indicators/targets";
import { getAlerts, getIndicators, getMonthlySeries } from "@/lib/indicators/queries";
import { formatBRL, formatPercent } from "@/lib/pricing/engine";
import { QUOTE_STATUS, type QuoteStatus } from "@/lib/pricing/labels";
import { monthlyCash } from "@/lib/execucao/cash";
import { listCashEntries } from "@/lib/execucao/queries";

export const metadata = { title: "Indicadores" };

type Status = "concluido" | "em_validacao" | "previsto";

// Andamento do desenvolvimento (S0 — plano aprovado). Não são indicadores de negócio.
const INCREMENTOS: { id: string; titulo: string; status: Status }[] = [
  { id: "I1", titulo: "Fundação: login, permissões, layout e trilha de auditoria", status: "concluido" },
  { id: "I2", titulo: "Clientes, unidades e contatos com código permanente", status: "concluido" },
  { id: "I2.1", titulo: "Autocadastro do cliente por link individual", status: "concluido" },
  { id: "I3", titulo: "Catálogo de serviços (AUDDOC004/005) e situação de liberação", status: "concluido" },
  { id: "I4", titulo: "Demandas — Registro Único de Atendimento", status: "concluido" },
  { id: "I5", titulo: "Parâmetros financeiros e motor de cálculo AUDDOC011", status: "concluido" },
  { id: "I6", titulo: "Revisões e emissão de propostas (DOCX/PDF)", status: "concluido" },
  { id: "I7", titulo: "Biblioteca documental", status: "concluido" },
  { id: "I8", titulo: "Indicadores gerenciais", status: "concluido" },
  { id: "I9", titulo: "Homologação do MVP", status: "concluido" },
  { id: "I9.1", titulo: "Minha conta, usuários e tema claro/escuro (pedido do Diretor)", status: "em_validacao" },
];

const STATUS = {
  concluido: { label: "Concluído", icon: CheckCircle2, cls: "text-ok" },
  em_validacao: { label: "Em validação", icon: CircleDot, cls: "text-warn" },
  previsto: { label: "Previsto", icon: Circle, cls: "text-muted" },
} as const;

const STAGES: QuoteStatus[] = ["rascunho", "revisada", "emitida", "aceita", "recusada", "cancelada"];

function Kpi({
  label,
  value,
  sub,
  href,
  testid,
  target,
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  href?: string;
  testid: string;
  /** Meta do caderno D9 (texto pronto) — exibida ao lado do valor. */
  target?: string;
}) {
  const body = (
    <>
      <p className="text-xs font-semibold text-muted">{label}</p>
      <p className="mt-1 break-words text-xl font-bold tabular-nums tracking-tight text-navy sm:text-2xl" data-testid={testid}>
        {value}
      </p>
      {/* No celular, só o número e a meta (o detalhe aparece no computador) */}
      {sub && <p className="mt-1 hidden text-xs text-muted sm:block">{sub}</p>}
      {target && (
        <p className="mt-1 text-xs font-medium text-green-dark" data-testid={`${testid}-target`}>
          {target}
        </p>
      )}
    </>
  );
  return href ? (
    <Link href={href} className="block min-w-0 rounded-3xl border border-line/70 bg-white p-4 shadow-card transition hover:border-navy/30 active:scale-[0.99]">
      {body}
    </Link>
  ) : (
    <div className="min-w-0 rounded-3xl border border-line/70 bg-white p-4 shadow-card">{body}</div>
  );
}

/** Indicadores gerenciais (antigo painel do Início, movido no V2 em 25/12/2026 — AUDDOC017 §14). */
export default async function IndicadoresPage({
  searchParams,
}: {
  searchParams: Promise<{ periodo?: string; de?: string; ate?: string; teste?: string }>;
}) {
  await requireAppUser(ADMIN_ONLY);
  const sp = await searchParams;
  const today = todaySaoPaulo();
  const period = resolvePeriod(sp, today);
  const isMonth = MONTH_PRESETS.includes(period.key);
  /** "Meta mensal: X — falta Y" (só compara quando o período é um mês). */
  const monthTarget = (goal: string, value: string | number | null, money: boolean) => {
    const fmt = (v: Decimal) => (money ? formatBRL(v.toFixed(2)) : v.toString());
    const g = new Decimal(goal);
    if (!isMonth) return `Meta mensal: ${fmt(g)}`;
    const missing = g.minus(new Decimal(value ?? 0));
    return missing.gt(0) ? `Meta do mês: ${fmt(g)} — faltam ${fmt(missing)}` : `Meta do mês: ${fmt(g)} — atingida`;
  };
  // Dados de teste: fora por padrão em produção; no desenvolvimento (só há dados fictícios) entram por padrão, com aviso.
  const includeTest = sp.teste === "1" ? true : sp.teste === "0" ? false : !isProduction;
  const cashYear = Number(today.slice(0, 4));
  const [ind, alerts, monthly, cashEntries] = await Promise.all([
    getIndicators(period.from, period.to, includeTest),
    getAlerts(today, includeTest),
    getMonthlySeries(period.to < today ? period.to : today, includeTest),
    listCashEntries(cashYear),
  ]);
  // RF-30: entradas e saídas efetivas do caixa (mês corrente e acumulado do exercício)
  const cash = monthlyCash(includeTest ? cashEntries : cashEntries.filter((e) => !e.is_test), cashYear);
  const cashNow = cash.months[Number(today.slice(5, 7)) - 1];
  const cashTotals = cash.year;
  const cashMonthLabel = `${["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"][Number(today.slice(5, 7)) - 1]} de ${cashYear}`;
  const once: MonthPoint[] = monthly.map((r) => ({
    key: r.key,
    label: r.label,
    quoted: Number(r.ind?.quoted.once ?? 0),
    accepted: Number(r.ind?.accepted.once ?? 0),
    quotedCount: r.ind?.quoted.count ?? 0,
    acceptedCount: r.ind?.accepted.count ?? 0,
  }));
  const recurring: MonthPoint[] = monthly.map((r) => ({
    key: r.key,
    label: r.label,
    quoted: Number(r.ind?.quoted.monthly ?? 0),
    accepted: Number(r.ind?.accepted.monthly ?? 0),
    quotedCount: r.ind?.quoted.count ?? 0,
    acceptedCount: r.ind?.accepted.count ?? 0,
  }));
  const hasRecurring = recurring.some((m) => m.quoted > 0 || m.accepted > 0);
  const monthsLabel = `${monthly[0]?.label} a ${monthly[monthly.length - 1]?.label}`;
  const qs = (extra: Record<string, string>) =>
    `?${new URLSearchParams({ periodo: period.key, ...(period.key === "personalizado" ? { de: period.from, ate: period.to } : {}), teste: includeTest ? "1" : "0", ...extra })}`;

  return (
    <>
      <PageHeader title="Indicadores" description="Calculados a partir dos registros do sistema (AUDDOC017 §14)." />

      <form className="mb-3 flex flex-wrap items-end gap-2" aria-label="Período dos indicadores">
        <label className="min-w-0 flex-1 basis-44 sm:flex-none">
          <span className="mb-1 block text-xs font-semibold text-muted">Período</span>
          <select
            name="periodo"
            defaultValue={period.key}
            className="min-h-11 w-full rounded-full border border-line bg-white px-4 py-2 text-sm font-semibold text-ink outline-none focus:border-navy"
          >
            {(Object.keys(PRESETS) as PresetKey[]).map((k) => (
              <option key={k} value={k}>
                {PRESETS[k]}
              </option>
            ))}
          </select>
        </label>
        <input type="hidden" name="teste" value={includeTest ? "1" : "0"} />
        <button type="submit" className="min-h-11 rounded-full bg-navy px-5 text-sm font-bold text-white transition active:scale-95">
          Aplicar
        </button>
        {/* Datas do período personalizado: recolhidas para não ocupar a tela do celular */}
        <details className="group w-full sm:w-auto" open={period.key === "personalizado"}>
          <summary className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-navy hover:bg-tint">
            <CalendarRange size={16} aria-hidden /> Datas personalizadas
            <ChevronDown size={15} className="transition group-open:rotate-180" aria-hidden />
          </summary>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:flex">
            <label className="min-w-0">
              <span className="mb-1 block text-xs font-semibold text-muted">De</span>
              <input type="date" name="de" defaultValue={period.from} className="min-h-11 w-full rounded-3xl border border-line/70 bg-white shadow-card px-3 py-2 text-sm" />
            </label>
            <label className="min-w-0">
              <span className="mb-1 block text-xs font-semibold text-muted">Até</span>
              <input type="date" name="ate" defaultValue={period.to} className="min-h-11 w-full rounded-3xl border border-line/70 bg-white shadow-card px-3 py-2 text-sm" />
            </label>
          </div>
        </details>
      </form>

      <div className="mb-5 flex flex-wrap items-center gap-x-3 gap-y-1">
        <p className="text-sm text-muted" data-testid="period-label">
          <strong className="text-ink">{period.label}</strong>
          {includeTest ? (
            <span className="ml-2 rounded-full bg-warn/10 px-2 py-0.5 text-xs font-semibold text-warn">Inclui dados de TESTE</span>
          ) : (
            <span className="ml-2 text-xs">Sem dados de teste</span>
          )}
        </p>
        <Link href={qs({ teste: includeTest ? "0" : "1" })} className="text-xs font-semibold text-navy hover:underline" data-testid="toggle-test">
          {includeTest ? "Excluir dados de teste" : "Incluir dados de teste"}
        </Link>
      </div>

      {alerts.length > 0 && (
        <section className="mb-6 space-y-2" aria-label="Alertas" data-testid="alerts">
          <h2 className="flex items-center gap-1.5 text-sm font-semibold text-danger">
            <BellRing size={16} aria-hidden /> Alertas ({alerts.length})
          </h2>
          {alerts.map((a) => (
            <Link
              key={a.text}
              href={a.href}
              data-testid="alert"
              className={`flex items-start gap-2 rounded-2xl border border-danger/30 bg-alert-bg px-3.5 py-3 text-sm font-medium text-alert-ink hover:underline ${
                a.kind === "warning" ? "border-l-4 border-l-danger" : ""
              }`}
            >
              {a.kind === "warning" ? (
                <AlertTriangle size={16} className="mt-0.5 shrink-0 text-danger" aria-label="Atenção" />
              ) : (
                <BellRing size={16} className="mt-0.5 shrink-0 text-danger" aria-label="Aviso" />
              )}
              {a.text}
            </Link>
          ))}
        </section>
      )}

      {!ind ? (
        <p role="alert" className="mb-6 rounded-2xl border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger">
          Não foi possível calcular os indicadores.
        </p>
      ) : (
        <>
          <h2 className="mb-2 text-lg font-bold tracking-tight text-ink">Vendas</h2>
          <section className="grid grid-cols-2 gap-3 xl:grid-cols-4" aria-label="Indicadores de vendas">
            <Kpi
              label="Propostas em aberto"
              value={ind.quotes_open_now}
              sub={`${ind.quotes_open} criadas no período (rascunho, revisada ou emitida)`}
              href="/orcamentos"
              testid="kpi-open"
            />
            <Kpi
              label="Valor cotado"
              value={formatBRL(ind.quoted.once)}
              sub={
                <>
                  {Number(ind.quoted.monthly) > 0 && <span className="block">+ {formatBRL(ind.quoted.monthly)}/mês (recorrente)</span>}
                  {ind.quoted.count} proposta(s) emitida(s) no período
                </>
              }
              testid="kpi-quoted"
              target={monthTarget(TARGETS.quotedPerMonth, ind.quoted.once, true)}
            />
            <Kpi
              label="Valor aceito"
              value={formatBRL(ind.accepted.once)}
              sub={
                <>
                  {Number(ind.accepted.monthly) > 0 && <span className="block">+ {formatBRL(ind.accepted.monthly)}/mês (recorrente)</span>}
                  {ind.accepted.count} proposta(s) aceita(s) no período
                </>
              }
              testid="kpi-accepted"
            />
            <Kpi
              label="Conversão"
              value={ind.conversion === null ? "sem dados" : formatPercent(ind.conversion)}
              sub={`${ind.decisions.accepted} aceita(s) ÷ ${ind.decisions.accepted + ind.decisions.refused} com decisão no período`}
              testid="kpi-conversion"
              target={`Meta: ${formatPercent(TARGETS.conversion)}`}
            />
            <Kpi
              label="Ticket médio aceito"
              value={ind.accepted.avg_once === null ? "sem dados" : formatBRL(ind.accepted.avg_once)}
              sub={ind.accepted.avg_monthly === null ? "Valor único por proposta aceita" : `Mensal: ${formatBRL(ind.accepted.avg_monthly)}/mês`}
              testid="kpi-ticket"
              target={`Meta: ${formatBRL(TARGETS.avgTicket)}`}
            />
          </section>

          <h2 className="mb-2 mt-6 text-lg font-bold tracking-tight text-ink">Clientes e demandas</h2>
          <section className="grid grid-cols-2 gap-3 xl:grid-cols-4" aria-label="Indicadores de clientes e demandas">
            <Kpi label="Clientes ativos" value={ind.clients_active} sub="Situação atual" href="/clientes" testid="kpi-clients" />
            <Kpi
              label="Demandas pendentes"
              value={ind.demands.pending}
              sub={`${ind.demands.overdue} com prazo vencido`}
              href="/demandas"
              testid="kpi-demands"
            />
            <Kpi
              label="Demandas recebidas"
              value={ind.demands.received}
              sub="No período"
              href="/demandas?grupo=todas"
              testid="kpi-received"
              target={monthTarget(String(TARGETS.demandsPerMonth), String(ind.demands.received), false)}
            />
          </section>

          <section className="mt-6" aria-label="Caixa efetivo" data-testid="cash-kpis">
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-lg font-bold tracking-tight text-ink">
                Caixa <span className="text-sm font-semibold text-muted">· {cashMonthLabel}</span>
              </h2>
              <Link href="/caixa" className="text-sm font-semibold text-navy hover:underline">
                Abrir caixa gerencial
              </Link>
            </div>
            <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
              <Kpi label="Recebido no mês" value={formatBRL(cashNow.totals.recebimento)} sub="Dinheiro que entrou (não é valor cotado)" href="/caixa" testid="kpi-cash-in" />
              <Kpi label="Pago no mês" value={formatBRL(cashNow.payments)} sub="Custos, fixos, pró-labore, tributos e outros" href="/caixa" testid="kpi-cash-out" />
              <Kpi label="Resultado de caixa do mês" value={cashNow.balance === null ? "sem lançamentos" : formatBRL(cashNow.balance)} sub="Recebido − pago" href="/caixa" testid="kpi-cash-result" />
              <Kpi label={`Saldo acumulado ${cashYear}`} value={formatBRL(cashTotals.balance)} sub="Soma dos meses do exercício" href="/caixa" testid="kpi-cash-balance" />
            </div>
            <p className="mt-2 hidden text-xs text-muted sm:block">AUDDOC011 §7: o caixa mostra só movimentações efetivas; não demonstra lucro contábil nem DRE.</p>
          </section>

          <p className="mt-3 text-xs text-muted">
            Cotado e aceito são valores de propostas, <strong>não dinheiro recebido</strong>. Valores únicos e mensais nunca são somados.
          </p>

          <div className="mt-6 grid gap-4 lg:grid-cols-2">
            <ChartCard
              className="lg:col-span-2"
              testid="chart-monthly"
              title={`Quanto cotamos e quanto foi aceito por mês (${monthsLabel})`}
              how={
                <>
                  cada mês tem duas colunas. A <strong>azul</strong> é o total das propostas emitidas no mês; a <strong>verde</strong>, o total das
                  aceitas no mês. Quanto mais a verde se aproxima da azul, melhor. São valores únicos (pagos uma vez); passe o mouse sobre a
                  coluna para ver o valor exato.
                </>
              }
            >
              <MonthlyColumns data={once} />
            </ChartCard>

            {hasRecurring && (
              <ChartCard
                className="lg:col-span-2"
                testid="chart-recurring"
                title={`Contratos mensais: valor por mês cotado e aceito (${monthsLabel})`}
                how="mesma leitura do gráfico acima, mas só com os serviços cobrados todo mês. Fica separado porque valor mensal não se soma com valor único."
              >
                <MonthlyColumns data={recurring} unit=" (por mês)" />
              </ChartCard>
            )}

            <ChartCard
              testid="stages"
              title="Em que etapa estão as cotações do período?"
              how="cada barra conta as cotações criadas no período conforme a situação em que estão hoje. Barras longas em Rascunho ou Revisada indicam propostas paradas antes de chegar ao cliente."
            >
              <HBars
                rows={STAGES.map((s) => ({
                  key: s,
                  label: QUOTE_STATUS[s].label,
                  value: ind.quotes_by_stage[s] ?? 0,
                  hint: `${QUOTE_STATUS[s].label}: ${ind.quotes_by_stage[s] ?? 0} cotação(ões)`,
                }))}
              />
            </ChartCard>

            <div className="grid gap-4">
              <ChartCard
                testid="chart-conversion"
                title="Das propostas respondidas, quantas foram aceitas?"
                how="considera só as propostas em que o cliente respondeu no período. Ex.: 2 aceitas e 1 recusada = 67% de conversão."
              >
                <p className="mb-3 text-3xl font-semibold tabular-nums text-navy">
                  {ind.conversion === null ? "—" : formatPercent(ind.conversion)}
                  <span className="ml-2 text-xs font-normal text-muted">de conversão</span>
                </p>
                <SplitBar
                  testid="split-decisions"
                  emptyText="Nenhuma resposta de cliente no período"
                  parts={[
                    { label: "Aceitas", value: ind.decisions.accepted, color: "var(--color-ok)" },
                    { label: "Recusadas", value: ind.decisions.refused, color: "var(--color-danger)" },
                  ]}
                />
              </ChartCard>

              <ChartCard
                testid="chart-demands"
                title="As demandas em aberto estão no prazo?"
                how="mostra todas as demandas ainda em andamento hoje. A parte vermelha são as que já passaram do prazo e precisam de atenção."
              >
                <SplitBar
                  testid="split-demands"
                  emptyText="Nenhuma demanda em aberto"
                  parts={[
                    { label: "No prazo", value: Math.max(0, ind.demands.pending - ind.demands.overdue), color: "var(--color-ok)" },
                    { label: "Prazo vencido", value: ind.demands.overdue, color: "var(--color-danger)" },
                  ]}
                />
              </ChartCard>
            </div>
          </div>
        </>
      )}

      <details className="group mt-6 rounded-3xl border border-line/70 bg-white shadow-card">
        <summary className="flex min-h-12 cursor-pointer items-center gap-2 px-5 py-3 text-sm font-semibold text-ink">
          <span className="flex-1">Andamento do desenvolvimento</span>
          <ChevronDown size={16} className="text-muted transition group-open:rotate-180" aria-hidden />
        </summary>
        <ol className="divide-y divide-line border-t border-line">
          {INCREMENTOS.map((inc) => {
            const s = STATUS[inc.status];
            const Icon = s.icon;
            return (
              <li key={inc.id} className="flex items-center gap-3 px-5 py-3 text-sm">
                <span className="w-9 font-mono text-xs font-semibold text-muted">{inc.id}</span>
                <span className="flex-1 text-ink">{inc.titulo}</span>
                <span className={`flex items-center gap-1.5 text-xs font-medium ${s.cls}`}>
                  <Icon size={15} aria-hidden /> {s.label}
                </span>
              </li>
            );
          })}
        </ol>
      </details>
    </>
  );
}
