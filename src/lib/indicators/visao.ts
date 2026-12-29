/**
 * V4 — Indicadores reformulados (pedido do Diretor, 29/12/2026): cálculos puros para a tela.
 *   - periodoAnterior: o período de mesmo tamanho logo antes (mês → mês anterior; 90 dias → 90 dias antes; ano → ano anterior);
 *   - variacao: "▲ 25%" / "▼ 10%" / "= igual" comparando com o período anterior (sem base, sem seta);
 *   - progressoMeta: fração da meta (0..1) e o texto "62% da meta".
 * Decimal exato onde há dinheiro; percentuais arredondados só para exibir.
 */
import Decimal from "decimal.js";

const iso = (d: Date) => d.toISOString().slice(0, 10);
const utc = (s: string) => new Date(`${s}T12:00:00Z`);

/** Período anterior de mesmo tamanho. Meses e anos inteiros viram o mês/ano inteiro anterior. */
export function periodoAnterior(from: string, to: string): { from: string; to: string } {
  const a = utc(from);
  const b = utc(to);
  const mesInteiro = a.getUTCDate() === 1 && new Date(Date.UTC(b.getUTCFullYear(), b.getUTCMonth() + 1, 0)).getUTCDate() === b.getUTCDate();
  if (mesInteiro) {
    const meses = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + (b.getUTCMonth() - a.getUTCMonth()) + 1;
    const ini = new Date(Date.UTC(a.getUTCFullYear(), a.getUTCMonth() - meses, 1));
    const fim = new Date(Date.UTC(a.getUTCFullYear(), a.getUTCMonth(), 0));
    return { from: iso(ini), to: iso(fim) };
  }
  const dias = Math.round((b.getTime() - a.getTime()) / 864e5) + 1;
  const fim = new Date(a.getTime() - 864e5);
  const ini = new Date(fim.getTime() - (dias - 1) * 864e5);
  return { from: iso(ini), to: iso(fim) };
}

export type Variacao = { texto: string; tom: "bom" | "ruim" | "neutro" } | null;

/** Comparação com o período anterior. `maiorMelhor`: subir é bom (vendas) ou ruim (atrasos). */
export function variacao(atual: string | number | null, anterior: string | number | null, maiorMelhor = true): Variacao {
  if (atual === null || anterior === null) return null;
  const x = new Decimal(atual);
  const y = new Decimal(anterior);
  if (y.isZero()) return x.isZero() ? { texto: "= igual", tom: "neutro" } : { texto: "▲ novo", tom: maiorMelhor ? "bom" : "ruim" };
  const p = x.minus(y).div(y.abs()).times(100);
  const r = p.abs().toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();
  if (r === 0) return { texto: "= igual", tom: "neutro" };
  const sobe = p.gt(0);
  return { texto: `${sobe ? "▲" : "▼"} ${r.toLocaleString("pt-BR")}%`, tom: sobe === maiorMelhor ? "bom" : "ruim" };
}

/** Fração da meta (limitada a 1) e o texto curto. */
export function progressoMeta(valor: string | number | null, meta: string | number): { fracao: number; texto: string; batida: boolean } {
  const m = new Decimal(meta);
  if (valor === null || m.lte(0)) return { fracao: 0, texto: "sem dados", batida: false };
  const f = new Decimal(valor).div(m);
  const pct = f.times(100).toDecimalPlaces(0, Decimal.ROUND_DOWN).toNumber();
  return { fracao: Math.min(1, Math.max(0, f.toNumber())), texto: `${pct.toLocaleString("pt-BR")}% da meta`, batida: f.gte(1) };
}

/** Últimos `n` meses terminando no mês de `hoje`: [{ ano, mes, rotulo }] do mais antigo ao atual. */
export function ultimosMeses(hoje: string, n = 6): { ano: number; mes: number; rotulo: string }[] {
  const NOMES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  const [a, m] = hoje.split("-").map(Number);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(a, m - 1 - (n - 1 - i), 1));
    return { ano: d.getUTCFullYear(), mes: d.getUTCMonth() + 1, rotulo: NOMES[d.getUTCMonth()] };
  });
}
