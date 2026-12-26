/**
 * V3 — fases visíveis do funil e prazos (src/lib/prospect/fases.ts; docs/ESPEC_V3_FUNIL_GESTAO.md, seção 3.3).
 */
import { describe, expect, it } from "vitest";
import {
  atalhosFalarDepois,
  ddmmaaaa,
  etapasDaFase,
  faseDaEtapa,
  FASES,
  haQuantosDias,
  isTipoResposta,
  mesesParaVoltar,
  motivoDoEncerramento,
  proximoPasso,
  saiEm,
  somarMeses,
  voltaEm,
} from "@/lib/prospect/fases";
import { STAGES } from "@/lib/prospect/labels";

describe("Fases visíveis (seção 3.3)", () => {
  it("cada etapa guardada cai em exatamente uma fase, com o mapeamento da especificação", () => {
    expect(FASES.map((f) => f.label)).toEqual(["Aguardando", "Conversando", "Diagnóstico", "Proposta", "Cliente", "Encerrados"]);
    expect(etapasDaFase("aguardando")).toEqual(["identificada", "importado", "qualificado", "primeiro_contato", "aguardando_retorno"]);
    expect(etapasDaFase("conversando")).toEqual(["negociacao"]);
    expect(etapasDaFase("diagnostico")).toEqual(["reuniao"]);
    expect(etapasDaFase("proposta")).toEqual(["proposta"]);
    expect(etapasDaFase("cliente")).toEqual(["cliente"]);
    expect(etapasDaFase("encerrados")).toEqual(["perdido"]);
    const todas = FASES.flatMap((f) => f.etapas);
    expect([...todas].sort()).toEqual(STAGES.map((s) => s.value).sort());
    expect(new Set(todas).size).toBe(todas.length);
    for (const s of STAGES) expect(etapasDaFase(faseDaEtapa(s.value))).toContain(s.value);
    expect(faseDaEtapa("desconhecida")).toBe("aguardando");
  });

  it("motivo do encerramento: gravado (V3) ou pelo texto (leads antigos)", () => {
    expect(motivoDoEncerramento({ stage: "negociacao", lost_kind: null })).toBeNull();
    expect(motivoDoEncerramento({ stage: "perdido", lost_kind: "sem_retorno", lost_reason: "Sem retorno: …" })).toBe("sem_retorno");
    expect(motivoDoEncerramento({ stage: "perdido", lost_kind: null, lost_reason: "Não contatar: pediu" })).toBe("nao_contatar");
    expect(motivoDoEncerramento({ stage: "perdido", lost_kind: null, lost_reason: "Triagem: não é do perfil" })).toBe("outro");
    expect(motivoDoEncerramento({ stage: "perdido", lost_kind: "qualquer", lost_reason: "Sem interesse: disse que não" })).toBe("sem_interesse");
  });
});

describe("Prazos do funil sem manutenção", () => {
  it("sai sozinho 21 dias corridos depois do 1º contato (dia de São Paulo)", () => {
    expect(saiEm("2026-11-09T13:00:00Z")).toBe("2026-11-30");
    // 23h30 de 10/11 em SP = 02h30 de 11/11 em UTC: conta o dia de SP
    expect(saiEm("2026-11-11T02:30:00Z")).toBe("2026-12-01");
  });

  it("volta à fila em 6 meses (1º encerramento) e 18 meses (2º em diante); fim de mês como no PostgreSQL", () => {
    expect([0, 1, 2, 3].map(mesesParaVoltar)).toEqual([6, 6, 18, 18]);
    expect(voltaEm(1, "2026-12-01T13:00:00Z")).toBe("2027-06-01");
    expect(voltaEm(2, "2026-12-01T13:00:00Z")).toBe("2028-06-01");
    expect(somarMeses("2026-08-31", 6)).toBe("2027-02-28");
    expect(somarMeses("2027-08-31", 6)).toBe("2028-02-29");
    expect(somarMeses("2026-01-31", 1)).toBe("2026-02-28");
  });

  it("atalhos do 'Falar depois' e textos curtos", () => {
    expect(atalhosFalarDepois("2026-12-28")).toEqual([
      { label: "1 semana", dia: "2027-01-04" },
      { label: "1 mês", dia: "2027-01-28" },
      { label: "3 meses", dia: "2027-03-28" },
    ]);
    expect(ddmmaaaa("2027-01-04")).toBe("04/01/2027");
    const agora = new Date("2026-12-28T15:00:00Z");
    expect(haQuantosDias("2026-12-28T12:00:00Z", agora)).toBe("hoje");
    expect(haQuantosDias("2026-12-27T12:00:00Z", agora)).toBe("há 1 dia");
    expect(haQuantosDias("2026-12-18T12:00:00Z", agora)).toBe("há 10 dias");
    expect(isTipoResposta("interesse")).toBe(true);
    expect(isTipoResposta("enviado")).toBe(false);
  });

  it("próximo passo: automático para quem só aguarda; retorno com data para quem respondeu", () => {
    const agora = new Date("2026-12-28T15:00:00Z");
    expect(proximoPasso({ stage: "aguardando_retorno", aguardando_desde: "2026-12-20T13:00:00Z", respondeu: false, next_action_at: "2026-12-22T12:00:00Z" }, agora)).toEqual({
      texto: "Aguardando resposta · sai sozinho em 10/01/2027",
      atrasado: false,
      automatico: true,
    });
    expect(proximoPasso({ stage: "negociacao", next_action_at: "2026-12-28T12:00:00Z", next_action_note: "Responder e combinar o diagnóstico gratuito" }, agora)).toEqual({
      texto: "Responder e combinar o diagnóstico gratuito · 28/12/2026",
      atrasado: true,
      automatico: false,
    });
    expect(proximoPasso({ stage: "reuniao", next_action_at: "2026-12-30T17:30:00Z", next_action_note: "Diagnóstico gratuito" }, agora).texto).toBe("Diagnóstico gratuito · 30/12/2026 às 14:30");
    expect(proximoPasso({ stage: "perdido", lost_kind: "sem_retorno", no_reply_closures: 1, no_reply_closed_at: "2026-12-01T13:00:00Z" }, agora).texto).toBe("Volta à fila em 01/06/2027");
    expect(proximoPasso({ stage: "perdido", lost_kind: "nao_contatar" }, agora).texto).toBe("Encerrado: não contatar");
    expect(proximoPasso({ stage: "importado" }, agora).texto).toBe("Mandar o primeiro WhatsApp");
  });
});
