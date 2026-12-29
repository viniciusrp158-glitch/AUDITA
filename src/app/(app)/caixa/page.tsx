import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, ChevronLeft, ChevronRight, Repeat, X } from "lucide-react";
import { PageHeader } from "@/components/page";
import { Card, Fab } from "@/components/ui";
import { requireAppUser } from "@/lib/auth";
import { isProduction } from "@/lib/env";
import { monthlyCash } from "@/lib/execucao/cash";
import { dias, previsao, situacaoConta, textoRecorrencia, totaisAbertos, type Bill } from "@/lib/execucao/contas";
import { CASH_CATEGORIES, MONTHS, PAYMENT_CATEGORIES } from "@/lib/execucao/labels";
import { listBillsForCash, listCashEntries, listContracts, listRecurrences } from "@/lib/execucao/queries";
import { formatDay, todaySaoPaulo } from "@/lib/format";
import { formatBRL } from "@/lib/pricing/engine";
import { ADMIN_ONLY } from "@/lib/permissions";
import {
  cancelBillAction,
  createCashEntryAction,
  endRecurrenceAction,
  newBillAction,
  payBillAction,
  reverseCashEntryAction,
  updateRecurrenceAction,
} from "./actions";
import { CashEntryForm, ReverseForm } from "./cash-forms";
import { CancelBill, EditRecurrence, EndRecurrence, NewBillForm, PayBill } from "./contas-forms";

export const metadata = { title: "Caixa" };

const ABAS = [
  { value: "contas", label: "Contas" },
  { value: "lancamentos", label: "Lançamentos" },
  { value: "recorrentes", label: "Todo mês" },
  { value: "previsao", label: "Previsão" },
  { value: "ano", label: "Ano" },
] as const;
type Aba = (typeof ABAS)[number]["value"];
const NOVOS = { pagar: "Nova conta a pagar", receber: "Nova conta a receber", lancamento: "Lançar o que já aconteceu" } as const;
type Novo = keyof typeof NOVOS;

const pad = (n: number) => String(n).padStart(2, "0");
const fimDoMes = (ano: number, mes: number) => `${ano}-${pad(mes)}-${pad(new Date(Date.UTC(ano, mes, 0)).getUTCDate())}`;
const somaMeses = (ym: string, n: number) => {
  const d = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + n, 1));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
};

/**
 * Caixa (V4, 29/12/2026 — pedido do Diretor): gestão do caixa da empresa pelo celular.
 *   - topo: saldo do mês (o que entrou − o que saiu de fato) e o que ainda vai sair/entrar no mês;
 *   - Contas: a pagar e a receber (atrasadas, hoje, próximas), "Pago"/"Recebido" em um toque;
 *   - Todo mês: contas recorrentes (cadastra uma vez, aparece todo mês em Contas);
 *   - Previsão: os 3 próximos meses; Lançamentos: o que entrou e saiu no mês (estorno); Ano: o quadro da planilha.
 * O caixa continua só com movimentações EFETIVAS (AUDDOC011 §7): conta aberta é previsão, não caixa.
 */
