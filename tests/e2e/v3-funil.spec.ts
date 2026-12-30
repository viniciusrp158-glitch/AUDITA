/**
 * V3 — funil sem manutenção (docs/ESPEC_V3_FUNIL_GESTAO.md, 3.2 e 3.4) no ambiente de TESTES (nunca na produção):
 * Prospecção com 3 abas + "Explorar", Funil com chips das fases (celular) e quadro por fase (computador), ficha do lead
 * em ~2 telas do iPhone, "Alguém respondeu?" em 2 toques a partir do Hoje (no exemplo, nada é gravado) e uma resposta
 * real registrada num lead fictício do banco de testes ("Falar depois", que mantém o lead no funil).
 * Capturas em E2E_SHOTS_DIR (ex.: _telas_v3/funil).
 */
import { expect, test, type Locator, type Page } from "@playwright/test";

const ADMIN = { email: process.env.TEST_ADMIN_EMAIL!, password: process.env.TEST_ADMIN_PASSWORD! };
const SHOTS = process.env.E2E_SHOTS_DIR;
const shot = async (page: Page, name: string, fullPage = true) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage });
const semRolagemLateral = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
/** Os cartões cabem na largura da tela (o layout corta o excesso, então a rolagem lateral sozinha não denuncia). */
async function dentroDaTela(page: Page, ...blocos: Locator[]) {
  const largura = page.viewportSize()!.width;
  for (const b of blocos) {
    const caixa = (await b.boundingBox())!;
    expect(caixa.x).toBeGreaterThanOrEqual(-1);
    expect(caixa.x + caixa.width).toBeLessThanOrEqual(largura + 1);
  }
}
const alturaDaPagina = (page: Page) => page.evaluate(() => document.documentElement.scrollHeight);

