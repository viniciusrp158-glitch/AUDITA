/**
 * V3 — Painel de metas (docs/ESPEC_V3_FUNIL_GESTAO.md, seção 4): lógica de apresentação pura — taxas, semáforo da
 * semana, "para chegar a 1 cliente/mês", a frase de "o que melhorar", o anel e os números por extenso do leitor de tela.
 */
import { describe, expect, it } from "vitest";
import {
  anel,
  funil,
  META_CLIENTES_MES,
  META_CONTATOS_DIA,
  oQueMelhorar,
  paraChegar,
  porExtenso,
  semaforo,
  taxa,
  type Etapas,
  type PainelDados,
} from "@/lib/indicators/painel-calc";

const ZERO: Etapas = { contatos: 0, respostas: 0, diagnosticos: 0, propostas: 0, clientes: 0 };
const semana = (contatos: number, antes: number, uteis = 5): PainelDados["semana"] => ({
  inicio: "2026-06-15",
  fim: "2026-06-21",
  dias_uteis: uteis,
  dias_uteis_antes_de_hoje: antes,
  hoje_util: true,
  contatos,
  contatos_hoje: 0,
});
const dados = (p: { mes?: Partial<Etapas>; d90?: Partial<Etapas>; semana?: PainelDados["semana"] } = {}): PainelDados => ({
  hoje: "2026-06-17",
  inclui_teste: false,
  mes: { inicio: "2026-06-01", fim: "2026-06-30", dia: 17, dias: 30, dias_uteis: 21, dias_uteis_ate_hoje: 12, ...ZERO, ...p.mes },
  semana: p.semana ?? semana(40, 2),
  ultimos_90: { inicio: "2026-03-20", fim: "2026-06-17", ...ZERO, ...p.d90 },
});

describe("metas", () => {
  it("1 cliente por mês e 20 contatos por dia útil (decisões do Diretor)", () => {
    expect(META_CLIENTES_MES).toBe(1);
    expect(META_CONTATOS_DIA).toBe(20);
  });
});

describe("taxas e funil", () => {
  it("taxa sobre a etapa anterior: sem base → sem dados; limitada a 100%", () => {
    expect(taxa(5, 0)).toBeNull();
    expect(taxa(0, 10)).toBe(0);
    expect(taxa(3, 12)).toBe(0.25);
    expect(taxa(4, 2)).toBe(1); // proposta deste mês de diagnóstico do mês passado
  });

  it("funil do mês: ordem fixa, taxa de cada etapa e barra mínima visível", () => {
    const l = funil({ contatos: 200, respostas: 20, diagnosticos: 5, propostas: 2, clientes: 0 });
    expect(l.map((x) => x.rotulo)).toEqual(["Contatos", "Respostas", "Diagnósticos", "Propostas", "Clientes"]);
    expect(l.map((x) => x.taxa)).toEqual([null, 0.1, 0.25, 0.4, 0]);
    expect(l[0].largura).toBe(1);
    expect(l[3].largura).toBe(0.03); // 2 de 200 = 1%: aparece com o mínimo
    expect(l[4].largura).toBe(0); // zero não desenha barra
    expect(funil(ZERO).every((x) => x.largura === 0 && (x.taxa === null || x.taxa === 0))).toBe(true);
    expect(funil(ZERO).slice(1).every((x) => x.taxa === null)).toBe(true);
  });

  it("leitor de tela: números e taxas por extenso, com o artigo certo", () => {
    const l = funil({ contatos: 200, respostas: 20, diagnosticos: 5, propostas: 2, clientes: 0 });
    expect(l.map((x) => x.fala)).toEqual([
      "Contatos: duzentos.",
      "Respostas: vinte; dez por cento dos contatos.",
      "Diagnósticos: cinco; vinte e cinco por cento das respostas.",
      "Propostas: dois; quarenta por cento dos diagnósticos.",
      "Clientes: zero; zero por cento das propostas.",
    ]);
    expect(funil(ZERO)[1].fala).toBe("Respostas: zero; sem contatos para calcular a taxa.");
  });
});

describe("semáforo da semana", () => {
  it("meta = dias úteis × 20; compara com o esperado até ontem", () => {
    expect(semaforo(semana(40, 2))).toMatchObject({ cor: "verde", rotulo: "No ritmo", metaSemana: 100, esperado: 40, faltam: 0 });
    expect(semaforo(semana(30, 2))).toMatchObject({ cor: "amarelo", rotulo: "Um pouco atrás", faltam: 10 }); // 75%
    expect(semaforo(semana(29, 2))).toMatchObject({ cor: "vermelho", rotulo: "Atrasado", faltam: 11 });
    expect(semaforo(semana(120, 5))).toMatchObject({ cor: "verde", faltam: 0 });
  });

  it("segunda-feira: neutro até o primeiro contato; semana com feriado tem meta menor; sem dia útil é neutro", () => {
    expect(semaforo(semana(0, 0))).toMatchObject({ cor: "neutro", rotulo: "Semana começando" });
    expect(semaforo(semana(3, 0))).toMatchObject({ cor: "verde" });
    expect(semaforo(semana(60, 3, 4))).toMatchObject({ metaSemana: 80, esperado: 60, cor: "verde" }); // semana do Natal
    expect(semaforo(semana(0, 0, 0))).toMatchObject({ cor: "neutro", rotulo: "Semana sem dias úteis", metaSemana: 0 });
  });
});

