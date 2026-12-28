/**
 * Regras da tela Hoje e do cartão de notificações (V2, onda 2) sem banco nem navegador — testadas em
 * tests/unit/v2-hoje.test.ts. Os dados vêm de getHoje() (src/lib/hoje, agente Robôs); aqui só o que a tela decide:
 * quantos itens mostrar, qual o próximo contato, a cor do selo dos robôs e os textos curtos das notificações.
 */
import type { Comecar, ContatoFila, HojeResumo, MarcacaoContato, SaudeRobos, SituacaoContato } from "@/lib/hoje/types";
import type { PushStatus } from "@/lib/push/client";

/** Cada bloco mostra no máximo 3 itens; o resto fica no "ver todos". */
export const MAX_POR_BLOCO = 3;

export function primeiros<T>(itens: T[], max: number = MAX_POR_BLOCO): { visiveis: T[]; resto: T[] } {
  return { visiveis: itens.slice(0, max), resto: itens.slice(max) };
}

/** Feito = qualquer resultado, menos "pendente" e "pulado" (pulado volta para o fim da fila). */
export const contatoFeito = (s: SituacaoContato) => s !== "pendente" && s !== "pulado";

/** Situação de cada contato depois das marcações feitas nesta tela (antes de o servidor devolver a fila nova). */
export function aplicarMarcacoes(fila: ContatoFila[], marcados: Record<string, MarcacaoContato>): ContatoFila[] {
  return fila.map((c) => (marcados[c.id] ? { ...c, situacao: marcados[c.id] } : c));
}

/**
 * Próximo contato depois de marcar `atualId`: o que o servidor indicou (se ainda estiver por fazer); senão o primeiro
 * pendente depois do atual, depois o primeiro pendente do começo e, por último, os pulados. null = fila concluída.
 */
export function proximoContato(fila: ContatoFila[], atualId: string | null, indicado?: string | null): ContatoFila | null {
  const porFazer = (c: ContatoFila) => c.id !== atualId && (c.situacao === "pendente" || c.situacao === "pulado");
  const sugerido = indicado ? fila.find((c) => c.id === indicado && porFazer(c)) : undefined;
  if (sugerido) return sugerido;
  const i = atualId ? fila.findIndex((c) => c.id === atualId) : -1;
  const depois = fila.slice(i + 1).find((c) => c.id !== atualId && c.situacao === "pendente");
  return depois ?? fila.find((c) => c.id !== atualId && c.situacao === "pendente") ?? fila.find(porFazer) ?? null;
}

/** Os próximos da fila depois do atual (pendentes primeiro, pulados no fim). */
export function filaDepois(fila: ContatoFila[], atualId: string | null): ContatoFila[] {
  const resto = fila.filter((c) => c.id !== atualId && !contatoFeito(c.situacao));
  return [...resto.filter((c) => c.situacao === "pendente"), ...resto.filter((c) => c.situacao === "pulado")];
}

/** Resultados em um toque (ordem dos botões). "Sem WhatsApp" (põe outra empresa no lugar) e "Não contatar" pedem um segundo toque. */
export const BOTOES_RESULTADO: { situacao: MarcacaoContato; rotulo: string; emoji: string; confirmar?: boolean }[] = [
  { situacao: "enviado", rotulo: "Enviei", emoji: "✅" },
  { situacao: "respondeu", rotulo: "Respondeu", emoji: "💬" },
  { situacao: "quer_diagnostico", rotulo: "Quer diagnóstico", emoji: "🎯" },
  { situacao: "sem_whatsapp", rotulo: "Sem WhatsApp", emoji: "🚫", confirmar: true },
  { situacao: "pulado", rotulo: "Pular", emoji: "⏭️" },
  { situacao: "nao_contatar", rotulo: "Não contatar", emoji: "⛔", confirmar: true },
];

/** Mensagens da página de exemplo (dados fictícios, nada é gravado) — as mesmas frases das ações reais. */
export const MENSAGEM_EXEMPLO: Record<MarcacaoContato, string> = {
  enviado: "✅ Registrado. Retorno agendado em 2 dias úteis.",
  sem_whatsapp: "🚫 Anotado: número sem WhatsApp.",
  pulado: "⏭️ Pulado. Ele volta no fim da fila.",
  nao_contatar: "⛔ Pronto. Essa empresa não será mais contatada.",
  respondeu: "💬 Anotado. Responda até amanhã.",
  quer_diagnostico: "🎯 Ótimo! Agende o diagnóstico até amanhã.",
};

/** Depois do "sem WhatsApp": a vaga foi reposta (entrou outra empresa) ou não há mais candidatos hoje. */
export const REPOSICAO = { reposto: "Entrou outra empresa na fila.", semCandidatos: "Sem mais empresas para repor hoje." } as const;
export const mensagemSemWhatsapp = (reposto: boolean) => `${MENSAGEM_EXEMPLO.sem_whatsapp} ${reposto ? REPOSICAO.reposto : REPOSICAO.semCandidatos}`;

