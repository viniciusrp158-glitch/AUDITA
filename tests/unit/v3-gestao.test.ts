/**
 * V3 — Gestão visual de Orçamentos e Demandas (docs/ESPEC_V3_FUNIL_GESTAO.md §5): regras puras da apresentação nova.
 * Urgência e ordenação dos cartões, contagens e somas por situação (decimal exato), situações permitidas na folha e
 * os passos dos formulários (todo campo validado pelo servidor continua no formulário, em um único passo).
 */
import { describe, expect, it } from "vitest";
import {
  clampStep,
  countByStatus,
  daysUntil,
  deadlineUrgency,
  demandStatusGroups,
  demandUrgency,
  firstStepWithError,
  groupByStatus,
  quoteUrgency,
  quoteValue,
  sortDemandsByUrgency,
  sortQuotesByUrgency,
  stepProgress,
  sumMoney,
  totalsByQuoteStatus,
  type RevisionInfo,
} from "@/components/gestao-core";
import { CONTENT_STEPS, DEMAND_STEPS, ITEM_STEPS } from "@/components/gestao-passos";
import { DEMAND_STATUS_KEYS, type DemandStatus } from "@/lib/demands/labels";
import { demandSchema } from "@/lib/demands/schema";
import { QUOTE_STATUS, type QuoteStatus } from "@/lib/pricing/labels";
import { quoteHeaderSchema, quoteItemSchema } from "@/lib/pricing/schema";

const TODAY = "2026-12-26";
const NOW = Date.parse("2026-12-26T15:00:00Z"); // 12h em São Paulo

describe("datas e urgência", () => {
  it("conta dias corridos entre datas, sem fuso", () => {
    expect(daysUntil("2026-12-26", TODAY)).toBe(0);
    expect(daysUntil("2026-12-27", TODAY)).toBe(1);
    expect(daysUntil("2026-12-20", TODAY)).toBe(-6);
    expect(daysUntil("2027-01-05", TODAY)).toBe(10); // virada do ano
  });
  it("textos curtos do prazo e da validade", () => {
    expect(deadlineUrgency("2026-12-23", TODAY, "prazo")).toMatchObject({ level: "atrasado", days: -3, label: "Prazo venceu há 3 dias", tone: "danger" });
    expect(deadlineUrgency("2026-12-25", TODAY, "prazo").label).toBe("Prazo venceu há 1 dia");
    expect(deadlineUrgency("2026-12-26", TODAY, "validade")).toMatchObject({ level: "hoje", label: "Validade vence hoje" });
    expect(deadlineUrgency("2026-12-27", TODAY, "prazo")).toMatchObject({ level: "breve", label: "Prazo vence amanhã", tone: "warn" });
    expect(deadlineUrgency("2026-12-29", TODAY, "prazo")).toMatchObject({ level: "breve", label: "Prazo vence em 3 dias" });
    expect(deadlineUrgency("2027-01-02", TODAY, "prazo")).toMatchObject({ level: "futuro", label: "Prazo vence em 7 dias", tone: "muted" });
    expect(deadlineUrgency("2027-01-20", TODAY, "prazo").label).toBe("Prazo 20/01/2027");
    expect(deadlineUrgency("2027-01-20", TODAY, "validade").label).toBe("Válida até 20/01/2027");
  });
  it("demanda sem prazo: aguardando o cliente há mais de 48 h, ou há quanto tempo chegou; encerrada não tem urgência", () => {
    const base = { due_on: null, received_on: "2026-12-21", status_changed_at: "2026-12-26T10:00:00Z" };
    expect(demandUrgency({ ...base, status: "recebida" }, TODAY, NOW)).toMatchObject({ level: "sem_prazo", label: "Recebida há 5 dias" });
    expect(demandUrgency({ ...base, status: "aguardando_cliente", status_changed_at: "2026-12-23T15:00:00Z" }, TODAY, NOW)).toMatchObject({
      label: "Aguardando há 3 dias",
      tone: "warn",
    });
    expect(demandUrgency({ ...base, status: "aguardando_cliente", status_changed_at: "2026-12-24T09:00:00Z" }, TODAY, NOW)).toMatchObject({
      label: "Aguardando há 54 h",
    });
    expect(demandUrgency({ ...base, status: "encerrada" }, TODAY, NOW)).toMatchObject({ level: "encerrado", label: "Recebida em 21/12/2026" });
  });
});

