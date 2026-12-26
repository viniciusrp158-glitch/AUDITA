/**
 * V3 — Gestão visual de Orçamentos e Demandas (docs/ESPEC_V3_FUNIL_GESTAO.md §5), no celular (390×844 e 360) e no
 * computador: pastilhas por situação com contagem, cartões por urgência, folha que sobe de baixo para mudar a situação,
 * formulários em passos, detalhe com cartão principal e seções recolhidas, "Novo orçamento" pelo botão flutuante e
 * nada saindo da tela. Ambiente de TESTES (nunca a produção): cria um cliente, uma demanda e uma cotação fictícios,
 * marcados "[TESTE]", e no fim cancela a cotação e a demanda (sem exclusão física).
 */
import { expect, test, type Browser, type Page } from "@playwright/test";
import { uniqueSuffix } from "../helpers/br";

const ADMIN = { email: process.env.TEST_ADMIN_EMAIL!, password: process.env.TEST_ADMIN_PASSWORD! };
const OPER = { email: process.env.TEST_OPERADOR_EMAIL!, password: process.env.TEST_OPERADOR_PASSWORD! };
const SHOTS = process.env.E2E_SHOTS_DIR ?? "_telas_v3/gestao";
const shot = (page: Page, name: string, fullPage = false) => page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage, animations: "disabled" }); // folha já no lugar (sem a animação de subida)
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const daySP = (offsetDays: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(Date.now() + offsetDays * 86_400_000));

test.skip(!ADMIN.email, "Defina TEST_ADMIN_* (ambiente de testes)");

async function login(page: Page, who: { email: string; password: string }) {
  await page.goto("/empresa/login");
  await page.getByLabel("E-mail").fill(who.email);
  await page.getByLabel("Senha").fill(who.password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL(/\/empresa(\/clientes|\/?)$/, { timeout: 60_000 });
}

async function phone(browser: Browser, width = 390, height = 844) {
  const ctx = await browser.newContext({ viewport: { width, height }, locale: "pt-BR", timezoneId: "America/Sao_Paulo", hasTouch: true });
  return { ctx, page: await ctx.newPage() };
}

/** Pastilhas inteiras dentro da tela (nenhuma "aba" saindo pela lateral). */
async function chipsInside(page: Page, testId: string) {
  const width = await page.evaluate(() => document.documentElement.clientWidth);
  const boxes = await page.getByTestId(testId).getByRole("link").evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ l: r.left, r: r.right })));
  expect(boxes.length).toBeGreaterThan(1);
  for (const b of boxes) {
    expect(b.l).toBeGreaterThanOrEqual(0);
    expect(b.r).toBeLessThanOrEqual(width + 1);
  }
}

