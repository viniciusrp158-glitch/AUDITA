/**
 * V2, onda 2 — regras da tela Hoje e do cartão de notificações (src/components/hoje/regras.ts) e a página de exemplo
 * com dados fictícios (src/components/hoje/exemplo.ts). Sem banco nem navegador.
 */
import { describe, expect, it } from "vitest";
import { hojeExemplo } from "@/components/hoje/exemplo";
import {
  BOTOES_RESULTADO,
  comecarSemNumero,
  fraseAnel,
  ajusteValido,
  aplicarMarcacoes,
  contatoFeito,
  corRobos,
  filaDepois,
  nomeAparelho,
  primeiros,
  proximoContato,
  quandoCurto,
  ultimaExecucao,
} from "@/components/hoje/regras";
import type { ContatoFila, SituacaoContato } from "@/lib/hoje/types";

const c = (n: number, situacao: SituacaoContato = "pendente") => ({ id: `id${n}`, posicao: n, situacao }) as ContatoFila;

describe("blocos com no máximo 3 itens", () => {
  it("separa os 3 primeiros do resto (ver todos)", () => {
    expect(primeiros([1, 2, 3, 4, 5])).toEqual({ visiveis: [1, 2, 3], resto: [4, 5] });
    expect(primeiros([1])).toEqual({ visiveis: [1], resto: [] });
  });
});

describe("contato a contato", () => {
  it("feito é qualquer resultado menos pendente e pulado", () => {
    expect(contatoFeito("pendente")).toBe(false);
    expect(contatoFeito("pulado")).toBe(false);
    expect(contatoFeito("enviado")).toBe(true);
    expect(contatoFeito("nao_contatar")).toBe(true);
  });
  it("aplica as marcações feitas na tela", () => {
    expect(aplicarMarcacoes([c(1), c(2)], { id2: "enviado" }).map((x) => x.situacao)).toEqual(["pendente", "enviado"]);
  });
  it("próximo: o indicado pelo servidor, senão o pendente seguinte, depois do começo e por último os pulados", () => {
    const fila = [c(1, "enviado"), c(2), c(3, "pulado"), c(4), c(5)];
    expect(proximoContato(fila, "id2", "id5")?.id).toBe("id5");
    expect(proximoContato(fila, "id2", "id1")?.id).toBe("id4"); // indicado já feito: ignora
    expect(proximoContato(fila, "id4")?.id).toBe("id5");
    expect(proximoContato(fila, "id5")?.id).toBe("id2"); // volta ao começo
    expect(proximoContato([c(1, "enviado"), c(2, "pulado"), c(3)], "id3")?.id).toBe("id2"); // só pulados restam
    expect(proximoContato([c(1, "enviado"), c(2)], "id2")).toBeNull(); // fila concluída
    expect(proximoContato([c(1, "enviado"), c(2)], null)?.id).toBe("id2");
  });
  it("a seguir: pendentes antes dos pulados, sem o atual nem os feitos", () => {
    expect(filaDepois([c(1, "pulado"), c(2), c(3, "enviado"), c(4)], "id2").map((x) => x.id)).toEqual(["id4", "id1"]);
  });
  it("seis resultados; 'Sem WhatsApp' (V3: repõe na hora) e 'Não contatar' pedem confirmação", () => {
    expect(BOTOES_RESULTADO).toHaveLength(6);
    expect(BOTOES_RESULTADO.filter((b) => b.confirmar).map((b) => b.situacao)).toEqual(["sem_whatsapp", "nao_contatar"]);
  });
});

describe("aprovação de textos", () => {
  it("pedido de ajuste exige de 3 a 500 caracteres", () => {
    expect(ajusteValido("  ")).toBe(false);
    expect(ajusteValido("ok")).toBe(false);
    expect(ajusteValido("mais curto")).toBe(true);
    expect(ajusteValido("x".repeat(501))).toBe(false);
  });
});

