/**
 * V2, onda 2 — tela Hoje com getHoje() (R1), contato a contato, aprovação de textos e notificações no Perfil.
 * Ambiente de TESTES. A fila e os textos reais dependem da migração R1 e do robô no ambiente; o fluxo de toque
 * (marcar, seguir para o próximo, aprovar, pedir ajuste) é testado em /hoje/exemplo, com dados fictícios "[TESTE]"
 * que não são gravados. Nada aqui aprova texto real nem marca contato real.
 */
import { devices, expect, test, type Page } from "@playwright/test";

const ADMIN = { email: process.env.TEST_ADMIN_EMAIL!, password: process.env.TEST_ADMIN_PASSWORD! };
const OPER = { email: process.env.TEST_OPERADOR_EMAIL!, password: process.env.TEST_OPERADOR_PASSWORD! };
const SHOTS = process.env.E2E_SHOTS_DIR;
const shot = async (page: Page, name: string, fullPage = false) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage });

async function login(page: Page, who: { email: string; password: string }) {
  await page.goto("/empresa/login");
  await page.getByLabel("E-mail").fill(who.email);
  await page.getByLabel("Senha").fill(who.password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL(/\/empresa(\/clientes|\/?)$/);
}
const semRolagemLateral = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

// eslint-disable-next-line @typescript-eslint/no-unused-vars
const { defaultBrowserType, ...IPHONE } = devices["iPhone 13"];

test.describe("iPhone 13", () => {
  test.use({ ...IPHONE, locale: "pt-BR", timezoneId: "America/Sao_Paulo" });

  test("Hoje real: anel, Por onde começar, fila, blocos e rodapé dos robôs (admin)", async ({ page }) => {
    test.setTimeout(90_000);
    await login(page, ADMIN);
    await page.goto("/empresa/hoje");
    await expect(page.getByTestId("anel-progresso")).toBeVisible();
    await expect(page.getByTestId("anel-progresso")).toHaveAttribute("aria-label", /de 20 contatos hoje/);
    const comecar = page.getByTestId("por-onde-comecar");
    await expect(comecar).toBeVisible();
    await expect(comecar.getByRole("link")).toBeVisible();
    await expect(page.getByTestId("contato-a-contato")).toBeVisible();
    await expect(page.getByTestId("contato-atual").or(page.getByTestId("fila-vazia"))).toBeVisible();
    for (const nome of ["Retornos", "Demandas", "Propostas"]) await expect(page.getByRole("region", { name: nome })).toBeVisible();
    const robos = page.getByTestId("robos-rodape");
    await expect(robos).toBeVisible();
    expect(["verde", "amarelo", "vermelho"]).toContain(await robos.getAttribute("data-cor"));
    // Textos reais aguardando (se houver): só confere os botões, sem aprovar
    const textos = page.getByTestId("texto-aprovar");
    if (await textos.count()) await expect(textos.first().getByRole("button", { name: "Aprovar" })).toBeVisible();
    expect(await semRolagemLateral(page)).toBeLessThanOrEqual(1);
    await shot(page, "v2-hoje");
  });

  test("contato a contato no exemplo: WhatsApp pronto, resultado em 1 toque e segue para o próximo", async ({ page }) => {
    test.setTimeout(90_000);
    await login(page, ADMIN);
    await page.goto("/empresa/hoje/exemplo");
    await expect(page.getByTestId("aviso-exemplo")).toContainText("[TESTE]");
    const fila = page.getByTestId("contato-a-contato");
    await expect(fila.getByTestId("fila-progresso")).toHaveText("2/20");
    const empresa = fila.getByTestId("contato-empresa");
    await expect(empresa).toHaveText("[TESTE] Transportes Gama");
    await expect(fila.getByTestId("abrir-whatsapp")).toHaveAttribute("href", /^https:\/\/wa\.me\/55\d+\?text=/);
    await fila.getByText("Ver a mensagem pronta").click();
    await expect(fila.getByTestId("contato-mensagem")).toContainText("Transportes Gama");
    // botões grandes o bastante para o polegar
    const enviei = fila.getByRole("button", { name: /Enviei/ });
    expect((await enviei.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await fila.scrollIntoViewIfNeeded();
    await shot(page, "v2-contato-a-contato");

    await enviei.click();
    await expect(fila.getByTestId("fila-aviso")).toContainText("Registrado");
    await expect(fila.getByTestId("fila-progresso")).toHaveText("3/20");
    await expect(empresa).toHaveText("[TESTE] Auto Center Delta");

    // "Não contatar" pede confirmação
    await fila.getByRole("button", { name: /Não contatar/ }).click();
    await expect(fila.getByTestId("fila-progresso")).toHaveText("3/20");
    await fila.getByRole("button", { name: /Confirmar/ }).click();
    await expect(fila.getByTestId("fila-aviso")).toContainText("não será mais contatada");
    await expect(fila.getByTestId("fila-progresso")).toHaveText("4/20");

    // Pular: vai para o fim; escolher outro da lista "A seguir"
    await fila.getByRole("button", { name: /Pular/ }).click();
    await expect(fila.getByTestId("fila-aviso")).toContainText("Pulado");
    await expect(empresa).toHaveText("[TESTE] Usinagem Eta");
    await fila.getByRole("button", { name: /Posto Épsilon/ }).click();
    await expect(empresa).toHaveText("[TESTE] Posto Épsilon");
    expect(await semRolagemLateral(page)).toBeLessThanOrEqual(1);
  });

  test("aprovação de textos no exemplo: Aprovar trava o texto; Pedir ajuste exige observação", async ({ page }) => {
    test.setTimeout(90_000);
    await login(page, ADMIN);
    await page.goto("/empresa/hoje/exemplo");
    const precisa = page.getByRole("region", { name: "Precisa de você" });
    const [whats, email] = [precisa.getByTestId("texto-aprovar").nth(0), precisa.getByTestId("texto-aprovar").nth(1)];
    await expect(whats.getByTestId("texto-exemplo")).toContainText("Metalúrgica Exemplo");
    await expect(whats.getByTestId("texto-exemplo")).not.toContainText("{empresa}");
    await expect(email.getByTestId("texto-exemplo")).toContainText("Assunto:");
    await whats.scrollIntoViewIfNeeded();
    await shot(page, "v2-aprovacao");

    await email.getByRole("button", { name: "Pedir ajuste" }).click();
    const enviar = email.getByRole("button", { name: "Enviar pedido" });
    await expect(enviar).toBeDisabled();
    await email.getByLabel("O que mudar?").fill("ok");
    await expect(enviar).toBeDisabled();
    await email.getByLabel("O que mudar?").fill("[TESTE] mais curto, sem lista");
    await enviar.click();
    await expect(email).toHaveAttribute("data-estado", "ajuste_pedido");
    await expect(email).toContainText("Ajuste pedido");

    await whats.getByRole("button", { name: "Aprovar" }).click();
    await expect(whats).toHaveAttribute("data-estado", "aprovado");
    await expect(whats.getByRole("button")).toHaveCount(0); // aprovado não se edita
    // lembrete: "Feito"
    const lembrete = precisa.getByTestId("item-lembrete");
    await lembrete.getByRole("button", { name: "Feito" }).dispatchEvent("click");
    await expect(lembrete.getByRole("button")).toHaveCount(0);
  });

  test("Perfil: notificações no topo, visíveis sem rolar, com o passo a passo da Tela de Início", async ({ page }) => {
    await login(page, ADMIN);
    await page.goto("/empresa/perfil");
    const card = page.getByTestId("notificacoes");
    await expect(card).toHaveAttribute("data-estado", "instalar"); // iPhone fora da Tela de Início
    await expect(card.getByTestId("passos-instalar")).toContainText("Adicionar à Tela de Início");
    const caixa = (await card.boundingBox())!;
    expect(caixa.y + caixa.height).toBeLessThanOrEqual(844 - 90); // acima da barra inferior
    await shot(page, "v2-perfil-notificacoes");
  });

  test("operador: Hoje sem rodapé dos robôs e sem aprovação", async ({ page }) => {
    await login(page, OPER);
    await page.goto("/empresa/hoje");
    await expect(page.getByTestId("por-onde-comecar")).toBeVisible();
    await expect(page.getByTestId("robos-rodape")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Aprovar" })).toHaveCount(0);
    await page.goto("/empresa/hoje/exemplo");
    await expect(page.getByTestId("aviso-exemplo")).toHaveCount(0); // exemplo só para administrador
  });
});

test("computador: Hoje em duas colunas e Ativar notificações ligado ao servidor", async ({ page, context }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page, ADMIN);
  await page.goto("/empresa/hoje/exemplo");
  await expect(page.getByTestId("contato-a-contato")).toBeVisible();
  const [a, b] = [await page.getByTestId("contato-a-contato").boundingBox(), await page.getByRole("region", { name: "Retornos" }).boundingBox()];
  expect(b!.x).toBeGreaterThan(a!.x + a!.width - 1); // lado a lado
  await shot(page, "v2-hoje-computador");

  await context.grantPermissions(["notifications"], { origin: new URL(page.url()).origin });
  await page.goto("/empresa/perfil");
  const card = page.getByTestId("notificacoes");
  // (o Chromium sem janela pode recusar a permissão mesmo concedida: aí o cartão explica como liberar)
  await expect(card).toHaveAttribute("data-estado", /desligado|ligado|bloqueado/);
  if ((await card.getAttribute("data-estado")) === "bloqueado") await expect(card).toContainText("cadeado");
  if ((await card.getAttribute("data-estado")) === "desligado") {
    await card.getByRole("button", { name: "Ativar notificações" }).click();
    // Ou ativa, ou explica (ex.: chave do servidor ainda não configurada no ambiente de testes)
    await expect(card.getByTestId("notificacoes-msg")).not.toBeEmpty({ timeout: 20_000 });
  }
  await shot(page, "v2-perfil-notificacoes-computador");
});
