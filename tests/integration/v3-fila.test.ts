/**
 * V3 — fila do dia com reposição (decisão do Diretor, 26/12/2026; migração 20261227160000). PGlite com todas as migrações:
 *   - "sem WhatsApp" abre uma vaga: entra outra empresa na fila de hoje, na próxima posição, com a origem (replaces_id);
 *   - idempotente (marcar de novo ou chamar de novo não duplica); sem candidatos, nada acontece e não dá erro;
 *   - "feitos" do hoje_marcar só com envios reais; o robô não refaz a fila por cima das reposições;
 *   - painel e resumo da semana sem o "número errado"; resumo das 8h sem os sem WhatsApp;
 *   - indicadores da qualidade da fila (painel_fila) e permissões (anônimo e marketing recusados).
 * Todos os dados são fictícios e marcados [TESTE].
 */
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, migratedDb } from "../helpers/pglite";
import { somarDiasUteis } from "../../robos/src/feriados";
import { diaSP } from "../../robos/src/tempo";

const ADMIN = "00000000-0000-4000-8000-0000000074ad";
const OPER = "00000000-0000-4000-8000-0000000074a0";
const MKT = "00000000-0000-4000-8000-0000000074ac";
const C = (n: number) => `${String(7400 + n).padStart(8, "0")}000100`;
const W = (n: number) => `5515${991000000 + n}`;

type Item = { id: string; position: number; status: string; replaces_id: string | null; lead_id: string; niche_code: string };

