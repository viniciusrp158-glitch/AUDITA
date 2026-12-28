/**
 * V3 — Painel de metas da prospecção (docs/ESPEC_V3_FUNIL_GESTAO.md, seção 4). PGlite com todas as migrações:
 * a função agregada audita.painel_prospeccao conta empresas distintas por etapa (contatos → respostas → diagnósticos →
 * propostas → clientes) no mês, na semana e nos últimos 90 dias; dias úteis pela audita.dia_util do R1; dados de teste
 * só com p_include_test; nada para anon; quem não opera recebe erro; a saída não tem nome, CNPJ nem identificador.
 * Todos os dados são fictícios e marcados [TESTE].
 */
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, migratedDb } from "../helpers/pglite";
import type { PainelDados } from "../../src/lib/indicators/painel-calc";

const ADMIN = "00000000-0000-4000-8000-00000000a3ad";
const OPER = "00000000-0000-4000-8000-00000000a3a0";
const MKT = "00000000-0000-4000-8000-00000000a3ac";
const INATIVO = "00000000-0000-4000-8000-00000000a3a1"; // operador inativo
const INTRUSO = "00000000-0000-4000-8000-00000000a3ff"; // autenticado, sem cadastro no AUDITA

/** Quarta-feira, 17/06/2026: semana de 15 a 21/06 sem feriado; junho com Corpus Christi (04/06). */
const HOJE = "2026-06-17";
const CNPJ = (n: number) => `${String(9100 + n).padStart(8, "0")}000100`;