async function login(page: Page) {
  await page.goto("/empresa/login");
  await page.getByLabel("E-mail").fill(ADMIN.email);
  await page.getByLabel("Senha").fill(ADMIN.password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL(/\/empresa(\/clientes|\/hoje|\/?)$/, { timeout: 60_000 });
}

test.skip(!ADMIN.email, "Defina TEST_ADMIN_* (ambiente de testes)");

test.describe("celular 390×844", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "pt-BR", timezoneId: "America/Sao_Paulo" });

  test("Prospecção: 3 abas e o Explorar com Pesquisar, Regiões e Nichos", async ({ page }) => {
    test.setTimeout(120_000);
    await login(page);
    await page.goto("/empresa/prospeccao");
    const abas = page.getByRole("navigation", { name: "Seções da prospecção" });
    await expect(abas.getByRole("link")).toHaveText(["Contatos", "Funil", "Resultados"]);
    await expect(abas.getByRole("link", { name: "Contatos" })).toHaveAttribute("aria-current", "page");
    // V4 (29/12/2026): Contatos = a mesma fila do Hoje, só com WhatsApp achado no site
    await expect(page.getByRole("region", { name: "Empresas prontas" })).toBeVisible();
    await expect(page.getByTestId("contato-a-contato")).toBeVisible();
    expect(await semRolagemLateral(page)).toBeLessThanOrEqual(1);
    await dentroDaTela(page, page.getByRole("region", { name: "Empresas prontas" }), abas, page.getByRole("button", { name: "Explorar" }));
    await shot(page, "celular-contatos");

    const explorar = page.getByRole("button", { name: "Explorar" });
    await explorar.click();
    const menu = page.getByRole("navigation", { name: "Explorar" });
    await expect(menu.getByRole("link")).toHaveCount(3);
    await expect(menu.getByRole("link", { name: /Pesquisar empresas/ })).toBeVisible();
    await expect(menu.getByRole("link", { name: /Nichos e palavras-chave/ })).toBeVisible();
    expect(await semRolagemLateral(page)).toBeLessThanOrEqual(1);
    await shot(page, "celular-explorar", false);
    await menu.getByRole("link", { name: /Regiões/ }).click();
    await expect(page).toHaveURL(/\/prospeccao\/regioes/);
    await expect(page.getByRole("navigation", { name: "Explorar" })).toHaveCount(0); // fecha ao navegar
    // V4: o endereço antigo das Oportunidades leva para Contatos
    await page.goto("/empresa/prospeccao/oportunidades");
    await expect(page).toHaveURL(/\/prospeccao$/);
    await expect(abas.getByRole("link", { name: "Contatos" })).toHaveAttribute("aria-current", "page");
  });

  test("Funil: Alguém respondeu? no topo, chips das fases e cartões compactos", async ({ page }) => {
    test.setTimeout(120_000);
    await login(page);
    await page.goto("/empresa/prospeccao/funil");
    await expect(page.getByRole("region", { name: "Alguém respondeu?" })).toBeVisible();
    const fases = page.getByRole("navigation", { name: "Fases do funil" });
    await expect(fases.getByRole("link")).toHaveCount(6);
    await expect(page.getByTestId("funil-quadro")).toBeHidden();
    await expect(fases.locator('[aria-current="page"]')).toHaveCount(1);
    expect(await semRolagemLateral(page)).toBeLessThanOrEqual(1);
    await dentroDaTela(page, page.getByRole("region", { name: "Alguém respondeu?" }), page.getByTestId("funil-lista"));
    await shot(page, "celular-funil", false);
    // Busca real (audita.funil_buscar) pelo nome de um dos últimos contatados
    const caixa = page.getByRole("region", { name: "Alguém respondeu?" });
    const primeira = caixa.getByTestId("resposta-sugestoes").getByRole("button").first();
    if (await primeira.count()) {
      const nome = (await primeira.locator("span.truncate").first().innerText()).replace(/^✅/, "").trim();
      const termo = nome.split(/\s+/).find((p) => p.length >= 4) ?? nome;
      await caixa.getByTestId("resposta-busca").fill(termo);
      await expect(caixa.getByText("Encontrados")).toBeVisible({ timeout: 30_000 });
      await expect(caixa.getByTestId("resposta-sugestoes").getByRole("button").filter({ hasText: termo }).first()).toBeVisible();
      await caixa.getByTestId("resposta-busca").fill("zzqqxxyy");
      await expect(caixa.getByText(/Nada encontrado/)).toBeVisible({ timeout: 30_000 });
      await caixa.getByTestId("resposta-busca").fill("");
    }
    await fases.getByRole("link", { name: /Encerrados/ }).click();
    await expect(page).toHaveURL(/fase=encerrados/);
    await expect(page.getByRole("region", { name: "Leads em Encerrados" })).toBeVisible();
    // Link antigo por etapa cai na fase certa
    await page.goto("/empresa/prospeccao/funil?etapa=aguardando_retorno");
    await expect(page.getByRole("region", { name: "Leads em Aguardando" })).toBeVisible();
    const cartoes = page.getByRole("region", { name: "Leads em Aguardando" }).getByRole("link");
    if (await cartoes.count()) await expect(cartoes.first()).toContainText(/Aguardando resposta|Mandar o primeiro WhatsApp|·/);
    await shot(page, "celular-funil-aguardando", false);
  });

  test("Hoje (exemplo): registrar uma resposta em 2 toques, Falar depois e não contatar com confirmação", async ({ page }) => {
    test.setTimeout(120_000);
    await login(page);
    await page.goto("/empresa/hoje/exemplo");
    await expect(page.getByTestId("aviso-exemplo")).toContainText("[TESTE]");
    const caixa = page.getByRole("region", { name: "Alguém respondeu?" });
    await expect(caixa).toBeVisible();
    const sugestoes = caixa.getByTestId("resposta-sugestoes").getByRole("button");
    expect(await sugestoes.count()).toBeGreaterThanOrEqual(3);
    // Toque 1: o lead; toque 2: a resposta
    await sugestoes.nth(0).click();
    const painel = caixa.getByTestId("resposta-lead");
    await expect(painel.getByRole("group", { name: "O que a empresa respondeu" }).getByRole("button")).toHaveText([/Tem interesse/, /Falar depois/, /Não tem interesse/]);
    await shot(page, "celular-hoje-respondeu", false);
    await painel.getByRole("button", { name: /Tem interesse/ }).click();
    await expect(caixa.getByTestId("resposta-aviso")).toContainText("tem interesse");
    await expect(painel.getByRole("button", { name: /Marcar diagnóstico/ })).toBeVisible();
    await painel.getByRole("button", { name: /Marcar diagnóstico/ }).click();
    await expect(caixa.getByTestId("resposta-diagnostico")).toBeVisible();

    // Falar depois: atalhos 1 semana, 1 mês, 3 meses
    await sugestoes.nth(1).click();
    await painel.getByRole("button", { name: /Falar depois/ }).click();
    const depois = caixa.getByTestId("resposta-depois");
    await expect(depois.getByRole("button")).toHaveText([/1 semana/, /1 mês/, /3 meses/, "Salvar", "Voltar"]);
    await depois.getByRole("button", { name: /1 semana/ }).click();
    await expect(caixa.getByTestId("resposta-aviso")).toContainText("Te lembro em");

    // Menu secundário: não contatar pede confirmação
    await sugestoes.nth(2).click();
    await painel.getByText("Outras respostas").click();
    await painel.getByRole("button", { name: /Pediu para não ser contatado/ }).click();
    await expect(painel.getByText(/não recebe mais WhatsApp nem e-mail/)).toBeVisible();
    await painel.getByRole("button", { name: 'Confirmar "não contatar"' }).click();
    await expect(caixa.getByTestId("resposta-aviso")).toContainText("não contatar");

    // Busca sem digitar nada além do nome
    await caixa.getByTestId("resposta-busca").fill("Lambda");
    await expect(sugestoes).toHaveCount(1);
    expect(await semRolagemLateral(page)).toBeLessThanOrEqual(1);
    await dentroDaTela(page, caixa, painel);
    await shot(page, "celular-hoje-exemplo");
  });

  test("Hoje real: Alguém respondeu? e Retornos sem os que só aguardam", async ({ page }) => {
    test.setTimeout(120_000);
    await login(page);
    await page.goto("/empresa/hoje");
    await expect(page.getByRole("region", { name: "Alguém respondeu?" })).toBeVisible();
    const retornos = page.getByRole("region", { name: "Retornos" });
    await expect(retornos).toBeVisible();
    expect(await semRolagemLateral(page)).toBeLessThanOrEqual(1);
    await shot(page, "celular-hoje");
  });

  test("Lead: cabe em ~2 telas, próximo passo e resposta real num lead fictício", async ({ page }) => {
    test.setTimeout(180_000);
    await login(page);
    // Um lead fictício do banco de testes ainda no funil (Conversando ou, se não houver, Aguardando)
    let href: string | null = null;
    for (const fase of ["conversando", "aguardando"]) {
      await page.goto(`/empresa/prospeccao/funil?fase=${fase}`);
      const link = page.getByTestId("funil-lista").getByRole("link").filter({ hasText: "TESTE" }).first();
      if (await link.count()) {
        href = await link.getAttribute("href");
        break;
      }
    }
    test.skip(!href, "Nenhum lead fictício em Conversando ou Aguardando no ambiente de testes");
    await page.goto(href!);

    const principal = page.getByTestId("lead-principal");
    await expect(principal.getByRole("heading", { level: 1 })).toContainText("TESTE");
    const acoes = principal.getByRole("group", { name: "Ações rápidas" });
    await expect(acoes.getByRole("link", { name: "Ver no mapa" })).toHaveAttribute("href", /google\.com\/maps/);
    const wa = acoes.getByRole("link", { name: "Abrir no WhatsApp" });
    if (await wa.count()) await expect(wa).toHaveAttribute("href", /^https:\/\/wa\.me\/55\d{10,11}\?text=/);
    await expect(page.getByTestId("lead-proximo-passo")).toBeVisible();
    await expect(page.getByRole("group", { name: "Ações rápidas" })).toHaveCount(1); // sem a barra fixa antiga
    // "Dados da empresa" começa recolhido no celular; a ficha cabe em ~2 telas do iPhone
    await expect(page.getByLabel("Canal")).toBeHidden();
    expect(await alturaDaPagina(page)).toBeLessThanOrEqual(844 * 2.5);
    expect(await semRolagemLateral(page)).toBeLessThanOrEqual(1);
    await dentroDaTela(page, principal, page.getByTestId("lead-proximo-passo"), page.getByRole("region", { name: "A empresa respondeu?" }), page.getByTestId("lead-historico"));
    await shot(page, "celular-lead");

    const resposta = page.getByRole("region", { name: "A empresa respondeu?" });
    await resposta.getByRole("button", { name: /Falar depois/ }).click();
    await resposta.getByRole("button", { name: /1 semana/ }).click();
    await expect(resposta.getByTestId("resposta-aviso")).toContainText("Combinado", { timeout: 30_000 });
    await page.reload();
    await expect(page.getByTestId("lead-fase")).toContainText("Conversando");
    await expect(page.getByTestId("lead-proximo-passo")).toContainText("Falar depois (a empresa pediu)");
    await expect(page.getByTestId("lead-historico")).toContainText("Pediu contato depois");
    await shot(page, "celular-lead-depois");

    await page.getByText("Dados da empresa").click();
    await expect(page.getByLabel("Canal")).toBeVisible();
    expect(await semRolagemLateral(page)).toBeLessThanOrEqual(1);
    await dentroDaTela(page, page.getByLabel("Canal"), page.getByRole("button", { name: "Registrar", exact: true }));
  });
});

