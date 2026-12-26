/**
 * R1 — correções do Auditor: a mesma empresa (matriz e filiais = mesma raiz do CNPJ) não aparece duas vezes na fila
 * nem é pesquisada duas vezes; matriz que já é lead, cliente ou "não contatar" tira as filiais; número que já está num
 * lead tira o candidato. PGlite com todas as migrações; dados fictícios marcados como teste.
 */
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migratedDb } from "../helpers/pglite";

const ADMIN = "00000000-0000-4000-8000-0000000073ad";

const dv = (base12: string) => {
  const calc = (s: string) => {
    const pesos = s.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const r = [...s].reduce((t, c, i) => t + Number(c) * pesos[i], 0) % 11;
    return r < 2 ? "0" : String(11 - r);
  };
  const d1 = calc(base12);
  return base12 + d1 + calc(base12 + d1);
};
/** CNPJ fictício: raiz de 8 dígitos + estabelecimento (0001 = matriz, 0002 = filial) com dígitos verificadores. */
const cnpj = (raiz: number, estab: number) => dv(`${String(raiz).padStart(8, "0")}${String(estab).padStart(4, "0")}`);
const W = (n: number) => `5515${990000000 + n}`;

describe("R1 — correções: matriz e filial (PGlite)", () => {
  let db: PGlite;
  const q = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;
  const asRobo = async <T>(fn: () => Promise<T>): Promise<T> => {
    await db.exec(`set role audita_robo; select set_config('request.jwt.claim.sub', '', false);`);
    try {
      return await fn();
    } finally {
      await db.exec(`reset role`);
    }
  };

  // raiz, estabelecimento, nota, e-mail
  const empresas: [number, number, number, string][] = [
    [81, 1, 90, "contato@matrizfilial81.com.br"], // A: matriz e filial, mesmo site e mesmo número
    [81, 2, 95, "vendas@matrizfilial81.com.br"],
    [82, 1, 80, "contato@jalead82.com.br"], // B: matriz já é lead
    [82, 2, 88, "filial@jalead82.com.br"],
    [83, 1, 80, "contato@jacliente83.com.br"], // C: matriz já é cliente
    [83, 2, 87, "filial@jacliente83.com.br"],
    [84, 1, 80, "contato@naocontatar84.com.br"], // D: matriz em "não contatar"
    [84, 2, 86, "filial@naocontatar84.com.br"],
    [85, 1, 70, "contato@numerolead85.com.br"], // E: número já está num lead de outra empresa
    [86, 1, 60, "a@duplo.com.br"], // F e G: duas empresas com o mesmo domínio (pesquisa só uma)
    [87, 1, 59, "b@duplo.com.br"],
  ];

  beforeAll(async () => {
    db = await migratedDb();
    const industria = (await q<{ id: string }>(`select id from audita.prospect_niches where code = 'industria'`))[0].id;
    await db.exec(`
      insert into auth.users (id, email) values ('${ADMIN}', 'a73@exemplo.test');
      insert into audita.app_users (user_id, full_name, role, is_test, is_test_master) values ('${ADMIN}', '[TESTE] Diretor', 'admin', true, true);
      insert into audita.cnpj_publications (reference, source, rows_loaded, is_current) values ('2026-10', '[TESTE] Receita', 11, true);
      insert into audita.ibge_municipalities (ibge_code, name, rfb_code, lat, lon, km_from_base) values ('3552205', 'Sorocaba', '7145', -23.46, -47.44, 0);
      insert into audita.cnpj_establishments (cnpj, is_headquarters, legal_name, legal_nature, size_code, started_on, cnae_main, ibge_code, phone1, email, publication) values
        ${empresas.map(([r, e, , email]) => `('${cnpj(r, e)}', ${e === 1}, '[TESTE] EMPRESA ${r} LTDA', '2062', '03', '2015-01-01', '2511000', '3552205', '153333${r}${e}0', '${email}', '2026-10')`).join(",\n")};
      insert into audita.prospect_portfolio (cnpj, niche_id, size_class, group_code, score, own_phone, own_email, phone_shared, email_shared, km, reasons,
                                             legal_name, trade_name, municipality, phone, email, cnae_main, niche_name) values
        ${empresas
          .map(
            ([r, e, nota, email]) =>
              `('${cnpj(r, e)}', '${industria}', 'epp', 'quente', ${nota}, true, true, 1, 1, 10, '{"Telefone próprio"}',
                '[TESTE] EMPRESA ${r} LTDA', null, 'Sorocaba', '153333${r}${e}0', '${email}', '2511000', 'industria')`,
          )
          .join(",\n")};
      insert into audita.leads (cnpj, legal_name, is_test) values ('${cnpj(82, 1)}', '[TESTE] Matriz já lead', true);
      insert into audita.leads (cnpj, legal_name, whatsapp_confirmed, is_test) values ('${cnpj(99, 1)}', '[TESTE] Outra empresa com o número', '${W(85).slice(2)}', true);
      insert into audita.clients (client_code, legal_name, tax_id, is_test) values ('CLI-TESTE-R1C', '[TESTE] Matriz já cliente', '${cnpj(83, 1)}', true);
      insert into audita.contact_suppressions (cnpj, reason, is_test) values ('${cnpj(84, 1)}', '[TESTE] matriz pediu para não ser contatada', true);
    `);
  }, 120000);
  afterAll(async () => db?.close());

  it("pesquisador: um estabelecimento por raiz e por domínio; matriz lead, cliente ou 'não contatar' tira a filial", async () => {
    const c = await asRobo(() => q<{ cnpj: string }>(`select cnpj from audita.robo_candidatos_pesquisa(100)`));
    const raizes = c.map((x) => x.cnpj.slice(0, 8));
    expect(new Set(raizes).size).toBe(raizes.length); // nunca a mesma raiz duas vezes
    expect(c.map((x) => x.cnpj).sort()).toEqual([cnpj(81, 2), cnpj(85, 1), cnpj(86, 1)].sort()); // filial 81 tem nota maior; 86 vence 87
    // Depois de pesquisar a filial 81 e a empresa 86, a matriz 81 e a 87 (mesmo domínio) não entram mais
    await asRobo(async () => {
      await db.query(`select audita.robo_registrar_pesquisa($1, 'sem_whatsapp', 'https://matrizfilial81.com.br/', null, null, null, null, null, true)`, [cnpj(81, 2)]);
      await db.query(`select audita.robo_registrar_pesquisa($1, 'sem_whatsapp', 'https://duplo.com.br/', null, null, null, null, null, true)`, [cnpj(86, 1)]);
    });
    expect((await asRobo(() => q<{ cnpj: string }>(`select cnpj from audita.robo_candidatos_pesquisa(100)`))).map((x) => x.cnpj)).toEqual([cnpj(85, 1)]);
  });

  it("fila: matriz e filial com o mesmo site e número entram uma vez só; matriz lead/cliente/'não contatar' e número já em lead ficam de fora", async () => {
    // Cenário pesquisado (como se o robô tivesse lido os sites antes da correção): todos com WhatsApp encontrado
    const achados: [number, number, string, string][] = [
      [81, 1, W(81), "https://matrizfilial81.com.br/contato"],
      [81, 2, W(81), "https://matrizfilial81.com.br/contato"],
      [82, 2, W(82), "https://jalead82.com.br/"],
      [83, 2, W(83), "https://jacliente83.com.br/"],
      [84, 2, W(84), "https://naocontatar84.com.br/"],
      [85, 1, W(85), "https://numerolead85.com.br/"],
    ];
    await asRobo(async () => {
      for (const [r, e, w, url] of achados) {
        await db.query(`select audita.robo_registrar_pesquisa($1, 'encontrado', $2, $3, true, $2, null, null, true)`, [cnpj(r, e), url, w]);
      }
    });
    const cand = await q<{ cnpj: string; whatsapp: string }>(`select cnpj, whatsapp from audita.robo_fila_candidatos()`); // função interna (sem permissão para o robô)
    expect(cand).toEqual([{ cnpj: cnpj(81, 2), whatsapp: W(81) }]); // um por raiz e por número; a filial tem nota maior
    expect(await asRobo(() => q(`select audita.robo_contatos_prontos() as n`))).toEqual([{ n: 1 }]);
    expect(await asRobo(() => q(`select audita.robo_montar_fila('2027-01-04', 20, true) as n`))).toEqual([{ n: 1 }]);
    expect(await asRobo(() => q(`select audita.robo_montar_fila('2027-01-05', 20, true) as n`))).toEqual([{ n: 0 }]); // virou lead: a matriz não entra no dia seguinte
    expect(await q(`select left(cnpj, 8) as raiz, count(*)::int as n from audita.daily_queue group by 1`)).toEqual([{ raiz: "00000081", n: 1 }]);
    expect(await q(`select count(*)::int as n from audita.leads where left(cnpj, 8) = '00000081'`)).toEqual([{ n: 1 }]);
  });

  it("decisão do Diretor: resumos só para o usuário mestre; alertas do guardião para mestre e comestre", async () => {
    const MESTRE = "00000000-0000-4000-8000-00000000740a";
    const COMESTRE = "00000000-0000-4000-8000-00000000740b";
    const OPERADOR = "00000000-0000-4000-8000-00000000740c";
    await db.exec(`
      insert into auth.users (id, email) values ('${MESTRE}', 'm74@exemplo.test'), ('${COMESTRE}', 'c74@exemplo.test'), ('${OPERADOR}', 'o74@exemplo.test');
      insert into audita.app_users (user_id, full_name, role) values
        ('${MESTRE}', '[TESTE] Mestre', 'admin'), ('${COMESTRE}', '[TESTE] Comestre', 'admin'), ('${OPERADOR}', '[TESTE] Operador', 'operador');
      update audita.app_users set is_master = true where user_id = '${MESTRE}';
      update audita.app_users set is_comaster = true where user_id = '${COMESTRE}';
    `);
    const d = await asRobo(() =>
      q<{ usuario: string; mestre: boolean; diretor: boolean }>(`select usuario, mestre, diretor from audita.robo_destinatarios(false) order by usuario`),
    );
    expect(d).toEqual([
      { usuario: MESTRE, mestre: true, diretor: true },
      { usuario: COMESTRE, mestre: true, diretor: false },
      { usuario: OPERADOR, mestre: false, diretor: false },
    ]);
    // No desenvolvimento (dados de teste), o mestre de teste faz o papel do Diretor
    const t = await asRobo(() => q<{ usuario: string }>(`select usuario from audita.robo_destinatarios(true) where diretor`));
    expect(t.map((x) => x.usuario).sort()).toEqual([ADMIN, MESTRE].sort());
  });
});
