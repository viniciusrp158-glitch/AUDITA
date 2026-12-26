/**
 * R1 — partes puras da tela Hoje (src/lib/hoje) e das rotas de notificação (src/lib/push/server): "Por onde começar",
 * selo, rodapé dos robôs, mensagem pronta do WhatsApp e validação das inscrições de push.
 */
import { describe, expect, it } from "vitest";
import { calcularSelo, porOndeComecar, saudeRobos, type ExecucaoRobo } from "@/lib/hoje/comecar";
import { exemploTexto, linkWhatsapp, mensagemWhatsapp, preencherTexto, primeiroNome, telefoneLegivel } from "@/lib/hoje/mensagem";
import type { HojeResumo } from "@/lib/hoje/types";
import { OPT_OUT_LINE } from "@/lib/prospect/messages";
import { ENDPOINT_PERMITIDO, inscricaoSchema, mesmaOrigem, nomeDoAparelho, VAPID_PUBLICA } from "@/lib/push/server";

const base: HojeResumo = {
  dia: "2026-12-28",
  diaUtil: true,
  feriado: null,
  proximoDiaUtil: "2026-12-29",
  filaTotal: 20,
  feitos: 0,
  pendentes: 20,
  meta: 20,
  retornos: 3,
  retornosAtrasados: 0,
  decisoes: 1,
  selo: 24,
};
const nada = { demandas: 0, propostas: 0 };

describe("Por onde começar", () => {
  it("segue a prioridade: atrasados → contatos → retornos → decisões → demandas → propostas → folga → tudo em dia", () => {
    expect(porOndeComecar({ ...base, retornosAtrasados: 2 }, nada)).toMatchObject({ tipo: "retornos_atrasados", titulo: "2 retornos atrasados", href: "#retornos" });
    expect(porOndeComecar(base, nada)).toMatchObject({ tipo: "contatos", titulo: "20 contatos prontos", acao: "Começar", href: "#fila" });
    expect(porOndeComecar({ ...base, feitos: 5, pendentes: 15 }, nada)).toMatchObject({ acao: "Continuar", detalhe: "Você já fez 5 de 20. Siga para o próximo." });
    expect(porOndeComecar({ ...base, pendentes: 1, feitos: 19 }, nada).titulo).toBe("1 contato pronto");
    const semFila = { ...base, pendentes: 0, feitos: 20 };
    expect(porOndeComecar(semFila, nada)).toMatchObject({ tipo: "retornos", titulo: "3 retornos para hoje" });
    expect(porOndeComecar({ ...semFila, retornos: 0 }, nada)).toMatchObject({ tipo: "decisoes", titulo: "1 decisão sua", href: "#precisa" });
    const limpo = { ...semFila, retornos: 0, decisoes: 0 };
    expect(porOndeComecar(limpo, { demandas: 2, propostas: 1 })).toMatchObject({ tipo: "demandas", titulo: "2 demandas pedem atenção" });
    expect(porOndeComecar(limpo, { demandas: 0, propostas: 1 })).toMatchObject({ tipo: "propostas", titulo: "1 proposta vencendo" });
    expect(porOndeComecar(limpo, nada)).toMatchObject({ tipo: "tudo_em_dia", detalhe: "Os 20 contatos de hoje estão feitos. Bom trabalho!" });
    expect(porOndeComecar({ ...limpo, filaTotal: 0, feitos: 0 }, nada).detalhe).toBe("Nada pendente agora. Bom trabalho!");
  });

  it("fim de semana e feriado: folga, com o dia da próxima fila", () => {
    const natal = { ...base, dia: "2026-12-25", diaUtil: false, feriado: "Natal", proximoDiaUtil: "2026-12-28", filaTotal: 0, pendentes: 0, retornos: 0, decisoes: 0 };
    expect(porOndeComecar(natal, nada)).toMatchObject({ tipo: "folga", titulo: "Feriado: Natal", detalhe: "A próxima fila sai segunda às 7h30." });
    expect(porOndeComecar({ ...natal, feriado: null, dia: "2026-12-26" }, nada).titulo).toBe("Dia de descanso");
    // Retorno atrasado continua vindo primeiro, mesmo na folga
    expect(porOndeComecar({ ...natal, retornosAtrasados: 1 }, nada).tipo).toBe("retornos_atrasados");
  });

  it("selo: contatos pendentes + retornos + decisões (até 999), a mesma conta do robô", () => {
    expect(calcularSelo({ pendentes: 20, retornos: 3, decisoes: 1 })).toBe(24);
    expect(calcularSelo({ pendentes: 900, retornos: 90, decisoes: 90 })).toBe(999);
    expect(calcularSelo({ pendentes: 0, retornos: 0, decisoes: 0 })).toBe(0);
  });
});

describe("Rodapé dos robôs", () => {
  const agora = new Date("2026-12-28T12:00:00Z");
  const ex = (tarefa: string, situacao: string, inicio: string, ultimo_ok: string | null = inicio): ExecucaoRobo => ({ tarefa, situacao, inicio, fim: inicio, mensagem: null, ultimo_ok });

  it("em dia, com a hora da última pesquisa (São Paulo)", () => {
    const s = saudeRobos([ex("despachante", "ok", "2026-12-28T11:40:00Z"), ex("pesquisador", "ok", "2026-12-28T08:12:00Z"), ex("fila", "ok", "2026-12-28T10:30:00Z")], agora);
    expect(s.situacao).toBe("em_dia");
    expect(s.texto).toBe("🤖 Robôs em dia · última pesquisa 05h12");
    expect(s.tarefas.map((t) => t.nome)).toEqual(["Pesquisa da noite", "Fila do dia", "Envio dos avisos"]);
  });

  it("tarefa com falha ou envio de avisos parado há mais de 2 horas: atenção", () => {
    expect(saudeRobos([ex("despachante", "ok", "2026-12-28T11:40:00Z"), ex("fila", "falhou", "2026-12-28T10:30:00Z", null)], agora).texto).toBe("⚠️ Robô com problema · Fila do dia");
    expect(saudeRobos([ex("despachante", "ok", "2026-12-28T09:00:00Z")], agora)).toMatchObject({ situacao: "atencao", texto: "⚠️ Robô com problema · Envio dos avisos" });
    expect(saudeRobos([], agora)).toMatchObject({ situacao: "sem_dados", texto: "🤖 Robôs ainda não rodaram" });
  });
});

