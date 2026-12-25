import Link from "next/link";
import { ArrowRight, ChevronDown, ChevronRight, MessageCircle, Phone } from "lucide-react";
import { greeting, shortDate } from "@/components/greeting";
import { firstName } from "@/components/nav-items";
import { ProgressRing } from "@/components/progress-ring";
import { requireAppUser } from "@/lib/auth";
import { formatDateTime, formatDay } from "@/lib/format";
import type { DayItem } from "@/lib/indicators/meu-dia";
import { NAV_ROLES } from "@/lib/permissions";
import { getGoalProgress } from "@/lib/prospect/goal";
import { whatsappLink } from "@/lib/prospect/labels";
import { getNeedsYou, getTodayData, startHere, type NeedItem } from "./data";

export const metadata = { title: "Hoje" };

/**
 * Hoje (V2, onda 1 — versão provisória com os dados atuais): abre pela notificação das 8h. No topo, o anel "x de 20"
 * contatos do dia e um único cartão "Por onde começar"; abaixo, seções recolhidas com contador e o rodapé dos robôs.
 * Na onda 2: fila do dia contato a contato e saúde real dos robôs (src/lib/hoje, agente Robôs).
 */
export default async function HojePage() {
  const user = await requireAppUser(NAV_ROLES["/hoje"]);
  const now = new Date();
  const [day, needs, goal] = await Promise.all([getTodayData(), getNeedsYou(user.role), getGoalProgress(user.id).catch(() => null)]);
  const start = startHere(day, needs, goal);
  const dp = day.demands.length + day.proposals.length;

  return (
    <div className="anim-rise space-y-5" data-testid="hoje">
      <header>
        <h1 className="text-[32px] font-extrabold leading-tight tracking-tight text-ink">Hoje</h1>
        <p className="text-[15px] font-medium text-muted first-letter:uppercase">
          {shortDate(now)} · {greeting(now)}, {firstName(user.fullName)}
        </p>
      </header>

      {/* Anel do dia + Por onde começar */}
      <section className="grid gap-3 lg:grid-cols-[auto_1fr]" aria-label="Resumo do dia">
        {goal && (
          <div className="flex items-center gap-4 rounded-3xl border border-line/70 bg-white p-4 shadow-card lg:pr-8">
            <ProgressRing value={goal.today} total={goal.goal} label="contatos hoje" />
            <div className="min-w-0">
              <p className="text-[17px] font-extrabold leading-tight text-ink">{goal.today >= goal.goal ? "Meta do dia batida! 🔥" : "Contatos de hoje"}</p>
              <p className="mt-1 text-sm text-muted">
                {goal.streak > 0 ? `🔥 ${goal.streak} ${goal.streak === 1 ? "dia" : "dias"} seguidos` : "Comece a sequência hoje"}
              </p>
              <p className="text-sm text-muted">{goal.weekDays} de 5 dias da semana com a meta</p>
            </div>
          </div>
        )}

        <article className="relative overflow-hidden rounded-3xl bg-marinho p-5 text-branco shadow-float dark:ring-1 dark:ring-branco/10" data-testid="por-onde-comecar">
          <p className="text-xs font-bold uppercase tracking-wider text-green">Por onde começar</p>
          <p className="mt-2 text-sm font-semibold text-branco/80">
            <span aria-hidden className="mr-1">
              {start.emoji}
            </span>
            {start.eyebrow}
          </p>
          <h2 className="mt-0.5 line-clamp-2 text-[19px] font-extrabold leading-snug">{start.title}</h2>
          {start.detail && <p className="mt-1 line-clamp-2 text-sm text-branco/75">{start.detail}</p>}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Link
              href={start.href}
              className="inline-flex min-h-12 items-center gap-2 rounded-full bg-green px-5 text-[15px] font-extrabold text-on-green transition active:scale-95"
            >
              {start.cta} <ArrowRight size={18} aria-hidden />
            </Link>
            {start.whatsapp && (
              <a
                href={whatsappLink(start.whatsapp, "") ?? undefined}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-12 items-center gap-2 rounded-full bg-branco/12 px-4 text-sm font-bold text-branco"
              >
                <MessageCircle size={18} aria-hidden /> WhatsApp
              </a>
            )}
            {start.phone && (
              <a href={`tel:+55${start.phone}`} className="inline-flex min-h-12 items-center gap-2 rounded-full bg-branco/12 px-4 text-sm font-bold text-branco">
                <Phone size={18} aria-hidden /> Ligar
              </a>
            )}
          </div>
        </article>
      </section>

      {/* Seções recolhidas com contador: abre só o que interessa */}
      <div className="space-y-3" data-testid="meu-dia">
        <Section emoji="🔁" title="Retornos" total={day.followUpsTotal} more="/prospeccao/funil" none="Nenhum retorno para hoje.">
          {day.followUps.map((i) => (
            <Row key={i.href} item={i} dateTime />
          ))}
        </Section>
        {user.role === "admin" && (
          <Section emoji="✋" title="Precisa de você" total={needs.reduce((s, n) => s + n.count, 0)} none="Nenhuma decisão sua pendente.">
            {needs.map((n) => (
              <NeedRow key={n.href} need={n} />
            ))}
          </Section>
        )}
        <Section emoji="📋" title="Demandas e propostas" total={day.demandsTotal + day.proposalsTotal} more={day.demandsTotal > day.demands.length ? "/demandas" : "/orcamentos"} shown={dp} none="Nenhuma demanda atrasada nem proposta a vencer.">
          {day.demands.map((i) => (
            <Row key={i.href} item={i} />
          ))}
          {day.proposals.map((i) => (
            <Row key={i.href} item={i} />
          ))}
        </Section>
        {day.newLeads > 0 && (
          <Link href="/prospeccao/funil" className="flex min-h-12 items-center gap-2 rounded-3xl bg-green/15 px-4 text-sm font-bold text-ink">
            <span aria-hidden>✨</span> {day.newLeads} lead(s) novo(s) no funil nos últimos 7 dias
            <ChevronRight size={16} className="ml-auto text-muted" aria-hidden />
          </Link>
        )}
      </div>

      {/* Rodapé dos robôs: provisório até a onda 2 ligar a saúde real (robot_runs) */}
      <p className="text-center text-xs text-muted" data-testid="robos-rodape">
        🤖 Robôs da prospecção: chegam na próxima etapa
      </p>
    </div>
  );
}

