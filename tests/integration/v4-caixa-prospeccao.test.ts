/**
 * V4 — Caixa com contas recorrentes, a pagar e a receber; Prospecção só com WhatsApp achado no site (pedidos do Diretor,
 * 29/12/2026; migrações 20261229120000 e 20261229130000). PGlite com todas as migrações:
 *   - recorrente cadastrada uma vez gera uma conta por mês (dia 31 cai no último dia do mês), sem repetir;
 *   - "Pago" cria o lançamento efetivo (data futura recusada) e liga à conta; estorno reabre a conta;
 *   - cancelar, alterar (vale para as abertas de hoje em diante) e encerrar (futuras canceladas);
 *   - nada de exclusão física; só o administrador; resumo das 8h conta as contas de hoje e atrasadas;
 *   - prospeccao_prontos e fila_mais usam as mesmas regras da fila (só WhatsApp achado no site).
 * Todos os dados são fictícios e marcados [TESTE].
 */
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, migratedDb } from "../helpers/pglite";
import { diaSP } from "../../robos/src/tempo";

const ADMIN = "00000000-0000-4000-8000-0000000094ad";
const OPER = "00000000-0000-4000-8000-0000000094a0";
const C = (n: number) => `${String(9400 + n).padStart(8, "0")}000100`;
const W = (n: number) => `5515${992000000 + n}`;

