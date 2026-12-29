/** V4 (29/12/2026): cálculos da tela de Indicadores reformulada (período anterior, variação, meta, meses). */
import { describe, expect, it } from "vitest";
import { periodoAnterior, progressoMeta, ultimosMeses, variacao } from "@/lib/indicators/visao";

describe("V4 — Indicadores: cálculos da tela", () => {
  it("período anterior: mês inteiro, vários meses, ano e dias corridos", () => {
    expect(periodoAnterior("2026-12-01", "2026-12-31")).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(periodoAnterior("2026-03-01", "2026-03-31")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(periodoAnterior("2026-01-01", "2026-12-31")).toEqual({ from: "2025-01-01", to: "2025-12-31" });
    expect(periodoAnterior("2026-10-01", "2026-12-29")).toEqual({ from: "2026-07-03", to: "2026-09-30" });
    expect(periodoAnterior("2026-12-10", "2026-12-19")).toEqual({ from: "2026-11-30", to: "2026-12-09" });
  });
  it("variação: sobe, desce, igual, novo; atrasos (maior é pior)", () => {
    expect(variacao("1250.00", "1000.00")).toEqual({ texto: "▲ 25%", tom: "bom" });
    expect(variacao(9, 10)).toEqual({ texto: "▼ 10%", tom: "ruim" });
    expect(variacao(0, 0)).toEqual({ texto: "= igual", tom: "neutro" });
    expect(variacao(3, 0)).toEqual({ texto: "▲ novo", tom: "bom" });
    expect(variacao(3, 2, false)).toEqual({ texto: "▲ 50%", tom: "ruim" });
    expect(variacao(null, 2)).toBeNull();
  });
  it("progresso da meta: fração limitada, texto e batida", () => {
    expect(progressoMeta("6200.00", "10000.00")).toEqual({ fracao: 0.62, texto: "62% da meta", batida: false });
    expect(progressoMeta(7, 5)).toEqual({ fracao: 1, texto: "140% da meta", batida: true });
    expect(progressoMeta(null, 5)).toEqual({ fracao: 0, texto: "sem dados", batida: false });
  });
  it("últimos 6 meses atravessando o ano", () => {
    expect(ultimosMeses("2027-02-10").map((m) => `${m.rotulo}/${m.ano}`)).toEqual(["set/2026", "out/2026", "nov/2026", "dez/2026", "jan/2027", "fev/2027"]);
  });
});
