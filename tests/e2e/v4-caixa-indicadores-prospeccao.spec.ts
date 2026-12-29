/**
 * V4 (29/12/2026, pedidos do Diretor) no ambiente de TESTES (nunca na produção), no celular 390×844:
 *   - Caixa: conta a pagar "todo mês" cadastrada uma vez aparece em Contas e em "Todo mês"; "Pago" em um toque vira
 *     lançamento; previsão de 3 meses; conta a receber avulsa; nada de rolagem lateral;
 *   - Indicadores reformulados: metas com comparação, blocos com a fonte, período em um toque;
 *   - Prospecção → Contatos: a mesma fila do Hoje e o bloco "Prontas com WhatsApp confirmado".
 * Os dados criados são fictícios e marcados [TESTE]. Capturas em E2E_SHOTS_DIR.
 */
import { expect, test, type Page } from "@playwright/test";

const ADMIN = { email: process.env.TEST_ADMIN_EMAIL!, password: process.env.TEST_ADMIN_PASSWORD! };
const SHOTS = process.env.E2E_SHOTS_DIR;
const shot = async (page: Page, name: string) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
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

  test("Caixa: recorrente cadastrada uma vez, Pago em um toque, previsão e a receber", async ({ page }) => {
    test.setTimeout(180_000);
    const tag = Date.now().toString(36);
    const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
    await login(page);
    await page.goto("/empresa/caixa");
    await expect(page.getByTestId("caixa-topo")).toBeVisible();
    expect(await semRolagemLateral(page)).toBeLessThanOrEqual(1);
    await shot(page, "v4-caixa-topo");

    // Conta a pagar de todo mês, vencendo hoje
    await page.getByRole("link", { name: "+ A pagar" }).click();
    const f = page.getByTestId("form-conta-pagar");
    await f.locator('input[name="description"]').fill(`[TESTE] Assinatura ${tag}`);
    await f.locator('input[name="amount"]').fill("110,00");
    await f.locator('input[name="due_on"]').fill(hoje);
    await f.getByTestId("conta-mensal").check();
    await f.getByRole("button", { name: "Salvar conta a pagar" }).click();
    await expect(page.getByText(/Ela vai aparecer em "Contas" todo mês/)).toBeVisible();

    // Aparece em Contas (vence hoje) e em "Todo mês"
    await page.goto("/empresa/caixa");
    const item = page.getByTestId("conta").filter({ hasText: `[TESTE] Assinatura ${tag}` }).first();
    await expect(item).toContainText("Vence hoje");
    await expect(item).toContainText("R$ 110,00");
    await expect(item).toContainText("todo mês");
    await shot(page, "v4-caixa-contas");
    await page.goto("/empresa/caixa?aba=recorrentes");
    await expect(page.getByTestId("recorrente").filter({ hasText: `[TESTE] Assinatura ${tag}` })).toContainText("Todo dia");

    // Previsão: 3 meses
    await page.goto("/empresa/caixa?aba=previsao");
    await expect(page.getByTestId("previsao").locator("article")).toHaveCount(3);
    expect(await semRolagemLateral(page)).toBeLessThanOrEqual(1);
    await shot(page, "v4-caixa-previsao");

    // Pago em um toque: sai de Contas e entra nos Lançamentos do mês
    await page.goto("/empresa/caixa");
    await page.getByTestId("conta").filter({ hasText: `[TESTE] Assinatura ${tag}` }).first().getByRole("button", { name: "Pago" }).click();
    await expect(page.getByTestId("conta").filter({ hasText: `[TESTE] Assinatura ${tag}` }).filter({ hasText: "Vence hoje" })).toHaveCount(0, { timeout: 30_000 });
    await page.goto("/empresa/caixa?aba=lancamentos");
    await expect(page.getByTestId("cash-entries").locator("li", { hasText: `[TESTE] Assinatura ${tag}` })).toContainText("− R$ 110,00");

    // Conta a receber avulsa
    await page.goto("/empresa/caixa?novo=receber");
    const r = page.getByTestId("form-conta-receber");
    await r.locator('input[name="description"]').fill(`[TESTE] Consultoria ${tag}`);
    await r.locator('input[name="amount"]').fill("1.500,00");
    await r.getByRole("button", { name: "Salvar conta a receber" }).click();
    await expect(page.getByText("Conta a receber salva.")).toBeVisible();
    await page.goto("/empresa/caixa");
    const rec = page.getByTestId("conta").filter({ hasText: `[TESTE] Consultoria ${tag}` }).first();
    await expect(rec.getByRole("button", { name: "Recebido" })).toBeVisible();
    // Encerrar a recorrente de teste (para não acumular contas no ambiente de testes)
    await page.goto("/empresa/caixa?aba=recorrentes");
    const rc = page.getByTestId("recorrente").filter({ hasText: `[TESTE] Assinatura ${tag}` });
    await rc.locator("summary", { hasText: "Alterar" }).click();
    await rc.getByRole("button", { name: "Encerrar recorrência" }).click();
    await rc.getByRole("button", { name: "Confirmar" }).click();
    await expect(page.getByTestId("recorrente").filter({ hasText: `[TESTE] Assinatura ${tag}` })).toHaveCount(0, { timeout: 30_000 });
  });

  test("Indicadores: metas com comparação, blocos com a fonte e período em um toque", async ({ page }) => {
    test.setTimeout(120_000);
    await login(page);
    await page.goto("/empresa/indicadores");
    await expect(page.getByTestId("metas")).toBeVisible();
    for (const id of ["kpi-quoted", "kpi-conversion", "kpi-ticket", "kpi-received", "kpi-cash-result", "kpi-open", "kpi-clients", "kpi-demands"])
      await expect(page.getByTestId(id)).toBeVisible();
    await expect(page.getByRole("region", { name: "🎯 Prospecção" })).toBeVisible();
    expect(await semRolagemLateral(page)).toBeLessThanOrEqual(1);
    await shot(page, "v4-indicadores");
    await page.getByTestId("periodo-ano").click();
    await expect(page).toHaveURL(/periodo=ano/);
    await expect(page.getByTestId("metas")).toContainText("Metas (são mensais)");
  });

  test("Prospecção → Contatos: mesma fila do Hoje e empresas prontas com WhatsApp", async ({ page }) => {
    test.setTimeout(120_000);
    await login(page);
    await page.goto("/empresa/prospeccao");
    await expect(page.getByTestId("prontos-whatsapp")).toContainText("Prontas com WhatsApp confirmado");
    await expect(page.getByTestId("contato-a-contato")).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Grupos de chance" })).toHaveCount(0);
    expect(await semRolagemLateral(page)).toBeLessThanOrEqual(1);
    await shot(page, "v4-prospeccao-contatos");
  });
});
