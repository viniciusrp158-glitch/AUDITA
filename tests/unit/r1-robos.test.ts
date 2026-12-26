/**
 * R1 — partes puras do robô (robos/src): WhatsApp no HTML, normalização e celular; limites dos textos das
 * notificações; feriados e dias úteis; agenda e guardião; abertura da chave cifrada; robots.txt e pesquisa do site
 * (com páginas falsas, sem internet); e-mail da cadência.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { avaliarGuardiao, janelaAberta, previsto, previstoGuardiao, tarefasDevidas, type Execucao } from "../../robos/src/agenda";
import { abrirSegredo, chaveValida } from "../../robos/src/cifra";
import { lerConfig } from "../../robos/src/config";
import { diaUtil, feriado, feriadosNacionais, pascoa, proximoDiaUtil, somarDiasUteis } from "../../robos/src/feriados";
import { enderecoProibido, ErroLeitura, type Pagina } from "../../robos/src/http";
import { montarEmailCadencia, preencher, primeiroNomeRemetente } from "../../robos/src/modelos-email";
import { pesquisarSite, type Leitor } from "../../robos/src/pesquisa";
import { dominioDoEmail, emailsDoSite, enderecosIniciais, mesmoSite, robotsPermite } from "../../robos/src/site";
import {
  LIMITE_TEXTO,
  LIMITE_TITULO,
  NOME_TAREFA,
  avisoAprovacao,
  avisoEmailParado,
  avisoGuardiao,
  avisoPushParou,
  avisoResumo,
  avisoSemana,
  cabeTexto,
  cabeTitulo,
  pendencias,
  podeNotificar,
  tamanhoAviso,
  tituloComNome,
  type ResumoDia,
} from "../../robos/src/textos";
import { diaSP, instanteSP, partesSP, segundaDaSemana } from "../../robos/src/tempo";
import { ehCelular, escolherWhatsapp, extrairWhatsapps, formatarTelefone, normalizarWhatsapp } from "../../robos/src/whatsapp";

describe("WhatsApp publicado no site", () => {
  it("extrai os quatro formatos de link (com +, &amp; e %2B), na ordem e sem repetir", () => {
    const html = `
      <a href="https://wa.me/5515996891049?text=Ol%C3%A1">WhatsApp</a>
      <a href="https://api.whatsapp.com/send?text=oi&amp;phone=%2B5515988887777">Fale conosco</a>
      <a href='https://web.whatsapp.com/send/?phone=551532221234&text=x'>Web</a>
      <a href="whatsapp://send?phone=+5511987654321">App</a>
      <a href="https://wa.me/5515996891049">de novo</a>
      <script>var x = "https:\\/\\/wa.me\\/5521977776666";</script>`;
    expect(extrairWhatsapps(html)).toEqual(["5515996891049", "5515988887777", "551532221234", "5511987654321", "5521977776666"]);
  });

  it("ignora o que não é link de WhatsApp e números inválidos", () => {
    expect(extrairWhatsapps(`Ligue (15) 99689-1049 · tel:+5515996891049 · https://wa.me/123 · https://wa.me/5500999999999`)).toEqual([]);
    expect(extrairWhatsapps(`https://wa.me/5515999999999`)).toEqual([]); // 99999-9999
  });

  it("normaliza para 55 + DDD + número; celular antigo de 8 dígitos ganha o 9", () => {
    expect(normalizarWhatsapp("15996891049")).toBe("5515996891049");
    expect(normalizarWhatsapp("+55 (15) 99689-1049")).toBe("5515996891049");
    expect(normalizarWhatsapp("1532221234")).toBe("551532221234"); // fixo (WhatsApp Business)
    expect(normalizarWhatsapp("551588887777")).toBe("5515988887777"); // celular antigo
    expect(normalizarWhatsapp("5505996891049")).toBeNull(); // DDD inválido
    expect(normalizarWhatsapp("5515896891049")).toBeNull(); // 9 dígitos sem o 9
    expect(normalizarWhatsapp("123")).toBeNull();
  });

  it("marca celular e prefere o celular ao fixo", () => {
    expect(ehCelular("5515996891049")).toBe(true);
    expect(ehCelular("551532221234")).toBe(false);
    expect(escolherWhatsapp(`https://wa.me/551532221234 https://wa.me/5515996891049`)).toEqual({ numero: "5515996891049", celular: true });
    expect(escolherWhatsapp(`https://wa.me/551532221234`)).toEqual({ numero: "551532221234", celular: false });
    expect(escolherWhatsapp(`<p>sem link</p>`)).toBeNull();
    expect(formatarTelefone("5515996891049")).toBe("(15) 99689-1049");
    expect(formatarTelefone("551532221234")).toBe("(15) 3222-1234");
  });
});

describe("Textos das notificações (cabem inteiros no iPhone)", () => {
  const base: ResumoDia = {
    primeiro_nome: "Vinícius",
    dia: "2026-12-28",
    dia_util: true,
    dia_semana: 1,
    feriado: null,
    proximo_dia_util: "2026-12-29",
    fila_total: 20,
    contatos_prontos: 20,
    retornos: 3,
    retornos_atrasados: 0,
    aprovacoes: 1,
    rascunhos: 0,
    lembretes: 0,
    alertas: 0,
    demandas: 0,
    propostas: 0,
  };

  it("emoji conta 2; seletor de variação não conta", () => {
    expect(tamanhoAviso("☀️")).toBe(2);
    expect(tamanhoAviso("abc")).toBe(3);
    expect(tamanhoAviso("✍️ Aprovação pendente")).toBe(21);
    expect(cabeTitulo("x".repeat(LIMITE_TITULO))).toBe(true);
    expect(cabeTitulo("x".repeat(LIMITE_TITULO + 1))).toBe(false);
    expect(cabeTexto("x".repeat(LIMITE_TEXTO))).toBe(true);
    expect(cabeTexto("x".repeat(LIMITE_TEXTO + 1))).toBe(false);
  });

  it("resumo do dia útil igual ao da especificação, com selo das pendências", () => {
    const a = avisoResumo(base);
    expect(a).toMatchObject({
      tipo: "resumo_dia",
      titulo: "☀️ Bom dia, Vinícius!",
      texto: "📲 20 contatos prontos · 🔁 3 retornos · ✋ 1 decisão sua. Comece por aqui.",
      url: "/empresa/hoje",
      selo: 24,
      chave: "resumo:2026-12-28",
    });
    expect(pendencias(base)).toBe(24);
  });

  it("fim de semana e feriado: 'Bom sábado' / 'Bom feriado' e o próximo dia útil pelo nome", () => {
    const sab = avisoResumo({ ...base, dia: "2026-12-26", dia_util: false, dia_semana: 6, aprovacoes: 0, retornos: 2, proximo_dia_util: "2026-12-28" });
    expect(sab).toMatchObject({ tipo: "resumo_fim_semana", titulo: "🌤️ Bom sábado, Vinícius!", texto: "Nada urgente hoje. 🔁 2 retornos ficam para segunda." });
    const natal = avisoResumo({ ...base, dia: "2026-12-25", dia_util: false, dia_semana: 5, feriado: "Natal", aprovacoes: 0, retornos: 0 });
    expect(natal).toMatchObject({ titulo: "🌤️ Bom feriado, Vinícius!", texto: "Nada urgente hoje. Bom descanso!" });
    const dom = avisoResumo({ ...base, dia: "2026-12-27", dia_util: false, dia_semana: 7, aprovacoes: 2, retornos: 1, proximo_dia_util: "2026-12-28" });
    expect(dom.titulo).toBe("🌤️ Bom domingo, Vinícius!");
    expect(dom.texto).toBe("Sem pressa: ✋ 2 decisões suas. 🔁 1 retorno fica para segunda.");
  });

  it("dia útil sem pendências", () => {
    expect(avisoResumo({ ...base, contatos_prontos: 0, retornos: 0, aprovacoes: 0, fila_total: 0 }).texto).toBe("✅ Nada pendente hoje. Bom trabalho!");
    expect(avisoResumo({ ...base, contatos_prontos: 0, retornos: 0, aprovacoes: 0 }).texto).toBe("✅ Fila do dia em dia. Bom trabalho!");
  });

  it("nome longo é encurtado com reticências; nunca passa do limite, mesmo com números enormes", () => {
    expect(tituloComNome("☀️ Bom dia", "Maximiliano")).toBe("☀️ Bom dia, Maximiliano!");
    const t = tituloComNome("🌤️ Bom domingo", "Bartolomeu-Alexandrino");
    expect(cabeTitulo(t)).toBe(true);
    expect(t).toContain("…");
    expect(tituloComNome("☀️ Bom dia", "")).toBe("☀️ Bom dia!");
    for (const nome of ["Vinícius", "Bartolomeu-Alexandrino de Souza", "Ana", "👨‍👩‍👧👨‍👩‍👧👨‍👩‍👧"]) {
      for (const n of [0, 1, 7, 99, 999, 12345]) {
        for (const r of [
          { ...base, primeiro_nome: nome, contatos_prontos: n, retornos: n, aprovacoes: n, lembretes: n, alertas: n },
          { ...base, primeiro_nome: nome, dia_util: false, dia_semana: 6, contatos_prontos: n, retornos: n, aprovacoes: n },
          { ...base, primeiro_nome: nome, dia_util: false, dia_semana: 5, feriado: "Natal", retornos: n, aprovacoes: 0 },
        ]) {
          const a = avisoResumo(r);
          expect(cabeTitulo(a.titulo), a.titulo).toBe(true);
          expect(cabeTexto(a.texto), a.texto).toBe(true);
        }
      }
    }
  });

  it("demais avisos da seção 6 cabem e vão para a tela certa", () => {
    const todos = [
      avisoSemana({ primeiro_nome: "Vinícius", contatos: 96, respostas: 6, diagnosticos: 1, dias_uteis: 5, meta: 100 }, "2026-12-21"),
      avisoSemana({ primeiro_nome: "Vinícius", contatos: 999, respostas: 999, diagnosticos: 999, dias_uteis: 5, meta: 100 }, "2026-12-21"),
      avisoAprovacao(["email"], "aprovacao:x"),
      avisoAprovacao(["whatsapp", "email"], "aprovacao:y"),
      avisoAprovacao(["whatsapp"], "aprovacao:z"),
      ...Object.keys(NOME_TAREFA).flatMap((t) => (["falhou", "nao_rodou", "travada"] as const).map((m) => avisoGuardiao(t as keyof typeof NOME_TAREFA, m, "2026-12-28"))),
      avisoPushParou("iPhone", "2026-12-28"),
      avisoPushParou("Um nome de aparelho enorme demais para caber", "2026-12-28"),
      avisoPushParou(null, "2026-12-28"),
      ...(["nao_configurado", "pausado", "sem_validacao", "chave_invalida"] as const).map((m) => avisoEmailParado(m, "2026-12-28")),
    ];
    for (const a of todos) {
      expect(cabeTitulo(a.titulo), a.titulo).toBe(true);
      expect(cabeTexto(a.texto), a.texto).toBe(true);
      expect(a.url).toMatch(/^\/empresa\//);
    }
    expect(todos[0].texto).toBe("96 contatos · 6 respostas · 1 diagnóstico. Meta: 100 contatos.");
    expect(avisoGuardiao("pesquisador", "falhou", "2026-12-28")).toMatchObject({ titulo: "⚠️ Robô com problema", texto: "A pesquisa da noite falhou. Já tentei de novo; nada a fazer agora.", chave: "guardiao:pesquisador:2026-12-28" });
    expect(avisoPushParou("iPhone", "2026-12-28")).toMatchObject({ titulo: "🛠️ Preciso de você", texto: "As notificações pararam no seu iPhone. Toque para reativar.", url: "/empresa/perfil" });
    expect(avisoAprovacao(["email"], "k").texto).toBe("Os textos dos e-mails de prospecção aguardam seu OK.");
  });

  it("silêncio das 20h às 7h", () => {
    expect([6, 7, 12, 19, 20, 23].map(podeNotificar)).toEqual([false, true, true, true, false, false]);
  });
});

describe("Feriados nacionais e dias úteis", () => {
  it("Páscoa e feriados móveis de 2026 e 2027", () => {
    expect(pascoa(2026)).toBe("2026-04-05");
    expect(pascoa(2027)).toBe("2027-03-28");
    expect(pascoa(2025)).toBe("2025-04-20");
    const f26 = feriadosNacionais(2026);
    expect(f26.get("2026-02-16")).toBe("Carnaval (segunda-feira)");
    expect(f26.get("2026-02-17")).toBe("Carnaval (terça-feira)");
    expect(f26.get("2026-04-03")).toBe("Sexta-feira Santa");
    expect(f26.get("2026-06-04")).toBe("Corpus Christi");
    expect(f26.size).toBe(13);
    const f27 = feriadosNacionais(2027);
    expect([...f27.keys()].filter((d) => !["01-01", "04-21", "05-01", "09-07", "10-12", "11-02", "11-15", "11-20", "12-25"].includes(d.slice(5)))).toEqual([
      "2027-02-08",
      "2027-02-09",
      "2027-03-26",
      "2027-05-27",
    ]);
    expect(feriado("2026-11-20")).toBe("Dia Nacional de Zumbi e da Consciência Negra");
  });

  it("dias úteis: fim de semana e feriado não contam", () => {
    expect(diaUtil("2026-12-25")).toBe(false); // Natal (sexta)
    expect(diaUtil("2026-12-26")).toBe(false); // sábado
    expect(diaUtil("2026-12-28")).toBe(true);
    expect(diaUtil("2027-01-01")).toBe(false);
    expect(proximoDiaUtil("2026-12-25")).toBe("2026-12-28");
    expect(proximoDiaUtil("2026-12-28")).toBe("2026-12-28");
    expect(somarDiasUteis("2026-12-24", 1)).toBe("2026-12-28");
    expect(somarDiasUteis("2026-12-30", 2)).toBe("2027-01-04"); // 31/12, (01/01 feriado), 04/01
    expect(somarDiasUteis("2027-02-05", 1)).toBe("2027-02-10"); // Carnaval
  });

  it("horário de São Paulo independe do fuso do servidor", () => {
    expect(instanteSP("2026-12-28", 7, 30).toISOString()).toBe("2026-12-28T10:30:00.000Z");
    expect(partesSP(new Date("2026-12-28T02:30:00Z"))).toEqual({ dia: "2026-12-27", hora: 23, minuto: 30, diaSemana: 0 });
    expect(diaSP(new Date("2026-12-28T03:00:00Z"))).toBe("2026-12-28");
    expect(segundaDaSemana("2026-12-27")).toBe("2026-12-21");
    expect(segundaDaSemana("2026-12-25")).toBe("2026-12-21");
  });
});

describe("Agenda (o que roda quando)", () => {
  const em = (iso: string) => new Date(iso);
  const nomes = (iso: string) => tarefasDevidas(em(iso)).map((t) => t.tarefa);

  it("janelas por dia e horário", () => {
    expect(nomes("2026-12-28T00:20:00-03:00")).toEqual([]);
    expect(nomes("2026-12-28T00:30:00-03:00")).toEqual(["pesquisador"]);
    expect(nomes("2026-12-28T05:29:00-03:00")).toEqual(["pesquisador"]);
    expect(nomes("2026-12-28T05:30:00-03:00")).toEqual([]);
    expect(nomes("2026-12-28T07:30:00-03:00")).toEqual(["fila"]);
    expect(nomes("2026-12-28T08:00:00-03:00")).toEqual(["fila", "resumo"]);
    expect(nomes("2026-12-28T09:15:00-03:00")).toEqual(["fila", "resumo", "cadencia"]);
    expect(nomes("2026-12-28T11:00:00-03:00")).toEqual(["fila", "resumo"]);
    expect(nomes("2026-12-28T12:00:00-03:00")).toEqual([]);
    // Sexta útil: resumo da semana às 17h
    expect(nomes("2027-01-08T17:00:00-03:00")).toEqual(["semana"]);
    expect(nomes("2027-01-08T19:30:00-03:00")).toEqual([]);
    // Natal (sexta, feriado): resumo das 8h e resumo da semana sim; fila e e-mails não
    expect(nomes("2026-12-25T09:30:00-03:00")).toEqual(["resumo"]);
    expect(nomes("2026-12-25T17:10:00-03:00")).toEqual(["semana"]);
    // Sábado: só pesquisa e resumo
    expect(nomes("2026-12-26T01:00:00-03:00")).toEqual(["pesquisador"]);
    expect(nomes("2026-12-26T08:00:00-03:00")).toEqual(["resumo"]);
  });

  it("horário previsto e rodada do guardião (a cada 15 min)", () => {
    expect(previsto("fila", "2026-12-26")).toBeNull();
    expect(previsto("fila", "2026-12-28")?.toISOString()).toBe("2026-12-28T10:30:00.000Z");
    expect(janelaAberta("cadencia", em("2026-12-28T10:59:59-03:00"))).not.toBeNull();
    expect(previstoGuardiao(em("2026-12-28T10:44:59-03:00")).toISOString()).toBe("2026-12-28T13:30:00.000Z");
  });

  it("guardião: repete o que falhou (até 3 tentativas), roda o que não rodou e alerta uma vez", () => {
    const ex = (tarefa: Execucao["tarefa"], previstoIso: string | null, situacao: Execucao["situacao"], tentativa = 1, inicio = previstoIso ?? "2026-12-28T10:00:00Z"): Execucao => ({
      tarefa,
      previsto: previstoIso,
      situacao,
      tentativa,
      inicio,
      fim: null,
      mensagem: null,
    });
    const filaP = "2026-12-28T10:30:00.000Z";
    const vivo = ex("despachante", null, "ok", 1, "2026-12-27T20:00:00Z"); // robô já ativo antes
    const base = [vivo, ex("pesquisador", "2026-12-28T03:30:00.000Z", "ok"), ex("resumo", "2026-12-28T11:00:00.000Z", "ok")];
    // Falhou com a janela aberta → tenta de novo
    expect(avaliarGuardiao(em("2026-12-28T08:00:00-03:00"), [...base, ex("fila", filaP, "falhou", 1)])).toEqual([
      { tipo: "repetir", tarefa: "fila", previsto: new Date(filaP), tentativa: 2 },
    ]);
    // 3ª falha → alerta
    expect(avaliarGuardiao(em("2026-12-28T08:30:00-03:00"), [...base, ex("fila", filaP, "falhou", 3)])).toEqual([{ tipo: "alertar", tarefa: "fila", motivo: "falhou" }]);
    // Não rodou e a janela ainda está aberta → roda
    expect(avaliarGuardiao(em("2026-12-28T07:45:00-03:00"), base)).toEqual([{ tipo: "repetir", tarefa: "fila", previsto: new Date(filaP), tentativa: 1 }]);
    // Ainda na carência de 10 minutos → nada
    expect(avaliarGuardiao(em("2026-12-28T07:35:00-03:00"), base)).toEqual([]);
    // Não rodou e a janela fechou → alerta "não rodou" (pesquisador, fila, resumo, cadência)
    const tarde = avaliarGuardiao(em("2026-12-28T13:00:00-03:00"), [vivo]);
    expect(tarde).toEqual(
      ["pesquisador", "fila", "resumo", "cadencia"].map((tarefa) => ({ tipo: "alertar", tarefa, motivo: "nao_rodou" })),
    );
    // Primeira instalação (sem execuções antes do horário): sem alarme falso
    expect(avaliarGuardiao(em("2026-12-28T13:00:00-03:00"), [])).toEqual([]);
    // Rodando há mais tempo que o normal → travada
    expect(avaliarGuardiao(em("2026-12-28T08:30:00-03:00"), [...base, ex("fila", filaP, "rodando", 1, filaP)])).toEqual([
      { tipo: "alertar", tarefa: "fila", motivo: "travada" },
    ]);
    // Tudo ok
    expect(avaliarGuardiao(em("2026-12-28T08:30:00-03:00"), [...base, ex("fila", filaP, "ok")])).toEqual([]);
    // Despachante falhando 3 vezes seguidas
    const falhas = [0, 10, 20].map((m) => ex("despachante", null, "falhou", 1, new Date(Date.parse("2026-12-28T11:00:00Z") + m * 60_000).toISOString()));
    expect(avaliarGuardiao(em("2026-12-28T08:25:00-03:00"), [...base, ex("fila", filaP, "ok"), ...falhas])).toEqual([{ tipo: "alertar", tarefa: "despachante", motivo: "falhou" }]);
  });
});

describe("Chave do Brevo cifrada (mesmo formato de src/lib/secret-box.ts)", () => {
  const CHAVE = "0123456789abcdef".repeat(4);
  let anterior: string | undefined;
  beforeAll(() => {
    anterior = process.env.AUDITA_SECRETS_KEY;
    process.env.AUDITA_SECRETS_KEY = CHAVE;
  });
  afterAll(() => {
    process.env.AUDITA_SECRETS_KEY = anterior;
  });

  it("o robô abre o que o servidor web cifrou; chave errada ou texto alterado não abrem", async () => {
    const { seal } = await import("../../src/lib/secret-box");
    const selado = seal("xkeysib-teste-ficticio-123");
    expect(abrirSegredo(selado, CHAVE)).toBe("xkeysib-teste-ficticio-123");
    expect(() => abrirSegredo(selado, "f".repeat(64))).toThrow();
    const partes = selado.split(".");
    partes[3] = Buffer.from("outra coisa").toString("base64url");
    expect(() => abrirSegredo(partes.join("."), CHAVE)).toThrow();
    expect(() => abrirSegredo("v2.a.b.c", CHAVE)).toThrow("formato");
    expect(() => abrirSegredo(selado, "curta")).toThrow("AUDITA_SECRETS_KEY");
    expect(chaveValida(CHAVE)).toBe(true);
    expect(chaveValida(undefined)).toBe(false);
  });
});

describe("Site da empresa, robots.txt e pesquisa (páginas falsas)", () => {
  it("domínio a partir do e-mail próprio; provedores gratuitos ficam de fora", () => {
    expect(dominioDoEmail("Contato@Alfa.com.br")).toBe("alfa.com.br");
    expect(dominioDoEmail("x@www.alfa.com.br")).toBe("alfa.com.br");
    expect(dominioDoEmail("fulano@gmail.com")).toBeNull();
    expect(dominioDoEmail("fulano@hotmail.com.br")).toBeNull();
    expect(dominioDoEmail("sem-arroba")).toBeNull();
    expect(enderecosIniciais("alfa.com.br")).toEqual(["https://alfa.com.br/", "https://www.alfa.com.br/", "http://alfa.com.br/"]);
    expect(mesmoSite("https://www.alfa.com.br/x", "alfa.com.br")).toBe(true);
    expect(mesmoSite("https://alfa.com.br.golpe.com/", "alfa.com.br")).toBe(false);
    expect(emailsDoSite(`<a href="mailto:Vendas@alfa.com.br?subject=x">v</a> <a href="mailto:x@gmail.com">g</a>`, "alfa.com.br")).toEqual(["vendas@alfa.com.br"]);
  });

  it("robots.txt: grupo do robô ou '*', regra mais longa vence, curingas", () => {
    const r = `User-agent: *\nDisallow: /privado\nAllow: /privado/contato\n\nUser-agent: OutroRobo\nDisallow: /`;
    expect(robotsPermite(r, "/")).toBe(true);
    expect(robotsPermite(r, "/privado/x")).toBe(false);
    expect(robotsPermite(r, "/privado/contato")).toBe(true);
    expect(robotsPermite(`User-agent: *\nDisallow: /`, "/contato")).toBe(false);
    expect(robotsPermite(`User-agent: *\nDisallow: /\n\nUser-agent: audita-robo\nAllow: /`, "/contato")).toBe(true);
    expect(robotsPermite(`User-agent: *\nDisallow: /*.pdf$`, "/a.pdf")).toBe(false);
    expect(robotsPermite(`User-agent: *\nDisallow:`, "/")).toBe(true);
    expect(robotsPermite(null, "/")).toBe(true);
  });

  const pag = (url: string, corpo: string, status = 200, tipo = "text/html; charset=utf-8"): Pagina => ({ url, status, tipo, corpo });
  const leitor =
    (paginas: Record<string, Pagina | Error>): Leitor =>
    async (url) => {
      const p = paginas[url];
      if (!p) return pag(url, "não encontrado", 404);
      if (p instanceof Error) throw p;
      return p;
    };

  it("acha o WhatsApp na página inicial e guarda a página como evidência", async () => {
    const r = await pesquisarSite(
      "alfa.com.br",
      leitor({ "https://alfa.com.br/": pag("https://www.alfa.com.br/", `<a href="https://wa.me/5515996891049">Zap</a> <a href="mailto:contato@alfa.com.br">e</a>`) }),
    );
    expect(r).toEqual({
      situacao: "encontrado",
      site: "https://www.alfa.com.br/",
      whatsapp: "5515996891049",
      celular: true,
      evidencia: "https://www.alfa.com.br/",
      email: "contato@alfa.com.br",
      erro: null,
    });
  });

  it("procura também em /contato; sem link → sem_whatsapp", async () => {
    const r = await pesquisarSite(
      "beta.com.br",
      leitor({ "https://beta.com.br/": pag("https://beta.com.br/", "<p>Bem-vindo</p>"), "https://beta.com.br/contato": pag("https://beta.com.br/contato", `<a href="https://api.whatsapp.com/send?phone=551532221234">x</a>`) }),
    );
    expect(r).toMatchObject({ situacao: "encontrado", whatsapp: "551532221234", celular: false, evidencia: "https://beta.com.br/contato" });
    const s = await pesquisarSite("gama.com.br", leitor({ "https://gama.com.br/": pag("https://gama.com.br/", "<p>Ligue (15) 3222-1234</p>") }));
    expect(s).toMatchObject({ situacao: "sem_whatsapp", whatsapp: null });
  });

  it("respeita o robots.txt; site que leva a outro domínio ou não existe não vira contato", async () => {
    const bloq = await pesquisarSite("delta.com.br", leitor({ "https://delta.com.br/robots.txt": pag("https://delta.com.br/robots.txt", "User-agent: *\nDisallow: /", 200, "text/plain") }));
    expect(bloq.situacao).toBe("bloqueado");
    const outro = await pesquisarSite("eps.com.br", leitor({ "https://eps.com.br/": pag("https://loja-generica.com/eps", `<a href="https://wa.me/5515996891049">x</a>`) }));
    expect(outro.situacao).toBe("sem_site");
    const nada = new ErroLeitura("sem_site", "Site não responde (ENOTFOUND)");
    const semSite = await pesquisarSite(
      "zeta.com.br",
      leitor({ "https://zeta.com.br/robots.txt": nada, "https://www.zeta.com.br/robots.txt": nada, "http://zeta.com.br/robots.txt": nada }),
    );
    expect(semSite.situacao).toBe("sem_site");
    const lento = new ErroLeitura("erro", "Tempo esgotado (8 s)");
    const erro = await pesquisarSite(
      "eta.com.br",
      leitor({ "https://eta.com.br/": lento, "https://www.eta.com.br/": lento, "http://eta.com.br/": lento }),
    );
    expect(erro).toMatchObject({ situacao: "erro", erro: "Tempo esgotado (8 s)" });
  });

  it("nunca acessa endereço interno", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.20.0.5", "192.168.0.10", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:10.0.0.1"]) {
      expect(enderecoProibido(ip), ip).toBe(true);
    }
    for (const ip of ["200.147.67.142", "192.0.78.24", "8.8.8.8", "2804:14c::1"]) expect(enderecoProibido(ip), ip).toBe(false);
  });
});

describe("E-mail da cadência (texto aprovado + descadastro)", () => {
  const token = "ab".repeat(24);
  const campos = { nome: "Vinícius", razaoSocial: "METALURGICA ALFA LTDA", nomeFantasia: null, nicho: "industria" };

  it("preenche os campos e sempre leva o descadastro", () => {
    const m = montarEmailCadencia({ assunto: "{empresa}: diagnóstico gratuito", corpo: "Olá! Aqui é {nome}.\n\nAjudamos {segmento}. Veja https://audita.seg.br", campos, token });
    expect(m.assunto).toBe("Metalurgica Alfa: diagnóstico gratuito");
    expect(m.texto).toContain("Ajudamos indústrias.");
    expect(m.texto).toContain(`https://audita.seg.br/empresa/descadastro?t=${token}`);
    expect(m.html).toContain(`href="https://audita.seg.br/empresa/descadastro?t=${token}"`);
    expect(m.html).toContain("Não quero receber mais e-mails");
    expect(m.cabecalhos["List-Unsubscribe"]).toBe(`<https://audita.seg.br/empresa/descadastro?t=${token}>`);
    expect(m.html).toContain("dados públicos de empresas (Receita Federal e site da própria empresa)");
  });

  it("campo desconhecido ou código inválido: não envia", () => {
    expect(() => preencher("Olá {cliente}", campos)).toThrow("campo desconhecido");
    expect(() => montarEmailCadencia({ assunto: "x", corpo: "y", campos, token: "123" })).toThrow();
    expect(montarEmailCadencia({ assunto: "<b>{empresa}</b>", corpo: "<script>x</script>", campos, token }).html).not.toContain("<script>");
    expect(primeiroNomeRemetente("Vinícius | AUDITA")).toBe("Vinícius");
    expect(primeiroNomeRemetente("[TESTE] Vinícius | AUDITA")).toBe("Vinícius");
    expect(primeiroNomeRemetente(null)).toBe("Equipe AUDITA");
  });
});

describe("Configuração do robô", () => {
  const base = { DATABASE_URL: "postgres://audita_robo:x@audita-db:5432/postgres" } as unknown as NodeJS.ProcessEnv;
  it("ROBO_AMBIENTE é obrigatório e só aceita producao ou desenvolvimento", () => {
    expect(() => lerConfig({ ...base })).toThrow("ROBO_AMBIENTE obrigatório");
    expect(() => lerConfig({ ...base, ROBO_AMBIENTE: "" })).toThrow("ROBO_AMBIENTE obrigatório");
    expect(() => lerConfig({ ...base, ROBO_AMBIENTE: "prod" })).toThrow("ROBO_AMBIENTE obrigatório");
    expect(lerConfig({ ...base, ROBO_AMBIENTE: "producao" }).producao).toBe(true);
    expect(lerConfig({ ...base, ROBO_AMBIENTE: "desenvolvimento" }).producao).toBe(false);
    expect(() => lerConfig({ ...base, ROBO_AMBIENTE: "producao", ROBO_AGORA: "2027-01-04T10:00:00-03:00" })).toThrow("produção");
  });
});
