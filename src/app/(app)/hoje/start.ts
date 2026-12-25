/**
 * Regras da tela Hoje sem acesso ao banco (testadas em tests/unit/v2-app.test.ts): o selo de pendências e o cartão
 * "Por onde começar", que mostra UMA próxima ação, na ordem: retorno atrasado, decisão do Diretor, retorno de hoje,
 * demanda que pede ação, proposta a vencer e, se nada pende, os contatos do dia.
 */
import type { DayItem, MyDay } from "@/lib/indicators/meu-dia";

export type NeedItem = { href: string; title: string; detail: string; count: number };
export type StartAction = {
  kind: "retorno" | "decisao" | "demanda" | "proposta" | "contatos" | "feito";
  emoji: string;
  title: string;
  detail: string;
  href: string;
  cta: string;
  whatsapp?: string | null;
  phone?: string | null;
};

/** Quantas coisas pedem ação hoje (selo da aba Hoje). */
export function pendingCount(d: Pick<MyDay, "followUpsTotal" | "demandsTotal" | "proposalsTotal">, needs: NeedItem[] = []): number {
  return d.followUpsTotal + d.demandsTotal + d.proposalsTotal + needs.reduce((s, n) => s + n.count, 0);
}

const fromFollow = (i: DayItem, late: boolean): StartAction => ({
  kind: "retorno",
  emoji: late ? "⏰" : "🔁",
  title: `${late ? "Retorno atrasado" : "Retorno de hoje"}: ${i.title}`,
  detail: i.detail || "Retome o contato e registre o resultado.",
  href: i.href,
  cta: "Abrir a ficha",
  whatsapp: i.whatsapp,
  phone: i.phone,
});

export function startHere(day: Pick<MyDay, "followUps" | "demands" | "proposals">, needs: NeedItem[], goal: { today: number; goal: number } | null): StartAction {
  const late = day.followUps.find((i) => i.late);
  if (late) return fromFollow(late, true);
  if (needs[0]) return { kind: "decisao", emoji: "✋", title: needs[0].title, detail: needs[0].detail, href: needs[0].href, cta: "Resolver agora" };
  if (day.followUps[0]) return fromFollow(day.followUps[0], false);
  if (day.demands[0])
    return { kind: "demanda", emoji: "📋", title: day.demands[0].title, detail: day.demands[0].detail, href: day.demands[0].href, cta: "Abrir a demanda" };
  if (day.proposals[0])
    return { kind: "proposta", emoji: "📄", title: `Proposta ${day.proposals[0].title}`, detail: day.proposals[0].detail, href: day.proposals[0].href, cta: "Abrir a proposta" };
  if (goal && goal.today < goal.goal) {
    const left = goal.goal - goal.today;
    return {
      kind: "contatos",
      emoji: "📲",
      title: goal.today === 0 ? `Faça os ${goal.goal} contatos do dia` : `Faltam ${left} contato(s) para a meta`,
      detail: "Comece pelas empresas com mais chance.",
      href: "/prospeccao/oportunidades?grupo=quente",
      cta: "Contatar os quentes",
    };
  }
  return { kind: "feito", emoji: "🎉", title: "Tudo em dia por hoje", detail: "Nada pendente. Bom trabalho!", href: "/prospeccao/funil", cta: "Ver o funil" };
}
