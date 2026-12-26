/**
 * V2 — aplicativo no celular (docs/ESPEC_APP_CELULAR_E_ROBOS.md, onda 1): Início com círculos, carrossel e "Continue de
 * onde parou"; barra inferior flutuante; tela Hoje; Perfil com tema Automático/Claro/Escuro e todos os módulos; e o
 * computador com o menu lateral. iPhone 13 (390×844). Ambiente de TESTES; só o tema da conta de teste é alterado e
 * devolvido ao valor inicial no fim.
 */
import { devices, expect, test, type Page } from "@playwright/test";

const ADMIN = { email: process.env.TEST_ADMIN_EMAIL!, password: process.env.TEST_ADMIN_PASSWORD! };
const OPER = { email: process.env.TEST_OPERADOR_EMAIL!, password: process.env.TEST_OPERADOR_PASSWORD! };
const SHOTS = process.env.E2E_SHOTS_DIR;
const shot = async (page: Page, name: string) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png` });
const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
const theme = (page: Page) => page.evaluate(() => document.documentElement.dataset.theme);
const bodyBg = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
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

async function pickTheme(page: Page, value: "auto" | "claro" | "escuro") {
  // No celular o menu lateral (com o seu seletor compacto) fica oculto: usa o seletor visível da página
  const radio = page.getByTestId("theme-toggle").filter({ visible: true }).first().getByTestId(`theme-${value}`);
  if ((await radio.getAttribute("aria-checked")) === "true") return;
  const saved = page.waitForResponse((r) => r.request().method() === "POST" && r.status() === 200);
  await radio.click();
  await saved;
  await expect.poll(() => theme(page)).toBe(value);
}

test.skip(!ADMIN.email || !OPER.email, "Defina TEST_ADMIN_* e TEST_OPERADOR_* (ambiente de testes)");

test.describe("iPhone 13", () => {
  test.use({ ...IPHONE, locale: "pt-BR", timezoneId: "America/Sao_Paulo" });

  test("Início, Continue de onde parou, Hoje e Perfil pela barra inferior", async ({ page }) => {
    test.setTimeout(240_000);
    await login(page, ADMIN);

    // Início: saudação com o primeiro nome, 4 círculos, carrossel e barra inferior com Início ativo
    await expect(page.getByTestId("saudacao")).toHaveText(/^(Bom dia|Boa tarde|Boa noite), \S+/);
    const circles = page.getByRole("navigation", { name: "Acesso rápido" });
    for (const name of ["Prospectar", "Clientes", "Orçamentos", "Demandas"]) await expect(circles.getByRole("link", { name })).toBeVisible();
    for (const id of ["slide-hoje", "slide-academy", "slide-biblioteca", "slide-caixa", "slide-indicadores"]) await expect(page.getByTestId(id)).toBeAttached();
    const bar = page.getByRole("navigation", { name: "Atalhos" });
    await expect(bar).toBeVisible();
    for (const name of ["Início", "Hoje", "Prospectar", "Perfil"]) {
      const tab = bar.getByRole("link", { name: new RegExp(`^${name}`) });
      await expect(tab).toBeVisible();
      expect((await tab.boundingBox())!.height, `toque de ${name}`).toBeGreaterThanOrEqual(44);
    }
    await expect(bar.getByRole("link", { name: /^Início/ })).toHaveAttribute("aria-current", "page");
    // Barra flutuante dentro da tela (acima da área segura)
    const bb = (await bar.boundingBox())!;
    expect(bb.y + bb.height).toBeLessThanOrEqual(844);
    expect(await noOverflow(page)).toBe(true);
    await shot(page, "v2-inicio");

    // Continue de onde parou: a ficha visitada aparece no Início (guardado só no aparelho)
    await page.goto("/empresa/clientes");
    const first = page.getByRole("list", { name: "Clientes" }).getByRole("link").first();
    const code = (await first.locator("span.font-mono").first().innerText()).trim();
    await first.click();
    await page.waitForURL(/\/clientes\/[0-9a-f-]{36}/);
    await expect(page.getByRole("button", { name: "Voltar" })).toBeVisible();
    await bar.getByRole("link", { name: /^Início/ }).click();
    await expect(page).toHaveURL(/\/empresa\/?$/);
    await expect(page.getByTestId("continue-list")).toContainText(code);

    // Hoje: anel de progresso, "Por onde começar", seções com contador e rodapé dos robôs
    await bar.getByRole("link", { name: /^Hoje/ }).click();
    await expect(page).toHaveURL(/\/empresa\/hoje/);
    await expect(bar.getByRole("link", { name: /^Hoje/ })).toHaveAttribute("aria-current", "page");
    await expect(page.getByTestId("anel-progresso")).toBeVisible();
    const start = page.getByTestId("por-onde-comecar");
    await expect(start).toBeVisible();
    await expect(start.getByRole("link").first()).toBeVisible();
    await expect(page.getByTestId("meu-dia").getByTestId("contador").first()).toBeVisible();
    await expect(page.getByTestId("robos-rodape")).toBeVisible();
    expect(await noOverflow(page)).toBe(true);
    await shot(page, "v2-hoje");

    // Perfil: notificações no topo, cartões grandes, todos os módulos e sair
    await bar.getByRole("link", { name: /^Perfil/ }).click();
    await expect(page).toHaveURL(/\/empresa\/perfil/);
    await expect(page.getByTestId("perfil-nome")).toBeVisible();
    await expect(page.getByTestId("notificacoes")).toHaveAttribute("data-estado", "instalar");
    const mods = page.getByTestId("todos-modulos");
    for (const name of ["Clientes", "Demandas", "Orçamentos", "Caixa", "Biblioteca", "Configurações", "Indicadores"]) await expect(mods.getByRole("link", { name })).toBeVisible();
    await expect(page.getByRole("button", { name: "Sair da conta" })).toBeVisible();
    expect(await noOverflow(page)).toBe(true);
    await shot(page, "v2-perfil");
  });

  test("tema: Escuro fica salvo, Automático segue o aparelho e volta ao valor inicial", async ({ page }) => {
    test.setTimeout(180_000);
    await login(page, ADMIN);
    await page.goto("/empresa/perfil");
    const inicial = ((await theme(page)) ?? "auto") as "auto" | "claro" | "escuro";
    await expect(page.getByTestId("theme-toggle").filter({ visible: true }).first().getByRole("radio")).toHaveCount(3);

    await pickTheme(page, "escuro");
    expect(await bodyBg(page)).toBe(DARK_BG);
    await page.reload();
    // Sem piscar: o servidor já entrega a página no tema escolhido
    expect(await theme(page)).toBe("escuro");
    await shot(page, "v2-perfil-escuro");

    await pickTheme(page, "auto");
    await page.emulateMedia({ colorScheme: "light" });
    await expect.poll(() => bodyBg(page)).not.toBe(DARK_BG);
    await page.emulateMedia({ colorScheme: "dark" });
    await expect.poll(() => bodyBg(page)).toBe(DARK_BG);

    await pickTheme(page, inicial);
  });

  test("operador: barra com Clientes, Hoje, Prospectar e Perfil", async ({ page }) => {
    test.setTimeout(120_000);
    await login(page, OPER);
    const bar = page.getByRole("navigation", { name: "Atalhos" });
    for (const name of ["Clientes", "Hoje", "Prospectar", "Perfil"]) await expect(bar.getByRole("link", { name: new RegExp(`^${name}`) })).toBeVisible();
    await expect(bar.getByRole("link", { name: /^Início/ })).toHaveCount(0);
    await page.goto("/empresa/perfil");
    const mods = page.getByTestId("todos-modulos");
    await expect(mods.getByRole("link", { name: "Clientes" })).toBeVisible();
    for (const hidden of ["Caixa", "Configurações", "Indicadores"]) await expect(mods.getByRole("link", { name: hidden })).toHaveCount(0);
  });
});

test("computador: menu lateral no estilo novo, sem a barra inferior", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page, ADMIN);
  const menu = page.getByRole("complementary", { name: "Menu principal" });
  await expect(menu).toBeVisible();
  // (o Hoje pode trazer o número de pendências junto do nome)
  for (const name of ["Início", "Hoje", "Indicadores", "Clientes", "Configurações"]) await expect(menu.getByRole("link", { name: new RegExp(`^${name}( \\d+)?$`) })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Atalhos", exact: true })).toBeHidden();
  await expect(page.getByTestId("user-box").getByTestId("theme-toggle")).toBeVisible();
  await menu.getByRole("link", { name: "Indicadores", exact: true }).click();
  await expect(page).toHaveURL(/\/empresa\/indicadores/);
  await expect(page.getByTestId("kpi-clients")).toBeVisible();
  await shot(page, "v2-computador");
});
