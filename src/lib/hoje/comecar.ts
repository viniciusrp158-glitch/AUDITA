/**
 * "Por onde começar" e rodapé dos robôs da tela Hoje (arquivo puro, sem banco, testado em tests/unit/r1-hoje.test.ts).
 * Prioridade: retornos atrasados → contatos da fila → retornos de hoje → decisões do Diretor → demandas → propostas →
 * folga (fim de semana/feriado) → tudo em dia.
 */
import type { Comecar, HojeResumo, SaudeRobos } from "./types";

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const NOME_DIA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const diaDaSemana = (dia: string) => NOME_DIA[new Date(`${dia}T12:00:00Z`).getUTCDay()];

export function porOndeComecar(r: HojeResumo, extra: { demandas: number; propostas: number }): Comecar {
  if (r.retornosAtrasados > 0) {
    return {
      tipo: "retornos_atrasados",
      emoji: "🔁",
      titulo: `${plural(r.retornosAtrasados, "retorno atrasado", "retornos atrasados")}`,
      detalhe: "Quem já respondeu ou espera sua volta vem primeiro.",
      acao: "Ver retornos",
      href: "#retornos",
    };
  }
  if (r.pendentes > 0) {
    return {
      tipo: "contatos",
      emoji: "📲",
      titulo: `${plural(r.pendentes, "contato pronto", "contatos prontos")}`,
      detalhe: r.feitos > 0 ? `Você já fez ${r.feitos} de ${r.filaTotal}. Siga para o próximo.` : "Mensagem pronta: é abrir o WhatsApp e enviar.",
      acao: r.feitos > 0 ? "Continuar" : "Começar",
      href: "#fila",
    };
  }
  if (r.retornos > 0) {
    return {
      tipo: "retornos",
      emoji: "🔁",
      titulo: `${plural(r.retornos, "retorno para hoje", "retornos para hoje")}`,
      detalhe: "Responda quem está esperando.",
      acao: "Ver retornos",
      href: "#retornos",
    };
  }
  if (r.decisoes > 0) {
    return {
      tipo: "decisoes",
      emoji: "✋",
      titulo: `${plural(r.decisoes, "decisão sua", "decisões suas")}`,
      detalhe: "Textos, documentos ou avisos que só você resolve.",
      acao: "Resolver",
      href: "#precisa",
    };
  }
  if (extra.demandas > 0) {
    return {
      tipo: "demandas",
      emoji: "📋",
      titulo: `${plural(extra.demandas, "demanda pede atenção", "demandas pedem atenção")}`,
      detalhe: "Prazo vencido ou parada aguardando o cliente.",
      acao: "Ver demandas",
      href: "#dia",
    };
  }
  if (extra.propostas > 0) {
    return {
      tipo: "propostas",
      emoji: "📄",
      titulo: `${plural(extra.propostas, "proposta vencendo", "propostas vencendo")}`,
      detalhe: "Vale um contato antes que expire.",
      acao: "Ver propostas",
      href: "#dia",
    };
  }
  if (!r.diaUtil) {
    return {
      tipo: "folga",
      emoji: "🌤️",
      titulo: r.feriado ? `Feriado: ${r.feriado}` : "Dia de descanso",
      detalhe: `A próxima fila sai ${diaDaSemana(r.proximoDiaUtil)} às 7h30.`,
      acao: "Ver prospecção",
      href: "/prospeccao",
    };
  }
  return {
    tipo: "tudo_em_dia",
    emoji: "✅",
    titulo: "Tudo em dia",
    detalhe: r.filaTotal > 0 ? `Os ${r.filaTotal} contatos de hoje estão feitos. Bom trabalho!` : "Nada pendente agora. Bom trabalho!",
    acao: "Ver prospecção",
    href: "/prospeccao",
  };
}

/** Selo da aba Hoje / ícone do app (mesma conta do robô): pendentes + retornos + decisões. */
export function calcularSelo(r: Pick<HojeResumo, "pendentes" | "retornos" | "decisoes">): number {
  return Math.min(999, Math.max(0, r.pendentes) + Math.max(0, r.retornos) + Math.max(0, r.decisoes));
}

export const NOME_TAREFA_ROBO: Record<string, string> = {
  pesquisador: "Pesquisa da noite",
  funil: "Limpeza do funil",
  fila: "Fila do dia",
  resumo: "Resumo das 8h",
  cadencia: "E-mails da sequência",
  semana: "Resumo da semana",
  guardiao: "Guardião",
  despachante: "Envio dos avisos",
};

export type ExecucaoRobo = { tarefa: string; situacao: string; inicio: string; fim: string | null; mensagem: string | null; ultimo_ok: string | null };

const horaSP = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso)).replace(":", "h");

/**
 * Rodapé dos robôs a partir de robos_resumo() (última execução de cada tarefa em 8 dias).
 * "Atenção" quando a última execução de alguma tarefa falhou ou o envio de avisos está parado há mais de 2 horas.
 */
export function saudeRobos(execucoes: ExecucaoRobo[], agora: Date = new Date()): SaudeRobos {
  const tarefas = execucoes
    .map((e) => ({ tarefa: e.tarefa, nome: NOME_TAREFA_ROBO[e.tarefa] ?? e.tarefa, situacao: e.situacao, fim: e.fim, ultimoOk: e.ultimo_ok, mensagem: e.mensagem }))
    .sort((a, b) => Object.keys(NOME_TAREFA_ROBO).indexOf(a.tarefa) - Object.keys(NOME_TAREFA_ROBO).indexOf(b.tarefa));
  if (!tarefas.length) return { situacao: "sem_dados", texto: "🤖 Robôs ainda não rodaram", tarefas };
  const falhas = tarefas.filter((t) => t.situacao === "falhou");
  const despachante = execucoes.find((e) => e.tarefa === "despachante");
  // O despachante registra ao menos uma execução por hora: mais de 2 horas sem registro = robô parado
  const despachanteParado = despachante ? agora.getTime() - Date.parse(despachante.inicio) > 2 * 3600_000 : false;
  if (falhas.length || despachanteParado) {
    const nome = falhas[0]?.nome ?? NOME_TAREFA_ROBO.despachante;
    return { situacao: "atencao", texto: `⚠️ Robô com problema · ${nome}`, tarefas };
  }
  const pesquisa = execucoes.find((e) => e.tarefa === "pesquisador");
  const quando = pesquisa?.ultimo_ok ?? pesquisa?.fim;
  return { situacao: "em_dia", texto: quando ? `🤖 Robôs em dia · última pesquisa ${horaSP(quando)}` : "🤖 Robôs em dia", tarefas };
}