const addDias = (d: string, n: number) => {
  const x = new Date(`${d}T12:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};

describe("V4 — caixa e prospecção (PGlite)", () => {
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
  const admin = <T>(fn: () => Promise<T>) => asUser(db, ADMIN, fn);
  const asRobo = async <T>(fn: () => Promise<T>): Promise<T> => {
    await db.exec(`set role audita_robo; select set_config('request.jwt.claim.sub', '', false);`);
    try {
      return await fn();
    } finally {
      await db.exec(`reset role`);
    }
  };

  beforeAll(async () => {
    db = await migratedDb();
    await db.exec(`
      insert into auth.users (id, email) values ('${ADMIN}', 'a94@exemplo.test'), ('${OPER}', 'o94@exemplo.test');
      insert into audita.app_users (user_id, full_name, role, is_test, is_test_master) values
        ('${ADMIN}', '[TESTE] Diretor Caixa', 'admin', true, true), ('${OPER}', '[TESTE] Operadora Caixa', 'operador', true, false);
    `);
  }, 120000);
  afterAll(async () => db?.close());

  it("funções novas: search_path vazio, nada para anônimo, robô só no que é dele", async () => {
    const f = await q<{ proname: string; ok: boolean; anon: boolean; auth: boolean; robo: boolean }>(
      `select p.proname, coalesce(p.proconfig @> array['search_path=""'], false) as ok,
              has_function_privilege('anon', p.oid, 'EXECUTE') as anon, has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth,
              has_function_privilege('audita_robo', p.oid, 'EXECUTE') as robo
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'audita' and p.proname in ('caixa_gerar_interno', 'caixa_gerar_contas', 'robo_caixa_gerar', 'caixa_nova_conta', 'caixa_pagar_conta',
              'caixa_cancelar_conta', 'caixa_alterar_recorrente', 'caixa_encerrar_recorrente', 'prospeccao_prontos', 'fila_mais') order by 1`,
    );
    expect(f.every((x) => x.ok && !x.anon)).toBe(true);
    expect(Object.fromEntries(f.map((x) => [x.proname, [x.auth, x.robo]]))).toEqual({
      caixa_alterar_recorrente: [true, false],
      caixa_cancelar_conta: [true, false],
      caixa_encerrar_recorrente: [true, false],
      caixa_gerar_contas: [true, false],
      caixa_gerar_interno: [false, false],
      caixa_nova_conta: [true, false],
      caixa_pagar_conta: [true, false],
      fila_mais: [true, false],
      prospeccao_prontos: [true, false],
      robo_caixa_gerar: [false, true],
    });
    const rls = await q<{ relname: string; relrowsecurity: boolean }>(
      `select relname, relrowsecurity from pg_class where relname in ('cash_recurrences', 'cash_bills') and relnamespace = 'audita'::regnamespace order by 1`,
    );
    expect(rls).toEqual([
      { relname: "cash_bills", relrowsecurity: true },
      { relname: "cash_recurrences", relrowsecurity: true },
    ]);
  });

  it("vencimento no dia 31 cai no último dia do mês", async () => {
    expect(await q(`select audita.caixa_vencimento('2027-02-10', 31::smallint)::text as d`)).toEqual([{ d: "2027-02-28" }]);
    expect(await q(`select audita.caixa_vencimento('2028-02-10', 30::smallint)::text as d`)).toEqual([{ d: "2028-02-29" }]);
    expect(await q(`select audita.caixa_vencimento('2027-04-01', 15::smallint)::text as d`)).toEqual([{ d: "2027-04-15" }]);
  });

  it("recorrente cadastrada uma vez gera uma conta por mês, sem repetir; operador não acessa", async () => {
    const inicio = addDias(hoje, -65); // ~2 meses atrás: gera as contas passadas (abertas) até 40 dias à frente
    const [{ id }] = await admin(() =>
      q<{ id: string }>(`select audita.caixa_nova_conta('fixo', '[TESTE] Assinatura do Claude', 'Anthropic', 110.00, $1::date, true, null, null, true) as id`, [inicio]),
    );
    const contas = await q<{ due_on: string; amount: string; status: string }>(
      `select due_on::text, amount::text, status from audita.cash_bills where recurrence_id = $1 order by due_on`,
      [id],
    );
    expect(contas.length).toBeGreaterThanOrEqual(3);
    expect(contas.every((c) => c.amount === "110.00" && c.status === "aberta")).toBe(true);
    expect(contas[contas.length - 1].due_on <= addDias(hoje, 40)).toBe(true);
    // Gerar de novo não duplica
    await admin(() => q(`select audita.caixa_gerar_contas()`));
    expect((await q(`select count(*)::int as n from audita.cash_bills where recurrence_id = $1`, [id]))[0].n).toBe(contas.length);
    await asRobo(() => q(`select audita.robo_caixa_gerar($1::date)`, [hoje]));
    expect((await q(`select count(*)::int as n from audita.cash_bills where recurrence_id = $1`, [id]))[0].n).toBe(contas.length);
    // Operador: não lê nem cria
    expect(await asUser(db, OPER, () => q(`select * from audita.cash_bills`))).toEqual([]);
    expect((await err(asUser(db, OPER, () => q(`select audita.caixa_nova_conta('fixo', 'x x x', null, 10, $1::date)`, [hoje]))))?.code).toBe("42501");
    expect((await err(asUser(db, OPER, () => q(`select audita.caixa_gerar_contas()`))))?.code).toBe("42501");
  });

  it("Pago cria o lançamento efetivo e liga à conta; data futura recusada; estorno reabre", async () => {
    const [{ id }] = await admin(() =>
      q<{ id: string }>(`select audita.caixa_nova_conta('recebimento', '[TESTE] Consultoria mensal', '[TESTE] Cliente', 1500.00, $1::date, false, null, null, true) as id`, [hoje]),
    );
    // Data futura: o lançamento é recusado e a conta continua aberta
    expect(await err(admin(() => q(`select audita.caixa_pagar_conta($1, $2::date)`, [id, addDias(hoje, 2)])))).not.toBeNull();
    expect((await q(`select status from audita.cash_bills where id = $1`, [id]))[0].status).toBe("aberta");
    const [{ e }] = await admin(() => q<{ e: string }>(`select audita.caixa_pagar_conta($1, $2::date, 1450.50, 'PIX 123') as e`, [id, hoje]));
    const lanc = await q<{ kind: string; category: string; amount: string; reference: string; occurred_on: string }>(
      `select kind, category, amount::text, reference, occurred_on::text from audita.cash_entries where id = $1`,
      [e],
    );
    expect(lanc).toEqual([{ kind: "recebimento", category: "recebimento", amount: "1450.50", reference: "PIX 123", occurred_on: hoje }]);
    expect(await q(`select status, paid_entry_id from audita.cash_bills where id = $1`, [id])).toEqual([{ status: "paga", paid_entry_id: e }]);
    // Pagar de novo: recusado
    expect((await err(admin(() => q(`select audita.caixa_pagar_conta($1, $2::date)`, [id, hoje]))))?.code).toBe("22023");
    // Estorno do lançamento: a conta volta a ficar aberta
    await admin(() => q(`select audita.reverse_cash_entry($1, '[TESTE] valor errado')`, [e]));
    expect(await q(`select status, paid_entry_id from audita.cash_bills where id = $1`, [id])).toEqual([{ status: "aberta", paid_entry_id: null }]);
  });

  it("cancelar pede motivo; sem exclusão física", async () => {
    const [{ id }] = await admin(() =>
      q<{ id: string }>(`select audita.caixa_nova_conta('outro', '[TESTE] Taxa avulsa', null, 30.00, $1::date, false, null, null, true) as id`, [hoje]),
    );
    expect((await err(admin(() => q(`select audita.caixa_cancelar_conta($1, '')`, [id]))))?.code).toBe("23514");
    await admin(() => q(`select audita.caixa_cancelar_conta($1, '[TESTE] lançada em duplicidade')`, [id]));
    expect((await q(`select status from audita.cash_bills where id = $1`, [id]))[0].status).toBe("cancelada");
    expect(await err(q(`delete from audita.cash_bills where id = $1`, [id]))).not.toBeNull();
  });

  it("alterar vale para as abertas de hoje em diante; encerrar cancela as futuras", async () => {
    const [{ id }] = await admin(() =>
      q<{ id: string }>(`select audita.caixa_nova_conta('fixo', '[TESTE] Hospedagem', null, 50.00, $1::date, true, null, null, true) as id`, [addDias(hoje, -40)]),
    );
    await admin(() => q(`select audita.caixa_alterar_recorrente($1, '[TESTE] Hospedagem nova', null, 65.00, 28::smallint)`, [id]));
    const contas = await q<{ due_on: string; amount: string; status: string }>(
      `select due_on::text, amount::text, status from audita.cash_bills where recurrence_id = $1 order by due_on`,
      [id],
    );
    for (const c of contas) expect(c.amount).toBe(c.due_on >= hoje ? "65.00" : "50.00");
    await admin(() => q(`select audita.caixa_encerrar_recorrente($1)`, [id]));
    const depois = await q<{ due_on: string; status: string }>(`select due_on::text, status from audita.cash_bills where recurrence_id = $1 order by due_on`, [id]);
    for (const c of depois) expect(c.status).toBe(c.due_on > hoje ? "cancelada" : "aberta");
    expect((await q(`select status from audita.cash_recurrences where id = $1`, [id]))[0].status).toBe("encerrada");
    expect((await err(admin(() => q(`select audita.caixa_encerrar_recorrente($1)`, [id]))))?.code).toBe("22023");
  });

  it("resumo das 8h conta as contas abertas de hoje e atrasadas (só para o administrador)", async () => {
    const r = await asRobo(() => q<{ r: { contas: number; contas_atrasadas: number } }>(`select audita.robo_resumo_do_dia($1, $2::date, true) as r`, [ADMIN, hoje]));
    expect(r[0].r.contas).toBeGreaterThan(0);
    expect(r[0].r.contas_atrasadas).toBeGreaterThan(0);
    expect(r[0].r.contas_atrasadas).toBeLessThanOrEqual(r[0].r.contas);
    const o = await asRobo(() => q<{ r: { contas: number } }>(`select audita.robo_resumo_do_dia($1, $2::date, true) as r`, [OPER, hoje]));
    expect(o[0].r.contas).toBe(0);
  });

  it("prospecção: prontos e 'mais na fila' só com WhatsApp achado no site", async () => {
    const niches = Object.fromEntries((await q<{ code: string; id: string }>(`select code, id from audita.prospect_niches`)).map((r) => [r.code, r.id]));
    const empresas: [number, string, string, boolean][] = [
      [1, "industria", "quente", true],
      [2, "construcao", "morno", true],
      [3, "oficinas", "quente", false], // só telefone da Receita: não entra
    ];
    await db.exec(`
      insert into audita.cnpj_publications (reference, source, rows_loaded, is_current) values ('2026-11', '[TESTE] Receita', 3, true) on conflict do nothing;
      insert into audita.ibge_municipalities (ibge_code, name, rfb_code, lat, lon, km_from_base) values ('3552205', 'Sorocaba', '7145', -23.46, -47.44, 0) on conflict do nothing;
      insert into audita.cnpj_establishments (cnpj, is_headquarters, legal_name, legal_nature, size_code, started_on, cnae_main, ibge_code, phone1, email, publication) values
        ${empresas.map(([n]) => `('${C(n)}', true, '[TESTE] PROSP ${n} LTDA', '2062', '03', '2015-01-01', '2511000', '3552205', '153334100${n}', 'contato@prosp${n}.com.br', '2026-11')`).join(",\n")};
      insert into audita.prospect_portfolio (cnpj, niche_id, size_class, group_code, score, own_phone, own_email, phone_shared, email_shared, km, reasons,
                                             legal_name, trade_name, municipality, phone, email, cnae_main, niche_name) values
        ${empresas
          .map(
            ([n, nicho, grupo]) =>
              `('${C(n)}', '${niches[nicho]}', 'epp', '${grupo}', ${90 - n}, true, true, 1, 1, 10, '{"Telefone próprio"}',
                '[TESTE] PROSP ${n} LTDA', null, 'Sorocaba', '153334100${n}', 'contato@prosp${n}.com.br', '2511000', '${nicho}')`,
          )
          .join(",\n")};
    `);
    await asRobo(async () => {
      for (const [n, , , site] of empresas.filter((e) => e[3])) {
        void site;
        await db.query(`select audita.robo_registrar_pesquisa($1, 'encontrado', $2, $3, true, $4, null, null, true)`, [
          C(n),
          `https://www.prosp${n}.com.br`,
          W(n),
          `https://www.prosp${n}.com.br/contato`,
        ]);
      }
    });
    expect(await asUser(db, OPER, () => q(`select audita.prospeccao_prontos() as p`))).toEqual([{ p: { quente: 1, morno: 1, total: 2 } }]);
    const [{ n }] = await asUser(db, OPER, () => q<{ n: number }>(`select audita.fila_mais(10) as n`));
    expect(n).toBe(2);
    const fila = await q<{ cnpj: string; whatsapp: string; is_test: boolean }>(`select l.cnpj, q.whatsapp, q.is_test from audita.daily_queue q join audita.leads l on l.id = q.lead_id where q.day = $1 order by q.position`, [hoje]);
    expect(fila.map((x) => x.cnpj).sort()).toEqual([C(1), C(2)].sort());
    expect(fila.every((x) => x.is_test)).toBe(true);
    // Sem mais candidatos: devolve 0, sem erro
    expect(await asUser(db, OPER, () => q(`select audita.fila_mais(5) as n`))).toEqual([{ n: 0 }]);
    expect(await asUser(db, OPER, () => q(`select audita.prospeccao_prontos() as p`))).toEqual([{ p: { quente: 0, morno: 0, total: 0 } }]);
    // Anônimo: sem acesso
    await db.exec(`set role anon`);
    try {
      expect(await err(q(`select audita.fila_mais(1)`))).not.toBeNull();
    } finally {
      await db.exec(`reset role`);
    }
  });
});