describe("ordenação por urgência", () => {
  type D = { demand_code: string; status: DemandStatus; due_on: string | null; received_on: string; status_changed_at: string };
  const d = (code: string, status: DemandStatus, due_on: string | null, received_on = "2026-12-01", changed = "2026-12-26T12:00:00Z"): D => ({
    demand_code: code,
    status,
    due_on,
    received_on,
    status_changed_at: changed,
  });

  it("demandas: vencida (a mais atrasada primeiro) → hoje → logo → depois → sem prazo (aguardando > 48 h primeiro, depois a mais antiga) → encerradas", () => {
    const rows = [
      d("DEM-08", "encerrada", "2026-12-01", "2026-12-20"),
      d("DEM-07", "encerrada", null, "2026-12-24"),
      d("DEM-06", "recebida", null, "2026-12-10"),
      d("DEM-05", "recebida", null, "2026-12-02"),
      d("DEM-04", "aguardando_cliente", null, "2026-12-15", "2026-12-20T12:00:00Z"),
      d("DEM-03", "em_analise", "2027-02-01"),
      d("DEM-02", "em_analise", "2026-12-28"),
      d("DEM-01", "recebida", "2026-12-26"),
      d("DEM-00", "em_execucao", "2026-12-20"),
      d("DEM-09", "em_analise", "2026-12-24"),
    ];
    expect(sortDemandsByUrgency(rows, TODAY, NOW).map((r) => r.demand_code)).toEqual([
      "DEM-00", // venceu há 6 dias
      "DEM-09", // venceu há 2 dias
      "DEM-01", // vence hoje
      "DEM-02", // vence em 2 dias
      "DEM-03", // mais adiante
      "DEM-04", // sem prazo, aguardando o cliente há 6 dias
      "DEM-05", // sem prazo, recebida há mais tempo
      "DEM-06",
      "DEM-07", // encerradas: a mais recente primeiro
      "DEM-08",
    ]);
  });

  const rev = (status: string, valid_until: string | null, once: string | null = null, monthly: string | null = null): RevisionInfo => ({
    revision_number: 0,
    status,
    total_once: once,
    total_monthly: monthly,
    valid_until,
    emitted_at: valid_until ? "2026-12-10T12:00:00Z" : null,
  });
  type Q = { quote_code: string; status: QuoteStatus; updated_at: string; revision: RevisionInfo; due_on: string | null };
  const q = (code: string, status: QuoteStatus, revision: RevisionInfo, due_on: string | null = null, updated_at = "2026-12-20T12:00:00Z"): Q => ({
    quote_code: code,
    status,
    updated_at,
    revision,
    due_on,
  });

  it("orçamentos: validade da emitida, prazo da demanda no rascunho/revisada, parados há mais tempo, e por último os encerrados", () => {
    const rows = [
      q("PROP-07", "aceita", rev("aceita", "2026-12-30"), null, "2026-12-25T12:00:00Z"),
      q("PROP-08", "cancelada", null, null, "2026-12-24T12:00:00Z"),
      q("PROP-06", "rascunho", null, null, "2026-12-01T12:00:00Z"),
      q("PROP-05", "rascunho", null, null, "2026-12-22T12:00:00Z"),
      q("PROP-04", "revisada", rev("revisada", null), "2027-03-01"),
      q("PROP-03", "emitida", rev("emitida", "2026-12-28")),
      q("PROP-02", "rascunho", rev("substituida", "2026-12-01"), "2026-12-26"),
      q("PROP-01", "emitida", rev("emitida", "2026-12-24")),
    ];
    expect(sortQuotesByUrgency(rows, TODAY).map((r) => r.quote_code)).toEqual([
      "PROP-01", // validade venceu há 2 dias
      "PROP-02", // prazo da demanda hoje (a revisão substituída não conta)
      "PROP-03", // validade em 2 dias
      "PROP-04", // prazo em março
      "PROP-06", // sem prazo, parado desde 01/12
      "PROP-05",
      "PROP-07", // encerrados: o mais recente primeiro
      "PROP-08",
    ]);
    expect(quoteUrgency(rows[5], TODAY).label).toBe("Validade vence em 2 dias");
    expect(quoteUrgency(rows[0], TODAY)).toMatchObject({ level: "encerrado", label: "Atualizado em 25/12/2026" });
  });
});

describe("contagens e somas por situação", () => {
  it("conta todas as situações, inclusive as vazias, e agrupa na ordem do fluxo", () => {
    const rows: { status: DemandStatus }[] = [{ status: "recebida" }, { status: "em_analise" }, { status: "recebida" }, { status: "cancelada" }];
    const c = countByStatus(rows, DEMAND_STATUS_KEYS);
    expect(c.recebida).toBe(2);
    expect(c.em_analise).toBe(1);
    expect(c.aguardando_cliente).toBe(0);
    expect(Object.keys(c)).toEqual(DEMAND_STATUS_KEYS);
    expect(groupByStatus(rows, DEMAND_STATUS_KEYS).map((g) => [g.key, g.rows.length])).toEqual([
      ["recebida", 2],
      ["em_analise", 1],
      ["cancelada", 1],
    ]);
  });

  it("soma em decimal exato (sem erro de ponto flutuante) e null quando não há valor", () => {
    expect(sumMoney(["0.10", "0.20"])).toBe("0.30");
    expect(sumMoney(["4237.59", "4025.71"])).toBe("8263.30");
    expect(sumMoney([null, undefined, ""])).toBeNull();
    expect(sumMoney(["1999999999.99", "0.01"])).toBe("2000000000.00");
  });

  it("valor do orçamento = totais congelados da revisão vigente; único e mensal nunca se misturam; rascunho não tem valor", () => {
    const keys = Object.keys(QUOTE_STATUS) as QuoteStatus[];
    const r = (status: string, once: string | null, monthly: string | null): RevisionInfo => ({
      revision_number: 0,
      status,
      total_once: once,
      total_monthly: monthly,
      valid_until: null,
      emitted_at: null,
    });
    const rows = [
      { status: "emitida" as const, revision: r("emitida", "4237.59", null) },
      { status: "emitida" as const, revision: r("emitida", "100.10", "350.00") },
      { status: "aceita" as const, revision: r("aceita", null, "4025.71") },
      { status: "rascunho" as const, revision: r("substituida", "999.00", null) }, // reaberta: a revisão antiga não vale
      { status: "rascunho" as const, revision: null },
    ];
    expect(quoteValue(rows[3])).toEqual({ once: null, monthly: null });
    const t = totalsByQuoteStatus(rows, keys);
    expect(t.emitida).toEqual({ count: 2, once: "4337.69", monthly: "350.00" });
    expect(t.aceita).toEqual({ count: 1, once: null, monthly: "4025.71" });
    expect(t.rascunho).toEqual({ count: 2, once: null, monthly: null });
    expect(t.cancelada).toEqual({ count: 0, once: null, monthly: null });
  });
});

