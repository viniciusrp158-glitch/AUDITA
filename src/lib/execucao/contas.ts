/**
 * V4 — Contas a pagar e a receber e previsão do caixa (pedido do Diretor, 29/12/2026). Funções puras (sem banco),
 * com aritmética decimal exata (AUDDOC011). A conta é um PREVISTO: só vira caixa quando é paga ou recebida.
 *   - vencimento(mês, dia): o dia escolhido ou o último dia do mês, se o mês for mais curto (igual ao banco);
 *   - situacaoConta: atrasada / hoje / próxima, com o texto curto para a tela;
 *   - previsao: os próximos meses (este e os 2 seguintes) somando as contas abertas e as recorrentes que ainda não
 *     geraram conta. Conta atrasada entra no mês atual (ainda vai sair/entrar).
 */
import Decimal from "decimal.js";
import type { CashCategory } from "./labels";

export type Bill = {
  id: string;
  recurrence_id: string | null;
  kind: "recebimento" | "pagamento";
  category: CashCategory;
  description: string;
  counterparty: string | null;
  amount: string | number;
  due_on: string;
  status: "aberta" | "paga" | "cancelada";
  is_test: boolean;
};

export type Recurrence = {
  id: string;
  kind: "recebimento" | "pagamento";
  category: CashCategory;
  description: string;
  counterparty: string | null;
  amount: string | number;
  due_day: number;
  starts_on: string;
  ends_on: string | null;
  status: "ativa" | "encerrada";
  is_test: boolean;
};

const pad = (n: number) => String(n).padStart(2, "0");
const ultimoDia = (ano: number, mes: number) => new Date(Date.UTC(ano, mes, 0)).getUTCDate();

/** Vencimento no mês (ano, mês 1..12) no dia escolhido, ou no último dia do mês. */
export function vencimento(ano: number, mes: number, dia: number): string {
  return `${ano}-${pad(mes)}-${pad(Math.min(dia, ultimoDia(ano, mes)))}`;
}

/** Diferença em dias entre duas datas AAAA-MM-DD (b − a). */
export function dias(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 864e5);
}

export type Situacao = { grupo: "atrasada" | "hoje" | "proxima"; texto: string };

export function situacaoConta(due: string, hoje: string): Situacao {
  const d = dias(hoje, due);
  if (d < 0) return { grupo: "atrasada", texto: -d === 1 ? "Venceu ontem" : `Atrasada há ${-d} dias` };
  if (d === 0) return { grupo: "hoje", texto: "Vence hoje" };
  if (d === 1) return { grupo: "proxima", texto: "Vence amanhã" };
  return { grupo: "proxima", texto: `Vence ${due.slice(8, 10)}/${due.slice(5, 7)}` };
}

/** Texto curto da recorrência: "Todo dia 5" (ou "Todo dia 31 (ou o último dia do mês)"). */
export const textoRecorrencia = (dia: number) => (dia > 28 ? `Todo dia ${dia} (ou o último do mês)` : `Todo dia ${dia}`);

export type MesPrevisto = {
  chave: string; // AAAA-MM
  rotulo: string; // "jan/27"
  entradas: string;
  saidas: string;
  saldo: string;
  itens: number;
};

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/**
 * Previsão de `meses` meses a partir do mês de `hoje`. `contas`: todas as contas com vencimento até o fim da janela
 * (abertas, pagas e canceladas — as fechadas só servem para não projetar de novo a mesma recorrência no mesmo mês).
 */
export function previsao(hoje: string, contas: Bill[], recorrentes: Recurrence[], meses = 3): MesPrevisto[] {
  const [a, m] = hoje.split("-").map(Number);
  const janela = Array.from({ length: meses }, (_, i) => {
    const d = new Date(Date.UTC(a, m - 1 + i, 1));
    return { ano: d.getUTCFullYear(), mes: d.getUTCMonth() + 1 };
  });
  const chave = (ano: number, mes: number) => `${ano}-${pad(mes)}`;
  const primeira = chave(janela[0].ano, janela[0].mes);
  const acc = new Map(janela.map((j) => [chave(j.ano, j.mes), { e: new Decimal(0), s: new Decimal(0), n: 0 }]));
  const somar = (k: string, kind: Bill["kind"], valor: string | number) => {
    const x = acc.get(k);
    if (!x) return;
    if (kind === "recebimento") x.e = x.e.plus(new Decimal(valor));
    else x.s = x.s.plus(new Decimal(valor));
    x.n += 1;
  };
  const geradas = new Set(contas.filter((c) => c.recurrence_id).map((c) => `${c.recurrence_id}|${c.due_on}`));
  for (const c of contas) {
    if (c.status !== "aberta") continue;
    const k = c.due_on.slice(0, 7);
    somar(k < primeira ? primeira : k, c.kind, c.amount);
  }
  for (const r of recorrentes) {
    if (r.status !== "ativa") continue;
    for (const j of janela) {
      const v = vencimento(j.ano, j.mes, r.due_day);
      if (v < r.starts_on || (r.ends_on && v > r.ends_on) || v < hoje) continue;
      if (geradas.has(`${r.id}|${v}`)) continue;
      somar(chave(j.ano, j.mes), r.kind, r.amount);
    }
  }
  return janela.map((j) => {
    const k = chave(j.ano, j.mes);
    const x = acc.get(k)!;
    return {
      chave: k,
      rotulo: `${MESES[j.mes - 1]}/${String(j.ano).slice(2)}`,
      entradas: x.e.toFixed(2),
      saidas: x.s.toFixed(2),
      saldo: x.e.minus(x.s).toFixed(2),
      itens: x.n,
    };
  });
}

/** Totais das contas abertas por tipo (para o topo do Caixa). */
export function totaisAbertos(contas: Bill[], ate: string): { pagar: string; receber: string } {
  let pagar = new Decimal(0);
  let receber = new Decimal(0);
  for (const c of contas) {
    if (c.status !== "aberta" || c.due_on > ate) continue;
    if (c.kind === "recebimento") receber = receber.plus(new Decimal(c.amount));
    else pagar = pagar.plus(new Decimal(c.amount));
  }
  return { pagar: pagar.toFixed(2), receber: receber.toFixed(2) };
}
