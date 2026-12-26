/**
 * Datas e horas no fuso de São Paulo (America/Sao_Paulo), sem depender do fuso do servidor. Funções puras.
 * Dia = "AAAA-MM-DD".
 */
export const FUSO = "America/Sao_Paulo";

const partesFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: FUSO,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

export type PartesSP = { dia: string; hora: number; minuto: number; diaSemana: number };

/** Dia, hora e minuto em São Paulo. diaSemana: 0 = domingo … 6 = sábado. */
export function partesSP(instante: Date): PartesSP {
  const p = Object.fromEntries(partesFmt.formatToParts(instante).map((x) => [x.type, x.value]));
  const dia = `${p.year}-${p.month}-${p.day}`;
  return { dia, hora: Number(p.hour), minuto: Number(p.minute), diaSemana: diaDaSemana(dia) };
}

export const diaSP = (instante: Date) => partesSP(instante).dia;

/** 0 = domingo … 6 = sábado. */
export function diaDaSemana(dia: string): number {
  return new Date(`${dia}T12:00:00Z`).getUTCDay();
}

export function somarDias(dia: string, n: number): string {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Instante de um horário de São Paulo (ex.: dia útil às 7h30). Funciona com ou sem horário de verão. */
export function instanteSP(dia: string, hora: number, minuto = 0): Date {
  const [a, m, d] = dia.split("-").map(Number);
  // Palpite com UTC−3 e correção pela diferença observada (até duas voltas cobrem a mudança de horário)
  let t = Date.UTC(a, m - 1, d, hora + 3, minuto);
  for (let i = 0; i < 2; i++) {
    const p = partesSP(new Date(t));
    const desejado = Date.UTC(a, m - 1, d, hora, minuto);
    const obtido = Date.UTC(Number(p.dia.slice(0, 4)), Number(p.dia.slice(5, 7)) - 1, Number(p.dia.slice(8, 10)), p.hora, p.minuto);
    if (obtido === desejado) break;
    t += desejado - obtido;
  }
  return new Date(t);
}

/** Segunda-feira da semana do dia (semana de segunda a domingo). */
export function segundaDaSemana(dia: string): string {
  const w = diaDaSemana(dia);
  return somarDias(dia, w === 0 ? -6 : 1 - w);
}

export const NOME_DIA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"] as const;