describe("mudança de situação da demanda (folha)", () => {
  it("oferece exatamente as situações que o banco aceita: todas menos a atual", () => {
    for (const s of DEMAND_STATUS_KEYS) {
      const offered = demandStatusGroups(s).flatMap((g) => g.keys);
      expect(offered.sort()).toEqual(DEMAND_STATUS_KEYS.filter((k) => k !== s).sort());
    }
  });
  it("organiza na ordem do fluxo: avançar, voltar, encerrar; encerrada pode ser reaberta", () => {
    expect(demandStatusGroups("em_analise")).toEqual([
      { title: "Avançar para", keys: ["aguardando_cliente", "proposta_enviada", "aceita", "em_execucao", "entregue"] },
      { title: "Voltar para", keys: ["recebida"] },
      { title: "Encerrar", keys: ["encerrada", "nao_viavel", "cancelada"] },
    ]);
    expect(demandStatusGroups("recebida").map((g) => g.title)).toEqual(["Avançar para", "Encerrar"]);
    expect(demandStatusGroups("encerrada")).toEqual([
      { title: "Reabrir em", keys: ["recebida", "em_analise", "aguardando_cliente", "proposta_enviada", "aceita", "em_execucao", "entregue"] },
      { title: "Encerrar como", keys: ["nao_viavel", "cancelada"] },
    ]);
  });
});

describe("formulário em etapas", () => {
  it("navegação limitada ao primeiro e ao último passo; progresso em %", () => {
    expect(clampStep(-1, 4)).toBe(0);
    expect(clampStep(9, 4)).toBe(3);
    expect(clampStep(2, 4)).toBe(2);
    expect(clampStep(0, 0)).toBe(0);
    expect(stepProgress(0, 4)).toBe(25);
    expect(stepProgress(3, 4)).toBe(100);
    expect(stepProgress(1, 3)).toBe(67);
  });

  it("erro do servidor leva ao primeiro passo com campo destacado", () => {
    const steps = [DEMAND_STEPS.cliente, DEMAND_STEPS.necessidade, DEMAND_STEPS.prazo];
    expect(firstStepWithError(steps, { summary: "Descreva a solicitação em poucas palavras." })).toBe(1);
    expect(firstStepWithError(steps, { due_on: "O prazo não pode ser anterior ao recebimento.", client_id: "Selecione o cliente." })).toBe(0);
    expect(firstStepWithError(steps, { notes: "Máximo de 4000 caracteres." })).toBe(2);
    expect(firstStepWithError(steps, {})).toBeNull();
    expect(firstStepWithError(steps, undefined)).toBeNull();
    expect(firstStepWithError(steps, { desconhecido: "x" })).toBeNull();
  });

  const shapeOf = (s: unknown): string[] => {
    // z.object(...).refine/superRefine guarda o objeto em _def.schema
    const def = (s as { _def: { schema?: { shape: object } }; shape?: object });
    return Object.keys(def.shape ?? def._def.schema!.shape).sort();
  };
  const all = (steps: Record<string, readonly string[]>) => Object.values(steps).flat();

  it("nova/editar demanda: todo campo validado pelo servidor está em um único passo", () => {
    const fields = all(DEMAND_STEPS);
    expect(new Set(fields).size).toBe(fields.length);
    expect([...fields].sort()).toEqual(shapeOf(demandSchema));
  });
  it("item do orçamento: todo campo validado pelo servidor está em um único passo", () => {
    const fields = all(ITEM_STEPS);
    expect(new Set(fields).size).toBe(fields.length);
    expect([...fields].sort()).toEqual(shapeOf(quoteItemSchema));
  });
  it("conteúdo da proposta: todo campo validado pelo servidor está em um único passo", () => {
    const fields = all(CONTENT_STEPS);
    expect(new Set(fields).size).toBe(fields.length);
    expect([...fields].sort()).toEqual(shapeOf(quoteHeaderSchema));
  });
});
