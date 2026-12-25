/**
 * V2 — aplicativo no celular (docs/ESPEC_APP_CELULAR_E_ROBOS.md): regras puras do novo layout.
 * Tema, abas da barra inferior por nível de acesso, "Continue de onde parou" (só no aparelho), saudação e o cartão
 * "Por onde começar" da tela Hoje.
 */
import { describe, expect, it } from "vitest";
import { parseTheme, themeForAccount } from "@/lib/theme";
import { activeHref, activeTab, canSee, firstName, initialOf, modulesFor, tabsFor } from "@/components/nav-items";
import { forOwner, parseStore, pushRecent, RECENT_MAX, sinceLabel, type RecentItem } from "@/components/recent-core";
import { greeting, shortDate } from "@/components/greeting";
import { pendingCount, startHere } from "@/app/(app)/hoje/start";
import type { DayItem } from "@/lib/indicators/meu-dia";

describe("tema (Automático, Claro, Escuro)", () => {
  it("quem nunca escolheu fica no automático; valores desconhecidos também", () => {
    expect(parseTheme(undefined)).toBe("auto");
    expect(parseTheme(null)).toBe("auto");
    expect(parseTheme("azul")).toBe("auto");
    expect(parseTheme("claro")).toBe("claro");
    expect(parseTheme("escuro")).toBe("escuro");
  });
  it("automático é guardado na conta como sem escolha (null), sem mudar o banco", () => {
    expect(themeForAccount("auto")).toBeNull();
    expect(themeForAccount("claro")).toBe("claro");
    expect(themeForAccount("escuro")).toBe("escuro");
  });
});

describe("barra inferior e menu por nível de acesso", () => {
  it("administrador: Início · Hoje · Prospectar · Perfil", () => {
    expect(tabsFor("admin").map((t) => t.label)).toEqual(["Início", "Hoje", "Prospectar", "Perfil"]);
  });
  it("operador não tem o Início de indicadores: a 1ª aba é Clientes (regras de acesso inalteradas)", () => {
    const tabs = tabsFor("operador");
    expect(tabs.map((t) => t.href)).toEqual(["/clientes", "/hoje", "/prospeccao", "/perfil"]);
    expect(canSee("operador", "/")).toBe(false);
    expect(canSee("operador", "/indicadores")).toBe(false);
    expect(canSee("operador", "/hoje")).toBe(true);
  });
  it("Perfil e Minha conta são abertos a todos; nenhum módulo do nível fica inalcançável", () => {
    for (const role of ["admin", "operador"] as const) {
      expect(canSee(role, "/perfil")).toBe(true);
      expect(canSee(role, "/conta")).toBe(true);
      expect(modulesFor(role).length).toBeGreaterThan(3);
      for (const m of modulesFor(role)) expect(canSee(role, m.href)).toBe(true);
    }
    expect(modulesFor("admin").map((m) => m.href)).toEqual(expect.arrayContaining(["/caixa", "/biblioteca", "/configuracoes", "/indicadores"]));
  });
  it("aba ativa: subpáginas contam para o módulo; Minha conta conta como Perfil", () => {
    const tabs = tabsFor("admin");
    expect(activeTab("/prospeccao/leads/abc", tabs)).toBe("/prospeccao");
    expect(activeTab("/conta", tabs)).toBe("/perfil");
    expect(activeTab("/", tabs)).toBe("/");
    expect(activeTab("/clientes", tabs)).toBeNull();
    expect(activeHref("/clientes/123/editar", ["/", "/clientes"])).toBe("/clientes");
  });
  it("primeiro nome e inicial ignoram marcas como [TESTE]", () => {
    expect(firstName("[TESTE] Administrador da Silva")).toBe("Administrador");
    expect(firstName("Vinícius Rocha")).toBe("Vinícius");
    expect(initialOf("[TESTE] operador")).toBe("O");
  });
});

