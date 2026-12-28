/**
 * V3 — e-mail da sequência com o panfleto (seção 6) e os textos curtos da versão 2 (robos/textos-v2-panfleto.md e
 * scripts/robos/textos-v2-panfleto.sql); robô: tarefa diária "funil" sem mexer na agenda da R1.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { JANELAS, ORDEM, previstoFunil, TAREFAS, tarefasDevidas } from "../../robos/src/agenda";
import { levaPanfleto, montarEmailCadencia, PANFLETO_ALT, PANFLETO_URL, WHATSAPP_COMERCIAL } from "../../robos/src/modelos-email";
import { NOME_TAREFA_ROBO } from "@/lib/hoje/comecar";

const RAIZ = join(__dirname, "..", "..");
const md = readFileSync(join(RAIZ, "robos", "textos-v2-panfleto.md"), "utf8").replace(/\r\n/g, "\n");
const sqlArquivo = readFileSync(join(RAIZ, "scripts", "robos", "textos-v2-panfleto.sql"), "utf8").replace(/\r\n/g, "\n");
const blocosMd = [...md.matchAll(/```\n([\s\S]*?)\n```/g)].map((m) => m[1]);
const assuntosMd = [...md.matchAll(/\*\*Assunto:\*\* `([^`]+)`/g)].map((m) => m[1]);
const blocosSql = [...sqlArquivo.matchAll(/\$txt\$([\s\S]*?)\$txt\$/g)].map((m) => m[1]);
const token = "d".repeat(48);
const campos = { nome: "Vinícius", razaoSocial: "METALURGICA EXEMPLO LTDA", nomeFantasia: null, nicho: "industria" };

describe("E-mail com o panfleto", () => {
  it("imagem pública de 600 px com os serviços no alt e link para o WhatsApp; rodapé igual", () => {
    const m = montarEmailCadencia({ assunto: "{empresa}: teste", corpo: "Olá! Aqui é {nome}.\n\nTexto curto.", campos, token, versao: 2 });
    expect(PANFLETO_URL).toBe("https://audita.seg.br/empresa/brand/email/panfleto-servicos.jpg");
    expect(WHATSAPP_COMERCIAL).toBe("https://wa.me/5515996891049");
    expect(m.html).toContain(`<a href="https://wa.me/5515996891049"`);
    expect(m.html).toMatch(/<img src="https:\/\/audita\.seg\.br\/empresa\/brand\/email\/panfleto-servicos\.jpg" width="600" alt="[^"]{200,}"/);
    for (const s of ["PGR/GRO", "treinamentos por NR", "ISO 9001, 14001 e 45001", "(15) 99689-1049"]) expect(PANFLETO_ALT).toContain(s);
    expect(PANFLETO_ALT).not.toMatch(/R\$|\d+,\d{2}|garant/i);
    // O panfleto vem depois do texto e antes do rodapé
    const i = m.html.indexOf("Texto curto.");
    const p = m.html.indexOf(PANFLETO_URL);
    const r = m.html.indexOf("Não quero receber mais e-mails");
    expect(i).toBeGreaterThan(0);
    expect(p).toBeGreaterThan(i);
    expect(r).toBeGreaterThan(p);
    expect(m.html).toContain(`href="https://audita.seg.br/empresa/descadastro?t=${token}"`);
    expect(m.html).toContain("conforme a LGPD");
    // Versão só texto também traz os serviços e o WhatsApp
    expect(m.texto).toContain("O que fazemos:");
    expect(m.texto).toContain("WhatsApp: https://wa.me/5515996891049");
    expect(m.texto.endsWith(`Para não receber mais: https://audita.seg.br/empresa/descadastro?t=${token}`)).toBe(true);
    expect(m.cabecalhos["List-Unsubscribe"]).toBe(`<https://audita.seg.br/empresa/descadastro?t=${token}>`);
  });
});

describe("Textos da versão 2 (curtos)", () => {
  it("o .md e o .sql têm os mesmos 3 textos e assuntos (D2, D7, D14)", () => {
    expect(blocosMd).toHaveLength(3);
    expect(blocosSql).toEqual(blocosMd);
    expect(assuntosMd).toHaveLength(3);
    for (const a of assuntosMd) expect(sqlArquivo).toContain(`'${a}'`);
    for (const passo of ["D2", "D7", "D14"]) expect(sqlArquivo).toContain(`'email_${passo.toLowerCase()}', 'email', '${passo}'`);
  });

  it("2 a 3 frases curtas, só {nome} e {empresa}, sem preço nem promessa; nunca aprova sozinho", () => {
    for (const t of [...blocosMd, ...assuntosMd]) {
      for (const campo of t.match(/\{[^}]*\}/g) ?? []) expect(["{nome}", "{empresa}"]).toContain(campo);
      expect(t).not.toMatch(/R\$|\d+,\d{2}|garant|resultado|desconto|grátis por/i);
    }
    for (const b of blocosMd) {
      expect(b.split(/\n{2,}/).length).toBeLessThanOrEqual(3);
      expect(b.length).toBeLessThanOrEqual(360);
    }
    expect(sqlArquivo).not.toMatch(/'aprovado'|status\s*=|update\s+audita\.message_templates/i);
  });

  it("cada e-mail monta com o panfleto e o descadastro", () => {
    blocosMd.forEach((corpo, i) => {
      const m = montarEmailCadencia({ assunto: assuntosMd[i], corpo, token, campos, versao: 2 });
      expect(m.assunto).toContain("Metalurgica Exemplo");
      expect(m.texto).not.toMatch(/\{(nome|empresa|segmento)\}/);
      expect(m.html).toContain(PANFLETO_URL);
      expect(m.html).toContain("Não quero receber mais e-mails");
    });
  });
});

describe("Panfleto só com os textos da versão 2 em diante", () => {
  it("v1 (texto longo) ou versão desconhecida: sai sem o panfleto, com o mesmo rodapé e descadastro", () => {
    for (const versao of [1, null, undefined]) {
      const m = montarEmailCadencia({ assunto: "{empresa}: teste", corpo: "Olá! Aqui é {nome}.\n\nTexto longo da v1.", campos, token, versao });
      expect(m.html).not.toContain(PANFLETO_URL);
      expect(m.html).not.toContain(WHATSAPP_COMERCIAL);
      expect(m.texto).not.toContain("O que fazemos:");
      expect(m.html).toContain("Não quero receber mais e-mails");
      expect(m.texto).toContain(`https://audita.seg.br/empresa/descadastro?t=${token}`);
    }
  });
  it("v2, v3…: com o panfleto; o robô consulta a versão do texto aprovado", () => {
    for (const versao of [2, 3, 10]) expect(montarEmailCadencia({ assunto: "x", corpo: "y", campos, token, versao }).html).toContain(PANFLETO_URL);
    expect(levaPanfleto(1)).toBe(false);
    expect(levaPanfleto(2)).toBe(true);
    const tarefas = readFileSync(join(RAIZ, "robos", "src", "tarefas.ts"), "utf8");
    expect(tarefas).toMatch(/versao: versoes\.get\(e\.modelo\)/);
    const mig = readFileSync(join(RAIZ, "supabase", "migrations", "20261227140000_v3_funil_desempenho.sql"), "utf8");
    expect(mig).toMatch(/grant execute on function audita\.robo_modelo_versao\(uuid\) to audita_robo;/);
  });
});

describe("Robô: tarefa diária 'funil'", () => {
  it("roda uma vez por dia a partir das 7h (fora do silêncio), sem mudar a agenda da R1", () => {
    expect(TAREFAS).toContain("funil");
    expect(ORDEM).toEqual(["pesquisador", "fila", "resumo", "cadencia", "semana"]);
    expect(Object.keys(JANELAS)).not.toContain("funil");
    expect(previstoFunil(new Date("2026-12-27T06:59:00-03:00"))).toBeNull();
    expect(previstoFunil(new Date("2026-12-27T07:00:00-03:00"))?.toISOString()).toBe("2026-12-27T10:00:00.000Z");
    expect(previstoFunil(new Date("2026-12-27T19:59:00-03:00"))?.toISOString()).toBe("2026-12-27T10:00:00.000Z");
    expect(previstoFunil(new Date("2026-12-27T20:00:00-03:00"))).toBeNull();
    expect(tarefasDevidas(new Date("2026-12-28T07:30:00-03:00")).map((t) => t.tarefa)).toEqual(["fila"]);
    expect(NOME_TAREFA_ROBO.funil).toBe("Limpeza do funil");
  });
});