/** Barra "x de 20": só envios reais, até 100%. */
export const progressoMeta = (envios: number, meta: number) => Math.min(100, meta > 0 ? Math.round((envios / meta) * 100) : 0);

/** O pedido de ajuste de um texto precisa dizer o que mudar (3 a 500 caracteres, como a ação do servidor). */
export function ajusteValido(observacao: string): boolean {
  const n = observacao.trim().length;
  return n >= 3 && n <= 500;
}

/** Selo do rodapé dos robôs: verde (em dia), amarelo (ainda sem execuções) ou vermelho (problema). */
export type CorRobos = "verde" | "amarelo" | "vermelho";
export function corRobos(s: SaudeRobos["situacao"]): CorRobos {
  return s === "em_dia" ? "verde" : s === "atencao" ? "vermelho" : "amarelo";
}

const diaSP = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);
const horaSP = (d: Date) =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", hour12: false }).format(d).replace(":", "h");

/** "hoje 05h12", "ontem 22h40" ou "23/12 05h12" (fuso de São Paulo). */
export function quandoCurto(iso: string, agora: Date = new Date()): string {
  const d = new Date(iso);
  const dia = diaSP(d);
  const hoje = diaSP(agora);
  const ontem = diaSP(new Date(agora.getTime() - 864e5));
  const prefixo = dia === hoje ? "hoje" : dia === ontem ? "ontem" : `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
  return `${prefixo} ${horaSP(d)}`;
}

/** Horário da última execução de qualquer tarefa dos robôs (a mais recente que terminou). */
export function ultimaExecucao(tarefas: SaudeRobos["tarefas"], agora: Date = new Date()): string | null {
  const fins = tarefas.map((t) => t.fim).filter((f): f is string => !!f && !Number.isNaN(Date.parse(f)));
  if (!fins.length) return null;
  const ultimo = fins.reduce((a, b) => (Date.parse(b) > Date.parse(a) ? b : a));
  return quandoCurto(ultimo, agora);
}

/** Nome do aparelho na lista de inscrições (enablePush). */
export function nomeAparelho(userAgent: string, toques: number = 0): string {
  if (/iPad/.test(userAgent) || (userAgent.includes("Macintosh") && toques > 1)) return "iPad";
  if (/iPhone|iPod/.test(userAgent)) return "iPhone";
  if (/Android/.test(userAgent)) return "Android";
  return "Computador";
}

/** Rótulo curto da situação das notificações neste aparelho (selo do cartão no Perfil). */
export const ROTULO_PUSH: Record<PushStatus, { texto: string; tom: "ok" | "neutro" | "alerta" | "erro" }> = {
  ligado: { texto: "Ligadas", tom: "ok" },
  desligado: { texto: "Desligadas", tom: "neutro" },
  instalar: { texto: "Falta instalar", tom: "alerta" },
  bloqueado: { texto: "Bloqueadas", tom: "erro" },
  sem_suporte: { texto: "Sem suporte", tom: "neutro" },
};

/** Frase ao lado do anel, sem outro número (o anel já diz "x de 20"). */
export function fraseAnel(r: Pick<HojeResumo, "feitos" | "meta" | "pendentes" | "filaTotal" | "feriado">): string {
  if (r.pendentes > 0) return "Siga a fila abaixo.";
  if (r.filaTotal > 0) return "Fila de hoje feita.";
  if (r.feriado) return `Feriado: ${r.feriado}`;
  return "A fila ainda não saiu.";
}

/**
 * "Por onde começar" diz só a ação, sem contagem (Auditor, 25/12/2026): o título e a frase de getHoje() trazem números
 * ("3 contatos prontos", "Você já fez 2 de 7"); aqui viram frases fixas por tipo. Emoji, botão e destino continuam.
 */
export function comecarSemNumero(c: Comecar, r: Pick<HojeResumo, "feitos">): Comecar {
  const t: Record<Comecar["tipo"], [string, string] | null> = {
    retornos_atrasados: ["Retornos atrasados", "Quem espera sua volta vem primeiro."],
    contatos: ["Contatos do dia", r.feitos > 0 ? "Siga para o próximo contato." : "Mensagem pronta: é abrir o WhatsApp e enviar."],
    retornos: ["Retornos de hoje", "Responda quem está esperando."],
    decisoes: ["Decisões suas", "Textos, documentos ou avisos que só você resolve."],
    demandas: ["Demandas pedem atenção", "Prazo vencido ou parada aguardando o cliente."],
    propostas: ["Propostas vencendo", "Vale um contato antes que expire."],
    folga: null,
    tudo_em_dia: ["Tudo em dia", "Nada pendente agora. Bom trabalho!"],
  };
  const novo = t[c.tipo];
  return novo ? { ...c, titulo: novo[0], detalhe: novo[1] } : c;
}
