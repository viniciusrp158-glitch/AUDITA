/**
 * R1 — robôs da prospecção e app no celular (docs/ESPEC_APP_CELULAR_E_ROBOS.md, seções 4 a 6). PGlite com todas as
 * migrações: a migração aplica; feriados e dias úteis (iguais ao TypeScript do robô); RLS e GRANT (outro usuário não
 * lê inscrições nem avisos de ninguém; anon não acessa nada; o robô só executa as funções robo_*); pesquisador; fila do
 * dia (5 por segmento, sem lead, cliente, "não contatar" ou telefone compartilhado); textos com aprovação do Diretor;
 * hoje_marcar; cadência só com texto aprovado; avisos (tamanho, 3 por dia, silêncio das 20h às 7h) e despachante.
 */
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, migratedDb } from "../helpers/pglite";
import { diaUtil, feriadosNacionais, somarDiasUteis } from "../../robos/src/feriados";
import { tamanhoAviso } from "../../robos/src/textos";
import { diaSP, instanteSP } from "../../robos/src/tempo";

const ADMIN = "00000000-0000-4000-8000-0000000071ad"; // Diretor (mestre de teste)
const OPER = "00000000-0000-4000-8000-0000000071a0";
const MKT = "00000000-0000-4000-8000-0000000071ac";
const INTRUSO = "00000000-0000-4000-8000-0000000071ff"; // autenticado, sem cadastro no AUDITA

/** Dígitos verificadores do CNPJ (o cadastro de clientes confere). */
const comDv = (base12: string) => {
  const dv = (s: string) => {
    const pesos = s.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const r = [...s].reduce((t, c, i) => t + Number(c) * pesos[i], 0) % 11;
    return r < 2 ? "0" : String(11 - r);
  };
  const d1 = dv(base12);
  return base12 + d1 + dv(base12 + d1);
};
// CNPJs fictícios (formato válido para a tabela; a empresa 25 vira cliente e precisa de dígito verificador correto)
const C = (n: number) => (n === 25 ? comDv("000000250001") : `${String(n).padStart(8, "0")}000100`);
/** WhatsApp fictício (celular de Sorocaba: 55 + DDD + 9 + 8 dígitos). */
const W = (n: number) => `5515${990000000 + n}`;
const ENDPOINT = (n: number) => `https://web.push.apple.com/QTesteFicticio${n}`;
const P256 = `B${"x".repeat(86)}`;
const AUTH = "A".repeat(22);
const TOKEN = (n: number) => n.toString(16).padStart(48, "0");

type Item = { id: string; position: number; cnpj: string; status: string; lead_id: string };

