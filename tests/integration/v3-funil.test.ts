/**
 * V3 — funil sem manutenção (docs/ESPEC_V3_FUNIL_GESTAO.md, seção 3). PGlite com todas as migrações:
 *   - a migração aplica (colunas, checks ampliados, funções com search_path vazio, sem view, permissões mínimas);
 *   - saída automática "Sem retorno" aos 21 dias corridos (fuso de SP), idempotente, fora do silêncio, e o que NUNCA sai;
 *   - "Alguém respondeu?" (funil_resposta): tem interesse, diagnóstico, falar depois, sem interesse, não contatar,
 *     contato errado; erros e permissões;
 *   - reaproveitamento: o MESMO lead volta à fila depois de 6 meses (1º encerramento) e de 18 meses (2º em diante);
 *     a raiz com outro lead em andamento, "não contatar" ou perdido por outro motivo nunca volta;
 *   - retornos (Hoje, selo, resumo das 8h) sem os que só aguardam resposta; busca; hoje_marcar "respondeu" direto;
 *   - desempenho (20261227140000): situação do ciclo guardada no lead por gatilho = cálculo pelas atividades, em todos
 *     os leads criados pelos cenários acima; contagem dos retornos sem o limite da lista; versão do texto para o robô.
 * Todos os dados são fictícios e marcados [TESTE].
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, migratedDb } from "../helpers/pglite";
import { voltaEm } from "../../src/lib/prospect/fases";
import { somarDiasUteis } from "../../robos/src/feriados";
import { diaSP, instanteSP } from "../../robos/src/tempo";

const RAIZ = join(__dirname, "..", "..");
const ADMIN = "00000000-0000-4000-8000-0000000073ad"; // Diretor (mestre de teste)
const OPER = "00000000-0000-4000-8000-0000000073a0";
const MKT = "00000000-0000-4000-8000-0000000073ac";

const comDv = (base12: string) => {
  const dv = (s: string) => {
    const pesos = s.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const r = [...s].reduce((t, c, i) => t + Number(c) * pesos[i], 0) % 11;
    return r < 2 ? "0" : String(11 - r);
  };
  const d1 = dv(base12);
  return base12 + d1 + dv(base12 + d1);
};
/** CNPJs fictícios: matriz da empresa n e uma filial da mesma raiz. */
const C = (n: number) => `${String(n).padStart(8, "0")}000100`;
const FILIAL = (n: number) => `${String(n).padStart(8, "0")}000200`;
const W = (n: number) => `5515${990000000 + n}`;
/** Instante "daqui a N dias, às 10h de São Paulo" (o robô recebe a hora; os contatos ficam no passado real). */
const DAQUI = (dias: number) => `audita.sp_hora((now() at time zone 'America/Sao_Paulo')::date + ${dias}, 10)`;