test("celular: demanda em passos, folhas de situação e acompanhamento, novo orçamento e item em passos", async ({ browser }) => {
  test.setTimeout(480_000);
  const tag = uniqueSuffix();
  const cliente = `[TESTE] Cliente Gestão V3 ${tag} LTDA`;
  const resumo = `[TESTE] Gestão V3 — treinamento de integração ${tag}`;
  const { ctx, page } = await phone(browser);
  await login(page, ADMIN);

  // Cliente fictício
  await page.goto("/empresa/clientes/novo");
  await page.getByLabel("Razão social").fill(cliente);
  await page.getByRole("button", { name: "Cadastrar cliente" }).click();
  const aviso = page.getByText("Possível cadastro duplicado");
  const criado = page.getByText(/Cliente cadastrado com o código/);
  await expect(aviso.or(criado)).toBeVisible({ timeout: 60_000 });
  if (await aviso.isVisible()) {
    await page.getByLabel("Confirmo que é uma empresa/pessoa diferente e quero cadastrar mesmo assim.").check();
    await page.getByRole("button", { name: "Cadastrar cliente" }).click();
  }
  await expect(criado).toBeVisible();
  const clientId = page.url().match(/clientes\/([0-9a-f-]{36})/)![1];

  // ── Nova demanda em 4 passos ──────────────────────────────────────────────────────────────────────────────────
  await page.goto(`/empresa/demandas/nova?cliente=${clientId}`);
  await expect(page.getByText("Passo 1 de 4")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Quem pediu" })).toBeVisible();
  await expect(page.getByLabel("Resumo da solicitação")).toBeHidden(); // um passo por vez
  expect(await overflow(page)).toBeLessThanOrEqual(1);
  const continuar = page.getByRole("button", { name: "Continuar" });
  const box = await continuar.boundingBox();
  expect(box!.height, "botão Continuar com altura de toque").toBeGreaterThanOrEqual(44);
  await shot(page, "01-nova-demanda-passo1");

  // Sem resumo: o servidor recusa e a tela volta sozinha ao passo do campo com erro
  await continuar.click();
  await continuar.click();
  await continuar.click();
  await expect(page.getByText("Passo 4 de 4")).toBeVisible();
  await page.getByRole("button", { name: "Registrar demanda" }).click();
  await expect(page.getByText("Descreva a solicitação em poucas palavras.")).toBeVisible();
  await expect(page.getByText("Passo 2 de 4")).toBeVisible();
  await expect(page.getByLabel("Resumo da solicitação")).toBeFocused();

  await page.getByLabel("Resumo da solicitação").fill(resumo);
  await page.getByText("Mais detalhes").filter({ visible: true }).click();
  await page.getByLabel("Local de execução").fill("[TESTE] Sorocaba/SP");
  await shot(page, "02-nova-demanda-passo2");
  await continuar.click();
  await expect(page.getByRole("heading", { name: "Prazo e análise" })).toBeVisible();
  await page.getByLabel("Prazo pretendido").fill(daySP(2));
  await continuar.click();
  await expect(page.getByRole("heading", { name: "Revisar e salvar" })).toBeVisible();
  await expect(page.getByText(resumo).filter({ visible: true })).toBeVisible();
  await expect(page.getByText(cliente).filter({ visible: true })).toBeVisible();
  await shot(page, "03-nova-demanda-revisar");
  await page.getByRole("button", { name: "Registrar demanda" }).click();
  await expect(page.getByText(/Demanda registrada com o código DEM-\d{4}-\d{4,}/)).toBeVisible({ timeout: 60_000 });
  const demandUrl = page.url().split("?")[0];
  const demandCode = (await page.locator("header").getByText(/^DEM-\d{4}-\d{4,}$/).textContent())!.trim();

  // ── Detalhe da demanda: cartão principal + ações grandes ─────────────────────────────────────────────────────
  const header = page.locator("header").filter({ hasText: demandCode });
  await expect(header.getByText("Recebida", { exact: true })).toBeVisible();
  await expect(header.getByText("Prazo vence em 2 dias")).toBeVisible();
  for (const name of ["Mudar situação", "Acompanhamento"]) await expect(page.getByRole("button", { name })).toBeVisible();
  await expect(page.getByRole("link", { name: "Editar", exact: true })).toBeVisible();
  await expect(page.getByText("[TESTE] Sorocaba/SP")).toBeHidden(); // seção "Necessidade" recolhida
  expect(await overflow(page)).toBeLessThanOrEqual(1);
  await shot(page, "04-demanda-detalhe", true);

  // Folha de situação: só as situações permitidas (todas menos a atual), motivo obrigatório para cancelar
  await page.getByRole("button", { name: "Mudar situação" }).click();
  const sheet = page.getByTestId("demand-status-sheet");
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole("radio")).toHaveCount(9);
  await expect(sheet.getByLabel("Recebida", { exact: true })).toHaveCount(0);
  const sb = await sheet.boundingBox();
  expect(Math.round(sb!.y + sb!.height), "folha encostada na base da tela").toBeGreaterThanOrEqual(843);
  await sheet.getByLabel("Em análise").check();
  await shot(page, "05-folha-situacao");
  await sheet.getByRole("button", { name: "Atualizar situação" }).click();
  await expect(page.getByText("Situação atualizada.")).toBeVisible({ timeout: 60_000 });
  await expect(sheet).toBeHidden();
  await expect(header.getByText("Em análise")).toBeVisible();

  // Folha de acompanhamento
  await page.getByRole("button", { name: "Acompanhamento" }).click();
  const ev = page.getByTestId("demand-event-sheet");
  await ev.getByLabel("Tipo").selectOption("contato");
  await ev.getByLabel("Descrição").fill("[TESTE] Ligação para confirmar o número de participantes.");
  await shot(page, "06-folha-acompanhamento");
  await ev.getByRole("button", { name: "Registrar acompanhamento" }).click();
  await expect(page.getByText("Acompanhamento registrado.")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("[TESTE] Ligação para confirmar o número de participantes.")).toBeVisible();

  // ── Lista de demandas: pastilhas com contagem e cartões; nada de tabela nem quadro arrastável ────────────────
  await page.goto(`/empresa/demandas?q=${encodeURIComponent(tag)}`);
  const chips = page.getByTestId("demand-chips");
  await expect(chips.getByRole("link", { name: /Em análise\s*1/ })).toBeVisible();
  await expect(page.getByRole("table")).toBeHidden();
  await chipsInside(page, "demand-chips");
  const cardBtn = page.getByRole("button", { name: `Mudar situação de ${demandCode}` });
  await expect(cardBtn).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(1);
  await shot(page, "07-demandas-lista", true);
  await cardBtn.click();
  await expect(sheet).toBeVisible();
  await sheet.getByRole("button", { name: "Fechar" }).click();
  await expect(sheet).toBeHidden();
  await page.goto("/empresa/demandas?visao=quadro");
  await expect(page.getByTestId("quadro")).toBeHidden(); // no celular, cartões por situação
  expect(await overflow(page)).toBeLessThanOrEqual(1);
  await shot(page, "08-demandas-sem-quadro");

  // ── Novo orçamento pelo botão flutuante ─────────────────────────────────────────────────────────────────────
  await page.goto("/empresa/orcamentos");
  await expect(page.getByTestId("quote-chips")).toBeVisible();
  await chipsInside(page, "quote-chips");
  await expect(page.getByRole("table")).toBeHidden();
  expect(await overflow(page)).toBeLessThanOrEqual(1);
  await shot(page, "09-orcamentos-lista", true);
  await page.getByRole("button", { name: "Novo orçamento" }).click();
  const nq = page.getByTestId("new-quote-sheet");
  await expect(nq).toBeVisible();
  await nq.getByPlaceholder("Cliente, DEM-… ou resumo").fill(tag);
  const candidate = nq.getByRole("listitem").filter({ hasText: resumo });
  await expect(candidate).toBeVisible({ timeout: 60_000 });
  await shot(page, "10-novo-orcamento");
  await candidate.getByRole("button", { name: "Criar orçamento desta demanda" }).click();
  await expect(page.getByText(/Cotação criada com o código PROP-\d{4}-\d{4,}/)).toBeVisible({ timeout: 60_000 });
  const quoteUrl = page.url().split("?")[0];
  const quoteCode = (await page.locator("header").getByText(/^PROP-\d{4}-\d{4,}$/).textContent())!.trim();

  // Detalhe do orçamento: cartão principal com valor, próximo passo e seções (itens aberto no rascunho)
  await expect(page.getByTestId("flow")).toBeVisible();
  await expect(page.getByTestId("review-blockers")).toBeVisible();
  await expect(page.getByRole("button", { name: "Mudar situação" })).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(1);
  await shot(page, "11-orcamento-detalhe", true);

  // Item em passos (o preço continua vindo do mesmo cálculo AUDDOC011; a barra e a prévia mostram o mesmo valor)
  await page.getByRole("link", { name: "Adicionar item" }).click();
  await expect(page.getByText("Passo 1 de 4")).toBeVisible();
  await expect(page.getByTestId("item-status")).toBeVisible();
  await page.getByLabel("Descrição do item").fill("[TESTE] Turma extra");
  await continuar.click();
  await expect(page.getByRole("heading", { name: "Horas técnicas" })).toBeVisible();
  await page.getByLabel("Execução", { exact: true }).fill("8");
  await continuar.click();
  await page.getByLabel("Demais custos diretos", { exact: true }).fill("100");
  await expect(page.getByTestId("item-footer-price")).not.toHaveText("—");
  expect(await page.getByTestId("item-footer-price").textContent()).toBe(await page.getByTestId("item-final-price").textContent());
  expect(await overflow(page)).toBeLessThanOrEqual(1);
  await shot(page, "12-item-passos");
  await continuar.click();
  await expect(page.getByRole("heading", { name: "Ajustes e preço" })).toBeVisible();
  await page.getByRole("button", { name: "Adicionar item" }).click();
  await expect(page.getByText("Item salvo.")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("quote-item")).toHaveCount(1); // demanda sem serviço: a cotação nasce sem item

  // Conteúdo da proposta em passos: validação leva ao passo do campo
  await page.getByLabel("Validade (dias)").fill("400");
  await page.getByRole("button", { name: "Salvar conteúdo" }).click();
  await expect(page.getByText("Informe de 1 a 365 dias.")).toBeVisible({ timeout: 60_000 });
  await page.getByLabel("Validade (dias)").fill("15");
  await page.getByRole("button", { name: "Salvar conteúdo" }).click();
  await expect(page.getByText("Conteúdo da proposta salvo.")).toBeVisible({ timeout: 60_000 });

  // Lista de orçamentos: contagem do rascunho e folha do cartão (só as transições do rascunho)
  await page.goto(`/empresa/orcamentos?q=${encodeURIComponent(tag)}`);
  await expect(page.getByTestId("quote-chips").getByRole("link", { name: /Rascunho\s*1/ })).toBeVisible();
  await page.getByRole("button", { name: `Mudar situação de ${quoteCode}` }).click();
  const qs = page.getByTestId("quote-sheet");
  await expect(qs).toBeVisible();
  await expect(qs.getByRole("link", { name: /Concluir a revisão/ })).toBeVisible();
  await expect(qs.locator("summary")).toHaveText(["Cancelar cotação"]);
  await shot(page, "13-folha-orcamento");
  await qs.locator("summary", { hasText: "Cancelar cotação" }).click();
  await qs.getByRole("button", { name: "Cancelar cotação" }).click();
  await expect(qs.getByText("Informe o motivo.").first()).toBeVisible({ timeout: 60_000 });
  await qs.getByLabel("Motivo do cancelamento").fill("[TESTE] Encerramento do teste automatizado V3.");
  await qs.getByRole("button", { name: "Cancelar cotação" }).click();
  await expect(page.getByText("Cotação cancelada.").first()).toBeVisible({ timeout: 60_000 });
  expect(page.url().split("?")[0]).toBe(quoteUrl);

  // Encerra a demanda fictícia (motivo obrigatório para cancelar)
  await page.goto(demandUrl);
  await page.getByRole("button", { name: "Mudar situação" }).click();
  await sheet.getByLabel("Cancelada").check();
  await sheet.getByRole("button", { name: "Atualizar situação" }).click();
  await expect(sheet.getByText("Informe o motivo.").first()).toBeVisible({ timeout: 60_000 });
  await sheet.getByLabel("Motivo").fill("[TESTE] Encerramento do teste automatizado V3.");
  await sheet.getByRole("button", { name: "Atualizar situação" }).click();
  await expect(header.getByText("Cancelada")).toBeVisible({ timeout: 60_000 });

  // 360 px: nada sai da tela
  await page.setViewportSize({ width: 360, height: 780 });
  const problems: string[] = [];
  for (const p of ["/empresa/demandas", "/empresa/demandas?grupo=todas", "/empresa/demandas/nova", demandUrl, "/empresa/orcamentos", "/empresa/orcamentos?visao=quadro", quoteUrl]) {
    await page.goto(p);
    await page.waitForLoadState("networkidle");
    const o = await overflow(page);
    if (o > 1) problems.push(`${p}: ${o}px`);
  }
  expect(problems, "telas com rolagem lateral em 360 px").toEqual([]);
  await page.goto("/empresa/demandas?grupo=todas");
  await chipsInside(page, "demand-chips");
  await shot(page, "14-demandas-360", true);
  await ctx.close();
});