describe("R1 — robôs e app no celular (PGlite)", () => {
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
  /** Executa como o papel do robô (como na conexão do container, sem usuário do sistema). */
  const asRobo = async <T>(fn: () => Promise<T>): Promise<T> => {
    await db.exec(`set role audita_robo; select set_config('request.jwt.claim.sub', '', false);`);
    try {
      return await fn();
    } finally {
      await db.exec(`reset role`);
    }
  };
  /** Escrita direta "como robô" (só para preparar cenários do teste, ex.: voltar a data de uma marcação). */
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
  const fila = (dia: string) => q<Item>(`select id, position, cnpj, status, lead_id from audita.daily_queue where day = $1 order by position`, [dia]);

  beforeAll(async () => {
    db = await migratedDb();
    const niches = Object.fromEntries((await q<{ code: string; id: string }>(`select code, id from audita.prospect_niches`)).map((r) => [r.code, r.id]));
    // n, nicho, grupo, nota, e-mail, telefone da base, repetição do telefone na base
    const empresas: [number, string, string, number, string, string?, number?][] = [
      ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => [n, "industria", "quente", 90 - n, `contato@industria${n}.com.br`] as [number, string, string, number, string]),
      [11, "construcao", "quente", 70, "obras@constru11.com.br"],
      [12, "construcao", "quente", 69, "obras@constru12.com.br", "15990000012", 6], // telefone repetido em 6 CNPJs
      [13, "construcao", "quente", 68, "obras@constru13.com.br"], // número em "não contatar"
      [20, "construcao", "quente", 99, "contato@jalead.com.br"], // já é lead
      [21, "construcao", "quente", 98, "contato@naocontatar.com.br"], // "não contatar"
      [22, "construcao", "quente", 97, "contato@compartilha1.com.br"], // mesmo WhatsApp no site da 23
      [23, "construcao", "quente", 96, "contato@compartilha2.com.br"],
      [24, "construcao", "quente", 95, "fulano@gmail.com"], // provedor gratuito
      [25, "construcao", "quente", 94, "contato@jacliente.com.br"], // já é cliente
      [26, "construcao", "quente", 93, "contato@contabil26.com.br"], // número marcado como da contabilidade
      [27, "oficinas", "morno", 50, "oficina@mecanica27.com.br"],
      [28, "construcao", "frio", 80, "contato@frio28.com.br"], // grupo frio
      [30, "residuos", "quente", 60, "a@grupo.com.br"], // domínio usado por 3 empresas
      [31, "residuos", "quente", 60, "b@grupo.com.br"],
      [32, "residuos", "quente", 60, "c@grupo.com.br"],
    ];
    const tel = (n: number, t?: string) => t ?? `153333${String(n).padStart(4, "0")}`;
    await db.exec(`
      insert into auth.users (id, email) values ('${ADMIN}', 'a71@exemplo.test'), ('${OPER}', 'o71@exemplo.test'), ('${MKT}', 'm71@exemplo.test'), ('${INTRUSO}', 'x71@exemplo.test');
      insert into audita.app_users (user_id, full_name, role, is_test, is_test_master) values
        ('${ADMIN}', '[TESTE] Vinícius Teste', 'admin', true, true), ('${OPER}', '[TESTE] Operadora Teste', 'operador', true, false),
        ('${MKT}', '[TESTE] Marketing', 'marketing', true, false);
      insert into audita.cnpj_publications (reference, source, rows_loaded, is_current) values ('2026-10', '[TESTE] Receita', 30, true);
      insert into audita.ibge_municipalities (ibge_code, name, rfb_code, lat, lon, km_from_base) values ('3552205', 'Sorocaba', '7145', -23.46, -47.44, 0);
      insert into audita.cnpj_establishments (cnpj, is_headquarters, legal_name, legal_nature, size_code, started_on, cnae_main, ibge_code, phone1, email, publication) values
        ${empresas.map(([n, , , , email, t]) => `('${C(n)}', true, '[TESTE] EMPRESA ${n} LTDA', '2062', '03', '2015-01-01', '2511000', '3552205', '${tel(n, t)}', '${email}', '2026-10')`).join(",\n")};
      insert into audita.prospect_portfolio (cnpj, niche_id, size_class, group_code, score, own_phone, own_email, phone_shared, email_shared, km, reasons,
                                             legal_name, trade_name, municipality, phone, email, cnae_main, niche_name) values
        ${empresas
          .map(
            ([n, nicho, grupo, nota, email, t, rep]) =>
              `('${C(n)}', '${niches[nicho]}', 'epp', '${grupo}', ${nota}, true, ${!email.endsWith("@gmail.com")}, ${rep ?? 1}, 1, 10, '{"Telefone próprio"}',
                '[TESTE] EMPRESA ${n} LTDA', ${n === 1 ? "'[TESTE] Alfa'" : "null"}, 'Sorocaba', '${tel(n, t)}', '${email}', '2511000', '${nicho}')`,
          )
          .join(",\n")};
      insert into audita.leads (cnpj, legal_name, is_test) values ('${C(20)}', '[TESTE] Já lead', true);
      insert into audita.contact_suppressions (cnpj, reason, is_test) values ('${C(21)}', '[TESTE] pediu para não ser contatado', true);
      insert into audita.contact_suppressions (phone, reason, is_test) values ('${W(13).slice(2)}', '[TESTE] número em não contatar', true);
      insert into audita.clients (client_code, legal_name, tax_id, is_test) values ('CLI-TESTE-R1', '[TESTE] Já cliente', '${C(25)}', true);
      insert into audita.prospect_contact_marks (kind, value, reason, is_test) values ('phone', '15991113333', 'contabilidade', true);
    `);
  }, 120000);
  afterAll(async () => db?.close());

  it("a migração aplica: tabelas com RLS e políticas, papel do robô sem login, funções com search_path vazio", async () => {
    const t = await q<{ relname: string; relrowsecurity: boolean; policies: number }>(
      `select c.relname, c.relrowsecurity, (select count(*)::int from pg_policies p where p.schemaname = 'audita' and p.tablename = c.relname) as policies
         from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'audita' and c.relname = any($1) order by 1`,
      [["prospect_research", "daily_queue", "message_templates", "email_cadence", "push_subscriptions", "notifications", "reminders", "robot_runs"]],
    );
    expect(t).toHaveLength(8);
    for (const x of t) {
      expect(x.relrowsecurity, x.relname).toBe(true);
      expect(x.policies, x.relname).toBeGreaterThan(0);
    }
    expect(await q(`select rolcanlogin from pg_roles where rolname = 'audita_robo'`)).toEqual([{ rolcanlogin: false }]);
    const f = await q<{ proname: string; ok: boolean; anon: boolean }>(
      `select p.proname, coalesce(p.proconfig @> array['search_path=""'], false) as ok, has_function_privilege('anon', p.oid, 'EXECUTE') as anon
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'audita' and (p.proname like 'robo%' or p.proname in ('hoje_marcar', 'aviso_tamanho', 'dia_util', 'feriados_nacionais', 'pascoa',
              'proximo_dia_util', 'somar_dias_uteis', 'sp_hora', 'email_dominio_proprio', 'prospect_email_quota_core', 'prospect_email_quota',
              'daily_queue_guard', 'message_templates_guard', 'message_templates_troca', 'push_subscriptions_guard', 'notifications_guard', 'reminders_guard'))`,
    );
    expect(f.length).toBeGreaterThan(35);
    expect(f.filter((x) => !x.ok || x.anon)).toEqual([]);
    expect(await q(`select count(*)::int as n from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'audita' and c.relkind in ('v', 'm')`)).toEqual([{ n: 0 }]);
  });

  it("feriados nacionais e dias úteis: iguais no banco e no robô (fixos e móveis)", async () => {
    expect(await q(`select audita.pascoa(2026)::text as a, audita.pascoa(2027)::text as b, audita.pascoa(2028)::text as c`)).toEqual([
      { a: "2026-04-05", b: "2027-03-28", c: "2028-04-16" },
    ]);
    for (let ano = 2026; ano <= 2035; ano++) {
      const sql = (await q<{ dia: string; nome: string }>(`select dia::text, nome from audita.feriados_nacionais($1) order by dia`, [ano])).map((r) => [r.dia, r.nome]);
      expect(sql, String(ano)).toEqual([...feriadosNacionais(ano).entries()].sort(([a], [b]) => a.localeCompare(b)));
    }
    const dias = await q<{ d: string; u: boolean }>(
      `select d::date::text as d, audita.dia_util(d::date) as u from generate_series('2026-12-20'::date, '2027-12-31'::date, interval '1 day') d`,
    );
    expect(dias.filter((x) => x.u !== diaUtil(x.d))).toEqual([]);
    expect(
      await q(`select audita.dia_util('2026-12-25') as natal, audita.dia_util('2027-02-08') as carnaval, audita.dia_util('2027-05-27') as corpus,
                      audita.dia_util('2026-11-20') as consciencia, audita.dia_util('2026-12-28') as segunda,
                      audita.somar_dias_uteis('2026-12-24', 1)::text as depois_natal, audita.proximo_dia_util('2026-12-26')::text as prox`),
    ).toEqual([{ natal: false, carnaval: false, corpus: false, consciencia: false, segunda: true, depois_natal: "2026-12-28", prox: "2026-12-28" }]);
    expect(somarDiasUteis("2026-12-24", 1)).toBe("2026-12-28");
  });

  it("tamanho dos avisos: mesma conta no banco e no robô (emoji conta 2)", async () => {
    const amostras = [
      "☀️ Bom dia, Vinícius!",
      "📲 20 contatos prontos · 🔁 3 retornos · ✋ 1 decisão sua. Comece por aqui.",
      "🌤️ Bom sábado, Vinícius!",
      "⚠️ Robô com problema",
      "🛠️ Preciso de você",
      "Texto sem emoji, com acentuação: ação, coração.",
      "👨‍👩‍👧 família",
    ];
    for (const s of amostras) expect((await q<{ n: number }>(`select audita.aviso_tamanho($1) as n`, [s]))[0].n, s).toBe(tamanhoAviso(s));
    expect(tamanhoAviso("☀️ Bom dia, Vinícius!")).toBe(21);
  });

  it("permissões: anon não acessa nada; intruso não grava; o robô só executa as funções robo_*", async () => {
    const tabelas = ["prospect_research", "daily_queue", "message_templates", "email_cadence", "push_subscriptions", "notifications", "reminders", "robot_runs"];
    await asUser(db, null, async () => {
      for (const t of tabelas) expect((await err(db.query(`select 1 from audita.${t} limit 1`)))?.code, t).toBe("42501");
      expect((await err(db.query(`select * from audita.hoje_marcar('00000000-0000-4000-8000-000000000000', 'enviado')`)))?.code).toBe("42501");
      expect((await err(db.query(`select audita.robo_contatos_prontos()`)))?.code).toBe("42501");
    });
    await asUser(db, INTRUSO, async () => {
      expect(await err(db.query(`insert into audita.push_subscriptions (endpoint, p256dh, auth) values ($1, $2, $3)`, [ENDPOINT(9), P256, AUTH]))).not.toBeNull();
      expect(await err(db.query(`insert into audita.notifications (kind) values ('teste')`))).not.toBeNull();
      expect(await err(db.query(`insert into audita.reminders (due_on, title) values ('2026-12-28', 'Lembrete intruso')`))).not.toBeNull();
      for (const t of tabelas) expect(await q(`select 1 from audita.${t}`), t).toEqual([]);
    });
    await asUser(db, OPER, async () => {
      for (const f of [
        `select audita.robo_montar_fila('2026-12-28', 20, true)`,
        `select audita.robo_criar_aviso('${OPER}', 'resumo_dia', 'Título', 'Texto do aviso')`,
        `select * from audita.robo_cadencia_devida()`,
        `select audita.robo_saude()`,
        `select * from audita.robo_email_config()`,
        `select * from audita.prospect_email_quota_core()`,
      ]) {
        expect((await err(db.query(f)))?.code, f).toBe("42501");
      }
      expect((await err(db.query(`insert into audita.prospect_research (cnpj, status) values ('${C(1)}', 'sem_site')`)))?.code).toBe("42501");
      expect(
        (await err(db.query(`insert into audita.message_templates (code, channel, body) values ('whatsapp_diagnostico', 'whatsapp', 'Texto qualquer de teste aqui')`)))?.code,
      ).toBe("42501");
      // A cota da tela continua igual (mesmo cálculo, agora pela função interna)
      expect(await q(`select configured, batch_allowed, daily_limit, sent_today, paused from audita.prospect_email_quota()`)).toEqual([
        { configured: false, batch_allowed: false, daily_limit: 30, sent_today: 0, paused: false },
      ]);
    });
    await asRobo(async () => {
      for (const t of ["daily_queue", "leads", "prospect_email_config", "notifications", "push_subscriptions"]) {
        expect((await err(db.query(`select 1 from audita.${t}`)))?.code, t).toBe("42501");
      }
      expect((await err(db.query(`select * from audita.prospect_email_quota()`)))?.code).toBe("42501");
      expect((await err(db.query(`select * from audita.hoje_marcar('00000000-0000-4000-8000-000000000000', 'enviado')`)))?.code).toBe("42501");
    });
  });

  it("pesquisador: só carteira quente/morna com e-mail de domínio próprio, sem lead, cliente, 'não contatar' ou domínio compartilhado", async () => {
    const lista = await asRobo(() => q<{ cnpj: string; dominio: string }>(`select cnpj, dominio from audita.robo_candidatos_pesquisa(100)`));
    expect(lista.map((x) => x.cnpj)).toEqual([22, 23, 26, 1, 2, 3, 4, 5, 6, 7, 8, 11, 12, 13, 27].map(C));
    expect(lista[0].dominio).toBe("compartilha1.com.br");
    await asRobo(async () => {
      for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 11, 12, 13, 20, 21, 25, 27]) {
        await db.query(`select audita.robo_registrar_pesquisa($1, 'encontrado', $2, $3, null, $4, null, null, true)`, [
          C(n),
          `https://www.empresa${n}.com.br`,
          W(n),
          `https://www.empresa${n}.com.br/contato`,
        ]);
      }
      for (const n of [22, 23]) {
        await db.query(`select audita.robo_registrar_pesquisa($1, 'encontrado', $2, '5515991112222', true, $3, null, null, true)`, [C(n), `https://e${n}.com.br`, `https://e${n}.com.br/`]);
      }
      await db.query(`select audita.robo_registrar_pesquisa($1, 'encontrado', 'https://c26.com.br', '5515991113333', true, 'https://c26.com.br/', null, null, true)`, [C(26)]);
      await db.query(`select audita.robo_registrar_pesquisa($1, 'erro', null, null, null, null, null, 'Tempo esgotado', true)`, [C(28)]);
      // "Encontrado" sem evidência é recusado
      expect(await err(db.query(`select audita.robo_registrar_pesquisa($1, 'encontrado', 'https://x.com.br', $2, true, null, null, null, true)`, [C(30), W(30)]))).not.toBeNull();
    });
    // As pesquisadas saem da lista (até a pesquisa vencer)
    expect(await asRobo(() => q(`select cnpj from audita.robo_candidatos_pesquisa(100)`))).toEqual([]);
    expect(await q(`select whatsapp_mobile, attempts from audita.prospect_research where cnpj = $1`, [C(1)])).toEqual([{ whatsapp_mobile: true, attempts: 1 }]);
  });

  it("fila do dia: só dia útil, 5 por segmento, sem lead/cliente/'não contatar'/telefone compartilhado; idempotente", async () => {
    expect(await asRobo(() => q(`select audita.robo_contatos_prontos() as n`))).toEqual([{ n: 10 }]);
    expect(await asRobo(() => q(`select audita.robo_montar_fila('2026-12-25', 20, true) as n`))).toEqual([{ n: 0 }]); // Natal
    expect(await asRobo(() => q(`select audita.robo_montar_fila('2026-12-26', 20, true) as n`))).toEqual([{ n: 0 }]); // sábado
    expect(await asRobo(() => q(`select audita.robo_montar_fila('2026-12-28', 20, true) as n`))).toEqual([{ n: 7 }]);
    const f = await fila("2026-12-28");
    expect(f.map((x) => x.cnpj)).toEqual([1, 2, 3, 4, 5, 11, 27].map(C));
    expect(f.map((x) => x.position)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    const item = (await q<Record<string, unknown>>(`select * from audita.daily_queue where id = $1`, [f[0].id]))[0];
    expect(item).toMatchObject({ segment: "Indústria", city: "Sorocaba", reason: "Indústria · Sorocaba", whatsapp: W(1), whatsapp_mobile: true, group_code: "quente", is_test: true });
    const lead = (await q<Record<string, unknown>>(`select * from audita.leads where id = $1`, [f[0].lead_id]))[0];
    expect(lead).toMatchObject({
      source: "robo_site",
      stage: "importado",
      owner_id: ADMIN,
      whatsapp_confirmed: W(1).slice(2),
      email_confirmed: "contato@industria1.com.br",
      is_test: true,
    });
    expect((lead.score_detail as { origem: { evidencia: string } }).origem.evidencia).toBe("https://www.empresa1.com.br/contato");
    const nota = await q<{ note: string }>(`select note from audita.lead_activities where lead_id = $1 and kind = 'anotacao'`, [f[0].lead_id]);
    expect(nota[0].note).toContain("https://www.empresa1.com.br/contato");
    expect(nota[0].note).toContain("(15) 99000-0001");
    // Idempotente
    expect(await asRobo(() => q(`select audita.robo_montar_fila('2026-12-28', 20, true) as n`))).toEqual([{ n: 7 }]);
    expect(await q(`select count(*)::int as n from audita.daily_queue`)).toEqual([{ n: 7 }]);
    // No dia seguinte entram as indústrias que sobraram (as já incluídas viraram lead)
    expect(await asRobo(() => q(`select audita.robo_montar_fila('2026-12-29', 20, true) as n`))).toEqual([{ n: 3 }]);
    expect((await fila("2026-12-29")).map((x) => x.cnpj)).toEqual([6, 7, 8].map(C));
    // Ninguém fora do robô monta a fila
    expect(
      await err(
        db.query(`insert into audita.daily_queue (day, position, lead_id, cnpj, legal_name, segment, city, reason, group_code, whatsapp, evidence_url)
                  select '2026-12-30', 1, lead_id, cnpj, legal_name, segment, city, reason, group_code, whatsapp, evidence_url from audita.daily_queue limit 1`),
      ),
    ).not.toBeNull();
  });

  it("RLS da fila: quem opera lê e marca só o resultado; marketing não vê", async () => {
    const [primeiro] = await fila("2026-12-28");
    await asUser(db, MKT, async () => {
      expect(await q(`select id from audita.daily_queue`)).toEqual([]);
      expect((await err(db.query(`select * from audita.hoje_marcar($1, 'enviado')`, [primeiro.id])))?.code).toBe("42501");
    });
    await asUser(db, OPER, async () => {
      expect((await q(`select id from audita.daily_queue`)).length).toBe(10);
      expect((await err(db.query(`update audita.daily_queue set whatsapp = '5515999999999' where id = $1`, [primeiro.id])))?.code).toBe("42501");
      expect((await err(db.query(`update audita.daily_queue set status = 'respondeu' where id = $1`, [primeiro.id])))?.code).toBe("22023");
      expect(await err(db.query(`delete from audita.daily_queue where id = $1`, [primeiro.id]))).not.toBeNull();
    });
  });

  it("textos para o cliente: nascem aguardando; só o Diretor aprova; aprovar substitui a anterior; texto imutável", async () => {
    const novo = async (body: string) =>
      (await q<{ id: string; version: number; status: string }>(
        `insert into audita.message_templates (code, channel, body, status, is_test) values ('whatsapp_diagnostico', 'whatsapp', $1, 'aprovado', true) returning id, version, status`,
        [body],
      ))[0];
    const v1 = await novo("[TESTE] Olá! Diagnóstico gratuito de 30 minutos. {nome}, AUDITA.");
    expect(v1).toMatchObject({ version: 1, status: "aguardando_aprovacao" });
    await asUser(db, OPER, async () => {
      expect((await db.query(`update audita.message_templates set status = 'aprovado' where id = $1`, [v1.id])).affectedRows).toBe(0); // RLS: só o Diretor
    });
    await asUser(db, ADMIN, async () => {
      expect((await err(db.query(`update audita.message_templates set body = 'Outro texto qualquer de teste' where id = $1`, [v1.id])))?.code).toBe("42501");
      await db.query(`update audita.message_templates set status = 'aprovado' where id = $1`, [v1.id]);
    });
    const v2 = await novo("[TESTE] Olá de novo! Diagnóstico gratuito. {nome}, AUDITA.");
    expect(v2.version).toBe(2);
    await asUser(db, ADMIN, async () => {
      expect((await err(db.query(`update audita.message_templates set status = 'ajuste_pedido' where id = $1`, [v2.id])))?.code).toBe("23514");
      await db.query(`update audita.message_templates set status = 'ajuste_pedido', review_note = 'Mais curto, por favor' where id = $1`, [v2.id]);
      // O ajuste vem numa versão nova
      expect((await err(db.query(`update audita.message_templates set status = 'aprovado' where id = $1`, [v2.id])))?.code).toBe("22023");
    });
    const v3 = await novo("[TESTE] Olá! Diagnóstico gratuito de 30 min. {nome}, AUDITA.");
    await asUser(db, ADMIN, () => db.query(`update audita.message_templates set status = 'aprovado' where id = $1`, [v3.id]));
    expect(await q(`select version, status, (approved_by is not null) as quem from audita.message_templates where code = 'whatsapp_diagnostico' order by version`)).toEqual([
      { version: 1, status: "substituido", quem: true },
      { version: 2, status: "ajuste_pedido", quem: false },
      { version: 3, status: "aprovado", quem: true },
    ]);
    expect(await err(db.query(`delete from audita.message_templates where id = $1`, [v1.id]))).not.toBeNull();
  });

  it("hoje_marcar: registra no funil em um toque e devolve o próximo", async () => {
    const f = await fila("2026-12-28");
    const agora = (await q<{ t: Date }>(`select now() as t`))[0].t;
    const retorno2 = instanteSP(somarDiasUteis(diaSP(agora), 2), 9).toISOString();
    const retorno1 = instanteSP(somarDiasUteis(diaSP(agora), 1), 9).toISOString();
    const lead = async (id: string) =>
      (await q<{ stage: string; next_action_at: Date | null; next_action_note: string | null; whatsapp_confirmed: string | null }>(
        `select stage, next_action_at, next_action_note, whatsapp_confirmed from audita.leads where id = $1`,
        [id],
      ))[0];
    await asUser(db, OPER, async () => {
      // 1: WhatsApp enviado (com o texto aprovado v3 do teste anterior)
      expect(await q(`select * from audita.hoje_marcar($1, 'enviado')`, [f[0].id])).toEqual([{ situacao: "enviado", proximo: f[1].id, feitos: 1, total: 7 }]);
      await q(`select * from audita.hoje_marcar($1, 'nao_contatar')`, [f[1].id]); // 2
      await q(`select * from audita.hoje_marcar($1, 'sem_whatsapp')`, [f[2].id]); // 3
      await q(`select * from audita.hoje_marcar($1, 'enviado')`, [f[3].id]); // 4: enviado e depois quer o diagnóstico
      await q(`select * from audita.hoje_marcar($1, 'quer_diagnostico')`, [f[3].id]);
      await q(`select * from audita.hoje_marcar($1, 'pulado')`, [f[4].id]); // 5: pulado e depois enviado
      expect(await q(`select * from audita.hoje_marcar($1, 'enviado')`, [f[4].id])).toEqual([{ situacao: "enviado", proximo: f[5].id, feitos: 4, total: 6 }]); // V3 (26/12): o sem WhatsApp não conta nos feitos nem ocupa a fila
      expect((await err(db.query(`select * from audita.hoje_marcar($1, 'pulado')`, [f[0].id])))?.code).toBe("22023");
      expect((await err(db.query(`select * from audita.hoje_marcar($1, 'qualquer')`, [f[0].id])))?.code).toBe("22023");
      expect((await err(db.query(`select * from audita.hoje_marcar('00000000-0000-4000-8000-000000000000', 'enviado')`)))?.code).toBe("P0002");
    });
    const l1 = await lead(f[0].lead_id);
    expect(l1).toMatchObject({ stage: "aguardando_retorno", next_action_note: "Cobrar resposta da mensagem" });
    expect(l1.next_action_at?.toISOString()).toBe(retorno2);
    expect(await q(`select kind, outcome, template_code, created_by from audita.lead_activities where lead_id = $1 and kind = 'whatsapp'`, [f[0].lead_id])).toEqual([
      { kind: "whatsapp", outcome: "enviado", template_code: "whatsapp_diagnostico_v3", created_by: OPER },
    ]);
    expect(await q(`select stage from audita.leads where id = $1`, [f[1].lead_id])).toEqual([{ stage: "perdido" }]);
    expect(await q(`select count(*)::int as n from audita.contact_suppressions where cnpj = $1 and phone = $2`, [C(2), W(2).slice(2)])).toEqual([{ n: 1 }]);
    expect((await lead(f[2].lead_id)).whatsapp_confirmed).toBeNull();
    const l4 = await lead(f[3].lead_id);
    expect(l4.next_action_note).toBe("Agendar o diagnóstico gratuito");
    expect(l4.next_action_at?.toISOString()).toBe(retorno1);
    expect(await q(`select status, marked_by from audita.daily_queue where id = $1`, [f[3].id])).toEqual([{ status: "quer_diagnostico", marked_by: OPER }]);
  });

  it("cadência: D2/D7/D14 só com texto aprovado, e-mail configurado, validação jurídica, dia útil das 9h às 11h", async () => {
    const [primeiro, naoContatar] = await fila("2026-12-28");
    // O WhatsApp da empresa 1 foi marcado na segunda, 21/12, às 10h
    await comoRobo(`update audita.daily_queue set marked_at = '2026-12-21 10:00-03' where id = $1`, [primeiro.id]);
    const devida = (agora: string) =>
      asRobo(() => q<{ cadencia: string; passo: string; assunto: string; corpo: string; email: string }>(`select * from audita.robo_cadencia_devida($1)`, [agora]));
    expect(await devida("2026-12-23 10:00-03")).toEqual([]); // e-mail não configurado
    expect(await q(`select step, planned_on::text as d, status from audita.email_cadence where lead_id = $1 order by planned_on`, [primeiro.lead_id])).toEqual([
      { step: "D2", d: "2026-12-23", status: "programado" },
      { step: "D7", d: "2026-12-28", status: "programado" },
      { step: "D14", d: "2027-01-04", status: "programado" },
    ]);
    await db.query(`update audita.prospect_email_config set sender_name = '[TESTE] Vinícius | AUDITA', api_key_cipher = repeat('x', 40)`);
    expect(await devida("2026-12-23 10:00-03")).toEqual([]); // sem validação jurídica (mesma trava do lote)
    await db.query(`update audita.prospect_email_config set legal_validated_on = '2026-12-01'`);
    expect(await devida("2026-12-23 10:00-03")).toEqual([]); // sem texto do D2
    const d2 = (
      await q<{ id: string }>(
        `insert into audita.message_templates (code, channel, step, subject, body, is_test) values ('email_d2', 'email', 'D2', '[TESTE] Diagnóstico gratuito', '[TESTE] Olá! Texto do e-mail D2 de teste.', true) returning id`,
      )
    )[0].id;
    expect(await devida("2026-12-23 10:00-03")).toEqual([]); // aguardando aprovação
    await asUser(db, ADMIN, () => db.query(`update audita.message_templates set status = 'aprovado' where id = $1`, [d2]));
    expect(await devida("2026-12-23 08:30-03")).toEqual([]); // antes das 9h
    expect(await devida("2026-12-23 11:00-03")).toEqual([]); // depois das 11h
    expect(await devida("2026-12-25 10:00-03")).toEqual([]); // Natal
    const r = await devida("2026-12-23 10:00-03");
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ passo: "D2", assunto: "[TESTE] Diagnóstico gratuito", email: "contato@industria1.com.br" });
    await asRobo(() => db.query(`select audita.robo_registrar_envio($1, 'simulado', $2, '[TESTE] Diagnóstico gratuito', null, null, $3, true)`, [r[0].cadencia, TOKEN(1), d2]));
    expect(await q(`select status, batch, email, lead_id from audita.prospect_email_sends where token = $1`, [TOKEN(1)])).toEqual([
      { status: "simulado", batch: true, email: "contato@industria1.com.br", lead_id: primeiro.lead_id },
    ]);
    expect(await q(`select template_code from audita.lead_activities where lead_id = $1 and kind = 'email'`, [primeiro.lead_id])).toEqual([{ template_code: "email_d2" }]);
    expect(await asRobo(() => err(db.query(`select audita.robo_registrar_envio($1, 'enviado', $2, 'x', null, null, null, true)`, [r[0].cadencia, TOKEN(2)])))).not.toBeNull();
    expect(await devida("2026-12-23 10:30-03")).toEqual([]);
    // Respondeu: sai da sequência
    await asUser(db, OPER, () => q(`select * from audita.hoje_marcar($1, 'respondeu')`, [primeiro.id]));
    await devida("2026-12-28 10:00-03");
    expect(await q(`select step, status, cancel_reason from audita.email_cadence where lead_id = $1 order by planned_on`, [primeiro.lead_id])).toEqual([
      { step: "D2", status: "simulado", cancel_reason: null },
      { step: "D7", status: "cancelado", cancel_reason: "Respondeu" },
      { step: "D14", status: "cancelado", cancel_reason: "Respondeu" },
    ]);
    // Quem pediu "não contatar" nunca entra na cadência
    expect(await q(`select status from audita.email_cadence where lead_id = $1`, [naoContatar.lead_id])).toEqual([]);
    await asUser(db, OPER, async () => {
      expect((await q(`select id from audita.email_cadence`)).length).toBeGreaterThan(0);
      expect((await err(db.query(`update audita.email_cadence set status = 'cancelado'`)))?.code).toBe("42501");
    });
  });

  it("inscrições de notificação: cada um só vê e desativa as suas; aparelho reinscrito troca de dono", async () => {
    await asUser(db, OPER, async () => {
      await db.query(`insert into audita.push_subscriptions (endpoint, p256dh, auth, device) values ($1, $2, $3, 'iPhone')`, [ENDPOINT(1), P256, AUTH]);
      // Só serviços de push dos navegadores
      expect((await err(db.query(`insert into audita.push_subscriptions (endpoint, p256dh, auth) values ('https://exemplo.com.br/push', $1, $2)`, [P256, AUTH])))?.code).toBe("23514");
      // O dono é sempre o da sessão
      expect((await err(db.query(`insert into audita.push_subscriptions (user_id, endpoint, p256dh, auth) values ($1, $2, $3, $4)`, [ADMIN, ENDPOINT(3), P256, AUTH])))?.code).toBe("42501");
    });
    await asUser(db, ADMIN, async () => {
      await db.query(`insert into audita.push_subscriptions (endpoint, p256dh, auth, device) values ($1, $2, $3, 'iPhone')`, [ENDPOINT(2), P256, AUTH]);
      expect((await q<{ endpoint: string }>(`select endpoint from audita.push_subscriptions`)).map((x) => x.endpoint)).toEqual([ENDPOINT(2)]);
      // O mesmo aparelho (endpoint) agora com o Diretor: a inscrição da operadora é desativada
      await db.query(`insert into audita.push_subscriptions (endpoint, p256dh, auth, device) values ($1, $2, $3, 'iPad')`, [ENDPOINT(1), P256, AUTH]);
      expect((await db.query(`update audita.push_subscriptions set active = false where user_id = $1`, [OPER])).affectedRows).toBe(0);
    });
    await asUser(db, OPER, async () => {
      expect(await q(`select endpoint, active, disabled_reason from audita.push_subscriptions`)).toEqual([{ endpoint: ENDPOINT(1), active: false, disabled_reason: "reinscrita" }]);
      expect((await err(db.query(`update audita.push_subscriptions set active = true`)))?.code).toBe("42501");
      expect((await err(db.query(`update audita.push_subscriptions set endpoint = $1`, [ENDPOINT(5)])))?.code).toBe("42501");
      await db.query(`insert into audita.push_subscriptions (endpoint, p256dh, auth, device) values ($1, $2, $3, 'Android')`, [ENDPOINT(4), P256, AUTH]);
      await db.query(`update audita.push_subscriptions set active = false where endpoint = $1`, [ENDPOINT(4)]);
      expect(await q(`select disabled_reason from audita.push_subscriptions where endpoint = $1`, [ENDPOINT(4)])).toEqual([{ disabled_reason: "cancelada_pelo_usuario" }]);
      expect(await err(db.query(`delete from audita.push_subscriptions`))).not.toBeNull();
    });
  });

  it("avisos: cabem no iPhone, não repetem, no máximo 3 por dia (fora o resumo) e nada entre 20h e 7h", async () => {
    const criar = (usuario: string, titulo: string, texto: string, chave: string | null, agora: string, tipo = "resumo_dia", push = true) =>
      asRobo(
        async () =>
          (
            await q<{ id: string }>(`select audita.robo_criar_aviso($1, $2, $3, $4, '/empresa/hoje', 5, $5, $6, true, $7) as id`, [
              usuario,
              tipo,
              titulo,
              texto,
              chave,
              agora,
              push,
            ])
          )[0].id,
      );
    const envio = async (id: string) => (await q<{ s: Date; st: string }>(`select send_after as s, push_status as st from audita.notifications where id = $1`, [id]))[0];
    const a = await criar(ADMIN, "☀️ Bom dia, Vinícius!", "📲 7 contatos prontos · 🔁 2 retornos. Comece por aqui.", "resumo:2027-01-04", "2027-01-04 08:00-03");
    expect(await criar(ADMIN, "☀️ Bom dia, Vinícius!", "repetido", "resumo:2027-01-04", "2027-01-04 08:05-03")).toBe(a);
    expect((await envio(a)).s.toISOString()).toBe("2027-01-04T11:00:00.000Z");
    // Resumo criado antes das 8h só sai às 8h
    const cedo = await criar(ADMIN, "☀️ Bom dia, Vinícius!", "✅ Nada pendente hoje. Bom trabalho!", "resumo:2027-01-07", "2027-01-07 06:00-03");
    expect((await envio(cedo)).s.toISOString()).toBe("2027-01-07T11:00:00.000Z");
    // Guardião no silêncio (21h ou 5h): só depois do resumo (8h05); demais avisos da noite: 7h
    const noite = await criar(ADMIN, "⚠️ Robô com problema", "A fila do dia falhou. Já tentei de novo; nada a fazer agora.", "g1", "2027-01-04 21:00-03", "guardiao");
    expect((await envio(noite)).s.toISOString()).toBe("2027-01-05T11:05:00.000Z");
    const madrugada = await criar(ADMIN, "⚠️ Robô com problema", "A pesquisa da noite falhou. Já tentei de novo; nada a fazer agora.", "g2", "2027-01-05 05:00-03", "guardiao");
    expect((await envio(madrugada)).s.toISOString()).toBe("2027-01-05T11:05:00.000Z");
    const aprovNoite = await criar(ADMIN, "✍️ Aprovação pendente", "Os novos textos aguardam seu OK.", "ap-noite", "2027-01-07 22:00-03", "aprovacao");
    expect((await envio(aprovNoite)).s.toISOString()).toBe("2027-01-08T10:00:00.000Z");
    const terceiro = await criar(ADMIN, "✍️ Aprovação pendente", "Os textos dos e-mails de prospecção aguardam seu OK.", "ap", "2027-01-05 09:00-03", "aprovacao");
    expect((await envio(terceiro)).st).toBe("pendente");
    const quarto = await criar(ADMIN, "📊 Sua semana na AUDITA", "96 contatos · 6 respostas · 1 diagnóstico. Meta: 100 contatos.", "sem", "2027-01-05 17:00-03", "semana");
    expect((await envio(quarto)).st).toBe("silenciado"); // 4º do dia: fica só na central
    // O resumo sai sempre por push e não conta no limite, mesmo depois de 3 avisos no dia
    const resumo5 = await criar(ADMIN, "☀️ Bom dia, Vinícius!", "📲 3 contatos prontos. Comece por aqui.", "resumo:2027-01-05", "2027-01-05 08:00-03");
    expect(await envio(resumo5)).toMatchObject({ st: "pendente" });
    // Só na central (ex.: "e-mails parados" fora da segunda-feira)
    const central = await criar(ADMIN, "🛠️ Preciso de você", "Os e-mails automáticos estão parados: falta a validação jurídica.", "email:x", "2027-01-06 09:00-03", "guardiao_acao", false);
    expect((await envio(central)).st).toBe("silenciado");
    // Maior que a notificação do iPhone, ou endereço fora do sistema: recusado pelo banco
    const recusa = (titulo: string, texto: string, url: string | null, chave: string) =>
      asRobo(() => err(db.query(`select audita.robo_criar_aviso($1, 'resumo_dia', $2, $3, $4, null, $5, now(), true)`, [ADMIN, titulo, texto, url, chave])));
    expect((await recusa("☀️ Bom dia, Vinícius Rocha Pereira!", "Texto", null, "l1"))?.code).toBe("23514");
    expect((await recusa("Bom dia", "x".repeat(91), null, "l2"))?.code).toBe("23514");
    expect((await recusa("Bom dia", "Texto", "https://golpe.example/x", "l3"))?.code).toBe("23514");
    expect((await asRobo(() => err(db.query(`select audita.robo_criar_aviso($1, 'teste', 'Bom dia', 'Texto')`, [ADMIN]))))?.code).toBe("22023");
    // Cada um vê só os seus
    await criar(OPER, "☀️ Bom dia, Operadora!", "Nada pendente hoje. Bom trabalho!", "resumo:2027-01-05", "2027-01-05 08:00-03");
    await asUser(db, OPER, async () => {
      const meus = await q<{ user_id: string }>(`select user_id from audita.notifications`);
      expect(meus.map((x) => x.user_id)).toEqual([OPER]);
      expect((await err(db.query(`update audita.notifications set title = 'Outro'`)))?.code).toBe("42501");
      expect((await err(db.query(`insert into audita.notifications (kind) values ('resumo_dia')`)))?.code).toBe("42501");
      expect((await db.query(`update audita.notifications set read_at = now()`)).affectedRows).toBe(1);
      expect((await db.query(`update audita.notifications set read_at = now() where user_id = $1`, [ADMIN])).affectedRows).toBe(0);
      expect(await err(db.query(`delete from audita.notifications`))).not.toBeNull();
    });
    await asUser(db, MKT, async () => {
      expect(await q(`select id from audita.notifications`)).toEqual([]);
    });
  });

  it("notificação de teste pedida no app: texto fixo e no máximo 3 a cada 10 minutos", async () => {
    await asUser(db, ADMIN, async () => {
      expect((await err(db.query(`insert into audita.notifications (kind, title) values ('teste', 'Golpe')`)))?.code).toBe("42501");
      for (let i = 0; i < 3; i++) await db.query(`insert into audita.notifications (kind) values ('teste')`);
      expect((await err(db.query(`insert into audita.notifications (kind) values ('teste')`)))?.code).toBe("23514");
    });
    expect(await q(`select distinct title, body, url, push_status, user_id from audita.notifications where kind = 'teste'`)).toEqual([
      { title: "🔔 Notificação de teste", body: "Tudo certo! Os avisos da AUDITA chegam neste aparelho.", url: "/empresa/hoje", push_status: "pendente", user_id: ADMIN },
    ]);
  });

  it("despachante: envia para as inscrições ativas, desativa as recusadas (404/410) e o guardião enxerga", async () => {
    const agora = (await q<{ t: Date }>(`select now() as t`))[0].t.toISOString();
    const pend = await asRobo(() =>
      q<{ aviso: string; inscricao: string; endpoint: string; titulo: string; tag: string; url: string }>(`select * from audita.robo_avisos_pendentes($1, 50)`, [agora]),
    );
    // Só as notificações de teste do Diretor (as de janeiro ainda não chegaram na hora), uma por aparelho ativo
    expect(pend).toHaveLength(6);
    expect(new Set(pend.map((p) => p.endpoint))).toEqual(new Set([ENDPOINT(1), ENDPOINT(2)]));
    expect(pend.every((p) => p.tag === "audita-teste" && p.url === "/empresa/hoje")).toBe(true);
    const aviso = pend[0].aviso;
    const porEndpoint = Object.fromEntries(pend.filter((p) => p.aviso === aviso).map((p) => [p.endpoint, p.inscricao]));
    await asRobo(async () => {
      await db.query(`select audita.robo_registrar_push($1, $2, 201, null)`, [aviso, porEndpoint[ENDPOINT(1)]]);
      await db.query(`select audita.robo_registrar_push($1, $2, 410, 'Gone')`, [aviso, porEndpoint[ENDPOINT(2)]]);
      await db.query(`select audita.robo_concluir_aviso($1, 1)`, [aviso]);
    });
    expect(await q(`select push_status, (sent_at is not null) as enviado from audita.notifications where id = $1`, [aviso])).toEqual([{ push_status: "enviado", enviado: true }]);
    expect(await q(`select active, disabled_reason from audita.push_subscriptions where endpoint = $1 and user_id = $2`, [ENDPOINT(2), ADMIN])).toEqual([
      { active: false, disabled_reason: "recusada_pelo_servico" },
    ]);
    const saude = await asRobo(async () => (await q<{ s: { inscricoes_recusadas: { usuario: string; aparelho: string }[] } }>(`select audita.robo_saude() as s`))[0].s);
    expect(saude.inscricoes_recusadas).toEqual([expect.objectContaining({ usuario: ADMIN, aparelho: "iPhone" })]);
    // Falha temporária: tenta de novo (até 3 vezes)
    await asRobo(() => db.query(`select audita.robo_concluir_aviso($1, 0)`, [pend.find((p) => p.aviso !== aviso)!.aviso]));
    // 8h01: o resumo das 8h sai; os alertas do guardião da madrugada ainda esperam (8h05)
    const oito = await asRobo(() => q<{ tag: string }>(`select * from audita.robo_avisos_pendentes('2027-01-05 08:01-03', 50)`));
    expect(oito.map((p) => p.tag)).toEqual(["audita-resumo_dia"]);
    // Mais tarde: o que passou de 6 horas expira; quem não tem inscrição ativa fica só com a central
    const depois = await asRobo(() => q<{ endpoint: string; tag: string }>(`select * from audita.robo_avisos_pendentes('2027-01-05 08:06-03', 50)`));
    expect(depois.map((p) => p.tag).sort()).toEqual(["audita-guardiao", "audita-guardiao", "audita-resumo_dia"]); // no aparelho que restou
    expect(depois.every((p) => p.endpoint === ENDPOINT(1))).toBe(true);
    expect(await q(`select push_status from audita.notifications where user_id = $1 and kind = 'resumo_dia'`, [OPER])).toEqual([{ push_status: "sem_inscricao" }]);
    expect(await q(`select push_status from audita.notifications where kind = 'resumo_dia' and dedup_key = 'resumo:2027-01-04'`)).toEqual([{ push_status: "expirado" }]);
    // Silêncio das 20h às 7h também no envio: às 20h30 só sai a notificação de teste; o aviso das 19h espera
    const g19 = await asRobo(
      async () =>
        (await q<{ id: string }>(`select audita.robo_criar_aviso($1, 'guardiao', '⚠️ Robô com problema', 'A fila do dia falhou. Já tentei de novo.', '/empresa/hoje', null, 'g19', '2027-01-09 19:00-03', true) as id`, [ADMIN]))[0].id,
    );
    await comoRobo(`insert into audita.notifications (user_id, kind, title, body, send_after, is_test) values ($1, 'teste', '🔔 Notificação de teste', 'Tudo certo! Os avisos da AUDITA chegam neste aparelho.', '2027-01-09 20:10-03', true)`, [ADMIN]);
    const silencio = await asRobo(() => q<{ aviso: string; tag: string }>(`select * from audita.robo_avisos_pendentes('2027-01-09 20:30-03', 50)`));
    expect(silencio.length).toBeGreaterThan(0);
    expect(silencio.every((p) => p.tag === "audita-teste")).toBe(true);
    expect(silencio.some((p) => p.aviso === g19)).toBe(false);
    const manha = await asRobo(() => q<{ aviso: string }>(`select * from audita.robo_avisos_pendentes('2027-01-09 19:30-03', 50)`));
    expect(manha.some((p) => p.aviso === g19)).toBe(true); // antes das 20h, sai normalmente
  });

  it("resumos e execuções: números do dia por pessoa; só o administrador vê as execuções", async () => {
    const r = await asRobo(async () => (await q<{ r: Record<string, unknown> }>(`select audita.robo_resumo_do_dia($1, '2026-12-28', true) as r`, [ADMIN]))[0].r);
    expect(r).toMatchObject({ primeiro_nome: "Vinícius", dia_util: true, dia_semana: 1, feriado: null, proximo_dia_util: "2026-12-29", fila_total: 6 /* V3: sem o sem WhatsApp */, contatos_prontos: 2, aprovacoes: 0 });
    const natal = await asRobo(async () => (await q<{ r: Record<string, unknown> }>(`select audita.robo_resumo_do_dia($1, '2026-12-25', true) as r`, [OPER]))[0].r);
    expect(natal).toMatchObject({ primeiro_nome: "Operadora", dia_util: false, feriado: "Natal", proximo_dia_util: "2026-12-28", aprovacoes: 0, rascunhos: 0 });
    expect(await asRobo(() => q<{ usuario: string; mestre: boolean }>(`select usuario, mestre from audita.robo_destinatarios(true) order by mestre desc`))).toEqual([
      { usuario: ADMIN, mestre: true },
      { usuario: OPER, mestre: false },
    ]);
    expect(await asRobo(() => q(`select * from audita.robo_destinatarios(false)`))).toEqual([]); // produção: usuários de teste fora
    const semana = await asRobo(async () => (await q<{ r: Record<string, number> }>(`select audita.robo_resumo_semana($1, '2026-12-21', true) as r`, [OPER]))[0].r);
    expect(semana).toMatchObject({ dias_uteis: 4, meta: 80 }); // Natal fora
    await asRobo(async () => {
      const id = (await q<{ id: string }>(`select audita.robo_iniciar('fila', '2026-12-28 07:30-03', 1) as id`))[0].id;
      expect(await q(`select audita.robo_ja_executou('fila', '2026-12-28 07:30-03') as j`)).toEqual([{ j: true }]);
      await db.query(`select audita.robo_concluir($1, 'ok', 7, 'Fila montada')`, [id]);
      await db.query(`select audita.robo_iniciar('resumo', null, 1)`);
      expect(await q(`select audita.robo_encerrar_orfas() as n`)).toEqual([{ n: 1 }]);
    });
    await asUser(db, OPER, async () => {
      expect(await q(`select * from audita.robot_runs`)).toEqual([]);
      expect(await q(`select * from audita.robos_resumo()`)).toEqual([]);
    });
    await asUser(db, ADMIN, async () => {
      expect(await q(`select tarefa, situacao from audita.robos_resumo() order by tarefa`)).toEqual([
        { tarefa: "fila", situacao: "ok" },
        { tarefa: "resumo", situacao: "falhou" },
      ]);
      expect(await err(db.query(`delete from audita.robot_runs`))).not.toBeNull();
    });
  });

  it("lembretes: cada um os seus; concluir e inativar, sem excluir", async () => {
    await asUser(db, ADMIN, () =>
      db.query(`insert into audita.reminders (due_on, title, detail, url) values ('2027-02-01', 'Iniciar o robô do tráfego pago', '[TESTE] lembrete', '/hoje')`),
    );
    await asUser(db, OPER, async () => {
      expect(await q(`select id from audita.reminders`)).toEqual([]);
      expect((await db.query(`update audita.reminders set done_at = now()`)).affectedRows).toBe(0);
    });
    await asUser(db, ADMIN, async () => {
      expect((await err(db.query(`update audita.reminders set title = 'Outro título'`)))?.code).toBe("42501");
      await db.query(`update audita.reminders set done_at = now()`);
      expect(await q(`select is_test, (done_at is not null) as feito, user_id from audita.reminders`)).toEqual([{ is_test: true, feito: true, user_id: ADMIN }]);
      expect(await err(db.query(`delete from audita.reminders`))).not.toBeNull();
    });
  });
});
