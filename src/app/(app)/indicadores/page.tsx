import Decimal from "decimal.js";
import Link from "next/link";
import { AlertTriangle, ArrowDownRight, ArrowUpRight, BellRing, CalendarRange, ChevronRight } from "lucide-react";
import { ChartCard, HBars, MonthlyColumns, SplitBar, type MonthPoint } from "@/components/charts";
import { PageHeader } from "@/components/page";
import { requireAppUser } from "@/lib/auth";
import { ADMIN_ONLY } from "@/lib/permissions";
import { isProduction } from "@/lib/env";
import { formatDateTime, todaySaoPaulo } from "@/lib/format";
import { resolvePeriod, type PresetKey } from "@/lib/indicators/period";
import { MONTH_PRESETS, TARGETS } from "@/lib/indicators/targets";
import { getAlerts, getIndicators, getMonthlySeries, type Indicators } from "@/lib/indicators/queries";
import { getPainel } from "@/lib/indicators/painel";
import { anel, META_CLIENTES_MES } from "@/lib/indicators/painel-calc";
import { periodoAnterior, progressoMeta, ultimosMeses, variacao, type Variacao } from "@/lib/indicators/visao";
import { formatBRL, formatPercent } from "@/lib/pricing/engine";
import { QUOTE_STATUS, type QuoteStatus } from "@/lib/pricing/labels";
import { monthlyCash } from "@/lib/execucao/cash";
import { totaisAbertos } from "@/lib/execucao/contas";
import { listBillsForCash, listCashEntries } from "@/lib/execucao/queries";

export const metadata = { title: "Indicadores" };

const STAGES: QuoteStatus[] = ["rascunho", "revisada", "emitida", "aceita", "recusada", "cancelada"];
const CHIPS: { key: PresetKey; label: string }[] = [
  { key: "mes", label: "Este mês" },
  { key: "mes_anterior", label: "Mês passado" },
  { key: "90d", label: "90 dias" },
  { key: "ano", label: "Ano" },
];
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/**
 * Indicadores (V4, 29/12/2026 — reformulação completa a pedido do Diretor). De cima para baixo:
 *   1. período em botões (sem "Aplicar") e de onde vêm os números;
 *   2. "Metas do mês": 4 anéis (cotado, conversão, ticket, demandas) com a comparação ao período anterior;
 *   3. Dinheiro (caixa efetivo, 6 meses e o que ainda vem), Vendas, Prospecção e Operação — cada cartão diz a fonte e
 *      leva aos registros;
 *   4. gráficos com "Como ler".
 * Os números vêm das mesmas funções do banco (AUDDOC017 §14, CA-11): só a apresentação mudou.
 */
