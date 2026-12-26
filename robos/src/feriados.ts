/**
 * Feriados nacionais e dias úteis — a mesma regra de audita.feriados_nacionais / audita.dia_util (migração R1),
 * conferida nos testes. Fixos + móveis a partir da Páscoa: Carnaval (segunda e terça), Sexta-feira Santa e Corpus
 * Christi. Carnaval e Corpus Christi são ponto facultativo nacional, mas para a prospecção contam como dia não útil.
 */
import { diaDaSemana, somarDias } from "./tempo";

/** Domingo de Páscoa (Meeus/Jones/Butcher), "AAAA-MM-DD". */
export function pascoa(ano: number): string {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return `${ano}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}

const FIXOS: [string, string][] = [
  ["01-01", "Confraternização Universal"],
  ["04-21", "Tiradentes"],
  ["05-01", "Dia do Trabalho"],
  ["09-07", "Independência do Brasil"],
  ["10-12", "Nossa Senhora Aparecida"],
  ["11-02", "Finados"],
  ["11-15", "Proclamação da República"],
  ["11-20", "Dia Nacional de Zumbi e da Consciência Negra"],
  ["12-25", "Natal"],
];

const MOVEIS: [number, string][] = [
  [-48, "Carnaval (segunda-feira)"],
  [-47, "Carnaval (terça-feira)"],
  [-2, "Sexta-feira Santa"],
  [60, "Corpus Christi"],
];

const cache = new Map<number, Map<string, string>>();

/** Feriados nacionais do ano: dia → nome. */
export function feriadosNacionais(ano: number): Map<string, string> {
  let m = cache.get(ano);
  if (!m) {
    m = new Map(FIXOS.map(([md, nome]) => [`${ano}-${md}`, nome]));
    const p = pascoa(ano);
    for (const [desloc, nome] of MOVEIS) m.set(somarDias(p, desloc), nome);
    cache.set(ano, m);
  }
  return m;
}

export const feriado = (dia: string): string | null => feriadosNacionais(Number(dia.slice(0, 4))).get(dia) ?? null;

export function diaUtil(dia: string): boolean {
  const w = diaDaSemana(dia);
  return w !== 0 && w !== 6 && !feriado(dia);
}

/** O próprio dia, se útil; senão, o próximo dia útil. */
export function proximoDiaUtil(dia: string): string {
  let d = dia;
  for (let i = 0; i < 30 && !diaUtil(d); i++) d = somarDias(d, 1);
  return d;
}

export function somarDiasUteis(dia: string, n: number): string {
  let d = dia;
  let falta = Math.max(0, n);
  while (falta > 0) {
    d = somarDias(d, 1);
    if (diaUtil(d)) falta -= 1;
  }
  return d;
}
