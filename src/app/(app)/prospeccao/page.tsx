import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { PageHeader } from "@/components/page";
import { Card } from "@/components/ui";
import { requireAppUser } from "@/lib/auth";
import { FASES } from "@/lib/prospect/fases";
import { getGoalProgress } from "@/lib/prospect/goal";
import { getOpportunityCounts, GROUPS } from "@/lib/prospect/opportunities";
import { contarFases, getCurrentPublication } from "@/lib/prospect/queries";

export const metadata = { title: "Prospecção" };

/**
 * Prospecção → Contatos (V3, docs/ESPEC_V3_FUNIL_GESTAO.md 3.4): a meta de hoje, os grupos de oportunidades e o funil
 * por fase em uma olhada. A fila do dia fica na tela Hoje; os números da semana e do mês, em Resultados.
 */
export default async function ProspeccaoPage() {
  const user = await requireAppUser();
  const [g, pub, oportunidades, fases] = await Promise.all([getGoalProgress(user.id), getCurrentPublication(), getOpportunityCounts(), contarFases()]);
  const pctToday = Math.min(100, Math.round((g.today / g.goal) * 100));
  const done = g.today >= g.goal;
  const max = Math.max(1, ...FASES.map((f) => fases.porFase[f.value]));

  return (
    <>
      <PageHeader
        title="Contatos"
        description={pub ? `Base pública da Receita Federal — publicação ${pub.reference}.` : "A base pública de CNPJ ainda não foi carregada."}
      />

      {/* Meta do dia (RP-23): o que fazer agora, em uma olhada */}
      <section aria-label="Meta de hoje" className={`mb-4 rounded-3xl p-5 shadow-float ${done ? "bg-green text-on-green" : "bg-marinho text-branco dark:ring-1 dark:ring-branco/10"}`}>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-sm font-semibold opacity-80">{done ? "Meta de hoje batida! 🔥" : "Meta de hoje"}</p>
            <p className="text-3xl font-extrabold tabular-nums">
              {g.today}
              <span className="text-lg font-medium opacity-80"> / {g.goal} contatos</span>
            </p>
          </div>
          <div className="text-sm sm:text-right">
            <p className="font-semibold">{g.streak > 0 ? `🔥 ${g.streak} ${g.streak === 1 ? "dia" : "dias"} seguidos` : "Comece sua sequência hoje"}</p>
            <p className="opacity-80">{g.weekDays} de 5 dias da semana com a meta</p>
          </div>
        </div>
        <div className={`mt-3 h-2 rounded-full ${done ? "bg-marinho/20" : "bg-branco/20"}`}>
          <div className={`h-2 rounded-full transition-all ${done ? "bg-marinho" : "bg-green"}`} style={{ width: `${pctToday}%` }} />
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          <Link
            href="/hoje#fila"
            className={`inline-flex min-h-12 items-center justify-center rounded-full px-5 text-sm font-extrabold transition active:scale-95 ${done ? "bg-marinho text-branco" : "bg-green text-on-green"}`}
          >
            📲 Fila de hoje
          </Link>
          <Link href="/prospeccao/oportunidades?grupo=quente" className="inline-flex min-h-12 items-center justify-center rounded-full border border-current/30 px-4 text-sm font-bold transition active:scale-95">
            🔥 Contatar os Quentes
          </Link>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        <Card
          title="Oportunidades"
          actions={
            <Link href="/prospeccao/oportunidades" className="text-sm font-semibold text-navy hover:underline">
              Abrir
            </Link>
          }
        >
          <p className="-mt-1 mb-3 text-sm text-muted">Empresas do público-alvo já analisadas, pela chance de resposta.</p>
          <ul className="-mx-1 divide-y divide-line/70" aria-label="Grupos de chance">
            {GROUPS.map((gr) => (
              <li key={gr.value}>
                <Link href={`/prospeccao/oportunidades?grupo=${gr.value}`} className="flex min-h-12 items-center gap-3 rounded-xl px-1 active:bg-tint" title={gr.hint}>
                  <span className="text-lg" aria-hidden>
                    {gr.emoji}
                  </span>
                  <span className="flex-1 text-[15px] font-semibold text-ink">{gr.label}</span>
                  <span className="rounded-full bg-tint px-2.5 py-0.5 text-sm font-bold tabular-nums text-ink">{oportunidades.counts[gr.value].toLocaleString("pt-BR")}</span>
                  <ChevronRight size={16} className="text-muted" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </Card>

        <Card
          title="Funil — leads por etapa"
          actions={
            <Link href="/prospeccao/funil" className="text-sm font-semibold text-navy hover:underline">
              Ver funil
            </Link>
          }
        >
          <ul className="-mx-1 space-y-0.5" aria-label="Fases do funil">
            {FASES.map((f) => (
              <li key={f.value}>
                <Link href={`/prospeccao/funil?fase=${f.value}`} className="grid min-h-11 grid-cols-[minmax(0,8.5rem)_1fr_3rem] items-center gap-2 rounded-xl px-1 text-sm active:bg-tint">
                  <span className="truncate text-ink">
                    <span aria-hidden className="mr-1">
                      {f.emoji}
                    </span>
                    {f.label}
                  </span>
                  <span className="h-2.5 rounded-full bg-surface">
                    <span className="block h-2.5 rounded-full bg-navy" style={{ width: `${Math.round((fases.porFase[f.value] / max) * 100)}%` }} />
                  </span>
                  <span className="text-right font-semibold tabular-nums">{fases.porFase[f.value].toLocaleString("pt-BR")}</span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-3 border-t border-line pt-3 text-xs text-muted">
            Quem recebeu o contato fica em Aguardando sem você fazer nada e sai sozinho em 21 dias sem resposta. Em &quot;não contatar&quot;:{" "}
            <strong className="text-ink">{fases.naoContatar.toLocaleString("pt-BR")}</strong>
          </p>
        </Card>
      </div>
    </>
  );
}