describe("V3 — painel de metas da prospecção (PGlite)", () => {
  let db: PGlite;
  const ids: Record<string, string> = {};
  const q = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;
  const err = async (p: Promise<unknown>) => {
    try {
      await p;
      return null;
    } catch (e) {
      return e as { code?: string; message: string };
    }
  };
  const painel = (user: string | null, hoje: string | null = HOJE, teste = true) =>
    asUser(db, user, async () => (await q<{ p: PainelDados }>(`select audita.painel_prospeccao($1::date, $2::boolean) as p`, [hoje, teste]))[0].p);
  /** Contato registrado por uma pessoa (o gatilho grava created_by = quem está conectado). */
  const atividade = (lead: string, kind: string, outcome: string | null, quando: string, user = OPER) =>
    asUser(db, user, () => db.query(`insert into audita.lead_activities (lead_id, kind, outcome, occurred_at) values ($1, $2, $3, $4)`, [ids[lead], kind, outcome, quando]));
  /** Mudança de etapa no passado (o histórico é só de inclusão; aqui direto, para montar o cenário). */
  const etapa = (lead: string, para: string, quando: string, motivo: string | null = null) =>
    db.query(`insert into audita.lead_stage_history (lead_id, to_stage, reason, changed_at) values ($1, $2, $3, $4)`, [ids[lead], para, motivo, quando]);

  beforeAll(async () => {
    db = await migratedDb();
    await db.exec(`
      insert into auth.users (id, email) values ('${ADMIN}', 'a3@exemplo.test'), ('${OPER}', 'o3@exemplo.test'), ('${MKT}', 'm3@exemplo.test'),
        ('${INATIVO}', 'i3@exemplo.test'), ('${INTRUSO}', 'x3@exemplo.test');
      insert into audita.app_users (user_id, full_name, role, status, is_test) values
        ('${ADMIN}', '[TESTE] Diretor Painel', 'admin', 'active', true), ('${OPER}', '[TESTE] Operadora Painel', 'operador', 'active', true),
        ('${MKT}', '[TESTE] Marketing Painel', 'marketing', 'active', true), ('${INATIVO}', '[TESTE] Operador Inativo', 'operador', 'inactive', true);
    `);
    // Empresas fictícias: A..M de teste; J é a única "real" (is_test = false) para conferir o filtro da produção
    for (const [i, nome] of ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M"].entries()) {
      const r = await q<{ id: string }>(`insert into audita.leads (cnpj, legal_name, is_test) values ($1, $2, $3) returning id`, [
        CNPJ(i),
        `[TESTE] EMPRESA ${nome} LTDA`,
        nome !== "J",
      ]);
      ids[nome] = r[0].id;
    }
    // A: contato → resposta → diagnóstico → proposta → cliente, tudo em junho
    await atividade("A", "whatsapp", "enviado", "2026-06-05 10:00-03");
    await atividade("A", "whatsapp", "interesse", "2026-06-12 10:00-03");
    await etapa("A", "reuniao", "2026-06-13 10:00-03");
    await etapa("A", "proposta", "2026-06-15 10:00-03");
    await etapa("A", "cliente", "2026-06-16 10:00-03");
    // B: contato na segunda desta semana; "Respondeu" marcado na fila do Hoje na terça
    await atividade("B", "whatsapp", "enviado", "2026-06-15 09:00-03");
    await db.exec(`begin; select set_config('audita.robo', 'sim', true);
      insert into audita.daily_queue (day, position, lead_id, cnpj, legal_name, segment, city, reason, group_code, whatsapp, evidence_url, status, marked_at, is_test)
      values ('2026-06-15', 1, '${ids.B}', '${CNPJ(1)}', '[TESTE] EMPRESA B LTDA', 'Indústria', 'Sorocaba', '[TESTE]', 'quente', '5515990009101',
              'https://exemplo.test/b', 'respondeu', '2026-06-16 11:00-03', true);
      commit;`);
    // C: contato hoje
    await atividade("C", "whatsapp", "enviado", "2026-06-17 10:00-03");
    // D: ligação fria atendida com interesse (primeiro contato da empresa: conta como contato E como resposta)
    await atividade("D", "ligacao", "interesse", "2026-06-08 14:00-03");
    // E: contato em maio; a resposta de junho não conta de novo como contato de junho
    await atividade("E", "whatsapp", "enviado", "2026-05-20 10:00-03");
    await atividade("E", "whatsapp", "interesse", "2026-06-03 10:00-03");
    // F: só o e-mail automático da cadência (gravado pelo robô, sem usuário): não é contato
    await db.query(`insert into audita.lead_activities (lead_id, kind, outcome, note, template_code, occurred_at) values ($1, 'email', 'enviado', '[TESTE] cadência D2', 'email_d2', '2026-06-10 09:30-03')`, [ids.F]);
    // G: contato depois de "hoje" (18/06): fora de todos os períodos
    await atividade("G", "whatsapp", "enviado", "2026-06-18 10:00-03");
    // H: contato há mais de 90 dias (01/03; a janela começa em 20/03)
    await atividade("H", "whatsapp", "enviado", "2026-03-01 10:00-03");
    // I: contato em junho, mas o lead foi inativado: fica fora
    await atividade("I", "whatsapp", "enviado", "2026-06-10 10:00-03");
    await db.query(`update audita.leads set status = 'inativo' where id = $1`, [ids.I]);
    // J (dado real): contato e "Conversando" nesta semana
    await atividade("J", "whatsapp", "enviado", "2026-06-16 10:00-03");
    await etapa("J", "negociacao", "2026-06-16 15:00-03");
    // K: encerrado por falta de interesse (resposta); L: encerrado "sem retorno" (não é resposta)
    await atividade("K", "whatsapp", "enviado", "2026-06-02 10:00-03");
    await etapa("K", "perdido", "2026-06-11 10:00-03", "Sem interesse");
    await atividade("L", "whatsapp", "enviado", "2026-05-21 10:00-03");
    await etapa("L", "perdido", "2026-06-11 10:00-03", "Sem retorno após 21 dias");
    // M: reunião marcada registrada (resposta + diagnóstico)
    await atividade("M", "whatsapp", "enviado", "2026-06-04 10:00-03");
    await atividade("M", "whatsapp", "reuniao_marcada", "2026-06-09 10:00-03");
  }, 120000);
  afterAll(async () => db?.close());

  it("a migração aplica: SECURITY DEFINER com search_path vazio; EXECUTE só para authenticated (nada para anon)", async () => {
    const f = await q<{ proname: string; definer: boolean; ok: boolean; anon: boolean; auth: boolean; pub: boolean }>(
      `select p.proname, p.prosecdef as definer, coalesce(p.proconfig @> array['search_path=""'], false) as ok,
              has_function_privilege('anon', p.oid, 'EXECUTE') as anon, has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth,
              exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x where x.grantee = 0 and x.privilege_type = 'EXECUTE') as pub
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'audita' and p.proname in ('painel_prospeccao', 'painel_fase') order by 1`,
    );
    expect(f).toEqual([
      { proname: "painel_fase", definer: false, ok: true, anon: false, auth: false, pub: false },
      { proname: "painel_prospeccao", definer: true, ok: true, anon: false, auth: true, pub: false },
    ]);
  });

  it("fases visíveis iguais à seção 3.3 da especificação", async () => {
    const r = await q<{ e: string; f: string | null }>(
      `select e, audita.painel_fase(e) as f from unnest(array['identificada','importado','qualificado','primeiro_contato','aguardando_retorno',
         'negociacao','reuniao','proposta','cliente','perdido','inexistente']) as e`,
    );
    expect(Object.fromEntries(r.map((x) => [x.e, x.f]))).toEqual({
      identificada: "aguardando",
      importado: "aguardando",
      qualificado: "aguardando",
      primeiro_contato: "aguardando",
      aguardando_retorno: "aguardando",
      negociacao: "conversando",
      reuniao: "diagnostico",
      proposta: "proposta",
      cliente: "cliente",
      perdido: "encerrados",
      inexistente: null,
    });
  });

  it("permissão: anon, marketing, operador inativo e intruso recebem erro; administrador e operador leem", async () => {
    expect(await err(painel(null))).not.toBeNull();
    for (const u of [MKT, INATIVO, INTRUSO]) {
      const e = await err(painel(u));
      expect(e?.code, u).toBe("42501");
    }
    expect((await painel(ADMIN)).hoje).toBe(HOJE);
    expect((await painel(OPER)).hoje).toBe(HOJE);
  });

  it("calendário: dias do mês, dias úteis com Corpus Christi e semana de segunda a domingo", async () => {
    const p = await painel(ADMIN);
    expect(p.mes).toMatchObject({ inicio: "2026-06-01", fim: "2026-06-30", dia: 17, dias: 30, dias_uteis: 21, dias_uteis_ate_hoje: 12 });
    expect(p.semana).toMatchObject({ inicio: "2026-06-15", fim: "2026-06-21", dias_uteis: 5, dias_uteis_antes_de_hoje: 2, hoje_util: true });
    expect(p.ultimos_90).toMatchObject({ inicio: "2026-03-20", fim: HOJE });
    // Semana do Natal: 4 dias úteis (25/12 é feriado); segunda-feira não tem dia útil "antes de hoje"
    const natal = await painel(ADMIN, "2026-12-23");
    expect(natal.semana).toMatchObject({ inicio: "2026-12-21", fim: "2026-12-27", dias_uteis: 4, dias_uteis_antes_de_hoje: 2, hoje_util: true });
    expect(natal.mes).toMatchObject({ dias: 31, dias_uteis: 22 });
    const segunda = await painel(ADMIN, "2026-06-15");
    expect(segunda.semana).toMatchObject({ dias_uteis_antes_de_hoje: 0, hoje_util: true });
    const sabado = await painel(ADMIN, "2026-06-20");
    expect(sabado.semana).toMatchObject({ dias_uteis_antes_de_hoje: 5, hoje_util: false });
  });

  it("taxas reais: cada etapa conta empresas distintas; robô, inativo, futuro e fora da janela ficam de fora", async () => {
    const p = await painel(ADMIN);
    // Contatos de junho: A, B, C, D (ligação fria), J, K, M — não E (resposta a contato de maio), F (robô), G, I
    expect(p.mes).toMatchObject({ contatos: 7, respostas: 7, diagnosticos: 2, propostas: 1, clientes: 1 });
    // Semana: B (segunda), J (terça), C (hoje)
    expect(p.semana).toMatchObject({ contatos: 3, contatos_hoje: 1 });
    // 90 dias: junho + E e L (maio); H (01/03) fica de fora; L não respondeu ("sem retorno")
    expect(p.ultimos_90).toMatchObject({ contatos: 9, respostas: 7, diagnosticos: 2, propostas: 1, clientes: 1 });
  });

  it("sem dados: tudo zero (e nenhuma taxa inventada)", async () => {
    const p = await painel(ADMIN, "2026-02-10");
    expect(p.mes).toMatchObject({ contatos: 0, respostas: 0, diagnosticos: 0, propostas: 0, clientes: 0 });
    expect(p.semana).toMatchObject({ contatos: 0, contatos_hoje: 0 });
    expect(p.ultimos_90).toMatchObject({ contatos: 0, respostas: 0, diagnosticos: 0, propostas: 0, clientes: 0 });
  });

  it("is_test: na produção (sem p_include_test) só entram os dados reais; no desenvolvimento, todos", async () => {
    const prod = await painel(OPER, HOJE, false);
    expect(prod.inclui_teste).toBe(false);
    expect(prod.mes).toMatchObject({ contatos: 1, respostas: 1, diagnosticos: 0, propostas: 0, clientes: 0 });
    expect(prod.semana).toMatchObject({ contatos: 1, contatos_hoje: 0 });
    const dev = await painel(OPER, HOJE, true);
    expect(dev.inclui_teste).toBe(true);
    expect(dev.mes.contatos).toBe(7);
    // Padrão da função: sem dados de teste
    const padrao = await asUser(db, OPER, async () => (await q<{ p: PainelDados }>(`select audita.painel_prospeccao($1::date) as p`, [HOJE]))[0].p);
    expect(padrao.mes.contatos).toBe(1);
  });

  it("a saída só tem contagens e datas: nenhum nome, CNPJ ou identificador", async () => {
    const texto = JSON.stringify(await painel(ADMIN));
    expect(texto).not.toMatch(/TESTE|EMPRESA|LTDA/);
    expect(texto).not.toMatch(/\d{14}/);
    expect(texto).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/);
    for (const id of Object.values(ids)) expect(texto).not.toContain(id);
  });

  // Por último: acrescenta dados e mudaria os números dos testes acima.
  it("desempenho (20261227150000): a 'primeira saída' olha todo o histórico, mesmo antes da janela do painel", async () => {
    const antes = await painel(ADMIN);
    for (const [i, nome] of ["N", "O"].entries()) {
      const r = await q<{ id: string }>(`insert into audita.leads (cnpj, legal_name, is_test) values ($1, $2, true) returning id`, [
        CNPJ(20 + i),
        `[TESTE] EMPRESA ${nome} LTDA`,
      ]);
      ids[nome] = r[0].id;
    }
    // N: contato em janeiro (fora de todas as janelas); a resposta de junho não é contato novo
    await atividade("N", "whatsapp", "enviado", "2026-01-10 10:00-03");
    await atividade("N", "whatsapp", "interesse", "2026-06-11 10:00-03");
    // O: só o e-mail do robô em janeiro; a ligação de junho com interesse é a primeira saída feita por uma pessoa
    await db.query(`insert into audita.lead_activities (lead_id, kind, outcome, template_code, occurred_at) values ($1, 'email', 'enviado', 'email_d2', '2026-01-10 10:00-03')`, [ids.O]);
    await atividade("O", "ligacao", "interesse", "2026-06-11 11:00-03");
    const depois = await painel(ADMIN);
    expect(depois.mes.contatos - antes.mes.contatos).toBe(1);
    expect(depois.mes.respostas - antes.mes.respostas).toBe(2);
    expect(depois.ultimos_90.contatos - antes.ultimos_90.contatos).toBe(1);
  });
});
