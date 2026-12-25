/**
 * Responsividade (decisão do Diretor, 09/10/2026): todas as telas devem funcionar em celular e computador.
 * Percorre as telas internas em larguras de celular e tablet e falha se a página tiver rolagem horizontal.
 */
import { expect, test, type Page } from "@playwright/test";

const ADMIN = { email: process.env.TEST_ADMIN_EMAIL!, password: process.env.TEST_ADMIN_PASSWORD! };

const PAGES = [
  "/",
  "/hoje",
  "/perfil",
  "/perfil/ajuda",
  "/indicadores",
  "/clientes",
  "/clientes/novo",
  "/clientes/convites",
  "/clientes/solicitacoes",
  "/demandas",
  "/demandas/nova",
  "/orcamentos",
  "/biblioteca",
  "/biblioteca/novo",
  "/configuracoes",
  "/configuracoes/atividades",
  "/configuracoes/servicos",
  "/configuracoes/parametros",
  "/configuracoes/modelos",
  "/conta",
  "/caixa",
  "/demandas/servicos",
  "/configuracoes/institucional",
  "/prospeccao",
  "/prospeccao/pesquisar?nicho=construcao&raio=50",
  "/prospeccao/funil",
  "/prospeccao/regioes",
  "/prospeccao/nichos",
  "/prospeccao/oportunidades",
  "/prospeccao/resultados",
  "/treinamentos",
];

async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("E-mail").fill(ADMIN.email);
  await page.getByLabel("Senha").fill(ADMIN.password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(new RegExp("/empresa/?$"), { timeout: 30_000 });
}

for (const vp of [
  { name: "celular 360px", width: 360, height: 780 },
  { name: "tablet 768px", width: 768, height: 1024 },
]) {
  test(`sem rolagem horizontal — ${vp.name}`, async ({ browser }) => {
    // V2: mais telas na lista (Hoje, Perfil, Ajuda, Indicadores, Oportunidades, Resultados, Academy)
    test.setTimeout(240_000);
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, locale: "pt-BR" });
    const page = await ctx.newPage();
    await login(page);

    // Inclui a ficha de um cliente e de um serviço existentes
    await page.goto("/clientes?situacao=todos");
    const clientHref = await page.locator('a[href^="/empresa/clientes/"][href*="-"]').first().getAttribute("href");
    await page.goto("/configuracoes/servicos");
    const serviceHref = await page.locator('a[href^="/empresa/configuracoes/servicos/"]').first().getAttribute("href");
    await page.goto("/demandas?grupo=todas");
    const demandHref = await page.locator('ul a[href^="/empresa/demandas/"]:not([href^="/empresa/demandas/servicos"])').first().getAttribute("href");
    await page.goto("/configuracoes/parametros");
    const paramHref = await page.locator('a[href^="/empresa/configuracoes/parametros/"]').first().getAttribute("href");
    await page.goto("/orcamentos");
    const quoteHref = await page.locator('ul a[href^="/empresa/orcamentos/"]').first().getAttribute("href");
    const quoteItemPages = quoteHref ? [`${quoteHref}/itens/novo`] : [];
    await page.goto("/biblioteca?q=AUDDOC010");
    // O ambiente de testes pode não ter o AUDDOC010 carregado: sem documento, a ficha fica de fora (sem travar o teste)
    const libLink = page.locator('ul a[href^="/empresa/biblioteca/"]').first();
    const libHref = (await libLink.count()) ? await libLink.getAttribute("href") : null;

    const problems: string[] = [];
    for (const path of [...PAGES, clientHref, serviceHref, demandHref, paramHref, quoteHref, ...quoteItemPages, libHref].filter(Boolean) as string[]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (overflow > 1) problems.push(`${path}: ${overflow}px`);
    }
    expect(problems, `Telas com rolagem horizontal em ${vp.name}`).toEqual([]);
    await ctx.close();
  });
}
