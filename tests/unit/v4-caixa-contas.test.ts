/** V4 (29/12/2026): contas a pagar e a receber e previsão de 3 meses do Caixa — cálculo exato, sem banco. */
import { describe, expect, it } from "vitest";
import { previsao, situacaoConta, textoRecorrencia, totaisAbertos, vencimento, type Bill, type Recurrence } from "@/lib/execucao/contas";

const conta = (p: Partial<Bill>): Bill => ({
  id: p.id ?? Math.random().toString(36),
  recurrence_id: null,
  kind: "pagamento",
  category: "fixo",
  description: "[TESTE] conta",
  counterparty: null,
  amount: "10.00",
  due_on: "2026-12-29",
  status: "aberta",
  is_test: true,
  ...p,
});
const rec = (p: Partial<Recurrence>): Recurrence => ({
  id: "r1",
  kind: "pagamento",
  category: "fixo",
  description: "[TESTE] Assinatura",
  counterparty: null,
  amount: "110.00",
  due_day: 5,
  starts_on: "2026-12-05",
  ends_on: null,
  status: "ativa",
  is_test: true,
  ...p,
});

describe("V4 — contas do Caixa", () => {
  it("vencimento: dia 31 cai no último dia do mês (igual ao banco)", () => {
    expect(vencimento(2027, 2, 31)).toBe("2027-02-28");
    expect(vencimento(2028, 2, 30)).toBe("2028-02-29");
    expect(vencimento(2027, 1, 5)).toBe("2027-01-05");
  });

  it("situação: atrasada, hoje, amanhã e data", () => {
    expect(situacaoConta("2026-12-26", "2026-12-29")).toEqual({ grupo: "atrasada", texto: "Atrasada há 3 dias" });
    expect(situacaoConta("2026-12-28", "2026-12-29")).toEqual({ grupo: "atrasada", texto: "Venceu ontem" });
    expect(situacaoConta("2026-12-29", "2026-12-29")).toEqual({ grupo: "hoje", texto: "Vence hoje" });
    expect(situacaoConta("2026-12-30", "2026-12-29")).toEqual({ grupo: "proxima", texto: "Vence amanhã" });
    expect(situacaoConta("2027-01-05", "2026-12-29")).toEqual({ grupo: "proxima", texto: "Vence 05/01" });
    expect(textoRecorrencia(5)).toBe("Todo dia 5");
    expect(textoRecorrencia(31)).toBe("Todo dia 31 (ou o último do mês)");
  });

  it("previsão: contas abertas + recorrentes sem conta gerada, sem contar duas vezes; atrasada entra no mês atual", () => {
    const contas = [
      conta({ due_on: "2026-12-10", amount: "50.00" }), // atrasada → dezembro
      conta({ due_on: "2027-01-05", recurrence_id: "r1", amount: "110.00" }), // já gerada: não projeta de novo
      conta({ due_on: "2027-01-20", kind: "recebimento", category: "recebimento", amount: "1500.00" }),
      conta({ due_on: "2026-12-05", recurrence_id: "r1", amount: "110.00", status: "paga" }), // paga: não entra
    ];
    const p = previsao("2026-12-29", contas, [rec({})]);
    expect(p.map((m) => m.rotulo)).toEqual(["dez/26", "jan/27", "fev/27"]);
    expect(p[0]).toMatchObject({ entradas: "0.00", saidas: "50.00", saldo: "-50.00" });
    expect(p[1]).toMatchObject({ entradas: "1500.00", saidas: "110.00", saldo: "1390.00", itens: 2 });
    expect(p[2]).toMatchObject({ entradas: "0.00", saidas: "110.00", saldo: "-110.00" }); // projetada
  });

  it("previsão: respeita início, fim e encerramento; decimal exato", () => {
    const p = previsao("2026-12-29", [], [
      rec({ id: "a", amount: "0.10", starts_on: "2027-02-01" }),
      rec({ id: "b", amount: "0.20", ends_on: "2027-01-31" }),
      rec({ id: "c", amount: "999.99", status: "encerrada" }),
    ]);
    expect(p.map((m) => m.saidas)).toEqual(["0.00", "0.20", "0.10"]);
  });

  it("totais abertos até a data", () => {
    const t = totaisAbertos(
      [conta({ amount: "0.10" }), conta({ amount: "0.20" }), conta({ kind: "recebimento", category: "recebimento", amount: "100.00" }), conta({ due_on: "2027-03-01", amount: "5.00" })],
      "2026-12-31",
    );
    expect(t).toEqual({ pagar: "0.30", receber: "100.00" });
  });
});
