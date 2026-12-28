/**
 * V3 — "Alguém respondeu?" (src/lib/prospect/resposta.ts; docs/ESPEC_V3_FUNIL_GESTAO.md, seção 3.2) e a tela Hoje de
 * exemplo com as sugestões fictícias.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { hojeExemplo } from "@/components/hoje/exemplo";
import { RESPOSTA_OK } from "@/lib/prospect/fases";
import { REPLY_OUTCOMES } from "@/lib/prospect/results-calc";
import { BOTOES_RESPOSTA, dataHoraLocalParaIso, erroResposta, OUTRAS_RESPOSTAS, paraLeadResposta, rotuloResultado, type LinhaBusca } from "@/lib/prospect/resposta";

const base: LinhaBusca = {
  id: "00000000-0000-4000-8000-000000000001",
  legal_name: "[TESTE] METALÚRGICA ALFA LTDA",
  trade_name: "[TESTE] Metalúrgica Alfa",
  stage: "aguardando_retorno",
  lost_kind: null,
  cidade: "Sorocaba",
  aguardando_desde: "2026-12-23T13:00:00Z",
  respondeu: false,
  last_activity_at: "2026-12-23T13:00:00Z",
  is_test: true,
};
const agora = new Date("2026-12-26T15:00:00Z");

describe("Alguém respondeu? — botões (seção 3.2)", () => {
  it("3 botões grandes na ordem da especificação e 2 no menu secundário, só o 'não contatar' com confirmação", () => {
    expect(BOTOES_RESPOSTA.map((b) => b.rotulo)).toEqual(["Tem interesse", "Falar depois", "Não tem interesse"]);
    expect(BOTOES_RESPOSTA.map((b) => b.tipo)).toEqual(["interesse", "depois", "sem_interesse"]);
    expect(OUTRAS_RESPOSTAS.map((b) => [b.rotulo, b.confirmar])).toEqual([
      ["Pediu para não ser contatado", true],
      ["Contato errado", false],
    ]);
  });

  it("cartão do lead: nome falado, cidade e há quantos dias foi o contato", () => {
    const l = paraLeadResposta(base, agora);
    expect(l).toMatchObject({ empresa: "[TESTE] Metalúrgica Alfa", fase: "aguardando", encerrado: false, teste: true, href: `/prospeccao/leads/${base.id}` });
    expect(l.detalhe).toBe("Sorocaba · Contato há 3 dias");
    expect(paraLeadResposta({ ...base, aguardando_desde: null, stage: "importado" }, agora).detalhe).toBe("Sorocaba · Ainda sem contato");
    expect(paraLeadResposta({ ...base, stage: "negociacao", last_activity_at: "2026-12-25T13:00:00Z" }, agora).detalhe).toBe("Sorocaba · Última conversa há 1 dia");
    const enc = paraLeadResposta({ ...base, stage: "perdido", lost_kind: "sem_retorno" }, agora);
    expect(enc.encerrado).toBe(true);
    expect(enc.detalhe).toBe("Sorocaba · Encerrado: sem retorno");
    expect(paraLeadResposta({ ...base, trade_name: null, cidade: null }, agora).empresa).not.toMatch(/LTDA/);
  });

  it("data e hora do diagnóstico no fuso de São Paulo; formato inválido não passa", () => {
    expect(dataHoraLocalParaIso("2026-12-30T14:30")).toBe("2026-12-30T17:30:00.000Z");
    expect(dataHoraLocalParaIso("30/12/2026 14:30")).toBeNull();
    expect(dataHoraLocalParaIso("")).toBeNull();
  });

  it("erros do banco em pt-BR, sem detalhe técnico", () => {
    expect(erroResposta("42501")).toBe("Você não tem permissão para isso.");
    expect(erroResposta("P0002")).toMatch(/não está mais no funil/);
    expect(erroResposta("23514")).toMatch(/não contatar/);
    expect(erroResposta("22023", "Esta empresa já é cliente")).toBe("Esta empresa já é cliente.");
    expect(erroResposta("22023", "Escolha a data a partir de amanhã")).toBe("Escolha uma data a partir de amanhã.");
    expect(erroResposta("22023", "outra coisa")).toMatch(/Atualize a tela/);
    expect(erroResposta(undefined)).toMatch(/Tente de novo/);
  });

  it("'não tem interesse' aparece no histórico e conta como resposta nos resultados", () => {
    expect(rotuloResultado("sem_interesse")).toBe("Respondeu: não tem interesse");
    expect(rotuloResultado("interesse")).toBe("Respondeu: tem interesse");
    expect(rotuloResultado(null)).toBeNull();
    expect(REPLY_OUTCOMES).toContain("sem_interesse");
  });
});

describe("Hoje de exemplo: sugestões do 'Alguém respondeu?'", () => {
  it("fictícias, marcadas [TESTE] e aguardando resposta", () => {
    const h = hojeExemplo("2026-12-28", "Vinicius Rocha Pereira", new Date("2026-12-28T15:00:00Z"));
    expect(h.respostas.length).toBeGreaterThanOrEqual(3);
    expect(h.respostas.every((r) => r.empresa.startsWith("[TESTE]") && r.teste && r.fase === "aguardando")).toBe(true);
    expect(new Set(h.respostas.map((r) => r.id)).size).toBe(h.respostas.length);
  });
});

describe("Correções do Auditor (V3, 26/12)", () => {
  const ler = (p: string) => readFileSync(join(__dirname, "..", "..", p), "utf8");

  it("'tem interesse' avisa o retorno no próximo dia útil (como o banco), não 'amanhã'", () => {
    expect(RESPOSTA_OK.interesse).toContain("no próximo dia útil");
    expect(RESPOSTA_OK.interesse).not.toContain("amanhã");
  });

  it("registrarResposta confere o papel (OPERATE) como buscarParaResposta", () => {
    const src = ler("src/lib/prospect/resposta-actions.ts");
    const registrar = src.slice(src.indexOf("export async function registrarResposta"));
    expect(registrar.slice(0, registrar.indexOf("supabase.rpc"))).toMatch(/OPERATE\.includes\(user\.role\)/);
  });

  it("retornos consultados uma vez por página: selo só conta; Hoje passa a lista ao Meu dia; total sem o limite da lista", () => {
    const hoje = ler("src/lib/hoje/queries.ts");
    const selo = hoje.slice(hoje.indexOf("export async function getHojeSelo"));
    expect(selo).toContain('rpc("funil_retornos_contar"');
    expect(selo).not.toContain('rpc("funil_retornos"');
    const getHoje = hoje.slice(hoje.indexOf("export async function getHoje("), hoje.indexOf("export async function getHojeSelo"));
    expect(getHoje.match(/rpc\("funil_retornos"/g)).toHaveLength(1);
    expect(getHoje).toContain("getMyDay(today, includeTest, retornosMeuDia)");
    expect(getHoje).toMatch(/retornosTotal: typeof totalR\.data === "number"/);
    expect(ler("src/lib/indicators/meu-dia.ts")).toMatch(/followUpsTotal: follow\.total/);
  });
});
