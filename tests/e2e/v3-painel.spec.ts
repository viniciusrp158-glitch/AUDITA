/**
 * V3 — Painel de metas da prospecção (docs/ESPEC_V3_FUNIL_GESTAO.md, seção 4): aba Resultados em uma tela no iPhone
 * (390×844), com anel de clientes do mês, "o que melhorar", funil do mês, semana × meta e "para chegar a 1 cliente/mês";
 * tema claro e escuro; computador; detalhes por período (AUDDOC020 RP-13) a um toque; links antigos com período; cartão
 * do Início só para o administrador. Ambiente de TESTES; nada é gravado (só leitura).
 */
import { devices, expect, test, type Page } from "@playwright/test";

const ADMIN = { email: process.env.TEST_ADMIN_EMAIL!, password: process.env.TEST_ADMIN_PASSWORD! };
const OPER = { email: process.env.TEST_OPERADOR_EMAIL!, password: process.env.TEST_OPERADOR_PASSWORD! };
const SHOTS = process.env.E2E_SHOTS_DIR ?? "_telas_v3/painel";
const shot = (page: Page, name: string, fullPage = false) => page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage });
const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
const DARK_BG = "rgb(8, 23, 42)";

// iPhone 13 no Chromium do projeto (o perfil do aparelho pediria o WebKit)
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const { defaultBrowserType, ...IPHONE } = devices["iPhone 13"];

