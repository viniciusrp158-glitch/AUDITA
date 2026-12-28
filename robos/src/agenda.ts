/**
 * Agenda interna do robô (fuso de São Paulo) e a avaliação do guardião. Funções puras: recebem o instante e as
 * execuções registradas em audita.robot_runs e dizem o que fazer.
 *
 *   pesquisador  todos os dias, 00h30–05h30 (para antes, se já houver 60 contatos prontos)
 *   fila         dias úteis, a partir das 7h30 (até 12h, se o robô estava parado)
 *   resumo       todos os dias, a partir das 8h (até 12h)
 *   cadencia     dias úteis, das 9h às 11h (só textos aprovados)
 *   semana       sexta-feira, a partir das 17h (até 19h30)
 *   guardiao     a cada 15 minutos
 *   despachante  a cada ~30 segundos
 *   funil        todos os dias, uma vez, a partir das 7h (V3: encerra os "sem retorno" de 21 dias; fora do silêncio)
 */
import { diaUtil } from "./feriados";
import { diaDaSemana, instanteSP, partesSP } from "./tempo";

export type TarefaAgendada = "pesquisador" | "fila" | "resumo" | "cadencia" | "semana";
export type Tarefa = TarefaAgendada | "guardiao" | "despachante" | "funil";
export const TAREFAS: Tarefa[] = ["pesquisador", "fila", "resumo", "cadencia", "semana", "guardiao", "despachante", "funil"];

export type Janela = {
  dias: "todos" | "uteis" | "sexta";
  inicio: [number, number];
  fim: [number, number];
  /** Acima disso, uma execução "rodando" é considerada travada. */
  duracaoMaxMin: number;
};

export const JANELAS: Record<TarefaAgendada, Janela> = {
  pesquisador: { dias: "todos", inicio: [0, 30], fim: [5, 30], duracaoMaxMin: 360 },
  fila: { dias: "uteis", inicio: [7, 30], fim: [12, 0], duracaoMaxMin: 30 },
  resumo: { dias: "todos", inicio: [8, 0], fim: [12, 0], duracaoMaxMin: 30 },
  cadencia: { dias: "uteis", inicio: [9, 0], fim: [11, 0], duracaoMaxMin: 150 },
  semana: { dias: "sexta", inicio: [17, 0], fim: [19, 30], duracaoMaxMin: 30 },
};
export const ORDEM: TarefaAgendada[] = ["pesquisador", "fila", "resumo", "cadencia", "semana"];

export const INTERVALO_DESPACHANTE_MS = 30_000;
export const INTERVALO_GUARDIAO_MIN = 15;
/** Tolerância antes de o guardião considerar que a tarefa "não rodou". */
export const CARENCIA_MIN = 10;
/** Tentativas por horário: a primeira e mais 2. */
export const MAX_TENTATIVAS = 3;

export function diaDaTarefa(t: TarefaAgendada, dia: string): boolean {
  const j = JANELAS[t];
  if (j.dias === "uteis") return diaUtil(dia);
  if (j.dias === "sexta") return diaDaSemana(dia) === 5;
  return true;
}

/** Horário previsto (início da janela) da tarefa no dia, ou null se ela não roda nesse dia. */
export function previsto(t: TarefaAgendada, dia: string): Date | null {
  return diaDaTarefa(t, dia) ? instanteSP(dia, ...JANELAS[t].inicio) : null;
}

export function fimDaJanela(t: TarefaAgendada, dia: string): Date {
  return instanteSP(dia, ...JANELAS[t].fim);
}

/** A janela da tarefa está aberta agora? Devolve o horário previsto e o fim. */
export function janelaAberta(t: TarefaAgendada, agora: Date): { previsto: Date; fim: Date } | null {
  const { dia } = partesSP(agora);
  const p = previsto(t, dia);
  if (!p) return null;
  const fim = fimDaJanela(t, dia);
  return agora >= p && agora < fim ? { previsto: p, fim } : null;
}

/** Tarefas com a janela aberta agora, na ordem (quem executa confere se já rodou nesse horário). */
export function tarefasDevidas(agora: Date): { tarefa: TarefaAgendada; previsto: Date; fim: Date }[] {
  return ORDEM.flatMap((tarefa) => {
    const j = janelaAberta(tarefa, agora);
    return j ? [{ tarefa, ...j }] : [];
  });
}

/**
 * V3 — funil sem manutenção: uma vez por dia, das 7h às 20h (fora do silêncio), o robô encerra como "Sem retorno" os
 * leads que aguardam resposta há 21 dias (audita.robo_encerrar_sem_retorno, idempotente). Fica fora de ORDEM (não
 * entra na avaliação do guardião): se uma rodada falhar, a do dia seguinte encerra o que faltou. Devolve o horário
 * previsto do dia (7h) ou null fora da janela.
 */
