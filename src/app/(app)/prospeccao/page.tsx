import Link from "next/link";
import { PageHeader } from "@/components/page";
import { Card } from "@/components/ui";
import { ContatoAContato } from "@/components/hoje/contato-a-contato";
import { MaisFila } from "@/components/hoje/mais-fila";
import { requireAppUser } from "@/lib/auth";
import { getHoje } from "@/lib/hoje/queries";
import { FASES } from "@/lib/prospect/fases";
import { contarFases } from "@/lib/prospect/queries";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Prospecção" };

type Prontos = { quente: number; morno: number; total: number };

/**
 * Prospecção → Contatos (V4, 29/12/2026): a MESMA fila da tela Hoje, com os mesmos botões, e só empresas com WhatsApp
 * achado no site pelo robô (o telefone da Receita, quase sempre fixo ou da contabilidade, não é mais usado para contato).
 * "Mais 10 empresas" puxa outras da mesma fonte para a fila de hoje. Abaixo, o funil por fase.
 */
export default async function ProspeccaoPage() {
  await requireAppUser();
  const supabase = await createClient();
  const [hoje, fases, prontosR] = await Promise.all([getHoje(), contarFases(), supabase.rpc("prospeccao_prontos")]);
  if (prontosR.error) console.error("prospeccao_prontos", prontosR.error.code, prontosR.error.message);
  const prontos = (prontosR.data ?? { quente: 0, morno: 0, total: 0 }) as Prontos;
  const max = Math.max(1, ...FASES.map((f) => fases.porFase[f.value]));

  return (
    <>
      <PageHeader title="Contatos" description="A mesma fila da tela Hoje. Só entram empresas com WhatsApp achado no site delas." />

      <section
        aria-label="Empresas prontas"
        data-testid="prontos-whatsapp"
        className="mb-4 flex flex-wrap items-center gap-3 rounded-3xl bg-marinho p-4 text-branco shadow-float dark:ring-1 dark:ring-branco/10"
      >
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold uppercase tracking-wider text-green">Prontas com WhatsApp confirmado</p>
          <p className="mt-0.5 text-3xl font-extrabold tabular-nums">
            {prontos.total.toLocaleString("pt-BR")}
            <span className="ml-1 text-base font-semibold text-branco/75">{prontos.total === 1 ? "empresa" : "empresas"}</span>
          </p>
          <p className="text-sm text-branco/75">
            🔥 {prontos.quente.toLocaleString("pt-BR")} quentes · 🙂 {prontos.morno.toLocaleString("pt-BR")} mornas
          </p>
        </div>
        {prontos.total > 0 && <MaisFila variante="forte" />}
      </section>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start">
        <ContatoAContato fila={hoje.fila} proximoId={hoje.proximo?.id ?? null} diaUtil={hoje.resumo.diaUtil} />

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
