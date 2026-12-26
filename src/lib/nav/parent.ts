/**
 * Botão "Voltar" do celular (MobileTopBar). Quando não há tela anterior dentro do app (aberto pelo ícone ou pela
 * notificação), sobe para a tela-mãe que EXISTE. Antes ele só tirava o último pedaço do endereço, e em telas como
 * /prospeccao/leads/<id> ia para /prospeccao/leads, que não existe (erro 404 relatado pelo Diretor em 26/12/2026).
 */

/** Telas do app com página própria (`src/app/(app)/**\/page.tsx`); `*` = um identificador. */
export const PAGINAS = [
  "/",
  "/biblioteca", "/biblioteca/*", "/biblioteca/lista-mestra", "/biblioteca/novo",
  "/caixa",
  "/clientes", "/clientes/*", "/clientes/*/editar", "/clientes/convites", "/clientes/novo", "/clientes/solicitacoes",
  "/clientes/solicitacoes/*",
  "/configuracoes", "/configuracoes/atividades", "/configuracoes/email-prospeccao", "/configuracoes/guarda",
  "/configuracoes/institucional", "/configuracoes/institucional/*", "/configuracoes/modelos", "/configuracoes/parametros",
  "/configuracoes/parametros/*", "/configuracoes/servicos", "/configuracoes/servicos/*",
  "/conta",
  "/demandas", "/demandas/*", "/demandas/*/editar", "/demandas/nova", "/demandas/servicos", "/demandas/servicos/*",
  "/demandas/servicos/*/alteracoes/*", "/demandas/servicos/*/os/*",
  "/hoje", "/hoje/exemplo",
  "/indicadores",
  "/orcamentos", "/orcamentos/*", "/orcamentos/*/itens/*", "/orcamentos/*/itens/novo",
  "/perfil", "/perfil/ajuda",
  "/prospeccao", "/prospeccao/funil", "/prospeccao/leads/*", "/prospeccao/nichos", "/prospeccao/oportunidades",
  "/prospeccao/pesquisar", "/prospeccao/regioes", "/prospeccao/resultados",
  "/treinamentos", "/treinamentos/*", "/treinamentos/*/modulo/*", "/treinamentos/comunicados", "/treinamentos/importar",
  "/treinamentos/novo", "/treinamentos/vendas",
] as const;

/** Telas-mãe preferidas quando a hierarquia do endereço não é a da tela (ex.: o lead pertence ao funil). */
const MAE: Array<[RegExp, string]> = [
  [/^\/prospeccao\/leads\/[^/]+$/, "/prospeccao/funil"],
];

const FIXAS = new Set(PAGINAS.filter((p) => !p.includes("*")));

function existe(caminho: string): boolean {
  if (FIXAS.has(caminho as (typeof PAGINAS)[number])) return true;
  const partes = caminho.split("/");
  return PAGINAS.some((p) => {
    if (!p.includes("*")) return false;
    const q = p.split("/");
    // Um pedaço fixo vence o "*" (ex.: /clientes/novo não é /clientes/<id>), mas aqui só importa se a tela existe
    return q.length === partes.length && q.every((s, i) => s === "*" || s === partes[i]);
  });
}

/** Tela-mãe existente mais próxima; no limite, o Início. */
export function telaMae(pathname: string): string {
  const limpo = pathname.replace(/\/+$/, "") || "/";
  for (const [re, destino] of MAE) if (re.test(limpo)) return destino;
  const partes = limpo.split("/").filter(Boolean);
  for (let n = partes.length - 1; n >= 1; n--) {
    const c = `/${partes.slice(0, n).join("/")}`;
    if (existe(c)) return c;
  }
  return "/";
}

/**
 * Pilha das telas visitadas nesta aba do app (só navegação interna). `registrar` é chamado a cada troca de tela:
 * se a nova tela é a anterior da pilha, foi um "voltar" (desempilha); senão, empilha.
 */
export function registrar(pilha: string[], atual: string): string[] {
  if (pilha[pilha.length - 1] === atual) return pilha;
  if (pilha.length >= 2 && pilha[pilha.length - 2] === atual) return pilha.slice(0, -1);
  return [...pilha, atual].slice(-50);
}