test("computador: pastilhas, tabela e quadro; passos empilhados; folha como janela", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await login(page, ADMIN);

  await page.goto("/empresa/demandas?grupo=todas");
  await expect(page.getByTestId("demand-chips")).toBeVisible();
  await expect(page.locator("table")).toBeVisible();
  await expect(page.getByText(/\d+ demandas? · página/)).toBeVisible();
  await shot(page, "20-demandas-computador");
  await page.getByRole("link", { name: "Quadro" }).click();
  await expect(page.getByTestId("quadro")).toBeVisible();
  await expect(page.getByTestId("demand-chips").getByRole("link", { name: /Em aberto/ })).toHaveAttribute("href", /visao=quadro/);
  await shot(page, "21-demandas-quadro");

  // Nova demanda: no computador os passos aparecem empilhados, com o botão de salvar sempre à mão
  await page.goto("/empresa/demandas/nova");
  for (const name of ["Quem pediu", "O que precisa", "Prazo e análise"]) await expect(page.getByRole("heading", { name })).toBeVisible();
  await expect(page.getByRole("button", { name: "Continuar" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Registrar demanda" })).toBeVisible();
  await expect(page.getByLabel("Unidade / local")).toBeVisible(); // "Mais detalhes" já aberto
  await shot(page, "22-nova-demanda-computador", true);

  // Folha de situação centralizada
  await page.goto("/empresa/demandas?grupo=todas");
  await page.locator('table a[href*="/empresa/demandas/"]').first().click();
  await page.waitForURL(/\/demandas\/[0-9a-f-]{36}/);
  await page.getByRole("button", { name: "Mudar situação" }).click();
  const sheet = page.getByTestId("demand-status-sheet");
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole("radio")).toHaveCount(9);
  await shot(page, "23-folha-computador");
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();

  await page.goto("/empresa/orcamentos");
  await expect(page.getByTestId("quote-chips")).toBeVisible();
  await expect(page.locator("table")).toBeVisible();
  const total = Number((await page.getByText(/\d+ orçamentos? · página/).textContent())!.match(/^(\d+)/)![1]);
  await expect(page.getByTestId("quote-chips").getByRole("link", { name: new RegExp(`^Todos\\s*${total}`) })).toBeVisible();
  await page.getByRole("button", { name: "Novo orçamento" }).click();
  await expect(page.getByTestId("new-quote-sheet")).toBeVisible();
  await page.keyboard.press("Escape");
  await shot(page, "24-orcamentos-computador");
  await page.getByRole("link", { name: "Quadro" }).click();
  await expect(page.getByTestId("quadro")).toBeVisible();
  await shot(page, "25-orcamentos-quadro");
  await page.getByRole("link", { name: "Lista" }).click();
  await page.locator('table a[href*="/empresa/orcamentos/"]').first().click();
  await page.waitForURL(/\/orcamentos\/[0-9a-f-]{36}/);
  await expect(page.getByTestId("flow").or(page.getByTestId("operator-flow"))).toBeVisible();
  await shot(page, "26-orcamento-computador", true);
});

test("operador: pastilhas sem valores em R$", async ({ page }) => {
  test.skip(!OPER.email, "Defina TEST_OPERADOR_*");
  test.setTimeout(120_000);
  await login(page, OPER);
  await page.goto("/empresa/orcamentos");
  await expect(page.getByTestId("quote-chips")).toBeVisible();
  await expect(page.getByTestId("quote-chips")).not.toContainText("R$");
  await expect(page.getByTestId("quote-sections")).not.toContainText("R$");
  // decidir, reabrir e cancelar ficam com o administrador: o operador não vê a folha de situação na lista
  await expect(page.getByRole("button", { name: /^Mudar situação de PROP-/ })).toHaveCount(0);
});