export default async function CaixaPage({ searchParams }: { searchParams: Promise<{ aba?: string; novo?: string; mes?: string; ano?: string }> }) {
  await requireAppUser(ADMIN_ONLY);
  const sp = await searchParams;
  const today = todaySaoPaulo();
  const ym = today.slice(0, 7);
  const thisYear = Number(today.slice(0, 4));
  const aba: Aba = ABAS.some((a) => a.value === sp.aba) ? (sp.aba as Aba) : sp.ano ? "ano" : "contas";
  const novo: Novo | null = sp.novo && sp.novo in NOVOS ? (sp.novo as Novo) : null;
  const mesSel = /^\d{4}-\d{2}$/.test(sp.mes ?? "") && (sp.mes as string) <= ym && Math.abs(Number(sp.mes!.slice(0, 4)) - thisYear) <= 20 ? (sp.mes as string) : ym;
  const year = aba === "ano" && /^\d{4}$/.test(sp.ano ?? "") && Math.abs(Number(sp.ano) - thisYear) <= 20 ? Number(sp.ano) : aba === "lancamentos" ? Number(mesSel.slice(0, 4)) : thisYear;
  const janelaFim = fimDoMes(Number(somaMeses(ym, 2).slice(0, 4)), Number(somaMeses(ym, 2).slice(5, 7)));

  const [entries, contracts, contas, recorrentes, entriesYear] = await Promise.all([
    listCashEntries(year),
    novo === "lancamento" ? listContracts() : Promise.resolve([]),
    listBillsForCash(`${ym}-01`, janelaFim),
    listRecurrences(),
    year === thisYear ? Promise.resolve(null) : listCashEntries(thisYear),
  ]);
  // Em produção, o que é teste não entra nos totais (AUDDOC017 §14)
  const real = <T extends { is_test: boolean }>(xs: T[]) => (isProduction ? xs.filter((x) => !x.is_test) : xs);
  const anoAtual = monthlyCash(real(entriesYear ?? entries), thisYear);
  const mesAtual = anoAtual.months[Number(ym.slice(5, 7)) - 1];
  const abertas = real(contas).filter((c) => c.status === "aberta");
  const ateFimDoMes = totaisAbertos(abertas, fimDoMes(thisYear, Number(ym.slice(5, 7))));
  const prev = previsao(today, real(contas), real(recorrentes));
  const saldoMes = mesAtual.balance ?? "0.00";
  const negativo = saldoMes.startsWith("-");
  const href = (p: Record<string, string | undefined>) => {
    const q = new URLSearchParams(Object.entries({ aba, ...p }).filter(([, v]) => v) as [string, string][]);
    if (q.get("aba") === "contas") q.delete("aba");
    const s = q.toString();
    return s ? `/caixa?${s}` : "/caixa";
  };

  return (
    <>
      <PageHeader title="Caixa" description="O dinheiro que entrou e saiu, as contas a pagar e a receber e a previsão." />

      {/* Topo: o mês em uma olhada */}
      <section aria-label="Saldo do mês" data-testid="caixa-topo" className="mb-4 rounded-3xl bg-marinho p-5 text-branco shadow-float dark:ring-1 dark:ring-branco/10">
        <p className="text-xs font-bold uppercase tracking-wider text-green">Saldo de {MONTHS[Number(ym.slice(5, 7)) - 1].toLowerCase()}</p>
        <p className={`mt-1 text-[34px] font-extrabold leading-none tabular-nums ${negativo ? "text-[#ff8a80]" : ""}`} data-testid="caixa-saldo-mes">
          {formatBRL(saldoMes)}
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
          <p className="flex items-center gap-1.5 rounded-2xl bg-branco/10 px-3 py-2">
            <ArrowUpRight size={16} className="text-green" aria-hidden />
            <span className="min-w-0">
              <span className="block text-xs text-branco/70">Entrou</span>
              <strong className="tabular-nums">{formatBRL(mesAtual.totals.recebimento)}</strong>
            </span>
          </p>
          <p className="flex items-center gap-1.5 rounded-2xl bg-branco/10 px-3 py-2">
            <ArrowDownRight size={16} className="text-[#ff8a80]" aria-hidden />
            <span className="min-w-0">
              <span className="block text-xs text-branco/70">Saiu</span>
              <strong className="tabular-nums">{formatBRL(mesAtual.payments)}</strong>
            </span>
          </p>
        </div>
        <p className="mt-3 text-sm text-branco/80" data-testid="caixa-ainda">
          Até o fim do mês ainda: <strong className="text-branco">{formatBRL(ateFimDoMes.pagar)}</strong> a pagar ·{" "}
          <strong className="text-branco">{formatBRL(ateFimDoMes.receber)}</strong> a receber
        </p>
      </section>

      {/* Novo */}
      <div className="no-scrollbar -mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0" aria-label="Novo">
        {(Object.keys(NOVOS) as Novo[]).map((k) => (
          <Link
            key={k}
            href={href({ novo: k })}
            aria-current={novo === k ? "page" : undefined}
            className={`inline-flex min-h-11 shrink-0 items-center rounded-full px-4 text-sm font-bold transition active:scale-95 ${novo === k ? "bg-navy text-white" : "border border-line/70 bg-white text-ink shadow-card"}`}
          >
            + {k === "pagar" ? "A pagar" : k === "receber" ? "A receber" : "Já aconteceu"}
          </Link>
        ))}
      </div>

      {novo && (
        <div className="mb-5">
          <Card
            title={NOVOS[novo]}
            actions={
              <Link href={href({})} aria-label="Fechar" className="grid size-11 place-items-center rounded-full text-muted hover:bg-tint">
                <X size={18} aria-hidden />
              </Link>
            }
          >
            {novo === "lancamento" ? (
              <>
                <p className="-mt-1 mb-3 text-sm text-muted">Só o que já entrou ou saiu de fato. Correção é por estorno.</p>
                <CashEntryForm
                  action={createCashEntryAction}
                  today={today}
                  contracts={contracts.map((c) => ({ id: c.id, label: `${c.contract_code} — ${c.clients?.legal_name ?? ""}` }))}
                />
              </>
            ) : (
              <NewBillForm action={newBillAction} tipo={novo} today={today} />
            )}
          </Card>
        </div>
      )}

      <nav aria-label="Partes do caixa" className="no-scrollbar -mx-4 mb-4 flex gap-1 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        {ABAS.map((a) => (
          <Link
            key={a.value}
            href={href({ aba: a.value, mes: undefined, ano: undefined })}
            aria-current={aba === a.value ? "page" : undefined}
            className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-4 text-sm font-bold ${aba === a.value ? "bg-tint text-ink" : "text-muted"}`}
          >
            {a.label}
            {a.value === "contas" && abertas.length > 0 && (
              <span className="rounded-full bg-navy px-1.5 text-xs font-extrabold tabular-nums text-white">{abertas.filter((c) => c.due_on <= today).length || abertas.length}</span>
            )}
          </Link>
        ))}
      </nav>

      {aba === "contas" && <AbaContas abertas={abertas} today={today} />}

      {aba === "lancamentos" && (
        <section aria-label="Lançamentos do mês">
          <div className="mb-3 flex items-center justify-between rounded-full border border-line/70 bg-white p-1 shadow-card">
            <Link href={href({ mes: somaMeses(mesSel, -1) })} aria-label="Mês anterior" className="grid size-11 place-items-center rounded-full hover:bg-tint">
              <ChevronLeft size={20} aria-hidden />
            </Link>
            <span className="text-[15px] font-bold text-ink">
              {MONTHS[Number(mesSel.slice(5, 7)) - 1]} de {mesSel.slice(0, 4)}
            </span>
            {mesSel < ym ? (
              <Link href={href({ mes: somaMeses(mesSel, 1) })} aria-label="Próximo mês" className="grid size-11 place-items-center rounded-full hover:bg-tint">
                <ChevronRight size={20} aria-hidden />
              </Link>
            ) : (
              <span className="size-11" />
            )}
          </div>
          <Lancamentos entries={entries.filter((e) => e.occurred_on.startsWith(mesSel))} />
        </section>
      )}

      {aba === "recorrentes" && (
        <section aria-label="Contas de todo mês" data-testid="recorrentes">
          {recorrentes.filter((r) => r.status === "ativa").length === 0 ? (
            <Vazio
              texto="Nenhuma conta de todo mês. Cadastre uma vez (ex.: assinatura do Claude) e ela aparece em Contas todo mês."
              acao={{ href: href({ novo: "pagar" }), rotulo: "+ Conta a pagar" }}
            />
          ) : (
            <ul className="space-y-2">
              {recorrentes
                .filter((r) => r.status === "ativa")
                .map((r) => (
                  <li key={r.id} className="rounded-3xl border border-line/70 bg-white p-4 shadow-card" data-testid="recorrente">
                    <div className="flex items-start gap-3">
                      <Icone receber={r.kind === "recebimento"} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[15px] font-bold text-ink">{r.description}</p>
                        <p className="text-xs text-muted">
                          {textoRecorrencia(r.due_day)} · {CASH_CATEGORIES[r.category].label}
                          {r.counterparty ? ` · ${r.counterparty}` : ""}
                          {r.ends_on ? ` · até ${formatDay(r.ends_on)}` : ""}
                          {r.is_test && <span className="font-bold text-warn"> · TESTE</span>}
                        </p>
                      </div>
                      <p className={`shrink-0 text-[15px] font-extrabold tabular-nums ${r.kind === "recebimento" ? "text-ok" : "text-ink"}`}>{formatBRL(String(r.amount))}</p>
                    </div>
                    <details className="mt-2">
                      <summary className="cursor-pointer text-xs font-semibold text-navy">Alterar</summary>
                      <EditRecurrence
                        action={updateRecurrenceAction.bind(null, r.id)}
                        r={{ description: r.description, counterparty: r.counterparty, amount: String(r.amount), due_day: r.due_day }}
                      />
                      <EndRecurrence action={endRecurrenceAction.bind(null, r.id)} />
                    </details>
                  </li>
                ))}
            </ul>
          )}
          {recorrentes.some((r) => r.status === "encerrada") && (
            <details className="mt-4">
              <summary className="cursor-pointer text-sm font-semibold text-muted">Encerradas ({recorrentes.filter((r) => r.status === "encerrada").length})</summary>
              <ul className="mt-2 space-y-1 text-sm text-muted">
                {recorrentes
                  .filter((r) => r.status === "encerrada")
                  .map((r) => (
                    <li key={r.id}>
                      {r.description} · {formatBRL(String(r.amount))} · até {formatDay(r.ends_on)}
                    </li>
                  ))}
              </ul>
            </details>
          )}
        </section>
      )}

      {aba === "previsao" && <AbaPrevisao meses={prev} />}

      {aba === "ano" && <AbaAno entries={real(entries)} year={year} thisYear={thisYear} />}

      <Fab href={href({ novo: "pagar" })} label="Nova conta">
        + Nova conta
      </Fab>
    </>
  );
}

function Icone({ receber }: { receber: boolean }) {
  return (
    <span className={`grid size-10 shrink-0 place-items-center rounded-full ${receber ? "bg-ok/15 text-ok" : "bg-danger/10 text-danger"}`} aria-label={receber ? "A receber" : "A pagar"}>
      {receber ? <ArrowUpRight size={20} aria-hidden /> : <ArrowDownRight size={20} aria-hidden />}
    </span>
  );
}

function Vazio({ texto, acao }: { texto: string; acao?: { href: string; rotulo: string } }) {
  return (
    <div className="rounded-3xl border border-dashed border-line bg-white p-6 text-center">
      <p className="text-sm text-muted">{texto}</p>
      {acao && (
        <Link href={acao.href} className="mt-3 inline-flex min-h-11 items-center rounded-full bg-tint px-4 text-sm font-bold text-navy">
          {acao.rotulo}
        </Link>
      )}
    </div>
  );
}

function AbaContas({ abertas, today }: { abertas: Bill[]; today: string }) {
  if (abertas.length === 0) {
    return <Vazio texto="Nenhuma conta aberta. Cadastre a mensalidade do Claude uma vez e ela aparece aqui todo mês." acao={{ href: "/caixa?novo=pagar", rotulo: "+ Conta a pagar" }} />;
  }
  const grupos = [
    { chave: "atrasada", titulo: "Atrasadas", cls: "text-danger" },
    { chave: "hoje", titulo: "Vencem hoje", cls: "text-ink" },
    { chave: "proxima", titulo: "Próximos 30 dias", cls: "text-ink" },
  ] as const;
  const depois = abertas.filter((c) => dias(today, c.due_on) > 30);
  return (
    <div className="space-y-5" data-testid="contas">
      {grupos.map((g) => {
        const lista = abertas.filter((c) => situacaoConta(c.due_on, today).grupo === g.chave && dias(today, c.due_on) <= 30);
        if (!lista.length) return null;
        return (
          <section key={g.chave} aria-label={g.titulo}>
            <h2 className={`mb-2 text-sm font-extrabold uppercase tracking-wider ${g.cls}`}>
              {g.titulo} ({lista.length})
            </h2>
            <ul className="space-y-2">
              {lista.map((c) => (
                <ItemConta key={c.id} c={c} today={today} />
              ))}
            </ul>
          </section>
        );
      })}
      {depois.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm font-semibold text-muted">Depois ({depois.length})</summary>
          <ul className="mt-2 space-y-2">
            {depois.map((c) => (
              <ItemConta key={c.id} c={c} today={today} />
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function ItemConta({ c, today }: { c: Bill; today: string }) {
  const s = situacaoConta(c.due_on, today);
  const receber = c.kind === "recebimento";
  return (
    <li className={`rounded-3xl border bg-white p-4 shadow-card ${s.grupo === "atrasada" ? "border-danger/40" : "border-line/70"}`} data-testid="conta">
      <div className="flex items-start gap-3">
        <Icone receber={receber} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-bold text-ink">{c.description}</p>
          <p className="text-xs text-muted">
            <span className={s.grupo === "atrasada" ? "font-bold text-danger" : s.grupo === "hoje" ? "font-bold text-ink" : ""}>{s.texto}</span>
            {c.counterparty ? ` · ${c.counterparty}` : ""}
            {c.is_test && <span className="ml-1 font-bold text-warn">· TESTE</span>}
            {c.recurrence_id && (
              <span className="ml-1 inline-flex items-center gap-0.5 align-middle">
                · <Repeat size={11} aria-hidden /> todo mês
              </span>
            )}
          </p>
        </div>
        <p className={`shrink-0 text-[16px] font-extrabold tabular-nums ${receber ? "text-ok" : "text-ink"}`}>{formatBRL(String(c.amount))}</p>
      </div>
      <div className="mt-2">
        <PayBill action={payBillAction.bind(null, c.id)} receber={receber} testid="conta-pagar" />
      </div>
      <CancelBill action={cancelBillAction.bind(null, c.id)} />
    </li>
  );
}

function AbaPrevisao({ meses }: { meses: ReturnType<typeof previsao> }) {
  const max = Math.max(1, ...meses.flatMap((m) => [Number(m.entradas), Number(m.saidas)]));
  return (
    <section aria-label="Previsão dos próximos meses" data-testid="previsao" className="space-y-3">
      <p className="text-sm text-muted">Soma das contas abertas e das contas de todo mês. Conta atrasada entra no mês atual.</p>
      {meses.map((m) => {
        const neg = m.saldo.startsWith("-");
        return (
          <article key={m.chave} className="rounded-3xl border border-line/70 bg-white p-4 shadow-card">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-[16px] font-extrabold capitalize text-ink">{m.rotulo}</h3>
              <p className={`text-[17px] font-extrabold tabular-nums ${neg ? "text-danger" : "text-ok"}`}>
                {neg ? "" : "+"}
                {formatBRL(m.saldo)}
              </p>
            </div>
            <div className="mt-3 space-y-2 text-sm">
              <Barra rotulo="Entra" valor={m.entradas} max={max} cor="bg-ok" />
              <Barra rotulo="Sai" valor={m.saidas} max={max} cor="bg-danger" />
            </div>
            {m.itens === 0 && <p className="mt-2 text-xs text-muted">Nada previsto ainda.</p>}
          </article>
        );
      })}
    </section>
  );
}

function Barra({ rotulo, valor, max, cor }: { rotulo: string; valor: string; max: number; cor: string }) {
  return (
    <div className="grid grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-2">
      <span className="text-muted">{rotulo}</span>
      <span className="h-3 rounded-full bg-tint">
        <span className={`block h-3 rounded-full ${cor}`} style={{ width: `${Math.round((Number(valor) / max) * 100)}%` }} />
      </span>
      <span className="text-right font-semibold tabular-nums text-ink">{formatBRL(valor)}</span>
    </div>
  );
}

function Lancamentos({ entries }: { entries: Awaited<ReturnType<typeof listCashEntries>> }) {
  if (entries.length === 0) return <Vazio texto="Nenhum lançamento neste mês." />;
  return (
    <ul className="space-y-2" data-testid="cash-entries">
      {entries.map((e) => (
        <li key={e.id} className={`rounded-3xl border border-line/70 bg-white p-4 text-sm shadow-card ${e.status === "estornado" ? "opacity-70" : ""}`}>
          <div className="flex items-start gap-3">
            <Icone receber={e.kind === "recebimento"} />
            <div className="min-w-0 flex-1">
              <p className="break-words text-[15px] font-bold text-ink">{e.description}</p>
              <p className="text-xs text-muted">
                {formatDay(e.occurred_on)} · {CASH_CATEGORIES[e.category].label}
                {[e.counterparty, e.reference].filter(Boolean).map((x) => ` · ${x}`)}
                {e.status === "estornado" ? ` · ESTORNADO: ${e.reversal_reason}` : ""}
                {e.is_test && <span className="font-bold text-warn"> · TESTE</span>}
              </p>
            </div>
            <span className={`shrink-0 font-extrabold tabular-nums ${e.kind === "recebimento" ? "text-ok" : "text-ink"} ${e.status === "estornado" ? "line-through" : ""}`}>
              {e.kind === "recebimento" ? "+" : "−"} {formatBRL(e.amount)}
            </span>
          </div>
          {e.status === "lancado" && (
            <details className="mt-2">
              <summary className="cursor-pointer text-xs font-semibold text-muted">Estornar</summary>
              <div className="mt-2">
                <ReverseForm action={reverseCashEntryAction.bind(null, e.id)} />
              </div>
            </details>
          )}
        </li>
      ))}
    </ul>
  );
}

function AbaAno({ entries, year, thisYear }: { entries: Awaited<ReturnType<typeof listCashEntries>>; year: number; thisYear: number }) {
  const { months, year: tot } = monthlyCash(entries, year);
  const money = (v: string | null) => (v === null ? "" : formatBRL(v));
  const neg = (v: string | null) => (v !== null && v.startsWith("-") ? "text-danger" : "text-ink");
  return (
    <section aria-label={`Quadro de ${year}`}>
      <nav aria-label="Exercício" className="mb-3 flex items-center gap-2 text-sm">
        {[year - 1, year, year + 1]
          .filter((y) => y <= thisYear)
          .map((y) => (
            <Link
              key={y}
              href={`/caixa?aba=ano&ano=${y}`}
              aria-current={y === year ? "page" : undefined}
              className={`inline-flex min-h-11 items-center rounded-full px-4 font-bold ${y === year ? "bg-navy text-white" : "border border-line/70 bg-white text-ink"}`}
            >
              {y}
            </Link>
          ))}
      </nav>
      <Card title={`Controle simplificado de caixa — ${year}`}>
        <div className="space-y-2 md:hidden" data-testid="cash-cards">
          {months.filter((m) => m.hasEntries).length === 0 && <p className="text-sm text-muted">Nenhum lançamento neste exercício.</p>}
          {months
            .filter((m) => m.hasEntries)
            .map((m) => (
              <details key={m.month} className="rounded-2xl border border-line p-3">
                <summary className="flex cursor-pointer list-none flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <span className="font-semibold text-ink">{MONTHS[m.month - 1]}</span>
                  <span className={`font-semibold tabular-nums ${neg(m.balance)}`}>{money(m.balance)}</span>
                  <span className="w-full text-xs text-muted">
                    Recebido {money(m.totals.recebimento) || "R$ 0,00"} · acumulado <span className={neg(m.cumulative)}>{money(m.cumulative)}</span>
                  </span>
                </summary>
                <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 border-t border-line pt-2 text-xs">
                  {PAYMENT_CATEGORIES.map((c) => (
                    <div key={c} className="contents">
                      <dt className="text-muted">{CASH_CATEGORIES[c].column}</dt>
                      <dd className="text-right tabular-nums text-ink">{money(m.totals[c]) || "—"}</dd>
                    </div>
                  ))}
                </dl>
              </details>
            ))}
          <div className="flex items-baseline justify-between rounded-2xl bg-surface px-3 py-2 text-sm font-semibold">
            <span>Saldo de {year}</span>
            <span className={`tabular-nums ${neg(tot.balance)}`}>{formatBRL(tot.balance)}</span>
          </div>
        </div>
        <div className="hidden overflow-x-auto md:block" data-testid="cash-table">
          <table className="w-full min-w-[860px] text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
                <th className="py-2 pr-3">Mês</th>
                {(["recebimento", ...PAYMENT_CATEGORIES] as const).map((c) => (
                  <th key={c} className="py-2 pr-3 text-right">
                    {CASH_CATEGORIES[c].column}
                  </th>
                ))}
                <th className="py-2 pr-3 text-right">Saldo do mês</th>
                <th className="py-2 text-right">Saldo acumulado</th>
              </tr>
            </thead>
            <tbody>
              {months.map((m) => (
                <tr key={m.month} className="border-b border-line/60">
                  <td className="py-1.5 pr-3 text-ink">{MONTHS[m.month - 1]}</td>
                  {(["recebimento", ...PAYMENT_CATEGORIES] as const).map((c) => (
                    <td key={c} className="py-1.5 pr-3 text-right tabular-nums text-ink">
                      {m.hasEntries ? money(m.totals[c]) : ""}
                    </td>
                  ))}
                  <td className={`py-1.5 pr-3 text-right font-semibold tabular-nums ${neg(m.balance)}`}>{money(m.balance)}</td>
                  <td className={`py-1.5 text-right tabular-nums ${neg(m.cumulative)}`}>{money(m.cumulative)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-semibold">
                <td className="py-2 pr-3">Total</td>
                {(["recebimento", ...PAYMENT_CATEGORIES] as const).map((c) => (
                  <td key={c} className="py-2 pr-3 text-right tabular-nums">
                    {formatBRL(tot[c])}
                  </td>
                ))}
                <td className={`py-2 pr-3 text-right tabular-nums ${neg(tot.balance)}`} data-testid="cash-year-balance">
                  {formatBRL(tot.balance)}
                </td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
        <p className="mt-2 text-xs text-muted">Saldo do mês = recebimentos − (custos diretos + fixos + pró-labore + tributos + outros). AUDDOC011 §7: só movimentações efetivas; não é contabilidade nem DRE.</p>
      </Card>
    </section>
  );
}