describe("rodapé dos robôs", () => {
  it("verde em dia, amarelo sem execuções, vermelho com problema", () => {
    expect(corRobos("em_dia")).toBe("verde");
    expect(corRobos("sem_dados")).toBe("amarelo");
    expect(corRobos("atencao")).toBe("vermelho");
  });
  it("horário curto da última execução (São Paulo)", () => {
    const agora = new Date("2026-12-25T15:00:00Z"); // 12h em SP
    expect(quandoCurto("2026-12-25T08:12:00Z", agora)).toBe("hoje 05h12");
    expect(quandoCurto("2026-12-25T01:40:00Z", agora)).toBe("ontem 22h40");
    expect(quandoCurto("2026-12-23T08:12:00Z", agora)).toBe("23/12 05h12");
    const t = (fim: string | null) => ({ tarefa: "x", nome: "x", situacao: "ok", fim, ultimoOk: null, mensagem: null });
    expect(ultimaExecucao([t("2026-12-25T08:12:00Z"), t("2026-12-25T10:31:00Z"), t(null)], agora)).toBe("hoje 07h31");
    expect(ultimaExecucao([t(null)], agora)).toBeNull();
  });
});

describe("notificações", () => {
  it("nome do aparelho", () => {
    expect(nomeAparelho("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)")).toBe("iPhone");
    expect(nomeAparelho("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15)", 5)).toBe("iPad");
    expect(nomeAparelho("Mozilla/5.0 (Linux; Android 14)")).toBe("Android");
    expect(nomeAparelho("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")).toBe("Computador");
  });
});

describe("página de exemplo (dados fictícios)", () => {
  const h = hojeExemplo("2026-12-28", "Vinicius Rocha Pereira", new Date("2026-12-28T15:00:00Z"));
  it("tudo identificado como teste e com WhatsApp oficial wa.me", () => {
    expect(h.incluiTeste).toBe(true);
    expect(h.fila.every((x) => x.empresa.startsWith("[TESTE]") && x.teste && x.linkWhatsapp.startsWith("https://wa.me/55"))).toBe(true);
    expect(h.fila[2].mensagem).toContain("Vinicius");
  });
  it("resumo coerente com a fila e próximo contato pendente", () => {
    expect(h.resumo.feitos).toBe(2);
    expect(h.resumo.pendentes).toBe(4);
    expect(h.proximo?.empresa).toBe("[TESTE] Transportes Gama");
    expect(h.comecar.href).toBe("#fila");
  });
  it("dois textos para aprovar, com exemplo preenchido", () => {
    const textos = h.precisaDeVoce.filter((p) => p.tipo === "texto");
    expect(textos).toHaveLength(2);
    for (const t of textos) if (t.tipo === "texto") expect(t.texto.exemplo).not.toMatch(/\{(nome|empresa|segmento)\}/);
    expect(h.robos?.situacao).toBe("em_dia");
  });
});

describe("topo da tela Hoje: um número só (o anel)", () => {
  it("Por onde começar sem contagem, mantendo emoji, botão e destino", () => {
    const c = { tipo: "contatos" as const, emoji: "📲", titulo: "5 contatos prontos", detalhe: "Você já fez 2 de 7. Siga para o próximo.", acao: "Continuar", href: "#fila" };
    const s = comecarSemNumero(c, { feitos: 2 });
    expect(s).toMatchObject({ titulo: "Contatos do dia", detalhe: "Siga para o próximo contato.", acao: "Continuar", href: "#fila", emoji: "📲" });
    for (const tipo of ["retornos_atrasados", "contatos", "retornos", "decisoes", "demandas", "propostas", "tudo_em_dia"] as const) {
      const r = comecarSemNumero({ ...c, tipo, titulo: "8 x", detalhe: "Os 7 contatos" }, { feitos: 0 });
      expect(r.titulo + r.detalhe).not.toMatch(/\d/);
    }
  });
  it("frase do anel sem números", () => {
    expect(fraseAnel({ feitos: 2, meta: 20, pendentes: 4, filaTotal: 7, feriado: null })).not.toMatch(/\d/);
    expect(fraseAnel({ feitos: 7, meta: 20, pendentes: 0, filaTotal: 7, feriado: null })).toBe("Fila de hoje feita.");
    expect(fraseAnel({ feitos: 0, meta: 20, pendentes: 0, filaTotal: 0, feriado: "Natal" })).toBe("Feriado: Natal");
  });
});