describe("para chegar a 1 cliente/mês", () => {
  it("sem contato ou sem cliente nos 90 dias: ainda sem dados (nenhuma taxa de mercado)", () => {
    expect(paraChegar(dados())).toEqual({ ok: false, motivo: "Sem contatos nos últimos 90 dias." });
    const r = paraChegar(dados({ d90: { contatos: 300, respostas: 30, diagnosticos: 6, propostas: 3, clientes: 0 } }));
    expect(r).toEqual({ ok: false, motivo: "Sem cliente nos últimos 90 dias." });
  });

  it("com as taxas reais: contatos ÷ clientes, arredondado para cima; ritmo e capacidade do mês", () => {
    expect(paraChegar(dados({ d90: { contatos: 600, clientes: 2 } }))).toEqual({
      ok: true,
      necessarioMes: 300,
      contatosPorCliente: 300,
      ritmoMes: 200,
      capacidadeMes: 420, // 21 dias úteis × 20
      base: { contatos: 600, clientes: 2 },
    });
    const r = paraChegar(dados({ d90: { contatos: 250, clientes: 3 } }));
    expect(r.ok && r.necessarioMes).toBe(84); // 83,3 → 84
    expect(r.ok && r.contatosPorCliente).toBe(83);
  });
});

describe("o que melhorar (uma frase)", () => {
  it("sem nenhum contato: começar pelos contatos", () => {
    expect(oQueMelhorar(dados({ semana: semana(0, 2) }))).toBe("Comece pelos contatos: a meta é 20 por dia útil.");
  });

  it("contatos da semana abaixo do ritmo vêm primeiro", () => {
    const d = dados({ semana: semana(25, 2), d90: { contatos: 300, respostas: 3 } });
    expect(oQueMelhorar(d)).toBe("Faltam 15 contatos para o ritmo da semana (20 por dia útil).");
    expect(oQueMelhorar(dados({ semana: semana(39, 2), d90: { contatos: 10 } }))).toBe("Falta 1 contato para o ritmo da semana (20 por dia útil).");
  });

  it("no ritmo: aponta a etapa com a maior queda nos 90 dias", () => {
    expect(oQueMelhorar(dados({ d90: { contatos: 300, respostas: 15, diagnosticos: 10, propostas: 8, clientes: 4 } }))).toBe(
      "Poucas empresas respondem (5% de 300 contatos): teste outro texto ou outro segmento.",
    );
    expect(oQueMelhorar(dados({ d90: { contatos: 100, respostas: 50, diagnosticos: 10, propostas: 8, clientes: 4 } }))).toBe(
      "Respostas viram pouco diagnóstico (20% de 50 respostas): ofereça o diagnóstico já na conversa.",
    );
    expect(oQueMelhorar(dados({ d90: { contatos: 100, respostas: 50, diagnosticos: 40, propostas: 2, clientes: 2 } }))).toBe(
      "Diagnósticos viram pouca proposta (5% de 40 diagnósticos): envie a proposta logo depois.",
    );
    expect(oQueMelhorar(dados({ d90: { contatos: 10, respostas: 10, diagnosticos: 5, propostas: 3, clientes: 0 } }))).toBe(
      "Propostas fecham pouco (0% de 3 propostas): acompanhe cada proposta enviada.",
    );
    // Só há contatos: a queda é na resposta (0 de 1 contato, no singular)
    expect(oQueMelhorar(dados({ d90: { contatos: 1 } }))).toBe("Poucas empresas respondem (0% de 1 contato): teste outro texto ou outro segmento.");
  });

  it("sem queda entre as etapas: manter o ritmo", () => {
    expect(oQueMelhorar(dados({ d90: { contatos: 2, respostas: 2, diagnosticos: 2, propostas: 2, clientes: 2 } }))).toBe(
      "Sem queda entre as etapas: mantenha os 20 contatos por dia útil.",
    );
  });
});

describe("anel de clientes do mês", () => {
  it("X de 1, dias que faltam e ritmo dos 90 dias", () => {
    expect(anel(dados())).toMatchObject({ valor: 0, meta: 1, fracao: 0, batida: false, dia: 17, dias: 30, faltamDias: 13, ritmo90: null });
    expect(anel(dados({ mes: { clientes: 1 }, d90: { contatos: 100, clientes: 2 } }))).toMatchObject({ fracao: 1, batida: true, ritmo90: 0.7 });
    expect(anel(dados({ mes: { clientes: 3 } }))).toMatchObject({ valor: 3, fracao: 1, batida: true });
  });
});

describe("números por extenso (leitor de tela)", () => {
  it("de zero a milhões", () => {
    const casos: [number, string][] = [
      [0, "zero"],
      [1, "um"],
      [14, "catorze"],
      [20, "vinte"],
      [21, "vinte e um"],
      [100, "cem"],
      [101, "cento e um"],
      [345, "trezentos e quarenta e cinco"],
      [1000, "mil"],
      [1005, "mil e cinco"],
      [1100, "mil e cem"],
      [1250, "mil duzentos e cinquenta"],
      [2000, "dois mil"],
      [21_000, "vinte e um mil"],
      [1_000_000, "um milhão"],
      [2_000_001, "dois milhões e um"],
    ];
    for (const [n, t] of casos) expect(porExtenso(n), String(n)).toBe(t);
  });
});