describe("Continue de onde parou (guardado só no aparelho)", () => {
  const base = { kind: "cliente" as const, href: "/clientes/1", title: "Cliente 1" };
  it("o mais recente vem primeiro, sem repetir o mesmo endereço, até o limite", () => {
    let items: RecentItem[] = [];
    for (let i = 0; i < RECENT_MAX + 3; i++) items = pushRecent(items, { ...base, href: `/clientes/${i}`, title: `C${i}` }, 1000 + i);
    expect(items).toHaveLength(RECENT_MAX);
    expect(items[0].href).toBe(`/clientes/${RECENT_MAX + 2}`);
    items = pushRecent(items, { ...base, href: "/clientes/5", title: "C5 de novo" }, 5000);
    expect(items[0]).toMatchObject({ href: "/clientes/5", title: "C5 de novo", at: 5000 });
    expect(items.filter((i) => i.href === "/clientes/5")).toHaveLength(1);
  });
  it("títulos longos são cortados", () => {
    const [it0] = pushRecent([], { ...base, title: "x".repeat(300) }, 1);
    expect(it0.title.length).toBeLessThanOrEqual(120);
  });
  it("conteúdo inválido ou endereço externo é descartado", () => {
    expect(parseStore(null)).toEqual({ owner: null, items: [] });
    expect(parseStore("{quebrado")).toEqual({ owner: null, items: [] });
    const raw = JSON.stringify({
      owner: "u1",
      items: [
        { kind: "cliente", href: "/clientes/1", title: "Ok", at: 1 },
        { kind: "cliente", href: "//site-externo.com", title: "Externo", at: 2 },
        { kind: "cliente", href: "https://x.com", title: "Externo", at: 3 },
        { kind: "outro", href: "/x", title: "Tipo errado", at: 4 },
      ],
    });
    const s = parseStore(raw);
    expect(s.owner).toBe("u1");
    expect(s.items.map((i) => i.title)).toEqual(["Ok"]);
  });
  it("outro usuário no mesmo aparelho começa com a lista vazia", () => {
    const s = { owner: "u1", items: [{ ...base, at: 1 }] };
    expect(forOwner(s, "u1")).toBe(s);
    expect(forOwner(s, "u2")).toEqual({ owner: "u2", items: [] });
  });
  it("rótulo de tempo curto", () => {
    const now = Date.UTC(2026, 11, 25, 15, 0);
    expect(sinceLabel(now - 10_000, now)).toBe("agora");
    expect(sinceLabel(now - 5 * 60_000, now)).toBe("há 5 min");
    expect(sinceLabel(now - 2 * 3_600_000, now)).toBe("há 2 h");
    expect(sinceLabel(now - 26 * 3_600_000, now)).toBe("ontem");
    expect(sinceLabel(now - 3 * 86_400_000, now)).toBe("há 3 dias");
    expect(sinceLabel(now - 20 * 86_400_000, now)).toBe("05/12");
  });
});

describe("saudação do Início (horário de São Paulo)", () => {
  it("bom dia, boa tarde e boa noite", () => {
    expect(greeting(new Date("2026-12-25T11:00:00Z"))).toBe("Bom dia"); // 08h em SP
    expect(greeting(new Date("2026-12-25T17:00:00Z"))).toBe("Boa tarde"); // 14h em SP
    expect(greeting(new Date("2026-12-25T23:30:00Z"))).toBe("Boa noite"); // 20h30 em SP
    expect(greeting(new Date("2026-12-26T02:00:00Z"))).toBe("Boa noite"); // 23h do dia 25 em SP
  });
  it("data curta em português", () => {
    expect(shortDate(new Date("2026-12-25T15:00:00Z"))).toMatch(/^sexta.*25.*dez/);
  });
});

describe("tela Hoje: selo e \"Por onde começar\"", () => {
  const item = (title: string, late = false): DayItem => ({ href: `/x/${title}`, title, detail: "", when: "", late });
  const empty = { followUps: [], demands: [], proposals: [] };
  it("selo soma retornos, demandas, propostas e o que precisa do Diretor", () => {
    expect(pendingCount({ followUpsTotal: 2, demandsTotal: 1, proposalsTotal: 3 })).toBe(6);
    expect(pendingCount({ followUpsTotal: 0, demandsTotal: 0, proposalsTotal: 0 }, [{ href: "/a", title: "a", detail: "", count: 4 }])).toBe(4);
  });
  it("ordem: retorno atrasado, decisão, retorno de hoje, demanda, proposta, contatos, tudo em dia", () => {
    const need = [{ href: "/clientes/solicitacoes", title: "2 cadastros", detail: "", count: 2 }];
    expect(startHere({ ...empty, followUps: [item("hoje"), item("atrasado", true)] }, need, null)).toMatchObject({ kind: "retorno", title: "atrasado", eyebrow: "Retorno atrasado" });
    expect(startHere({ ...empty, followUps: [item("hoje")] }, need, null)).toMatchObject({ kind: "decisao", href: "/clientes/solicitacoes" });
    expect(startHere({ ...empty, followUps: [item("hoje")], demands: [item("d")] }, [], null)).toMatchObject({ kind: "retorno", eyebrow: "Retorno de hoje" });
    expect(startHere({ ...empty, demands: [item("d")], proposals: [item("p")] }, [], null)).toMatchObject({ kind: "demanda" });
    expect(startHere({ ...empty, proposals: [item("p")] }, [], null)).toMatchObject({ kind: "proposta" });
    expect(startHere(empty, [], { today: 0, goal: 20 })).toMatchObject({ kind: "contatos", title: "Faça os 20 contatos do dia" });
    expect(startHere(empty, [], { today: 15, goal: 20 })).toMatchObject({ kind: "contatos", title: "Faltam 5 contato(s) para a meta" });
    expect(startHere(empty, [], { today: 20, goal: 20 })).toMatchObject({ kind: "feito" });
  });
});
