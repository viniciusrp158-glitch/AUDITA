/**
 * V3 — fila do dia com reposição (decisão do Diretor, 26/12/2026) no ambiente de TESTES (nunca na produção).
 * Hoje de exemplo (/hoje/exemplo, dados fictícios "[TESTE]", nada é gravado): "Sem WhatsApp" não conta no x/20 e abre
 * uma vaga — entra outra empresa, marcada como reposição; sem mais reservas, a tela avisa. Resultados: bloco
 * "Qualidade da fila" com os números reais do banco de testes, no celular e no computador. Capturas em E2E_SHOTS_DIR.
 */
import { expect, test, type Page } from "@playwright/test";

const ADMIN = { email: process.env.TEST_ADMIN_EMAIL!, password: process.env.TEST_ADMIN_PASSWORD! };
const SHOTS = process.env.E2E_SHOTS_DIR;
const shot = async (page: Page, name: string, fullPage = false) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage });
const semRolagemLateral = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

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

  test("Hoje (exemplo): sem WhatsApp não conta no x/20 e entra outra empresa; sem reservas, avisa", async ({ page }) => {
    test.setTimeout(120_000);
    await login(page);
    await page.goto("/empresa/hoje/exemplo");
    await expect(page.getByTestId("aviso-exemplo")).toContainText("[TESTE]");
    // Anel: x = envios reais (2 enviados no exemplo; o pulado não conta)
    await expect(page.getByTestId("anel-progresso")).toHaveAttribute("aria-label", "2 de 20 contatos hoje");
    const fila = page.getByTestId("contato-a-contato");
    const progresso = fila.getByTestId("fila-progresso");
    const empresa = fila.getByTestId("contato-empresa");
    await expect(progresso).toHaveText("2/20");
    await expect(empresa).toHaveText("[TESTE] Transportes Gama");

    await fila.getByRole("button", { name: /Sem WhatsApp/ }).click();
    await fila.getByRole("button", { name: /Confirmar/ }).click(); // segundo toque
    await expect(fila.getByTestId("fila-aviso")).toContainText("Entrou outra empresa na fila");
    await expect(progresso).toHaveText("2/20"); // não conta
    await expect(empresa).toHaveText("[TESTE] Ferragens Mu");
    await expect(fila.getByTestId("contato-reposicao")).toBeVisible();
    expect(await semRolagemLateral(page)).toBeLessThanOrEqual(1);
    await fila.scrollIntoViewIfNeeded();
    await shot(page, "v3-fila-reposicao");

    await fila.getByRole("button", { name: /Sem WhatsApp/ }).click();
    await fila.getByRole("button", { name: /Confirmar/ }).click(); // segundo toque
    await expect(empresa).toHaveText("[TESTE] Madeireira Nu");
    await fila.getByRole("button", { name: /Sem WhatsApp/ }).click();
    await fila.getByRole("button", { name: /Confirmar/ }).click(); // segundo toque
    await expect(fila.getByTestId("fila-aviso")).toContainText("Sem mais empresas para repor hoje");
    await expect(progresso).toHaveText("2/20");
    await expect(empresa).toHaveText("[TESTE] Auto Center Delta");

    // Envio real conta
    await fila.getByRole("button", { name: /Enviei/ }).click();
    await expect(progresso).toHaveText("3/20");
    await expect(progresso).toHaveAttribute("aria-label", "3 de 20 envios hoje");
  });

  test("Resultados: Qualidade da fila com mês e 90 dias, sem rolagem lateral", async ({ page }) => {
    test.setTimeout(120_000);
    await login(page);
    await page.goto("/empresa/prospeccao/resultados");
    const bloco = page.getByTestId("bloco-fila");
    await expect(bloco).toBeVisible();
    await expect(bloco.getByRole("heading", { name: "Qualidade da fila" })).toBeVisible();
    for (const r of ["Oferecidas na fila", "Envios reais", "Sem WhatsApp", "Pulados", "Não contatar", "Reposições"]) {
      await expect(bloco.getByRole("rowheader", { name: r })).toBeVisible();
    }
    await expect(bloco.getByRole("columnheader", { name: "Mês" })).toBeVisible();
    await expect(bloco.getByRole("columnheader", { name: "90 dias" })).toBeVisible();
    await expect(bloco.getByTestId("fila-oferecidas").locator("td").first()).toHaveText(/^\d[\d.]*$/);
    expect(await semRolagemLateral(page)).toBeLessThanOrEqual(1);
    await bloco.scrollIntoViewIfNeeded();
    await shot(page, "v3-fila-resultados-celular");
  });
});

test.describe("computador 1440×900", () => {
  test.use({ viewport: { width: 1440, height: 900 }, locale: "pt-BR", timezoneId: "America/Sao_Paulo" });

  test("Resultados e Hoje (exemplo) no computador", async ({ page }) => {
    test.setTimeout(120_000);
    await login(page);
    await page.goto("/empresa/prospeccao/resultados");
    await expect(page.getByTestId("bloco-fila")).toBeVisible();
    expect(await semRolagemLateral(page)).toBeLessThanOrEqual(1);
    await shot(page, "v3-fila-resultados-computador", true);
    await page.goto("/empresa/hoje/exemplo");
    const fila = page.getByTestId("contato-a-contato");
    await fila.getByRole("button", { name: /Sem WhatsApp/ }).click();
    await fila.getByRole("button", { name: /Confirmar/ }).click(); // segundo toque
    await expect(fila.getByTestId("contato-reposicao")).toBeVisible();
    await expect(fila.getByTestId("fila-progresso")).toHaveText("2/20");
  });
});
