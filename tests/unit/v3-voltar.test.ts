import { readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";
import { PAGINAS, registrar, telaMae } from "@/lib/nav/parent";

/** Lista as telas reais do app a partir de src/app/(app)/**\/page.tsx (com [param] trocado por *). */
function paginasReais(): string[] {
  const raiz = join(__dirname, "..", "..", "src", "app", "(app)");
  const out: string[] = [];
  const andar = (dir: string) => {
    for (const nome of readdirSync(dir)) {
      const p = join(dir, nome);
      if (statSync(p).isDirectory()) andar(p);
      else if (nome === "page.tsx") {
        const rel = relative(raiz, dir).split(sep).filter(Boolean).filter((s) => !/^\(.*\)$/.test(s));
        out.push("/" + rel.map((s) => (/^\[.*\]$/.test(s) ? "*" : s)).join("/"));
      }
    }
  };
  andar(raiz);
  return out.map((p) => (p === "/" ? "/" : p.replace(/\/$/, ""))).sort();
}

describe("V3 — botão Voltar sem 404", () => {
  it("a lista de telas acompanha as páginas do app (nova tela = incluir em PAGINAS)", () => {
    expect([...PAGINAS].sort()).toEqual(paginasReais());
  });

  it("lead volta para o funil (antes ia para /prospeccao/leads, que não existe)", () => {
    expect(telaMae("/prospeccao/leads/1b2c")).toBe("/prospeccao/funil");
  });

  it("sobe até a tela-mãe que existe", () => {
    expect(telaMae("/orcamentos/abc/itens/def")).toBe("/orcamentos/abc");
    expect(telaMae("/demandas/servicos/abc/os/def")).toBe("/demandas/servicos/abc");
    expect(telaMae("/demandas/servicos/abc/alteracoes/x")).toBe("/demandas/servicos/abc");
    expect(telaMae("/treinamentos/abc/modulo/m1")).toBe("/treinamentos/abc");
    expect(telaMae("/clientes/abc/editar")).toBe("/clientes/abc");
    expect(telaMae("/prospeccao/funil")).toBe("/prospeccao");
    expect(telaMae("/hoje")).toBe("/");
    expect(telaMae("/qualquer/coisa/inexistente")).toBe("/");
  });

  it("pilha: empilha telas novas e desempilha ao voltar", () => {
    let p: string[] = [];
    p = registrar(p, "/");
    p = registrar(p, "/prospeccao/funil");
    p = registrar(p, "/prospeccao/leads/1");
    expect(p).toEqual(["/", "/prospeccao/funil", "/prospeccao/leads/1"]);
    p = registrar(p, "/prospeccao/funil");
    expect(p).toEqual(["/", "/prospeccao/funil"]);
    p = registrar(p, "/prospeccao/funil");
    expect(p).toEqual(["/", "/prospeccao/funil"]);
  });
});