export const JANELA_FUNIL: { inicio: [number, number]; fim: [number, number] } = { inicio: [7, 0], fim: [20, 0] };
export function previstoFunil(agora: Date): Date | null {
  const { dia } = partesSP(agora);
  const p = instanteSP(dia, ...JANELA_FUNIL.inicio);
  return agora >= p && agora < instanteSP(dia, ...JANELA_FUNIL.fim) ? p : null;
}

/** Horário (múltiplo de 15 minutos) da rodada do guardião. */
export function previstoGuardiao(agora: Date): Date {
  const passo = INTERVALO_GUARDIAO_MIN * 60_000;
  return new Date(Math.floor(agora.getTime() / passo) * passo);
}

// ---------------------------------------------------------------------------------------------------------------------
// Guardião
// ---------------------------------------------------------------------------------------------------------------------
/** Execução como vem de audita.robo_saude() (jsonb). */
export type Execucao = {
  tarefa: Tarefa;
  previsto: string | null;
  situacao: "rodando" | "ok" | "falhou" | "pulado";
  tentativa: number;
  inicio: string;
  fim: string | null;
  mensagem: string | null;
};

export type Motivo = "falhou" | "nao_rodou" | "travada";
export type AcaoGuardiao =
  | { tipo: "repetir"; tarefa: TarefaAgendada; previsto: Date; tentativa: number }
  | { tipo: "alertar"; tarefa: TarefaAgendada | "despachante"; motivo: Motivo };

const mesmoInstante = (a: string | null, b: Date) => a !== null && new Date(a).getTime() === b.getTime();

/**
 * O que o guardião faz agora, olhando as execuções das últimas horas:
 *  - tarefa que falhou com a janela aberta → tenta de novo (até 3 tentativas no horário);
 *  - falhou 3 vezes, ou falhou e a janela fechou → alerta "falhou";
 *  - não rodou e a janela fechou → alerta "não rodou" (só se o robô já estava ativo antes do horário: na primeira
 *    instalação não há alarme falso);
 *  - não rodou com a janela aberta (passada a carência) → roda agora;
 *  - "rodando" além da duração máxima → alerta "travada";
 *  - despachante falhando nas últimas 3 rodadas seguidas → alerta.
 * O limite de 1 alerta por problema por dia fica na chave do aviso (guardiao:<tarefa>:<dia>).
 */
export function avaliarGuardiao(agora: Date, execucoes: Execucao[]): AcaoGuardiao[] {
  const acoes: AcaoGuardiao[] = [];
  const { dia } = partesSP(agora);
  const maisAntiga = execucoes.reduce<number>((m, e) => Math.min(m, new Date(e.inicio).getTime()), Number.POSITIVE_INFINITY);
  for (const tarefa of ORDEM) {
    const p = previsto(tarefa, dia);
    if (!p || agora.getTime() < p.getTime() + CARENCIA_MIN * 60_000) continue;
    const aberta = agora < fimDaJanela(tarefa, dia);
    const doHorario = execucoes.filter((e) => e.tarefa === tarefa && mesmoInstante(e.previsto, p)).sort((a, b) => b.tentativa - a.tentativa || b.inicio.localeCompare(a.inicio));
    const ultima = doHorario[0];
    if (!ultima) {
      if (aberta) acoes.push({ tipo: "repetir", tarefa, previsto: p, tentativa: 1 });
      else if (maisAntiga < p.getTime()) acoes.push({ tipo: "alertar", tarefa, motivo: "nao_rodou" });
      continue;
    }
    if (ultima.situacao === "rodando") {
      if (agora.getTime() - new Date(ultima.inicio).getTime() > JANELAS[tarefa].duracaoMaxMin * 60_000) acoes.push({ tipo: "alertar", tarefa, motivo: "travada" });
      continue;
    }
    if (ultima.situacao === "falhou") {
      if (aberta && ultima.tentativa < MAX_TENTATIVAS) acoes.push({ tipo: "repetir", tarefa, previsto: p, tentativa: ultima.tentativa + 1 });
      else acoes.push({ tipo: "alertar", tarefa, motivo: "falhou" });
    }
  }
  const desp = execucoes
    .filter((e) => e.tarefa === "despachante" && agora.getTime() - new Date(e.inicio).getTime() <= 30 * 60_000)
    .sort((a, b) => b.inicio.localeCompare(a.inicio))
    .slice(0, 3);
  if (desp.length === 3 && desp.every((e) => e.situacao === "falhou")) acoes.push({ tipo: "alertar", tarefa: "despachante", motivo: "falhou" });
  return acoes;
}
