/**
 * R1 — textos propostos da prospecção: o .md (leitura do Diretor) e o .sql (carga no banco) têm o mesmo texto; só usam
 * os campos {nome}, {empresa} e {segmento}; cabem nas regras da tabela; o WhatsApp leva a linha de saída; os e-mails
 * montam com o descadastro. A carga entra como "aguardando aprovação" e é idempotente (PGlite com todas as migrações).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migratedDb } from "../helpers/pglite";
import { montarEmailCadencia } from "../../robos/src/modelos-email";
import { OPT_OUT_LINE } from "../../src/lib/prospect/messages";

const RAIZ = join(__dirname, "..", "..");
const md = readFileSync(join(RAIZ, "robos", "textos-propostos.md"), "utf8").replace(/\r\n/g, "\n");
const sqlArquivo = readFileSync(join(RAIZ, "scripts", "robos", "textos-propostos.sql"), "utf8").replace(/\r\n/g, "\n");

const blocosMd = [...md.matchAll(/```\n([\s\S]*?)\n```/g)].map((m) => m[1]);
const assuntosMd = [...md.matchAll(/\*\*Assunto:\*\* `([^`]+)`/g)].map((m) => m[1]);
const blocosSql = [...sqlArquivo.matchAll(/\$txt\$([\s\S]*?)\$txt\$/g)].map((m) => m[1]);

describe("Textos propostos (arquivos)", () => {
  it("o .md e o .sql têm os mesmos 4 textos e assuntos", () => {
    expect(blocosMd).toHaveLength(4);
    expect(blocosSql).toEqual(blocosMd);
    for (const a of assuntosMd) expect(sqlArquivo).toContain(`'${a}'`);
    expect(assuntosMd).toHaveLength(3);
  });

  it("só campos conhecidos, tamanhos da tabela, linha de saída e nada de preço", () => {
    for (const t of [...blocosMd, ...assuntosMd]) {
      for (const campo of t.match(/\{[^}]*\}/g) ?? []) expect(["{nome}", "{empresa}", "{segmento}"]).toContain(campo);
      expect(t).not.toMatch(/R\$|\d+,\d{2}|garant/i);
    }
    for (const b of blocosMd) {
      expect(b.trim().length).toBeGreaterThanOrEqual(20);
      expect(b.length).toBeLessThanOrEqual(3000);
    }
    for (const a of assuntosMd) {
      expect(a.length).toBeGreaterThanOrEqual(5);
      expect(a.length).toBeLessThanOrEqual(150);
    }
    expect(blocosMd[0].endsWith(OPT_OUT_LINE)).toBe(true);
    expect(blocosMd[0].length).toBeLessThan(600); // WhatsApp curto
  });

  it("cada e-mail monta com o descadastro (rodapé automático)", () => {
    const token = "c".repeat(48);
    blocosMd.slice(1).forEach((corpo, i) => {
      const m = montarEmailCadencia({ assunto: assuntosMd[i], corpo, token, campos: { nome: "Vinícius", razaoSocial: "METALURGICA EXEMPLO LTDA", nomeFantasia: null, nicho: "industria" } });
      expect(m.assunto).toContain("Metalurgica Exemplo");
      if (i === 0) expect(m.texto).toContain("Ajudamos indústrias");
      expect(m.texto).not.toMatch(/\{(nome|empresa|segmento)\}/);
      expect(m.texto).toContain(`descadastro?t=${token}`);
      expect(m.html).toContain("Não quero receber mais e-mails");
    });
  });
});

describe("Carga no banco", () => {
  let db: PGlite;
  beforeAll(async () => {
    db = await migratedDb();
  }, 120_000);
  afterAll(async () => {
    await db?.close();
  });

  it("entra como aguardando aprovação, versão 1, e rodar de novo não duplica", async () => {
    await db.exec(sqlArquivo);
    await db.exec(sqlArquivo);
    const r = await db.query<{ code: string; version: number; status: string; channel: string; step: string | null; subject: string | null; body: string }>(
      "select code, version, status, channel, step, subject, body from audita.message_templates order by code",
    );
    expect(r.rows.map((x) => [x.code, x.version, x.status, x.step])).toEqual([
      ["email_d14", 1, "aguardando_aprovacao", "D14"],
      ["email_d2", 1, "aguardando_aprovacao", "D2"],
      ["email_d7", 1, "aguardando_aprovacao", "D7"],
      ["whatsapp_diagnostico", 1, "aguardando_aprovacao", null],
    ]);
    expect(r.rows.find((x) => x.code === "whatsapp_diagnostico")?.body).toBe(blocosMd[0]);
    expect(r.rows.find((x) => x.code === "email_d2")?.subject).toBe(assuntosMd[0]);
  });

  it("lembrete de fevereiro (tráfego pago) vai só para o Diretor, uma vez, e entra no resumo de 01/02/2027", async () => {
    const DIR = "00000000-0000-4000-8000-0000000072ad";
    const OPE = "00000000-0000-4000-8000-0000000072a0";
    await db.exec(`
      insert into auth.users (id, email) values ('${DIR}', 'd72@exemplo.test'), ('${OPE}', 'o72@exemplo.test');
      insert into audita.app_users (user_id, full_name, role, is_test, is_test_master) values
        ('${DIR}', '[TESTE] Diretor Teste', 'admin', true, true), ('${OPE}', '[TESTE] Operador Teste', 'operador', true, false);
    `);
    const script = readFileSync(join(RAIZ, "scripts", "robos", "lembrete-trafego-pago.sql"), "utf8");
    await db.exec(script);
    await db.exec(script);
    const r = await db.query<{ user_id: string; due_on: string; is_test: boolean; status: string }>(
      "select user_id, due_on::text, is_test, status from audita.reminders",
    );
    expect(r.rows).toEqual([{ user_id: DIR, due_on: "2027-02-01", is_test: true, status: "ativo" }]);
    await db.exec("set role audita_robo");
    try {
      const antes = await db.query<{ n: number }>(`select (audita.robo_resumo_do_dia('${DIR}', '2027-01-29', true) ->> 'lembretes')::int as n`);
      const no_dia = await db.query<{ n: number }>(`select (audita.robo_resumo_do_dia('${DIR}', '2027-02-01', true) ->> 'lembretes')::int as n`);
      expect([antes.rows[0].n, no_dia.rows[0].n]).toEqual([0, 1]);
    } finally {
      await db.exec("reset role");
    }
  });
});
