/**
 * V3 — fila do dia com reposição (decisão do Diretor, 26/12/2026): o que a tela decide, sem banco.
 * Envios reais na meta de 20, frases da reposição, barra "x/20", exemplo com reservas fictícias e o bloco
 * "Qualidade da fila" de Resultados. O banco é testado em tests/integration/v3-fila.test.ts.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { hojeExemplo, reservasExemplo } from "@/components/hoje/exemplo";
import { mensagemSemWhatsapp, progressoMeta, REPOSICAO } from "@/components/hoje/regras";
import { ENVIOS_REAIS, envioReal, META_DIA, type SituacaoContato } from "@/lib/hoje/types";
import { pioresNichos, pctSobre, qualidadeFila, type FilaDados } from "@/lib/indicators/painel-calc";

const ler = (p: string) => readFileSync(join(__dirname, "..", "..", p), "utf8");

describe("Meta de 20: só envios reais", () => {
  it("enviado, respondeu, quer diagnóstico e não contatar contam; sem WhatsApp, pulado e pendente não", () => {
    expect([...ENVIOS_REAIS]).toEqual(["enviado", "respondeu", "quer_diagnostico", "nao_contatar"]);
    const fora: SituacaoContato[] = ["sem_whatsapp", "pulado", "pendente"];
    for (const s of fora) expect(envioReal(s), s).toBe(false);
    for (const s of ENVIOS_REAIS) expect(envioReal(s), s).toBe(true);
    expect(META_DIA).toBe(20);
  });
  it("barra x/20 até 100%; frase do sem WhatsApp diz se entrou outra empresa", () => {
    expect(progressoMeta(5, 20)).toBe(25);
    expect(progressoMeta(25, 20)).toBe(100);
    expect(progressoMeta(0, 0)).toBe(0);
    expect(mensagemSemWhatsapp(true)).toBe(`🚫 Anotado: número sem WhatsApp. ${REPOSICAO.reposto}`);
    expect(mensagemSemWhatsapp(false)).toContain("Sem mais empresas para repor hoje");
  });
  it("exemplo: anel com os envios reais e reservas fictícias [TESTE] para a reposição", () => {
    const h = hojeExemplo("2026-12-28", "[TESTE] Vinícius");
    expect(h.resumo.feitos).toBe(h.fila.filter((c) => envioReal(c.situacao)).length);
    const r = reservasExemplo("[TESTE] Vinícius");
    expect(r.length).toBeGreaterThan(0);
    expect(r.every((c) => c.empresa.startsWith("[TESTE]") && c.situacao === "pendente" && c.teste)).toBe(true);
    expect(new Set([...h.fila, ...r].map((c) => c.id)).size).toBe(h.fila.length + r.length);
  });
  it("servidor: feitos sem o sem WhatsApp; ação avisa a reposição; meta da prospecção sem 'número errado'", () => {
    expect(ler("src/lib/hoje/queries.ts")).toMatch(/const feitos = contatos\.filter\(\(c\) => envioReal\(c\.situacao\)\)\.length/);
    expect(ler("src/lib/hoje/actions.ts")).toMatch(/\.eq\("replaces_id", id\.data\)/);
    expect(ler("src/lib/prospect/goal.ts")).toContain('.or("outcome.is.null,outcome.neq.numero_errado")');
  });
});

describe("Resultados: Qualidade da fila", () => {
  const periodo = (o: number, e: number, s: number, p: number, n: number, r: number) => ({
    inicio: "2026-12-01",
    fim: "2026-12-28",
    oferecidas: o,
    envios: e,
    sem_whatsapp: s,
    pulados: p,
    nao_contatar: n,
    pendentes: 0,
    reposicoes: r,
  });
  const d: FilaDados = {
    hoje: "2026-12-28",
    inclui_teste: true,
    mes: periodo(40, 30, 8, 2, 1, 7),
    ultimos_90: periodo(0, 0, 0, 0, 0, 0),
    nichos_sem_whatsapp: [
      { nicho: "oficinas", segmento: "Oficina", oferecidas: 10, sem_whatsapp: 4 },
      { nicho: "industria", segmento: "Indústria", oferecidas: 20, sem_whatsapp: 4 },
    ],
  };
  it("linhas na ordem pedida; sem WhatsApp com % sobre o oferecido; sem base, sem %", () => {
    const l = qualidadeFila(d);
    expect(l.map((x) => x.rotulo)).toEqual(["Oferecidas na fila", "Envios reais", "Sem WhatsApp", "Pulados", "Não contatar", "Reposições"]);
    expect(l.find((x) => x.chave === "sem_whatsapp")).toMatchObject({ mes: "8 · 20%", d90: "0" });
    expect(l.find((x) => x.chave === "reposicoes")).toMatchObject({ mes: "7", d90: "0" });
    expect(pctSobre(1, 0)).toBeNull();
  });
  it("nichos: até 3, com o nome do segmento e a parcela", () => {
    expect(pioresNichos(d)).toEqual(["Oficina — 4 de 10 (40%)", "Indústria — 4 de 20 (20%)"]);
    expect(pioresNichos({ ...d, nichos_sem_whatsapp: Array.from({ length: 5 }, (_, i) => ({ nicho: `n${i}`, segmento: null, oferecidas: 5, sem_whatsapp: 1 })) })).toHaveLength(3);
  });
});