export default async function IndicadoresPage({ searchParams }: { searchParams: Promise<{ periodo?: string; de?: string; ate?: string; teste?: string }> }) {
  await requireAppUser(ADMIN_ONLY);
  const sp = await searchParams;
  const today = todaySaoPaulo();
  const period = resolvePeriod(sp, today);
  const isMonth = MONTH_PRESETS.includes(period.key);
  const anterior = periodoAnterior(period.from, period.to);
  // Dados de teste: fora por padrão em produção; no desenvolvimento (só há dados fictícios) entram por padrão, com aviso.
  const includeTest = sp.teste === "1" ? true : sp.teste === "0" ? false : !isProduction;
  const thisYear = Number(today.slice(0, 4));
  const seis = ultimosMeses(today, 6);
  const precisaAnoPassado = seis[0].ano < thisYear;
  const ym = today.slice(0, 7);
  const fimMes = `${ym}-${String(new Date(Date.UTC(thisYear, Number(ym.slice(5, 7)), 0)).getUTCDate()).padStart(2, "0")}`;
  const [ind, indAnt, alerts, monthly, cashThis, cashPrev, painel, contas] = await Promise.all([
    getIndicators(period.from, period.to, includeTest),
    getIndicators(anterior.from, anterior.to, includeTest),
    getAlerts(today, includeTest),
    getMonthlySeries(period.to < today ? period.to : today, includeTest),
    listCashEntries(thisYear),
    precisaAnoPassado ? listCashEntries(thisYear - 1) : Promise.resolve([]),
    getPainel(),
    listBillsForCash(`${ym}-01`, fimMes),
  ]);
  const semTeste = <T extends { is_test: boolean }>(xs: T[]) => (includeTest ? xs : xs.filter((x) => !x.is_test));
  // RF-30: entradas e saídas efetivas do caixa
  const caixa = monthlyCash(semTeste(cashThis), thisYear);
  const caixaAnt = monthlyCash(semTeste(cashPrev), thisYear - 1);
  const mesCaixa = caixa.months[Number(ym.slice(5, 7)) - 1];
  const serieCaixa = seis.map((m) => {
    const c = (m.ano === thisYear ? caixa : caixaAnt).months[m.mes - 1];
    return { rotulo: m.rotulo, entrou: Number(c.totals.recebimento), saiu: Number(c.payments) };
  });
  const maxCaixa = Math.max(1, ...serieCaixa.flatMap((s) => [s.entrou, s.saiu]));
  const aindaVem = totaisAbertos(semTeste(contas).filter((c) => c.status === "aberta"), fimMes);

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
  const chip = (k: PresetKey) => `?${new URLSearchParams({ periodo: k, teste: includeTest ? "1" : "0" })}`;
  const nomeAnterior = period.key === "mes" ? "mês passado" : period.key === "ano" ? "ano passado" : "período anterior";
  const tituloMetas = isMonth ? `Metas de ${MESES[Number(period.from.slice(5, 7)) - 1]}` : "Metas (são mensais)";
  const pros = painel ? anel(painel) : null;

  return (
    <>
      <PageHeader title="Indicadores" description="Tudo calculado direto dos registros do sistema. Toque em um cartão para ver de onde veio." />

      {/* Período: um toque, sem "Aplicar" */}
      <nav aria-label="Período dos indicadores" className="no-scrollbar -mx-4 mb-2 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
        {CHIPS.map((c) => {
          const on = c.key === period.key;
          return (
            <Link
              key={c.key}
              href={chip(c.key)}
              aria-current={on ? "page" : undefined}
              data-testid={`periodo-${c.key}`}
              className={`inline-flex min-h-11 shrink-0 items-center rounded-full px-4 text-sm font-bold transition active:scale-95 ${on ? "bg-navy text-white" : "border border-line/70 bg-white text-ink shadow-card"}`}
            >
              {c.label}
            </Link>
          );
        })}
      </nav>
      <details className="group mb-2" open={period.key === "personalizado"}>
        <summary
          className={`inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-full px-1 text-sm font-semibold ${period.key === "personalizado" ? "text-ink" : "text-navy"}`}
        >
          <CalendarRange size={16} aria-hidden /> Escolher datas
        </summary>
        <form className="mt-2 grid grid-cols-2 gap-2 rounded-3xl border border-line/70 bg-white p-3 shadow-card sm:w-96" aria-label="Datas do período">
          <input type="hidden" name="periodo" value="personalizado" />
          <input type="hidden" name="teste" value={includeTest ? "1" : "0"} />
          <label className="min-w-0 text-xs font-semibold text-muted">
            De
            <input type="date" name="de" defaultValue={period.from} className="mt-1 min-h-11 w-full rounded-2xl border border-line bg-white px-3 text-sm text-ink" />
          </label>
          <label className="min-w-0 text-xs font-semibold text-muted">
            Até
            <input type="date" name="ate" defaultValue={period.to} className="mt-1 min-h-11 w-full rounded-2xl border border-line bg-white px-3 text-sm text-ink" />
          </label>
          <button type="submit" className="col-span-2 min-h-11 rounded-full bg-navy text-sm font-bold text-white">
            Ver período
          </button>
        </form>
      </details>
      <div className="mb-5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
        <p data-testid="period-label">
          <strong className="text-sm text-ink">{period.label}</strong>
          {includeTest ? (
            <span className="ml-2 rounded-full bg-warn/10 px-2 py-0.5 font-semibold text-warn">Inclui dados de TESTE</span>
          ) : (
            <span className="ml-2">Sem dados de teste</span>
          )}
        </p>
        <span>Atualizado {formatDateTime(new Date().toISOString())}</span>
        <Link href={qs({ teste: includeTest ? "0" : "1" })} className="font-semibold text-navy hover:underline" data-testid="toggle-test">
          {includeTest ? "Excluir dados de teste" : "Incluir dados de teste"}
        </Link>
      </div>

      {alerts.length > 0 && (
        <section className="mb-5 rounded-3xl border border-danger/30 bg-white p-3 shadow-card" aria-label="Alertas" data-testid="alerts">
          <h2 className="mb-2 flex items-center gap-1.5 px-1 text-sm font-extrabold text-danger">
            <BellRing size={16} aria-hidden /> {alerts.length === 1 ? "1 ponto de atenção" : `${alerts.length} pontos de atenção`}
          </h2>
          <ul className="space-y-1.5">
            {alerts.map((a) => (
              <li key={a.text}>
                <Link
                  href={a.href}
                  data-testid="alert"
                  className="flex min-h-11 items-start gap-2 rounded-2xl bg-alert-bg px-3 py-2.5 text-sm font-medium text-alert-ink hover:underline"
                >
                  <AlertTriangle size={16} className="mt-0.5 shrink-0 text-danger" aria-label={a.kind === "warning" ? "Atenção" : "Aviso"} />
                  <span className="flex-1">{a.text}</span>
                  <ChevronRight size={16} className="mt-0.5 shrink-0 opacity-60" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!ind ? (
        <p role="alert" className="mb-6 rounded-2xl border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger">
          Não foi possível calcular os indicadores. Tente de novo em instantes.
        </p>
      ) : (
        <>
          {/* Metas: 4 anéis */}
          <section aria-label={tituloMetas} data-testid="metas" className="mb-5 rounded-3xl bg-marinho p-4 text-branco shadow-float sm:p-5 dark:ring-1 dark:ring-branco/10">
            <div className="mb-3 flex items-baseline justify-between gap-2">
              <h2 className="text-[17px] font-extrabold">{tituloMetas}</h2>
              <span className="text-xs text-branco/70">vs {nomeAnterior}</span>
            </div>
            <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
              <Meta
                rotulo="Valor cotado"
                valor={formatBRL(ind.quoted.once)}
                testid="kpi-quoted"
                metaTexto={metaMensal(TARGETS.quotedPerMonth, ind.quoted.once, isMonth, true)}
                progresso={isMonth ? progressoMeta(ind.quoted.once, TARGETS.quotedPerMonth) : null}
                comparacao={variacao(ind.quoted.once, indAnt?.quoted.once ?? null)}
              />
              <Meta
                rotulo="Conversão"
                valor={ind.conversion === null ? "sem dados" : formatPercent(ind.conversion)}
                testid="kpi-conversion"
                metaTexto={`Meta: ${formatPercent(TARGETS.conversion)}`}
                progresso={ind.conversion === null ? null : progressoMeta(ind.conversion, TARGETS.conversion)}
                comparacao={variacao(ind.conversion, indAnt?.conversion ?? null)}
              />
              <Meta
                rotulo="Ticket médio"
                valor={ind.accepted.avg_once === null ? "sem dados" : formatBRL(ind.accepted.avg_once)}
                testid="kpi-ticket"
                metaTexto={`Meta: ${formatBRL(TARGETS.avgTicket)}`}
                progresso={ind.accepted.avg_once === null ? null : progressoMeta(ind.accepted.avg_once, TARGETS.avgTicket)}
                comparacao={variacao(ind.accepted.avg_once, indAnt?.accepted.avg_once ?? null)}
              />
              <Meta
                rotulo="Demandas"
                valor={String(ind.demands.received)}
                testid="kpi-received"
                metaTexto={metaMensal(String(TARGETS.demandsPerMonth), String(ind.demands.received), isMonth, false)}
                progresso={isMonth ? progressoMeta(ind.demands.received, TARGETS.demandsPerMonth) : null}
                comparacao={variacao(ind.demands.received, indAnt?.demands.received ?? null)}
                href="/demandas?grupo=todas"
              />
            </div>
          </section>

          <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
            {/* Dinheiro */}
            <Bloco
              titulo="💰 Dinheiro"
              subtitulo={`Caixa de ${MESES[Number(ym.slice(5, 7)) - 1]}: só o que entrou e saiu de fato`}
              testid="cash-kpis"
              link={{ href: "/caixa", rotulo: "Abrir caixa gerencial" }}
              fonte="Fonte: lançamentos do Caixa (AUDDOC011 §7). Não é contabilidade nem DRE."
            >
              <div className="flex items-end justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-muted">Resultado do mês</p>
                  <p className={`text-[28px] font-extrabold leading-tight tabular-nums ${mesCaixa.balance?.startsWith("-") ? "text-danger" : "text-ink"}`} data-testid="kpi-cash-result">
                    {mesCaixa.balance === null ? "sem lançamentos" : formatBRL(mesCaixa.balance)}
                  </p>
                </div>
                <p className="text-right text-xs text-muted">
                  Saldo {thisYear}
                  <span className="block text-sm font-bold tabular-nums text-ink" data-testid="kpi-cash-balance">
                    {formatBRL(caixa.year.balance)}
                  </span>
                </p>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Linha icone={<ArrowUpRight size={16} className="text-ok" aria-hidden />} rotulo="Entrou" valor={formatBRL(mesCaixa.totals.recebimento)} testid="kpi-cash-in" />
                <Linha icone={<ArrowDownRight size={16} className="text-danger" aria-hidden />} rotulo="Saiu" valor={formatBRL(mesCaixa.payments)} testid="kpi-cash-out" />
              </div>
              {/* 6 meses: entrou × saiu */}
              <div className="mt-4" aria-label="Entrou e saiu nos últimos 6 meses" role="img">
                <div className="flex h-24 items-end gap-2">
                  {serieCaixa.map((s) => (
                    <div key={s.rotulo} className="flex flex-1 flex-col items-center gap-1">
                      <div className="flex h-20 w-full items-end justify-center gap-0.5">
                        <span className="w-2.5 rounded-t bg-ok" style={{ height: `${Math.max(2, (s.entrou / maxCaixa) * 100)}%` }} title={`Entrou ${formatBRL(s.entrou.toFixed(2))}`} />
                        <span className="w-2.5 rounded-t bg-danger" style={{ height: `${Math.max(2, (s.saiu / maxCaixa) * 100)}%` }} title={`Saiu ${formatBRL(s.saiu.toFixed(2))}`} />
                      </div>
                      <span className="text-[11px] text-muted">{s.rotulo}</span>
                    </div>
                  ))}
                </div>
                <p className="mt-1 flex gap-3 text-[11px] text-muted">
                  <span className="inline-flex items-center gap-1">
                    <span className="size-2 rounded-sm bg-ok" aria-hidden /> entrou
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="size-2 rounded-sm bg-danger" aria-hidden /> saiu
                  </span>
                </p>
              </div>
              <p className="mt-3 rounded-2xl bg-tint px-3 py-2 text-sm text-ink">
                Até o fim do mês ainda: <strong className="tabular-nums">{formatBRL(aindaVem.receber)}</strong> a receber ·{" "}
                <strong className="tabular-nums">{formatBRL(aindaVem.pagar)}</strong> a pagar
              </p>
            </Bloco>

            {/* Vendas */}
            <Bloco
              titulo="📈 Vendas"
              subtitulo="Propostas do período"
              link={{ href: "/orcamentos", rotulo: "Ver orçamentos" }}
              fonte={`Fonte: ${contarTxt(ind.quoted.count, "proposta emitida", "propostas emitidas")} e ${contarTxt(ind.accepted.count, "aceita", "aceitas")} no período.`}
            >
              <Funil ind={ind} />
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Linha rotulo="Em aberto agora" valor={String(ind.quotes_open_now)} testid="kpi-open" href="/orcamentos" />
                <Linha
                  rotulo="Valor aceito"
                  valor={formatBRL(ind.accepted.once)}
                  testid="kpi-accepted"
                  extra={Number(ind.accepted.monthly) > 0 ? `+ ${formatBRL(ind.accepted.monthly)}/mês` : undefined}
                />
              </div>
              <div className="mt-4" data-testid="chart-conversion">
                <p className="mb-2 text-xs font-semibold text-muted">Das propostas respondidas, quantas foram aceitas?</p>
                <SplitBar
                  testid="split-decisions"
                  emptyText="Nenhuma resposta de cliente no período"
                  parts={[
                    { label: "Aceitas", value: ind.decisions.accepted, color: "var(--color-ok)" },
                    { label: "Recusadas", value: ind.decisions.refused, color: "var(--color-danger)" },
                  ]}
                />
                <p className="mt-2 text-xs text-muted">
                  <strong className="text-ink">Como ler:</strong> conta só as propostas em que o cliente respondeu no período. Ex.: 2 aceitas e 1 recusada = 67%.
                </p>
              </div>
            </Bloco>

            {/* Prospecção */}
            <Bloco
              titulo="🎯 Prospecção"
              subtitulo={`Clientes novos em ${MESES[Number(ym.slice(5, 7)) - 1]}`}
              link={{ href: "/prospeccao/resultados", rotulo: "Ver resultados" }}
              fonte="Fonte: contatos, respostas e fases do funil da prospecção (este mês)."
              testid="bloco-prospeccao"
            >
              {!painel || !pros ? (
                <p className="text-sm text-muted">Sem dados da prospecção agora.</p>
              ) : (
                <>
                  <div className="flex items-center gap-4">
                    <Anel fracao={pros.fracao} centro={`${pros.valor}`} sub={`de ${META_CLIENTES_MES}`} batida={pros.batida} />
                    <div className="min-w-0">
                      <p className="text-[17px] font-extrabold text-ink">{pros.batida ? "Meta do mês batida! 🎉" : `Faltam ${pros.faltamDias} dias no mês`}</p>
                      <p className="text-sm text-muted">Meta: {META_CLIENTES_MES} cliente novo por mês.</p>
                    </div>
                  </div>
                  <ul className="mt-3 grid grid-cols-4 gap-1.5 text-center">
                    {[
                      ["Contatos", painel.mes.contatos],
                      ["Respostas", painel.mes.respostas],
                      ["Diagnóst.", painel.mes.diagnosticos],
                      ["Propostas", painel.mes.propostas],
                    ].map(([r, v]) => (
                      <li key={r as string} className="rounded-2xl bg-tint px-1 py-2">
                        <span className="block text-lg font-extrabold tabular-nums text-ink">{(v as number).toLocaleString("pt-BR")}</span>
                        <span className="block text-[11px] text-muted">{r}</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </Bloco>

            {/* Operação */}
            <Bloco titulo="🧰 Operação" subtitulo="Clientes e demandas hoje" link={{ href: "/demandas", rotulo: "Ver demandas" }} fonte="Fonte: cadastro de clientes e demandas em andamento.">
              <div className="grid grid-cols-2 gap-2">
                <Linha rotulo="Clientes ativos" valor={String(ind.clients_active)} testid="kpi-clients" href="/clientes" />
                <Linha
                  rotulo="Demandas em aberto"
                  valor={String(ind.demands.pending)}
                  testid="kpi-demands"
                  href="/demandas"
                  extra={ind.demands.overdue ? `${ind.demands.overdue} com prazo vencido` : "todas no prazo"}
                />
              </div>
              <div className="mt-4" data-testid="chart-demands">
                <p className="mb-2 text-xs font-semibold text-muted">As demandas em aberto estão no prazo?</p>
                <SplitBar
                  testid="split-demands"
                  emptyText="Nenhuma demanda em aberto"
                  parts={[
                    { label: "No prazo", value: Math.max(0, ind.demands.pending - ind.demands.overdue), color: "var(--color-ok)" },
                    { label: "Prazo vencido", value: ind.demands.overdue, color: "var(--color-danger)" },
                  ]}
                />
                <p className="mt-2 text-xs text-muted">
                  <strong className="text-ink">Como ler:</strong> a parte vermelha são as demandas que já passaram do prazo.
                </p>
              </div>
            </Bloco>
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <ChartCard
              className="lg:col-span-2"
              testid="chart-monthly"
              title={`Quanto cotamos e quanto foi aceito (${monthsLabel})`}
              how={
                <>
                  cada mês tem duas colunas: a <strong>azul</strong> é o total das propostas emitidas; a <strong>verde</strong>, o das aceitas. Quanto mais a verde se
                  aproxima da azul, melhor. Toque na coluna para ver o valor.
                </>
              }
            >
              <MonthlyColumns data={once} />
            </ChartCard>
            {hasRecurring && (
              <ChartCard
                className="lg:col-span-2"
                testid="chart-recurring"
                title={`Contratos mensais: cotado e aceito por mês (${monthsLabel})`}
                how="mesma leitura do gráfico acima, só com serviços cobrados todo mês. Fica separado porque valor mensal não se soma com valor único."
              >
                <MonthlyColumns data={recurring} unit=" (por mês)" />
              </ChartCard>
            )}
            <ChartCard
              className="lg:col-span-2"
              testid="stages"
              title="Em que etapa estão as cotações do período?"
              how="cada barra conta as cotações criadas no período pela situação de hoje. Muitas em Rascunho ou Revisada = propostas paradas antes de chegar ao cliente."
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
          </div>

          <p className="mt-4 text-xs text-muted">
            Cotado e aceito são valores de propostas, <strong>não dinheiro recebido</strong>. Valores únicos e mensais nunca são somados.
          </p>
        </>
      )}
    </>
  );
}

const contarTxt = (n: number, um: string, varios: string) => `${n.toLocaleString("pt-BR")} ${n === 1 ? um : varios}`;

/** "Meta do mês: X — faltam Y" (só compara quando o período é um mês). */
function metaMensal(goal: string, value: string | number | null, isMonth: boolean, money: boolean): string {
  const fmt = (v: Decimal) => (money ? formatBRL(v.toFixed(2)) : v.toString());
  const g = new Decimal(goal);
  if (!isMonth) return `Meta mensal: ${fmt(g)}`;
  const missing = g.minus(new Decimal(value ?? 0));
  return missing.gt(0) ? `Meta do mês: ${fmt(g)} — faltam ${fmt(missing)}` : `Meta do mês: ${fmt(g)} — atingida`;
}

function Anel({ fracao, centro, sub, batida, tamanho = 76, claro = false }: { fracao: number; centro: string; sub?: string; batida: boolean; tamanho?: number; claro?: boolean }) {
  const s = 8;
  const r = (tamanho - s) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative shrink-0" style={{ width: tamanho, height: tamanho }} aria-hidden>
      <svg width={tamanho} height={tamanho} viewBox={`0 0 ${tamanho} ${tamanho}`} className="-rotate-90">
        <circle cx={tamanho / 2} cy={tamanho / 2} r={r} fill="none" stroke={claro ? "rgba(255,255,255,0.15)" : "var(--color-tint)"} strokeWidth={s} />
        <circle
          cx={tamanho / 2}
          cy={tamanho / 2}
          r={r}
          fill="none"
          stroke={batida ? "var(--color-green-dark)" : "var(--color-green)"}
          strokeWidth={s}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - Math.max(0, Math.min(1, fracao)))}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        <span>
          <span className={`block text-[20px] font-extrabold leading-none tabular-nums ${claro ? "text-branco" : "text-ink"}`}>{centro}</span>
          {sub && <span className={`block text-[10px] font-semibold ${claro ? "text-branco/70" : "text-muted"}`}>{sub}</span>}
        </span>
      </div>
    </div>
  );
}

function Seta({ v }: { v: Variacao }) {
  if (!v) return null;
  const cls = v.tom === "bom" ? "bg-green/25 text-green" : v.tom === "ruim" ? "bg-[#ff8a80]/20 text-[#ff8a80]" : "bg-branco/10 text-branco/70";
  return <span className={`rounded-full px-1.5 py-0.5 text-[11px] font-bold ${cls}`}>{v.texto}</span>;
}

function Meta({
  rotulo,
  valor,
  testid,
  metaTexto,
  progresso,
  comparacao,
  href,
}: {
  rotulo: string;
  valor: string;
  testid: string;
  metaTexto: string;
  progresso: ReturnType<typeof progressoMeta> | null;
  comparacao: Variacao;
  href?: string;
}) {
  const corpo = (
    <>
      <div className="flex items-center justify-between gap-1">
        <p className="truncate text-xs font-semibold text-branco/75">{rotulo}</p>
        <Seta v={comparacao} />
      </div>
      <p className="mt-1 break-words text-[19px] font-extrabold leading-tight tabular-nums" data-testid={testid}>
        {valor}
      </p>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-branco/15" aria-hidden>
        <div className={`h-full rounded-full ${progresso?.batida ? "bg-green" : "bg-green/80"}`} style={{ width: `${Math.round((progresso?.fracao ?? 0) * 100)}%` }} />
      </div>
      <p className="mt-1.5 text-[11px] leading-snug text-branco/70" data-testid={`${testid}-target`}>
        {metaTexto}
      </p>
    </>
  );
  const cls = "block min-w-0 rounded-2xl bg-branco/[0.07] p-3";
  return href ? (
    <Link href={href} className={`${cls} active:scale-[0.99]`}>
      {corpo}
    </Link>
  ) : (
    <div className={cls}>{corpo}</div>
  );
}

function Bloco({
  titulo,
  subtitulo,
  link,
  fonte,
  testid,
  children,
}: {
  titulo: string;
  subtitulo: string;
  link: { href: string; rotulo: string };
  fonte: string;
  testid?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-3xl border border-line/70 bg-white p-4 shadow-card sm:p-5" aria-label={titulo} data-testid={testid}>
      <div className="mb-3 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-[17px] font-extrabold text-ink">{titulo}</h2>
          <p className="text-xs text-muted">{subtitulo}</p>
        </div>
        <Link href={link.href} className="inline-flex min-h-11 shrink-0 items-center gap-0.5 text-sm font-bold text-navy">
          {link.rotulo} <ChevronRight size={16} aria-hidden />
        </Link>
      </div>
      {children}
      <p className="mt-4 border-t border-line pt-2.5 text-[11px] text-muted">{fonte}</p>
    </section>
  );
}

function Linha({ rotulo, valor, testid, href, icone, extra }: { rotulo: string; valor: string; testid?: string; href?: string; icone?: React.ReactNode; extra?: string }) {
  const corpo = (
    <>
      <span className="flex items-center gap-1 text-xs font-semibold text-muted">
        {icone}
        {rotulo}
      </span>
      <span className="mt-0.5 block text-lg font-extrabold tabular-nums text-ink" data-testid={testid}>
        {valor}
      </span>
      {extra && <span className="block text-[11px] text-muted">{extra}</span>}
    </>
  );
  const cls = "block min-w-0 rounded-2xl bg-tint px-3 py-2";
  return href ? (
    <Link href={href} className={`${cls} active:scale-[0.99]`}>
      {corpo}
    </Link>
  ) : (
    <div className={cls}>{corpo}</div>
  );
}

/** Funil de vendas: cotado → aceito, com barras proporcionais e a contagem. */
function Funil({ ind }: { ind: Indicators }) {
  const cot = Number(ind.quoted.once);
  const ace = Number(ind.accepted.once);
  const max = Math.max(1, cot, ace);
  const linhas = [
    { r: "Cotado", v: ind.quoted.once, n: ind.quoted.count, w: cot / max, cor: "bg-[#0296fd]" },
    { r: "Aceito", v: ind.accepted.once, n: ind.accepted.count, w: ace / max, cor: "bg-green-dark" },
  ];
  return (
    <ul className="space-y-2" aria-label="Cotado e aceito no período">
      {linhas.map((l) => (
        <li key={l.r}>
          <div className="flex items-baseline justify-between text-sm">
            <span className="font-semibold text-ink">{l.r}</span>
            <span className="tabular-nums text-ink">
              <strong>{formatBRL(String(l.v))}</strong> <span className="text-xs text-muted">· {l.n}</span>
            </span>
          </div>
          <div className="mt-1 h-3 rounded-full bg-tint">
            <div className={`h-3 rounded-full ${l.cor}`} style={{ width: `${Math.max(l.n ? 4 : 0, Math.round(l.w * 100))}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