describe("Mensagem pronta do WhatsApp", () => {
  const v = { usuario: "Vinícius Rocha Pereira", nomeFantasia: null, razaoSocial: "METALURGICA ALFA LTDA", nicho: "construcao" };

  it("sem texto aprovado: a mensagem padrão do Diretor, com o segmento e a linha de saída", () => {
    const r = mensagemWhatsapp(null, v);
    expect(r.modelo).toBe("whatsapp_padrao_diretor");
    expect(r.mensagem).toContain("Aqui é Vinícius, da AUDITA");
    expect(r.mensagem).toContain("Ajudamos construtoras");
    expect(r.mensagem).toContain("necessidades da Metalurgica Alfa");
    expect(r.mensagem.endsWith(OPT_OUT_LINE)).toBe(true);
  });

  it("com texto aprovado: preenche {nome}, {empresa} e {segmento} e registra a versão", () => {
    const r = mensagemWhatsapp({ versao: 3, corpo: "Oi! Sou {nome}. Ajudamos {segmento}. A {empresa} topa um diagnóstico? {nome}" }, v);
    expect(r).toEqual({ modelo: "whatsapp_diagnostico_v3", mensagem: "Oi! Sou Vinícius. Ajudamos construtoras. A Metalurgica Alfa topa um diagnóstico? Vinícius" });
    expect(preencherTexto("{outro} {empresa}", { nome: "A", empresa: "B", nicho: null })).toBe("{outro} B");
    expect(primeiroNome("  ")).toBe("Equipe AUDITA");
  });

  it("link wa.me com a mensagem codificada; telefone legível", () => {
    expect(linkWhatsapp("5515996891049", "Olá & tchau\nlinha 2")).toBe("https://wa.me/5515996891049?text=Ol%C3%A1%20%26%20tchau%0Alinha%202");
    expect(telefoneLegivel("5515996891049")).toBe("(15) 99689-1049");
    expect(telefoneLegivel("551532221234")).toBe("(15) 3222-1234");
  });

  it("exemplo para o Diretor ler antes de aprovar (empresa fictícia; e-mail com assunto)", () => {
    expect(exemploTexto("Olá, {empresa}! Aqui é {nome}.", "{empresa}: diagnóstico", "Vinícius Rocha")).toBe("Assunto: Metalúrgica Exemplo: diagnóstico\n\nOlá, Metalúrgica Exemplo! Aqui é Vinícius.");
  });
});

describe("Inscrição de notificação (rotas /api/push)", () => {
  const ok = {
    subscription: {
      endpoint: "https://web.push.apple.com/QGx1c3Rlci1kZS10ZXN0ZQ",
      keys: { p256dh: "B".repeat(87), auth: "a".repeat(22) },
    },
    device: "iPhone",
  };

  it("aceita os serviços de push conhecidos e recusa qualquer outro endereço", () => {
    expect(inscricaoSchema.safeParse(ok).success).toBe(true);
    for (const e of [
      "https://fcm.googleapis.com/fcm/send/abc",
      "https://updates.push.services.mozilla.com/wpush/v2/x",
      "https://push.services.mozilla.com/x",
      "https://wns2-par02p.notify.windows.com/w/?token=x",
      "https://web.push.apple.com/x",
    ]) {
      expect(ENDPOINT_PERMITIDO.test(e), e).toBe(true);
    }
    for (const e of [
      "http://web.push.apple.com/x",
      "https://push.apple.com.golpe.io/x",
      "https://push.apple.com/x",
      "https://android.googleapis.com/gcm/send/x",
      "https://storage.googleapis.com/x",
      "https://golpe.mozilla.com/x",
      "https://notify.windows.com/x",
      "https://golpe.windows.com/x",
      "https://127.0.0.1/x",
      "https://audita.seg.br/x",
    ]) {
      expect(inscricaoSchema.safeParse({ ...ok, subscription: { ...ok.subscription, endpoint: e } }).success, e).toBe(false);
    }
    expect(inscricaoSchema.safeParse({ ...ok, subscription: { ...ok.subscription, keys: { p256dh: "<script>", auth: "x" } } }).success).toBe(false);
  });

  it("nome do aparelho, chave VAPID e mesma origem", () => {
    expect(nomeDoAparelho("Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X)")).toBe("iPhone");
    expect(nomeDoAparelho("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")).toBe("Windows");
    expect(nomeDoAparelho(null)).toBe("Computador");
    expect(VAPID_PUBLICA.test("B" + "x".repeat(86))).toBe(true);
    expect(VAPID_PUBLICA.test("curta")).toBe(false);
    const req = (origin: string | null) => new Request("https://audita.seg.br/empresa/api/push/subscribe", { method: "POST", headers: { host: "audita.seg.br", ...(origin ? { origin } : {}) } });
    expect(mesmaOrigem(req("https://audita.seg.br"))).toBe(true);
    expect(mesmaOrigem(req("https://golpe.com"))).toBe(false);
    expect(mesmaOrigem(req(null))).toBe(true);
  });
});