describe("V3 — fila do dia com reposição (PGlite)", () => {
  let db: PGlite;
  const hoje = diaSP(new Date());
  const q = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;
  const err = async (p: Promise<unknown>) => {
    try {
      await p;
      return null;
    } catch (e) {
      return e as { code?: string; message: string };
    }
  };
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
  const fila = () => q<Item>(`select id, position, status, replaces_id, lead_id, niche_code from audita.daily_queue where day = $1 order by position`, [hoje]);
  const marcar = (id: string, s: string) =>
    asUser(db, OPER, async () => (await q<{ situacao: string; proximo: string | null; feitos: number; total: number }>(`select * from audita.hoje_marcar($1, $2)`, [id, s]))[0]);

  beforeAll(async () => {
    db = await migratedDb();
    const niches = Object.fromEntries((await q<{ code: string; id: string }>(`select code, id from audita.prospect_niches`)).map((r) => [r.code, r.id]));
    // 9 empresas fictícias com WhatsApp publicado: 5 entram na fila; sobram 4 para repor
    const empresas: [number, string, number][] = [
      [1, "industria", 95],
      [2, "industria", 94],
      [3, "construcao", 93],
      [4, "oficinas", 92],
      [5, "residuos", 91],
      [6, "industria", 80],
      [7, "construcao", 79],
      [8, "oficinas", 78],
      [9, "residuos", 77],
    ];
    await db.exec(`
      insert into auth.users (id, email) values ('${ADMIN}', 'a74@exemplo.test'), ('${OPER}', 'o74@exemplo.test'), ('${MKT}', 'm74@exemplo.test');
      insert into audita.app_users (user_id, full_name, role, is_test, is_test_master) values
        ('${ADMIN}', '[TESTE] Diretor Fila', 'admin', true, true), ('${OPER}', '[TESTE] Operadora Fila', 'operador', true, false),
        ('${MKT}', '[TESTE] Marketing Fila', 'marketing', true, false);
      insert into audita.cnpj_publications (reference, source, rows_loaded, is_current) values ('2026-10', '[TESTE] Receita', 10, true);
      insert into audita.ibge_municipalities (ibge_code, name, rfb_code, lat, lon, km_from_base) values ('3552205', 'Sorocaba', '7145', -23.46, -47.44, 0);
      insert into audita.cnpj_establishments (cnpj, is_headquarters, legal_name, legal_nature, size_code, started_on, cnae_main, ibge_code, phone1, email, publication) values
        ${empresas.map(([n]) => `('${C(n)}', true, '[TESTE] FILA ${n} LTDA', '2062', '03', '2015-01-01', '2511000', '3552205', '153334000${n}', 'contato@fila${n}.com.br', '2026-10')`).join(",\n")};
      insert into audita.prospect_portfolio (cnpj, niche_id, size_class, group_code, score, own_phone, own_email, phone_shared, email_shared, km, reasons,
                                             legal_name, trade_name, municipality, phone, email, cnae_main, niche_name) values
        ${empresas
          .map(
            ([n, nicho, nota]) =>
              `('${C(n)}', '${niches[nicho]}', 'epp', 'quente', ${nota}, true, true, 1, 1, 10, '{"Telefone próprio"}',
                '[TESTE] FILA ${n} LTDA', null, 'Sorocaba', '153334000${n}', 'contato@fila${n}.com.br', '2511000', '${nicho}')`,
          )
          .join(",\n")};
    `);
    await asRobo(async () => {
      for (const [n] of empresas) {
        await db.query(`select audita.robo_registrar_pesquisa($1, 'encontrado', $2, $3, true, $4, null, null, true)`, [
          C(n),
          `https://www.fila${n}.com.br`,
          W(n),
          `https://www.fila${n}.com.br/contato`,
        ]);
      }
    });
    // O robô monta a fila num dia útil; para a tela Hoje, a fila passa a ser a de HOJE (a reposição só vale para hoje)
    const util = somarDiasUteis(hoje, 1);
    expect(await asRobo(() => q(`select audita.robo_montar_fila($1, 5, true) as n`, [util]))).toEqual([{ n: 5 }]);
    await comoRobo(`update audita.daily_queue set day = $1 where day = $2`, [hoje, util]);
  }, 120000);
  afterAll(async () => db?.close());

  it("a migração aplica: posição até 200, replaces_id único, funções com search_path vazio e permissões mínimas", async () => {
    const f = await q<{ proname: string; ok: boolean; anon: boolean; auth: boolean; robo: boolean }>(
      `select p.proname, coalesce(p.proconfig @> array['search_path=""'], false) as ok,
              has_function_privilege('anon', p.oid, 'EXECUTE') as anon, has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth,
              has_function_privilege('audita_robo', p.oid, 'EXECUTE') as robo
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'audita' and p.proname in ('fila_incluir', 'fila_repor', 'painel_fila', 'hoje_marcar', 'robo_montar_fila') order by 1`,
    );
    expect(f).toEqual([
      { proname: "fila_incluir", ok: true, anon: false, auth: false, robo: false },
      { proname: "fila_repor", ok: true, anon: false, auth: true, robo: false },
      { proname: "hoje_marcar", ok: true, anon: false, auth: true, robo: false },
      { proname: "painel_fila", ok: true, anon: false, auth: true, robo: false },
      { proname: "robo_montar_fila", ok: true, anon: false, auth: false, robo: true },
    ]);
    const check = await q<{ def: string }>(`select pg_get_constraintdef(oid) as def from pg_constraint where conname = 'daily_queue_position_check'`);
    expect(check[0].def).toMatch(/200/);
  });

  it("sem WhatsApp abre a vaga: outra empresa entra hoje, na próxima posição, com a origem; não duplica", async () => {
    const antes = await fila();
    expect(antes.map((x) => x.position)).toEqual([1, 2, 3, 4, 5]);
    const r = await marcar(antes[0].id, "sem_whatsapp");
    expect(r).toMatchObject({ situacao: "sem_whatsapp", feitos: 0, total: 5 });
    const depois = await fila();
    expect(depois).toHaveLength(6);
    const repo = depois[5];
    expect(repo).toMatchObject({ position: 6, status: "pendente", replaces_id: antes[0].id });
    expect(new Set(depois.map((x) => x.lead_id)).size).toBe(6); // empresa nova, sem repetir
    // Marcar de novo, ou chamar a reposição direto: a mesma reposição, nenhuma a mais
    await marcar(antes[0].id, "sem_whatsapp");
    expect(await asUser(db, OPER, () => q(`select audita.fila_repor($1) as id`, [antes[0].id]))).toEqual([{ id: repo.id }]);
    expect(await fila()).toHaveLength(6);
    expect((await q(`select count(*)::int as n from audita.lead_activities where lead_id = $1 and note like 'O número publicado no site não tem WhatsApp%'`, [antes[0].lead_id]))).toEqual([{ n: 1 }]);
    // A empresa nova vem marcada como reposição na anotação; o sem WhatsApp não gera contato de saída
    expect((await q<{ note: string }>(`select note from audita.lead_activities where lead_id = $1`, [repo.lead_id]))[0].note).toContain("no lugar de um número sem WhatsApp");
    expect(await q(`select count(*)::int as n from audita.lead_activities where lead_id = $1 and kind in ('whatsapp', 'ligacao', 'email')`, [antes[0].lead_id])).toEqual([{ n: 0 }]);
    // Item que não é "sem WhatsApp" não repõe; a marcação é definitiva (não volta a pendente)
    expect(await asUser(db, OPER, () => q(`select audita.fila_repor($1) as id`, [antes[1].id]))).toEqual([{ id: null }]);
    expect((await err(marcar(antes[0].id, "enviado")))?.code).toBe("22023");
  });

  it("feitos = envios reais; o robô não refaz a fila por cima das reposições", async () => {
    const f = await fila();
    await marcar(f[1].id, "enviado");
    await marcar(f[2].id, "respondeu");
    await marcar(f[3].id, "pulado");
    const r = await marcar(f[4].id, "nao_contatar");
    // enviado + respondeu + não contatar; ficam de fora o sem WhatsApp e o pulado
    expect(r).toMatchObject({ feitos: 3, total: 5 });
    expect(r.proximo).toBe(f[5].id);
    // O robô conta as reposições como vagas ocupadas (5 itens que não são "sem WhatsApp"): não inclui ninguém
    const util = (await q<{ u: boolean }>(`select audita.dia_util($1) as u`, [hoje]))[0].u;
    expect(await asRobo(() => q(`select audita.robo_montar_fila($1, 5, true) as n`, [hoje]))).toEqual([{ n: util ? 5 : 0 }]);
    expect(await fila()).toHaveLength(6);
    // Resumo das 8h: a fila sem os sem WhatsApp
    const resumo = (await asRobo(() => q<{ r: { fila_total: number } }>(`select audita.robo_resumo_do_dia($1, $2, true) as r`, [ADMIN, hoje])))[0].r;
    expect(resumo.fila_total).toBe(5);
    // Cada marcação fica no histórico (audit_log)
    expect((await q<{ n: number }>(`select count(*)::int as n from audita.audit_log where entity = 'daily_queue' and entity_id = $1`, [f[1].id]))[0].n).toBeGreaterThan(0);
  });

  it("sem candidatos: não faz nada e não dá erro", async () => {
    // Sobram 3 empresas: cada sem WhatsApp repõe até acabar
    for (let i = 0; i < 4; i++) {
      const pend = (await fila()).find((x) => x.status === "pendente")!;
      await marcar(pend.id, "sem_whatsapp");
    }
    const f = await fila();
    expect(f).toHaveLength(9); // as 9 empresas fictícias, nenhuma repetida
    expect(f.filter((x) => x.replaces_id).length).toBe(4);
    const ultimo = f.filter((x) => x.status === "sem_whatsapp").at(-1)!;
    expect(await asUser(db, OPER, () => q(`select audita.fila_repor($1) as id`, [ultimo.id]))).toEqual([{ id: null }]);
    expect(f.every((x) => x.status !== "pendente")).toBe(true);
  });

  it("indicadores da qualidade da fila (mês e 90 dias) e nichos com mais sem WhatsApp; só quem opera", async () => {
    const p = await asUser(db, OPER, async () => (await q<{ r: Record<string, unknown> }>(`select audita.painel_fila($1, true) as r`, [hoje]))[0].r);
    const esperado = { oferecidas: 9, envios: 3, sem_whatsapp: 5, pulados: 1, nao_contatar: 1, pendentes: 0, reposicoes: 4 };
    expect(p.mes).toMatchObject(esperado);
    expect(p.ultimos_90).toMatchObject(esperado);
    const nichos = p.nichos_sem_whatsapp as { nicho: string; oferecidas: number; sem_whatsapp: number }[];
    expect(nichos.length).toBeGreaterThan(0);
    expect(nichos.length).toBeLessThanOrEqual(3);
    for (let i = 1; i < nichos.length; i++) expect(nichos[i - 1].sem_whatsapp / nichos[i - 1].oferecidas).toBeGreaterThanOrEqual(nichos[i].sem_whatsapp / nichos[i].oferecidas);
    // Sem dado pessoal: só contagens e nichos
    expect(JSON.stringify(p)).not.toMatch(/FILA|5515|@/);
    // Na produção (sem teste) os itens de teste não entram
    expect((await asUser(db, OPER, async () => (await q<{ r: { mes: { oferecidas: number } } }>(`select audita.painel_fila($1, false) as r`, [hoje]))[0].r)).mes.oferecidas).toBe(0);
    await asUser(db, null, async () => {
      expect((await err(db.query(`select audita.painel_fila()`)))?.code).toBe("42501");
      expect((await err(db.query(`select audita.fila_repor(gen_random_uuid())`)))?.code).toBe("42501");
    });
    await asUser(db, MKT, async () => {
      expect((await err(db.query(`select audita.painel_fila()`)))?.code).toBe("42501");
      expect((await err(db.query(`select audita.fila_repor(gen_random_uuid())`)))?.code).toBe("42501");
    });
    await asRobo(async () => {
      expect((await err(db.query(`select audita.fila_incluir(current_date, 1, true, null)`)))?.code).toBe("42501");
    });
  });

  it("'Número sem WhatsApp / errado' não conta como contato no painel nem no resumo da semana", async () => {
    const lead = (await fila())[1].lead_id; // já tem um WhatsApp enviado hoje
    const painel = async () =>
      asUser(db, ADMIN, async () => (await q<{ r: { semana: { contatos_hoje: number } } }>(`select audita.painel_prospeccao($1, true) as r`, [hoje]))[0].r.semana.contatos_hoje);
    const segunda = (() => {
      const d = new Date(`${hoje}T12:00:00Z`);
      d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
      return d.toISOString().slice(0, 10);
    })();
    const semana = async () => (await asRobo(() => q<{ r: { contatos: number } }>(`select audita.robo_resumo_semana($1, $2, true) as r`, [OPER, segunda])))[0].r.contatos;
    const [p0, s0] = [await painel(), await semana()];
    const outro = (await fila())[0].lead_id; // sem WhatsApp, nenhum contato de saída
    await asUser(db, OPER, () => db.query(`insert into audita.lead_activities (lead_id, kind, outcome) values ($1, 'whatsapp', 'numero_errado')`, [outro]));
    expect([await painel(), await semana()]).toEqual([p0, s0]);
    await asUser(db, OPER, () => db.query(`insert into audita.lead_activities (lead_id, kind, outcome) values ($1, 'ligacao', 'nao_atendeu')`, [lead]));
    expect(await semana()).toBe(s0 + 1);
  });
});