function Section({
  emoji,
  title,
  total,
  children,
  none,
  more,
  shown,
}: {
  emoji: string;
  title: string;
  total: number;
  children: React.ReactNode;
  none: string;
  more?: string;
  /** Quantos itens a lista mostra (para o "Ver todos"); padrão: o total é o que aparece. */
  shown?: number;
}) {
  const list = Array.isArray(children) ? children.flat().filter(Boolean) : children ? [children] : [];
  const count = shown ?? list.length;
  return (
    <details className="group overflow-hidden rounded-3xl border border-line/70 bg-white shadow-card" aria-label={title}>
      <summary className="flex min-h-14 cursor-pointer items-center gap-3 px-4">
        <span className="text-xl" aria-hidden>
          {emoji}
        </span>
        <span className="flex-1 text-[16px] font-bold text-ink">{title}</span>
        <span
          className={`grid h-7 min-w-7 place-items-center rounded-full px-2 text-sm font-extrabold tabular-nums ${total > 0 ? "bg-navy text-white" : "bg-tint text-muted"}`}
          data-testid="contador"
        >
          {total}
        </span>
        <ChevronDown size={18} className="text-muted transition group-open:rotate-180" aria-hidden />
      </summary>
      {list.length ? <ul className="divide-y divide-line/70 border-t border-line/70">{list}</ul> : <p className="border-t border-line/70 px-4 py-4 text-sm text-muted">{none}</p>}
      {more && total > count && (
        <Link href={more} className="block border-t border-line/70 px-4 py-3 text-sm font-bold text-navy">
          Ver todos ({total})
        </Link>
      )}
    </details>
  );
}

function Row({ item: i, dateTime = false }: { item: DayItem; dateTime?: boolean }) {
  const when = dateTime || i.when.length > 10 ? formatDateTime(i.when) : formatDay(i.when);
  return (
    <li className="flex items-stretch">
      <Link href={i.href} className="flex min-h-14 min-w-0 flex-1 items-center gap-3 px-4 py-2.5 active:bg-tint">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold text-ink">{i.title}</span>
          {i.detail && <span className="block truncate text-xs text-muted">{i.detail}</span>}
        </span>
        <span className={`shrink-0 text-xs tabular-nums ${i.late ? "font-bold text-danger" : "text-muted"}`}>{when}</span>
      </Link>
      {(i.whatsapp || i.phone) && (
        <span className="flex shrink-0 items-center gap-1.5 pr-3">
          {i.whatsapp && (
            <a
              href={whatsappLink(i.whatsapp, "") ?? undefined}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`WhatsApp de ${i.title}`}
              className="grid size-11 place-items-center rounded-full bg-ok text-white dark:text-marinho"
            >
              <MessageCircle size={18} />
            </a>
          )}
          {i.phone && (
            <a href={`tel:+55${i.phone}`} aria-label={`Ligar para ${i.title}`} className="grid size-11 place-items-center rounded-full bg-tint text-navy">
              <Phone size={18} />
            </a>
          )}
        </span>
      )}
    </li>
  );
}

function NeedRow({ need: n }: { need: NeedItem }) {
  return (
    <li>
      <Link href={n.href} className="flex min-h-14 items-center gap-3 px-4 py-2.5 active:bg-tint">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold text-ink">{n.title}</span>
          <span className="block truncate text-xs text-muted">{n.detail}</span>
        </span>
        <ChevronRight size={18} className="shrink-0 text-muted" aria-hidden />
      </Link>
    </li>
  );
}