describe("V3 — funil sem manutenção (PGlite)", () => {
  let db: PGlite;
  const err = async (p: Promise<unknown>) => {
    try {
      await p;
      return null;
    } catch (e) {
      return e as { code?: string; message: string };
    }
  };
  const q = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;
  const asRobo = async <T>(fn: () => Promise<T>): Promise<T> => {
    await db.exec(`set role audita_robo; select set_config('request.jwt.claim.sub', '', false);`);
    try {
      return await fn();
    } finally {
      await db.exec(`reset role`);
    }
  };
  const comoRobo = async (sql: string, params: unknown[] = []) => {
    await db.exec(`begin; select set_config('audita.robo', 'sim', true);`);
    try {
      await db.query(sql, params);
      await db.exec(`commit`);
    } catch (e) {
      await db.exec(`rollback`);
      throw e;
    }
  };
  const encerrar = async (agora: string, teste = true) =>
    (await asRobo(() => q<{ n: number }>(`select audita.robo_encerrar_sem_retorno(${agora}, $1) as n`, [teste])))[0].n;
  const lead = async (id: string) =>
    (
      await q<{
        stage: string;
        lost_kind: string | null;
        lost_reason: string | null;
        cycle: number;
        cycle_started_at: Date | null;
        no_reply_closures: number;
        no_reply_closed_at: Date | null;
        next_action_at: Date | null;
        next_action_note: string | null;
      }>(
        `select stage, lost_kind, lost_reason, cycle, cycle_started_at, no_reply_closures, no_reply_closed_at, next_action_at, next_action_note
           from audita.leads where id = $1`,
        [id],
      )
    )[0];
  /** Lead fictício criado por quem opera (sem CNPJ, para não se misturar com a fila). */
  const novoLead = async (nome: string, extra: Record<string, unknown> = {}) =>
    asUser(db, OPER, async () => {
      const cols = ["legal_name", "is_test", ...Object.keys(extra)];
      const vals = [`[TESTE] ${nome}`, true, ...Object.values(extra)];
      return (await q<{ id: string }>(`insert into audita.leads (${cols.join(", ")}) values (${cols.map((_, i) => `$${i + 1}`).join(", ")}) returning id`, vals))[0].id;
    });
  const atividade = (leadId: string, kind: string, outcome: string | null, quando: string, note: string | null = null) =>
    asUser(db, OPER, () => db.query(`insert into audita.lead_activities (lead_id, kind, outcome, occurred_at, note) values ($1, $2, $3, $4, $5)`, [leadId, kind, outcome, quando, note]));
  const resposta = (leadId: string, tipo: string, quando: string | null = null) =>
    asUser(db, OPER, () => q<{ etapa: string; proximo_em: Date | null; motivo: string | null }>(`select * from audita.funil_resposta($1, $2, $3)`, [leadId, tipo, quando]));
  const filaDo = (dia: string) => q<{ id: string; cnpj: string; lead_id: string; status: string }>(`select id, cnpj, lead_id, status from audita.daily_queue where day = $1 order by position`, [dia]);

  beforeAll(async () => {
    db = await migratedDb();
    const niches = Object.fromEntries((await q<{ code: string; id: string }>(`select code, id from audita.prospect_niches`)).map((r) => [r.code, r.id]));
    // n, nicho, nota — todas quentes, com e-mail de domínio próprio e WhatsApp publicado no site
    const empresas: [number, string, number][] = [
      [1, "industria", 90],
      [2, "industria", 89],
      [3, "construcao", 88],
      [4, "construcao", 87],
      [5, "oficinas", 86],
      [6, "residuos", 85],
      [7, "residuos", 84],
    ];
    await db.exec(`
      insert into auth.users (id, email) values ('${ADMIN}', 'a73@exemplo.test'), ('${OPER}', 'o73@exemplo.test'), ('${MKT}', 'm73@exemplo.test');
      insert into audita.app_users (user_id, full_name, role, is_test, is_test_master) values
        ('${ADMIN}', '[TESTE] Vinícius Teste', 'admin', true, true), ('${OPER}', '[TESTE] Operadora Teste', 'operador', true, false),
        ('${MKT}', '[TESTE] Marketing', 'marketing', true, false);
      insert into audita.cnpj_publications (reference, source, rows_loaded, is_current) values ('2026-10', '[TESTE] Receita', 10, true);
      insert into audita.ibge_municipalities (ibge_code, name, rfb_code, lat, lon, km_from_base) values ('3552205', 'Sorocaba', '7145', -23.46, -47.44, 0);
      insert into audita.cnpj_establishments (cnpj, is_headquarters, legal_name, legal_nature, size_code, started_on, cnae_main, ibge_code, phone1, email, publication) values
        ${empresas.map(([n]) => `('${C(n)}', true, '[TESTE] EMPRESA ${n} LTDA', '2062', '03', '2015-01-01', '2511000', '3552205', '153333000${n}', 'contato@empresa${n}.com.br', '2026-10')`).join(",\n")},
        ('${FILIAL(5)}', false, '[TESTE] EMPRESA 5 LTDA', '2062', '03', '2016-01-01', '2511000', '3552205', '1533339995', 'filial@empresa5.com.br', '2026-10');
      insert into audita.prospect_portfolio (cnpj, niche_id, size_class, group_code, score, own_phone, own_email, phone_shared, email_shared, km, reasons,
                                             legal_name, trade_name, municipality, phone, email, cnae_main, niche_name) values
        ${empresas
          .map(
            ([n, nicho, nota]) =>
              `('${C(n)}', '${niches[nicho]}', 'epp', 'quente', ${nota}, true, true, 1, 1, 10, '{"Telefone próprio"}',
                '[TESTE] EMPRESA ${n} LTDA', null, 'Sorocaba', '153333000${n}', 'contato@empresa${n}.com.br', '2511000', '${nicho}')`,
          )
          .join(",\n")};
      insert into audita.clients (client_code, legal_name, tax_id, is_test) values ('CLI-TESTE-V3', '[TESTE] Já cliente V3', '${comDv("000000990001")}', true);
    `);
    await asRobo(async () => {
      for (const [n] of empresas) {
        await db.query(`select audita.robo_registrar_pesquisa($1, 'encontrado', $2, $3, true, $4, null, null, true)`, [
          C(n),
          `https://www.empresa${n}.com.br`,
          W(n),
          `https://www.empresa${n}.com.br/contato`,
        ]);
      }
    });
  }, 120000);
  afterAll(async () => db?.close());

  it("a migração aplica: colunas e checks novos, funções com search_path vazio, nenhuma view, permissões mínimas", async () => {
    const cols = await q<{ column_name: string }>(
      `select column_name from information_schema.columns where table_schema = 'audita' and table_name = 'leads'
          and column_name in ('cycle', 'cycle_started_at', 'no_reply_closures', 'no_reply_closed_at', 'lost_kind') order by 1`,
    );
    expect(cols.map((c) => c.column_name)).toEqual(["cycle", "cycle_started_at", "lost_kind", "no_reply_closed_at", "no_reply_closures"]);
    const f = await q<{ proname: string; ok: boolean; anon: boolean; auth: boolean; robo: boolean; definer: boolean }>(
      `select p.proname, coalesce(p.proconfig @> array['search_path=""'], false) as ok, p.prosecdef as definer,
              has_function_privilege('anon', p.oid, 'EXECUTE') as anon, has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth,
              has_function_privilege('audita_robo', p.oid, 'EXECUTE') as robo
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'audita' and (p.proname like 'funil_%' or p.proname in ('robo_encerrar_sem_retorno', 'leads_funil_guard', 'hoje_marcar',
              'robo_fila_candidatos', 'robo_montar_fila', 'robo_candidatos_pesquisa', 'robo_resumo_do_dia'))
        order by 1`,
    );
    expect(f.map((x) => x.proname)).toEqual([
      "funil_aguardando_desde",
      "funil_buscar",
      "funil_ciclo",
      "funil_etapa_aguardando",
      "funil_reaproveitavel",
      "funil_respondeu",
      "funil_resposta",
      "funil_retornos",
      "funil_retornos_contar",
      "funil_so_aguardando",
      "funil_volta_em",
      "hoje_marcar",
      "leads_funil_guard",
      "robo_candidatos_pesquisa",
      "robo_encerrar_sem_retorno",
      "robo_fila_candidatos",
      "robo_montar_fila",
      "robo_resumo_do_dia",
    ]);
    expect(f.filter((x) => !x.ok || x.anon)).toEqual([]);
    // Robô: só as robo_* que ele usa; app: só as funil_* e hoje_marcar (SECURITY INVOKER: valem a RLS de quem usa)
    const por = Object.fromEntries(f.map((x) => [x.proname, x]));
    expect(por.robo_encerrar_sem_retorno).toMatchObject({ auth: false, robo: true, definer: true });
    expect(por.robo_montar_fila).toMatchObject({ auth: false, robo: true });
    expect(por.robo_fila_candidatos).toMatchObject({ auth: false, robo: false });
    for (const n of ["funil_resposta", "funil_retornos", "funil_retornos_contar", "funil_buscar", "funil_ciclo", "hoje_marcar"]) expect(por[n], n).toMatchObject({ auth: true, robo: false, definer: false });
    expect(por.leads_funil_guard).toMatchObject({ auth: false, robo: false });
    expect(await q(`select count(*)::int as n from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'audita' and c.relkind in ('v', 'm')`)).toEqual([
      { n: 0 },
    ]);
    // Checks ampliados (todos os valores antigos continuam valendo)
    const runId = await asRobo(async () => (await q<{ id: string }>(`select audita.robo_iniciar('funil', null, 1) as id`))[0].id);
    expect(runId).toMatch(/^[0-9a-f-]{36}$/);
    expect(await asRobo(() => err(db.query(`select audita.robo_iniciar('qualquer', null, 1)`)))).not.toBeNull();
    const l = await novoLead("Checks");
    await atividade(l, "anotacao", "sem_interesse", "2026-12-01 10:00-03");
    for (const o of ["enviado", "interesse", "sem_resposta", "reuniao_marcada", "retornar_depois", "numero_errado", "realizada", "nao_atendeu"]) {
      await atividade(l, "whatsapp", o, "2026-12-01 10:00-03");
    }
    expect((await err(atividade(l, "whatsapp", "qualquer", "2026-12-01 10:00-03")))?.code).toBe("23514");
    await asUser(db, OPER, () => db.query(`update audita.leads set status = 'inativo' where id = $1`, [l]));
    // Anônimo e robô não usam as funções da tela
    await asUser(db, null, async () => {
      expect((await err(db.query(`select * from audita.funil_resposta($1, 'interesse')`, [l])))?.code).toBe("42501");
      expect((await err(db.query(`select * from audita.funil_buscar(null)`)))?.code).toBe("42501");
    });
    await asRobo(async () => {
      expect((await err(db.query(`select * from audita.funil_retornos(now())`)))?.code).toBe("42501");
    });
    await asUser(db, OPER, async () => {
      expect((await err(db.query(`select audita.robo_encerrar_sem_retorno(now(), true)`)))?.code).toBe("42501");
    });
  });

  it("prazos: volta em 6 meses no 1º encerramento e 18 meses do 2º em diante (banco = TypeScript)", async () => {
    const casos: [number, string][] = [
      [1, "2026-01-31 10:00-03"],
      [1, "2026-08-31 10:00-03"],
      [2, "2026-08-31 10:00-03"],
      [3, "2026-12-01 23:30-03"],
      [0, "2026-03-15 08:00-03"],
    ];
    for (const [n, quando] of casos) {
      const sql = (await q<{ d: string }>(`select (audita.funil_volta_em($1, $2) at time zone 'America/Sao_Paulo')::date::text as d`, [n, quando]))[0].d;
      expect(sql, `${n} ${quando}`).toBe(voltaEm(n, new Date(quando.replace(" ", "T").replace(/-03$/, "-03:00"))));
    }
    expect(voltaEm(1, new Date("2026-08-31T10:00:00-03:00"))).toBe("2027-02-28");
    expect(voltaEm(2, new Date("2026-08-31T10:00:00-03:00"))).toBe("2028-02-29");
  });

  it("saída automática: 21 dias corridos sem resposta → 'Sem retorno' (idempotente, fora do silêncio); o resto nunca sai", async () => {
    const AGORA = `'2026-12-01 10:00-03'::timestamptz`;
    const L: Record<string, string> = {};
    const aguardando = { stage: "aguardando_retorno", next_action_at: "2026-11-12 09:00-03", next_action_note: "Cobrar resposta da mensagem" };
    L.e22 = await novoLead("Aguardando 22 dias", { ...aguardando, whatsapp_confirmed: "15990001001" });
    await atividade(L.e22, "whatsapp", "enviado", "2026-11-09 10:00-03");
    await atividade(L.e22, "whatsapp", "enviado", "2026-11-20 10:00-03"); // insistência não reinicia o relógio
    L.e20 = await novoLead("Aguardando 20 dias", aguardando);
    await atividade(L.e20, "whatsapp", "enviado", "2026-11-11 10:00-03");
    // 23h30 de 10/11 em SP já é 11/11 em UTC: conta o dia de São Paulo (21 dias)
    L.e21sp = await novoLead("Aguardando 21 dias (fuso de SP)", aguardando);
    await atividade(L.e21sp, "whatsapp", "enviado", "2026-11-10 23:30-03");
    L.ligacao = await novoLead("Ligação sem atender", { stage: "primeiro_contato" });
    await atividade(L.ligacao, "ligacao", "nao_atendeu", "2026-11-01 10:00-03");
    L.respondeu = await novoLead("Respondeu com interesse (etapa antiga)", aguardando);
    await atividade(L.respondeu, "whatsapp", "enviado", "2026-11-01 10:00-03");
    await atividade(L.respondeu, "whatsapp", "interesse", "2026-11-03 10:00-03");
    L.negociacao = await novoLead("Em negociação", { stage: "negociacao" });
    await atividade(L.negociacao, "whatsapp", "enviado", "2026-11-01 10:00-03");
    L.reuniao = await novoLead("Diagnóstico marcado", { stage: "reuniao" });
    await atividade(L.reuniao, "whatsapp", "enviado", "2026-11-01 10:00-03");
    L.proposta = await novoLead("Proposta", { stage: "proposta" });
    await atividade(L.proposta, "whatsapp", "enviado", "2026-11-01 10:00-03");
    L.depois = await novoLead("Pediu para falar depois", { ...aguardando, next_action_at: "2027-01-10 09:00-03" });
    await atividade(L.depois, "whatsapp", "enviado", "2026-11-01 10:00-03");
    await atividade(L.depois, "whatsapp", "retornar_depois", "2026-11-02 10:00-03");
    L.agendado = await novoLead("Retorno agendado no futuro", { ...aguardando, next_action_at: "2026-12-05 09:00-03" });
    await atividade(L.agendado, "whatsapp", "enviado", "2026-11-01 10:00-03");
    L.nunca = await novoLead("Nunca contatado", { stage: "importado" });
    L.inativo = await novoLead("Inativo", aguardando);
    await atividade(L.inativo, "whatsapp", "enviado", "2026-11-01 10:00-03");
    await asUser(db, OPER, () => db.query(`update audita.leads set status = 'inativo' where id = $1`, [L.inativo]));
    L.naoContatar = await novoLead("Não contatar", { ...aguardando, whatsapp_confirmed: "15990001002" });
    await atividade(L.naoContatar, "whatsapp", "enviado", "2026-11-01 10:00-03");
    await resposta(L.naoContatar, "nao_contatar");
    const L_real = await asUser(db, OPER, async () =>
      (await q<{ id: string }>(`insert into audita.leads (legal_name, stage, is_test) values ('[TESTE] Lead "real" (is_test falso no teste)', 'aguardando_retorno', false) returning id`))[0].id,
    );
    await atividade(L_real, "whatsapp", "enviado", "2026-11-01 10:00-03");
    // Cadência de e-mail programada do lead que vai sair
    await comoRobo(`insert into audita.email_cadence (lead_id, step, email, planned_on, is_test) values ($1, 'D14', 'contato@teste22.com.br', '2026-12-03', true)`, [L.e22]);

    // Silêncio das 20h às 7h: nada acontece
    expect(await encerrar(`'2026-12-01 21:00-03'::timestamptz`)).toBe(0);
    expect(await encerrar(`'2026-12-01 06:59-03'::timestamptz`)).toBe(0);
    // Na produção (p_teste falso) só os leads reais
    expect(await encerrar(AGORA, false)).toBe(1);
    expect((await lead(L_real)).lost_kind).toBe("sem_retorno");
    // No desenvolvimento, os de teste
    expect(await encerrar(AGORA)).toBe(3);
    expect(await encerrar(AGORA)).toBe(0); // idempotente
    const e22 = await lead(L.e22);
    expect(e22).toMatchObject({
      stage: "perdido",
      lost_kind: "sem_retorno",
      lost_reason: "Sem retorno: 21 dias sem resposta depois do contato de 09/11/2026",
      no_reply_closures: 1,
      cycle: 1,
      next_action_at: null,
      next_action_note: null,
    });
    expect(e22.no_reply_closed_at?.toISOString()).toBe("2026-12-01T13:00:00.000Z");
    expect(await q(`select note, created_by from audita.lead_activities where lead_id = $1 and kind = 'anotacao' order by created_at desc limit 1`, [L.e22])).toEqual([
      { note: "Encerrado sem retorno após 21 dias (robô). Pode voltar à fila a partir de 01/06/2027.", created_by: null },
    ]);
    expect(await q(`select status, cancel_reason from audita.email_cadence where lead_id = $1`, [L.e22])).toEqual([{ status: "cancelado", cancel_reason: "Encerrado sem retorno" }]);
    expect((await lead(L.e21sp)).lost_reason).toBe("Sem retorno: 21 dias sem resposta depois do contato de 10/11/2026");
    expect((await lead(L.ligacao)).lost_kind).toBe("sem_retorno");
    expect(await q(`select to_stage from audita.lead_stage_history where lead_id = $1 order by changed_at desc limit 1`, [L.e22])).toEqual([{ to_stage: "perdido" }]);
    // Nunca saem sozinhos
    for (const k of ["e20", "respondeu", "negociacao", "reuniao", "proposta", "depois", "agendado", "nunca", "inativo"]) {
      expect((await lead(L[k])).lost_kind, k).toBeNull();
    }
    expect(await lead(L.naoContatar)).toMatchObject({ stage: "perdido", lost_kind: "nao_contatar", no_reply_closures: 0 });
    // O de 20 dias sai no dia seguinte; o retorno agendado só depois da data
    expect(await encerrar(`'2026-12-02 07:00-03'::timestamptz`)).toBe(1);
    expect((await lead(L.e20)).lost_kind).toBe("sem_retorno");
    expect((await lead(L.agendado)).lost_kind).toBeNull();
    expect(await encerrar(`'2026-12-05 10:00-03'::timestamptz`)).toBe(1);
    expect((await lead(L.agendado)).lost_kind).toBe("sem_retorno");
    for (const k of ["respondeu", "negociacao", "reuniao", "proposta", "depois", "nunca", "inativo"]) expect((await lead(L[k])).lost_kind, k).toBeNull();

    // Só o robô marca "sem retorno" e mexe nos ciclos
    await asUser(db, OPER, async () => {
      expect((await err(db.query(`update audita.leads set cycle = 5 where id = $1`, [L.nunca])))?.code).toBe("42501");
      expect((await err(db.query(`update audita.leads set no_reply_closed_at = now() - interval '2 years' where id = $1`, [L.e22])))?.code).toBe("42501");
      expect((await err(db.query(`update audita.leads set stage = 'perdido', lost_reason = 'x teste', lost_kind = 'sem_retorno' where id = $1`, [L.nunca])))?.code).toBe("42501");
      expect((await err(db.query(`insert into audita.leads (legal_name, stage, lost_reason, lost_kind, is_test) values ('[TESTE] X', 'perdido', 'x teste', 'sem_retorno', true)`)))?.code).toBe("42501");
      // Perdido pela tela antiga: motivo "outro"; voltar à conversa limpa o motivo
      await db.query(`update audita.leads set stage = 'perdido', lost_reason = 'Triagem: não é do perfil' where id = $1`, [L.nunca]);
    });
    expect(await lead(L.nunca)).toMatchObject({ stage: "perdido", lost_kind: "outro" });
    await asUser(db, OPER, () => db.query(`update audita.leads set stage = 'negociacao' where id = $1`, [L.nunca]));
    expect(await lead(L.nunca)).toMatchObject({ stage: "negociacao", lost_kind: null, lost_reason: null });
  });

  it("'Alguém respondeu?': cada botão leva à fase certa, sem nunca ser encerrado sozinho", async () => {
    const hoje = diaSP(new Date());
    const amanha9 = instanteSP(somarDiasUteis(hoje, 1), 9).toISOString();
    const base = { stage: "aguardando_retorno", next_action_at: "2026-12-10 09:00-03", next_action_note: "Cobrar resposta da mensagem" };
    const R: Record<string, string> = {};
    for (const [k, nome] of [
      ["interesse", "Tem interesse"],
      ["diagnostico", "Diagnóstico"],
      ["depois", "Falar depois"],
      ["semInteresse", "Sem interesse"],
      ["naoContatar", "Não contatar"],
      ["errado", "Contato errado"],
    ]) {
      R[k] = await novoLead(`Resposta ${nome}`, { ...base, whatsapp_confirmed: `1599000${String(Object.keys(R).length + 2100).padStart(4, "0")}` });
      await atividade(R[k], "whatsapp", "enviado", "2026-12-08 10:00-03");
    }
    expect(await resposta(R.interesse, "interesse")).toEqual([{ etapa: "negociacao", proximo_em: new Date(amanha9), motivo: null }]);
    expect(await lead(R.interesse)).toMatchObject({ next_action_note: "Responder e combinar o diagnóstico gratuito" });
    const diag = new Date(Date.now() + 3 * 86_400_000);
    diag.setUTCMinutes(0, 0, 0);
    expect(await resposta(R.diagnostico, "diagnostico", diag.toISOString())).toEqual([{ etapa: "reuniao", proximo_em: diag, motivo: null }]);
    const depois = instanteSP(somarDiasUteis(hoje, 10), 9);
    expect(await resposta(R.depois, "depois", depois.toISOString())).toEqual([{ etapa: "negociacao", proximo_em: depois, motivo: null }]);
    expect(await lead(R.depois)).toMatchObject({ next_action_note: "Falar depois (a empresa pediu)" });
    expect(await resposta(R.semInteresse, "sem_interesse")).toEqual([{ etapa: "perdido", proximo_em: null, motivo: "sem_interesse" }]);
    expect(await resposta(R.naoContatar, "nao_contatar")).toEqual([{ etapa: "perdido", proximo_em: null, motivo: "nao_contatar" }]);
    expect(await q(`select count(*)::int as n from audita.contact_suppressions where phone = (select whatsapp_confirmed from audita.leads where id = $1)`, [R.naoContatar])).toEqual([{ n: 1 }]);
    expect(await resposta(R.errado, "contato_errado")).toEqual([{ etapa: "perdido", proximo_em: null, motivo: "contato_errado" }]);
    expect(await q(`select kind, outcome from audita.lead_activities where lead_id = $1 order by created_at desc limit 1`, [R.errado])).toEqual([
      { kind: "anotacao", outcome: "numero_errado" },
    ]);

    // Erros: sem data, data de hoje no "depois", tipo inválido, quem não opera, "não contatar" e cliente
    const cli = (await q<{ id: string }>(`select id from audita.clients where tax_id = '${comDv("000000990001")}'`))[0].id;
    await asUser(db, OPER, async () => {
      expect((await err(db.query(`select * from audita.funil_resposta($1, 'diagnostico')`, [R.interesse])))?.code).toBe("22023");
      expect((await err(db.query(`select * from audita.funil_resposta($1, 'depois', now())`, [R.interesse])))?.code).toBe("22023");
      expect((await err(db.query(`select * from audita.funil_resposta($1, 'qualquer')`, [R.interesse])))?.code).toBe("22023");
      expect((await err(db.query(`select * from audita.funil_resposta($1, 'interesse')`, [R.naoContatar])))?.code).toBe("23514");
      expect((await err(db.query(`select * from audita.funil_resposta('00000000-0000-4000-8000-000000000000', 'interesse')`)))?.code).toBe("P0002");
      const lc = (
        await q<{ id: string }>(`insert into audita.leads (cnpj, legal_name, stage, client_id, is_test) values ($1, '[TESTE] Lead cliente', 'cliente', $2, true) returning id`, [
          comDv("000000990001"),
          cli,
        ])
      )[0].id;
      expect((await err(db.query(`select * from audita.funil_resposta($1, 'interesse')`, [lc])))?.code).toBe("22023");
    });
    await asUser(db, MKT, async () => {
      expect((await err(db.query(`select * from audita.funil_resposta($1, 'interesse')`, [R.interesse])))?.code).toBe("42501");
    });

    // O lead que saiu "sem retorno" e respondeu depois volta para a conversa
    const volta = await novoLead("Saiu sem retorno e respondeu", { ...base });
    await atividade(volta, "whatsapp", "enviado", "2026-11-01 10:00-03");
    expect(await encerrar(`'2026-12-11 10:00-03'::timestamptz`)).toBeGreaterThanOrEqual(1);
    expect((await lead(volta)).lost_kind).toBe("sem_retorno");
    expect(await resposta(volta, "interesse")).toMatchObject([{ etapa: "negociacao", motivo: null }]);
    expect(await lead(volta)).toMatchObject({ lost_reason: null, no_reply_closures: 1 });

    // Muito tempo depois, o robô não encerra nenhum dos que responderam
    await encerrar(DAQUI(90));
    expect(await lead(R.interesse)).toMatchObject({ stage: "negociacao", lost_kind: null });
    expect(await lead(R.diagnostico)).toMatchObject({ stage: "reuniao", lost_kind: null });
    expect(await lead(R.depois)).toMatchObject({ stage: "negociacao", lost_kind: null });
    expect(await lead(volta)).toMatchObject({ stage: "negociacao", lost_kind: null });
    expect((await lead(R.semInteresse)).lost_kind).toBe("sem_interesse");
    expect((await lead(R.errado)).lost_kind).toBe("contato_errado");
  });

  it("reaproveitamento: o MESMO lead volta à fila após 6 meses; depois do 2º encerramento, só após 18 meses; o resto nunca volta", async () => {
    const D1 = "2027-01-04";
    expect(await asRobo(() => q(`select audita.robo_montar_fila($1, 20, true) as n`, [D1]))).toEqual([{ n: 7 }]);
    const f1 = await filaDo(D1);
    const item = (n: number) => f1.find((x) => x.cnpj === C(n))!;
    const leadDe = (n: number) => item(n).lead_id;
    await asUser(db, OPER, async () => {
      for (const n of [1, 2, 3, 4, 5]) await q(`select * from audita.hoje_marcar($1, 'enviado')`, [item(n).id]);
      // 6 e 7 responderam na hora (direto do contato pendente)
      await q(`select * from audita.hoje_marcar($1, 'respondeu')`, [item(6).id]);
      await q(`select * from audita.hoje_marcar($1, 'quer_diagnostico')`, [item(7).id]);
      // Filial da empresa 5 em conversa (mesma raiz)
      await db.query(`insert into audita.leads (cnpj, legal_name, stage, is_test) values ($1, '[TESTE] EMPRESA 5 LTDA (filial)', 'negociacao', true)`, [FILIAL(5)]);
      await db.query(`update audita.leads set stage = 'perdido', lost_reason = 'Triagem: não é do perfil' where id = $1`, [leadDe(4)]);
    });
    await resposta(leadDe(2), "sem_interesse");
    await resposta(leadDe(3), "nao_contatar");
    expect(await q(`select status from audita.daily_queue where id = $1`, [item(2).id])).toEqual([{ status: "respondeu" }]);
    expect(await q(`select status from audita.daily_queue where id = $1`, [item(3).id])).toEqual([{ status: "nao_contatar" }]);
    for (const n of [6, 7]) {
      expect(await lead(leadDe(n)), String(n)).toMatchObject({ stage: "negociacao" });
      expect(await q(`select count(*)::int as n from audita.lead_activities where lead_id = $1 and kind = 'whatsapp' and outcome = 'enviado'`, [leadDe(n)])).toEqual([{ n: 1 }]);
    }
    expect(await q(`select status from audita.daily_queue where id = $1`, [item(6).id])).toEqual([{ status: "respondeu" }]);
    expect(await q(`select status from audita.daily_queue where id = $1`, [item(7).id])).toEqual([{ status: "quer_diagnostico" }]);

    // 22 dias depois: 1 e 5 saem sem retorno; os demais não
    await encerrar(DAQUI(22));
    expect((await lead(leadDe(1))).lost_kind).toBe("sem_retorno");
    expect((await lead(leadDe(5))).lost_kind).toBe("sem_retorno");
    expect((await lead(leadDe(6))).lost_kind).toBeNull();
    const candidatos = async () => (await asRobo(() => q<{ cnpj: string }>(`select cnpj from audita.robo_candidatos_pesquisa(100)`))).map((x) => x.cnpj);
    const prontos = async () => (await asRobo(() => q<{ n: number }>(`select audita.robo_contatos_prontos() as n`)))[0].n;
    expect(await prontos()).toBe(0);

    // Antes dos 6 meses: não volta
    await comoRobo(`update audita.leads set no_reply_closed_at = now() - interval '5 months' where id = any($1)`, [[leadDe(1), leadDe(5)]]);
    expect(await prontos()).toBe(0);
    expect(await asRobo(() => q(`select audita.robo_montar_fila('2027-01-05', 20, true) as n`))).toEqual([{ n: 0 }]);
    // Depois dos 6 meses: a empresa 1 volta; a 5 não (a filial está em conversa); 2, 3 e 4 nunca
    await comoRobo(`update audita.leads set no_reply_closed_at = now() - interval '7 months' where id = any($1)`, [[leadDe(1), leadDe(5)]]);
    await comoRobo(`update audita.prospect_research set researched_at = now() - interval '200 days'`);
    expect(await candidatos()).toEqual([C(1)]); // o pesquisador também pode refazer a pesquisa vencida
    expect(await prontos()).toBe(1);
    const antes = (await q<{ n: number }>(`select count(*)::int as n from audita.lead_activities where lead_id = $1`, [leadDe(1)]))[0].n;
    const leadsAntes = (await q<{ n: number }>(`select count(*)::int as n from audita.leads`))[0].n;
    expect(await asRobo(() => q(`select audita.robo_montar_fila('2027-01-06', 20, true) as n`))).toEqual([{ n: 1 }]);
    const f2 = await filaDo("2027-01-06");
    expect(f2).toEqual([{ id: f2[0].id, cnpj: C(1), lead_id: leadDe(1), status: "pendente" }]);
    expect((await q<{ n: number }>(`select count(*)::int as n from audita.leads`))[0].n).toBe(leadsAntes); // nenhum lead novo
    const reaberto = await lead(leadDe(1));
    expect(reaberto).toMatchObject({ stage: "importado", lost_kind: null, lost_reason: null, cycle: 2, no_reply_closures: 1 });
    expect(reaberto.cycle_started_at).not.toBeNull();
    const hist = await q<{ note: string | null; kind: string }>(`select kind, note from audita.lead_activities where lead_id = $1 order by created_at`, [leadDe(1)]);
    expect(hist).toHaveLength(antes + 1); // histórico preservado
    expect(hist.at(-1)?.note).toMatch(/^Voltou ao funil pelo robô \(ciclo 2\): tinha saído sem retorno em \d{2}\/\d{2}\/\d{4}\./);
    expect(await q(`select from_stage, to_stage from audita.lead_stage_history where lead_id = $1 order by changed_at desc limit 1`, [leadDe(1)])).toEqual([
      { from_stage: "perdido", to_stage: "importado" },
    ]);
    // Idempotente
    expect(await asRobo(() => q(`select audita.robo_montar_fila('2027-01-06', 20, true) as n`))).toEqual([{ n: 1 }]);
    expect(await prontos()).toBe(0);

    // 2º ciclo: o contato antigo não conta; sem resposta de novo → 2º encerramento
    expect((await lead(leadDe(1))).lost_kind).toBeNull();
    await encerrar(DAQUI(30));
    expect((await lead(leadDe(1))).lost_kind).toBeNull(); // ainda sem contato neste ciclo: não sai
    await asUser(db, OPER, () => q(`select * from audita.hoje_marcar($1, 'enviado')`, [f2[0].id]));
    await encerrar(DAQUI(22));
    expect(await lead(leadDe(1))).toMatchObject({ stage: "perdido", lost_kind: "sem_retorno", no_reply_closures: 2, cycle: 2 });
    const nota = await q<{ note: string }>(`select note from audita.lead_activities where lead_id = $1 order by created_at desc limit 1`, [leadDe(1)]);
    const fechado = (await lead(leadDe(1))).no_reply_closed_at!;
    expect(nota[0].note).toContain(`a partir de ${voltaEm(2, fechado).split("-").reverse().join("/")}`);
    // 6 ou 17 meses depois: não volta; 19 meses: volta (ciclo 3)
    for (const meses of [7, 17]) {
      await comoRobo(`update audita.leads set no_reply_closed_at = now() - make_interval(months => $2) where id = $1`, [leadDe(1), meses]);
      expect(await prontos(), `${meses} meses`).toBe(0);
    }
    await comoRobo(`update audita.leads set no_reply_closed_at = now() - interval '19 months' where id = $1`, [leadDe(1)]);
    expect(await prontos()).toBe(1);
    expect(await asRobo(() => q(`select audita.robo_montar_fila('2027-01-07', 20, true) as n`))).toEqual([{ n: 1 }]);
    expect(await lead(leadDe(1))).toMatchObject({ stage: "importado", cycle: 3, no_reply_closures: 2 });
    // A empresa 5 continua fora enquanto a filial estiver em conversa; 2, 3 e 4 nunca voltam
    expect((await filaDo("2027-01-07")).map((x) => x.cnpj)).toEqual([C(1)]);
  });

  it("retornos e busca: só o que precisa da pessoa (os que só aguardam resposta ficam de fora)", async () => {
    const hoje = diaSP(new Date());
    const fim = (dias: number) => instanteSP(hoje, 0).getTime() + dias * 86_400_000;
    const aguardando = await novoLead("Só aguardando", { stage: "aguardando_retorno", next_action_at: "2026-12-10 09:00-03", next_action_note: "Cobrar resposta da mensagem", whatsapp_confirmed: "15997771234" });
    await atividade(aguardando, "whatsapp", "enviado", new Date(Date.now() - 2 * 86_400_000).toISOString());
    const manual = await novoLead("Nunca contatado, com retorno marcado", { stage: "importado", next_action_at: "2026-12-10 09:00-03", next_action_note: "Ligar para o gerente" });
    const conversa = await novoLead("Conversando com retorno vencido", { stage: "aguardando_retorno", next_action_at: "2026-12-10 09:00-03" });
    await atividade(conversa, "whatsapp", "enviado", new Date(Date.now() - 3 * 86_400_000).toISOString());
    await resposta(conversa, "interesse");
    await comoRobo(`update audita.leads set next_action_at = '2026-12-10 09:00-03' where id = $1`, [conversa]);
    const retornos = (await asUser(db, OPER, () => q<{ id: string }>(`select id from audita.funil_retornos($1, true)`, [new Date(fim(1)).toISOString()]))).map((x) => x.id);
    expect(retornos).toContain(manual);
    expect(retornos).toContain(conversa);
    expect(retornos).not.toContain(aguardando);
    // O resumo das 8h conta igual (mesma regra)
    const resumo = (await asRobo(() => q<{ r: { retornos: number } }>(`select audita.robo_resumo_do_dia($1, $2, true) as r`, [ADMIN, hoje])))[0].r;
    expect(resumo.retornos).toBe(retornos.length);
    // Situação do ciclo para os cartões
    const ciclo = await asUser(db, OPER, () => q<{ lead_id: string; aguardando_desde: Date | null; respondeu: boolean }>(`select * from audita.funil_ciclo($1)`, [[aguardando, manual, conversa]]));
    const por = Object.fromEntries(ciclo.map((c) => [c.lead_id, c]));
    expect(por[aguardando]).toMatchObject({ respondeu: false });
    expect(por[aguardando].aguardando_desde).not.toBeNull();
    expect(por[manual]).toMatchObject({ aguardando_desde: null, respondeu: false });
    expect(por[conversa]).toMatchObject({ respondeu: true });
    // Busca: sem termo, os últimos contatados que aguardam resposta (o mais recente primeiro); por nome, cidade e telefone
    const semTermo = await asUser(db, OPER, () => q<{ id: string; stage: string }>(`select id, stage from audita.funil_buscar(null, 30, true)`));
    expect(semTermo[0].id).toBe(aguardando);
    expect(semTermo.every((x) => ["identificada", "importado", "qualificado", "primeiro_contato", "aguardando_retorno"].includes(x.stage))).toBe(true);
    expect((await asUser(db, OPER, () => q<{ id: string }>(`select id from audita.funil_buscar('so aguardando', 8, true)`))).map((x) => x.id)).toEqual([aguardando]);
    expect((await asUser(db, OPER, () => q<{ id: string }>(`select id from audita.funil_buscar('(15) 99777-1234', 8, true)`))).map((x) => x.id)).toEqual([aguardando]);
    expect((await asUser(db, OPER, () => q<{ cidade: string }>(`select cidade from audita.funil_buscar('sorocaba', 30, true)`))).every((x) => x.cidade === "Sorocaba")).toBe(true);
    // Na produção (p_teste falso) os leads de teste não aparecem
    expect(await asUser(db, OPER, () => q(`select id from audita.funil_buscar('so aguardando', 8, false)`))).toEqual([]);
    await asUser(db, MKT, async () => {
      expect(await q(`select id from audita.funil_buscar(null, 30, true)`)).toEqual([]);
    });
  });

  it("textos da versão 2 (curtos + panfleto): versão nova aguardando aprovação, sem duplicar e sem mexer na versão 1", async () => {
    const v1 = readFileSync(join(RAIZ, "scripts", "robos", "textos-propostos.sql"), "utf8");
    const v2 = readFileSync(join(RAIZ, "scripts", "robos", "textos-v2-panfleto.sql"), "utf8");
    const textos = () => q<{ code: string; version: number; status: string }>(`select code, version, status from audita.message_templates order by code, version`);
    await db.exec(v2); // sem a versão 1, nada entra
    expect(await textos()).toEqual([]);
    await db.exec(v1);
    await db.exec(v2);
    await db.exec(v2); // idempotente
    const ag = "aguardando_aprovacao";
    expect(await textos()).toEqual([
      { code: "email_d14", version: 1, status: ag },
      { code: "email_d14", version: 2, status: ag },
      { code: "email_d2", version: 1, status: ag },
      { code: "email_d2", version: 2, status: ag },
      { code: "email_d7", version: 1, status: ag },
      { code: "email_d7", version: 2, status: ag },
      { code: "whatsapp_diagnostico", version: 1, status: ag },
    ]);
    // Depois de aprovada a 1, rodar a 2 de novo não muda nada; a 1 continua valendo até a 2 ser aprovada
    await asUser(db, ADMIN, () => db.query(`update audita.message_templates set status = 'aprovado' where code = 'email_d2' and version = 1`));
    await db.exec(v2);
    expect((await textos()).filter((t) => t.code === "email_d2")).toEqual([
      { code: "email_d2", version: 1, status: "aprovado" },
      { code: "email_d2", version: 2, status: ag },
    ]);
  });

  it("desempenho: a situação do ciclo guardada no lead bate com o cálculo pelas atividades, e ninguém a edita à mão", async () => {
    // Roda por último: confere TODOS os leads dos cenários acima (contatos, respostas, encerramentos, reaberturas, fila)
    const divergentes = await q(
      `select l.id, l.legal_name, l.ciclo_contato_em, l.ciclo_respondeu,
              audita.funil_aguardando_desde(l.id, greatest(l.cycle_started_at, l.no_reply_closed_at)) as calc_desde,
              audita.funil_respondeu(l.id, greatest(l.cycle_started_at, l.no_reply_closed_at)) as calc_resp
         from audita.leads l
        where l.ciclo_contato_em is distinct from audita.funil_aguardando_desde(l.id, greatest(l.cycle_started_at, l.no_reply_closed_at))
           or l.ciclo_respondeu is distinct from audita.funil_respondeu(l.id, greatest(l.cycle_started_at, l.no_reply_closed_at))`,
    );
    expect(divergentes).toEqual([]);
    const total = await q<{ n: number }>(`select count(*)::int as n from audita.leads where ciclo_contato_em is not null`);
    expect(total[0].n).toBeGreaterThan(3);
    // Contato novo, resposta pela fila do dia e encerramento/reabertura mantêm as colunas
    const l = await novoLead("Ciclo por gatilho", { stage: "aguardando_retorno" });
    const quando = new Date(Date.now() - 5 * 86_400_000).toISOString();
    await atividade(l, "anotacao", null, quando);
    expect((await q(`select ciclo_contato_em, ciclo_respondeu from audita.leads where id = $1`, [l]))[0]).toEqual({ ciclo_contato_em: null, ciclo_respondeu: false });
    await atividade(l, "whatsapp", "enviado", quando);
    await atividade(l, "email", "enviado", new Date(Date.now() - 86_400_000).toISOString());
    expect((await q<{ c: Date }>(`select ciclo_contato_em as c from audita.leads where id = $1`, [l]))[0].c.toISOString()).toBe(quando);
    // Editar à mão não muda nada (a coluna só muda pela manutenção)
    await asUser(db, OPER, () => db.query(`update audita.leads set ciclo_respondeu = true, ciclo_contato_em = null where id = $1`, [l]));
    expect((await q<{ c: Date; r: boolean }>(`select ciclo_contato_em as c, ciclo_respondeu as r from audita.leads where id = $1`, [l]))[0]).toMatchObject({ r: false });
    expect((await q<{ c: Date }>(`select ciclo_contato_em as c from audita.leads where id = $1`, [l]))[0].c).not.toBeNull();
    await resposta(l, "sem_interesse");
    expect((await q(`select ciclo_respondeu from audita.leads where id = $1`, [l]))[0]).toEqual({ ciclo_respondeu: true });
    // Contagem dos retornos: igual à lista e sem o limite de 500 da lista
    const ate = new Date(Date.now() + 86_400_000).toISOString();
    const [lista, contar] = await asUser(db, OPER, async () => [
      await q(`select id from audita.funil_retornos($1, true)`, [ate]),
      (await q<{ n: number }>(`select audita.funil_retornos_contar($1, true) as n`, [ate]))[0].n,
    ]);
    expect(contar).toBe((lista as unknown[]).length);
    await comoRobo(
      `insert into audita.leads (legal_name, is_test, stage, next_action_at, owner_id)
       select '[TESTE] Retorno em massa ' || g, true, 'negociacao', now() - interval '1 day', '${OPER}' from generate_series(1, 510) g`,
    );
    const [lista2, contar2] = await asUser(db, OPER, async () => [
      await q(`select id from audita.funil_retornos($1, true)`, [ate]),
      (await q<{ n: number }>(`select audita.funil_retornos_contar($1, true) as n`, [ate]))[0].n,
    ]);
    expect((lista2 as unknown[]).length).toBe(500);
    expect(contar2).toBe(contar + 510);
    await asUser(db, null, async () => {
      expect((await err(db.query(`select audita.funil_retornos_contar(now())`)))?.code).toBe("42501");
    });
    // Versão do texto para o robô do e-mail (o panfleto só vai da versão 2 em diante): só o robô usa
    const modelo = (await q<{ id: string; version: number }>(`select id, version from audita.message_templates order by version desc limit 1`))[0];
    expect((await asRobo(() => q<{ v: number }>(`select audita.robo_modelo_versao($1) as v`, [modelo.id])))[0].v).toBe(modelo.version);
    await asUser(db, OPER, async () => {
      expect((await err(db.query(`select audita.robo_modelo_versao($1)`, [modelo.id])))?.code).toBe("42501");
    });
  });
});