test.describe("computador 1440×900", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("Funil em quadro por fase, abas e ficha com os dados abertos", async ({ page }) => {
    test.setTimeout(150_000);
    await login(page);
    await page.goto("/empresa/prospeccao/funil");
    await expect(page.getByRole("navigation", { name: "Seções da prospecção" }).getByRole("link", { name: "Funil" })).toHaveAttribute("aria-current", "page");
    const quadro = page.getByTestId("funil-quadro");
    await expect(quadro).toBeVisible();
    for (const f of ["Aguardando", "Conversando", "Diagnóstico", "Proposta", "Cliente", "Encerrados"]) await expect(quadro.getByRole("region", { name: f, exact: true })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Fases do funil" })).toBeHidden();
    await expect(page.getByRole("region", { name: "Alguém respondeu?" })).toBeVisible();
    await shot(page, "computador-funil", false);

    const lead = quadro.locator("section li a").first();
    test.skip(!(await lead.count()), "Funil vazio no ambiente de testes");
    await lead.click();
    await expect(page.getByTestId("lead-principal")).toBeVisible();
    await expect(page.getByLabel("Canal").or(page.getByText(/o contato pelo sistema está bloqueado/))).toBeVisible(); // aberto no computador
    await shot(page, "computador-lead", false);

    await page.goto("/empresa/prospeccao");
    await page.getByRole("button", { name: "Explorar" }).click();
    await expect(page.getByRole("navigation", { name: "Explorar" }).getByRole("link")).toHaveCount(3);
    await shot(page, "computador-contatos", false);
  });
});
