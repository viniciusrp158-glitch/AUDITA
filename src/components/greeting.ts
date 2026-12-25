/** Saudação e data curta do Início e da tela Hoje (fuso de São Paulo). Lógica pura, testada em tests/unit/v2-app.test.ts. */
const TZ = "America/Sao_Paulo";

function hourSP(now: Date): number {
  return Number(new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", hourCycle: "h23" }).format(now));
}

/** Bom dia (5h–11h59), Boa tarde (12h–17h59) e Boa noite (18h–4h59). */
export function greeting(now: Date = new Date()): string {
  const h = hourSP(now);
  if (h >= 5 && h < 12) return "Bom dia";
  if (h >= 12 && h < 18) return "Boa tarde";
  return "Boa noite";
}

/** "quinta, 25 de dez." — dia da semana sem o "-feira", dia e mês abreviado. */
export function shortDate(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, weekday: "long", day: "numeric", month: "short" }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const weekday = get("weekday").replace(/-feira$/, "");
  const month = get("month").replace(/\.$/, "");
  return `${weekday}, ${get("day")} de ${month}.`;
}