async function login(page: Page, who: { email: string; password: string }) {
  await page.goto("/empresa/login");
  await page.getByLabel("E-mail").fill(who.email);
  await page.getByLabel("Senha").fill(who.password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL(/\/empresa(\/clientes|\/?)$/, { timeout: 60_000 });
}

/** Os cinco blocos do painel, com números (ou "sem dados") — nunca vazios. */
async function conferePainel(page: Page) {
  const painel = page.getByTestId("painel-resultados");
  await expect(painel).toBeVisible();
  await expect(page.getByRole("heading", { name: "Resultados", exact: true })).toBeVisible();
  // 1. Anel com texto alternativo por extenso
  const anel = page.getByRole("img", { name: /^Clientes no mês: [a-zà-ú ]+ de um\./ });
  await expect(anel).toBeVisible();
  await expect(page.getByRole("heading", { name: /Clientes no mês: \d+ de 1/ })).toBeVisible();
  // 5. O que melhorar: uma frase
  await expect(page.getByTestId("frase-melhorar")).toHaveText(/\S.{10,}\./);
  // 2. Funil do mês: cinco etapas na ordem, com número e taxa (ou "—" sem base)
  const funil = page.getByRole("list", { name: "Funil do mês" });
  await expect(funil.getByRole("listitem")).toHaveCount(5);
  for (const [i, k] of ["contatos", "respostas", "diagnosticos", "propostas", "clientes"].entries()) {
    await expect(page.getByTestId(`funil-${k}-valor`)).toHaveText(/^\d[\d.]*$/);
    if (i > 0) await expect(page.getByTestId(`funil-${k}-taxa`)).toHaveText(/^(—|\d{1,3}%)$/);
  }
  await expect(funil.getByText(/^Contatos: [a-zà-ú ]+\.$/)).toHaveCount(1); // leitor de tela, por extenso
  // 3. Semana: feitos × meta (dias úteis × 20) e semáforo com rótulo
  await expect(page.getByTestId("semana-contatos")).toHaveText(/^\d[\d.]* de \d[\d.]*$/);
  await expect(page.getByTestId("semaforo")).toHaveText(/No ritmo|Um pouco atrás|Atrasado|Semana começando|Semana sem dias úteis/);
  await expect(page.getByRole("img", { name: /^Semana: .+ contatos de .+Situação: / })).toBeVisible();
  // 4. Para chegar a 1 cliente/mês: número calculado ou "ainda sem dados" (nunca taxa inventada)
  const chegar = page.getByTestId("bloco-chegar");
  await expect(chegar.getByRole("heading", { name: "Para 1 cliente/mês" })).toBeVisible();
  await expect(chegar.getByText(/^(Ainda sem dados para calcular|\d[\d.]*)$/)).toBeVisible();
}

test.skip(!ADMIN.email || !OPER.email, "Defina TEST_ADMIN_* e TEST_OPERADOR_* (ambiente de testes)");

test("celular (390×844): o painel cabe na tela, sem rolagem lateral, no claro e no escuro; cartão no Início", async ({ browser }) => {
  test.setTimeout(240_000);
  for (const scheme of ["light", "dark"] as const) {
    const ctx = await browser.newContext({ ...IPHONE, locale: "pt-BR", timezoneId: "America/Sao_Paulo", colorScheme: scheme });
    const page = await ctx.newPage();
    await login(page, ADMIN);

    // Cartão resumido no Início (administrador): mini-anel, frase e link para os Resultados
    const cartao = page.getByTestId("cartao-painel");
    await expect(cartao).toBeVisible();
    await expect(cartao).toContainText(/Clientes no mês: \d+ de 1/);
    await expect(cartao).toHaveAttribute("href", "/empresa/prospeccao/resultados");
    await cartao.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await shot(page, `inicio-cartao-celular-${scheme === "light" ? "claro" : "escuro"}`);

    await cartao.click();
    await expect(page).toHaveURL(/\/empresa\/prospeccao\/resultados$/);
    await page.waitForLoadState("networkidle");
    await conferePainel(page);
    expect(await noOverflow(page), "rolagem horizontal").toBe(true);
    if (scheme === "dark") {
      const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
      expect(bg, "tema escuro (conta de teste no tema Automático)").toBe(DARK_BG);
    }

    // "Sem rolagem extensa": os cinco blocos terminam até 1,1 tela, descontada a faixa "ambiente de desenvolvimento"
    // (que não existe na produção); a base de 90 dias fica só no computador
    const banner = page.getByRole("status").filter({ hasText: /^AMBIENTE DE DESENVOLVIMENTO/ });
    const faixa = (await banner.count()) ? ((await banner.first().boundingBox())?.height ?? 0) : 0;
    expect(faixa, "altura da faixa do ambiente").toBeLessThan(80);
    const fim = await page.getByTestId("bloco-chegar").evaluate((el) => el.getBoundingClientRect().bottom + window.scrollY);
    const melhorar = await page.getByTestId("bloco-melhorar").evaluate((el) => el.getBoundingClientRect().bottom);
    expect(melhorar, "'O que melhorar' visível sem rolar").toBeLessThan(844);
    expect(fim - faixa, "painel em até 1,1 tela").toBeLessThan(844 * 1.1);
    await expect(page.getByTestId("funil-90")).toBeHidden();
    await shot(page, `resultados-celular-${scheme === "light" ? "claro" : "escuro"}`);
    await shot(page, `resultados-celular-${scheme === "light" ? "claro" : "escuro"}-inteira`, true);

    // "Como contamos" recolhido: abre com as definições
    await page.getByText("Como contamos").click();
    await expect(page.getByTestId("como-contamos").getByText(/e-mails\s+automáticos/)).toBeVisible();
    await ctx.close();
  }
});

test("computador: painel em duas colunas, detalhes a um toque e links antigos com período", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1366, height: 900 });
  await login(page, ADMIN);
  await page.goto("/empresa/prospeccao");
  await page.getByRole("navigation", { name: "Seções da prospecção" }).getByRole("link", { name: "Resultados" }).click();
  await expect(page).toHaveURL(/\/empresa\/prospeccao\/resultados$/);
  await page.waitForLoadState("networkidle");
  await conferePainel(page);
  // Funil ao lado do anel (duas colunas)
  const anel = await page.getByTestId("bloco-clientes").boundingBox();
  const funil = await page.getByTestId("bloco-funil").boundingBox();
  expect(funil!.x).toBeGreaterThan(anel!.x + anel!.width - 1);
  // No computador, a base dos últimos 90 dias aparece no espaço ao lado (no celular fica oculta)
  await expect(page.getByTestId("funil-90")).toBeVisible();
  await expect(page.getByRole("list", { name: "Funil dos últimos 90 dias" }).getByRole("listitem")).toHaveCount(5);
  await shot(page, "resultados-computador");

  // Detalhes (AUDDOC020 RP-13): período, indicadores, tabelas e CSV continuam
  await page.getByTestId("ver-detalhes").click();
  await expect(page).toHaveURL(/\/resultados\?periodo=30$/);
  await expect(page.getByRole("heading", { name: "Detalhes dos resultados" })).toBeVisible();
  await expect(page).toHaveTitle(/Detalhes dos resultados/);
  // A aba "Resultados" continua marcada nos detalhes
  await expect(page.getByRole("navigation", { name: "Seções da prospecção" }).getByRole("link", { name: "Resultados" })).toHaveAttribute("aria-current", "page");
  const periodo = page.getByRole("navigation", { name: "Período" });
  await expect(periodo.getByRole("link", { name: "30 dias" })).toHaveAttribute("aria-current", "page");
  await periodo.getByRole("link", { name: "Desde o início" }).click();
  await expect(page).toHaveURL(/resultados\?periodo=tudo/);
  await expect(page.getByRole("region", { name: "Indicadores" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Conversão por etapa" })).toBeVisible();
  await expect(page.getByRole("table", { name: "Resultados por canal" })).toBeVisible();
  await shot(page, "detalhes-computador");
  const csv = await page.request.get("/empresa/prospeccao/resultados/exportar?periodo=tudo");
  expect(csv.status()).toBe(200);
  await page.getByTestId("voltar-painel").click();
  await expect(page).toHaveURL(/\/empresa\/prospeccao\/resultados$/);
  await expect(page.getByTestId("painel-resultados")).toBeVisible();

  // Link antigo com período continua abrindo os detalhes daquele período
  await page.goto("/empresa/prospeccao/resultados?periodo=7");
  await expect(page.getByRole("navigation", { name: "Período" }).getByRole("link", { name: "7 dias" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("painel-resultados")).toHaveCount(0);
});

test("operador vê o painel na Prospecção (não tem o Início do administrador)", async ({ browser }) => {
  test.setTimeout(120_000);
  const ctx = await browser.newContext({ ...IPHONE, locale: "pt-BR", timezoneId: "America/Sao_Paulo" });
  const page = await ctx.newPage();
  await login(page, OPER);
  await page.goto("/empresa/prospeccao/resultados");
  await page.waitForLoadState("networkidle");
  await conferePainel(page);
  expect(await noOverflow(page), "rolagem horizontal").toBe(true);
  await shot(page, "resultados-celular-operador");
  await ctx.close();
});
