import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { ExportLink } from "@/components/board";
import { Alert } from "@/components/form";
import { PageHeader } from "@/components/page";
import { Card, tabCls } from "@/components/ui";
import { KIND_LABEL, STAGE_LABEL, type ActivityKind, type Stage } from "@/lib/prospect/labels";
import { getProspectResults, PERIODS, type Period } from "@/lib/prospect/results";
import { percent } from "@/lib/prospect/results-calc";

/**
 * Detalhes dos resultados (AUDDOC020 RP-13): a tela completa por período, canal, nicho e chance estimada, que era a aba
 * Resultados até o V3. No V3 (26/12/2026) a aba abre o painel de metas (page.tsx) e estes detalhes abrem na mesma rota
 * com "?periodo=" (um toque a partir do painel), sem perder nada do que já existia — inclusive os links antigos.
 * A permissão (administrador e operador) é conferida pela página e pelo layout da Prospecção.
 */
const num = (n: number) => n.toLocaleString("pt-BR");
const CHANCE_LABEL: Record<string, string> = { quente: "🔥 Quentes", morno: "🙂 Mornos", frio: "❄️ Frios", precisa_contato: "🔎 Precisa de contato" };
const pctTxt = (a: number, b: number) => (b ? `${percent(a, b).toLocaleString("pt-BR")}%` : "—");

export async function ResultadosDetalhes({ period }: { period: Period }) {
  const r = await getProspectResults(period);
  const t = r.totals;
  const kpis = [
    { label: "Pesquisas feitas", value: t.searches, hint: `${num(t.found)} empresas encontradas (soma das pesquisas)` },
    { label: "Leads no funil", value: t.leads, hint: "Empresas que entraram no funil no período" },
    { label: "Qualificados", value: t.qualified, hint: pctTxt(t.qualified, t.leads) + " dos leads" },
    { label: "Prioritários", value: t.priority, hint: "Nota de 80 a 100" },
    { label: "Contatos", value: t.contacts, hint: "WhatsApp, ligação e e-mail" },
    { label: "Respostas", value: t.replies, hint: pctTxt(t.replies, t.contacts) + " dos contatos" },
    { label: "Reuniões marcadas", value: t.meetings, hint: pctTxt(t.meetings, t.replies) + " das respostas" },
    { label: "Propostas", value: t.proposals, hint: "Leads que chegaram a \"Proposta enviada\"" },
    { label: "Clientes", value: t.clients, hint: "Leads que viraram cliente" },
  ];
  const maxFunnel = Math.max(1, ...r.funnel.map((f) => f.reached));
  const th = "px-3 py-2 text-left text-xs font-semibold text-muted";
  const td = "px-3 py-2 tabular-nums";

  return (
    <>
      <Link href="/prospeccao/resultados" className="mb-2 inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-navy" data-testid="voltar-painel">
        <ChevronLeft size={16} aria-hidden /> Painel de metas
      </Link>
      <PageHeader
        title="Detalhes dos resultados"
        description="Números do período escolhido: do que foi pesquisado até os clientes conquistados, com conversão por etapa, nicho e canal (AUDDOC020 RP-13)."
      />

      {/* Período e exportação na mesma faixa (no celular, desliza para o lado) */}
      <div className="no-scrollbar -mx-4 mb-5 flex items-center gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        <nav className="flex gap-2" aria-label="Período">
          {PERIODS.map((p) => (
            <Link key={p.value} href={`?periodo=${p.value}`} aria-current={p.value === period ? "page" : undefined} className={tabCls(p.value === period)}>
              {p.label}
            </Link>
          ))}
        </nav>
        <span className="ml-auto" />
        <ExportLink href={`/prospeccao/resultados/exportar?periodo=${period}`} />
      </div>

      {r.error && (
        <div className="mb-4">
          <Alert kind="error">Parte dos dados não pôde ser carregada. Os números abaixo podem estar incompletos.</Alert>
        </div>
      )}
      {r.includeTest && <p className="mb-3 text-xs text-muted">Ambiente de testes: os números incluem os dados marcados como teste.</p>}

      <section aria-label="Indicadores" className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {kpis.map((k) => (
          <div key={k.label} className="rounded-3xl border border-line/70 bg-white p-4 shadow-card">
            <p className="text-xs font-semibold text-muted">{k.label}</p>
            <p className="mt-1 text-2xl font-extrabold tabular-nums text-ink">{num(k.value)}</p>
            <p className="mt-0.5 line-clamp-1 text-[11px] leading-snug text-muted sm:line-clamp-none">{k.hint}</p>
          </div>
        ))}
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card title="Conversão por etapa">
          {t.leads === 0 ? (
            <p className="text-sm text-muted">Nenhum lead entrou no funil neste período.</p>
          ) : (
            <>
              <ul className="space-y-2" aria-label="Conversão por etapa">
                {r.funnel.map((f) => (
                  <li key={f.stage} className="grid grid-cols-[minmax(0,11rem)_1fr_4.5rem] items-center gap-2 text-sm">
                    <span className="truncate text-muted">{STAGE_LABEL[f.stage as Stage]}</span>
                    <span className="h-2.5 rounded-full bg-tint">
                      <span className="block h-2.5 rounded-full bg-navy" style={{ width: `${Math.round((f.reached / maxFunnel) * 100)}%` }} />
                    </span>
                    <span className="text-right tabular-nums">
                      <strong>{num(f.reached)}</strong> <span className="text-xs text-muted">{f.pct.toLocaleString("pt-BR")}%</span>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-xs text-muted">Dos leads que entraram no período, quantos já chegaram a cada etapa.</p>
            </>
          )}
        </Card>

        <Card title="Por canal">
          {r.byChannel.length === 0 ? (
            <p className="text-sm text-muted">Nenhum contato registrado neste período.</p>
          ) : (
            <div className="-mx-4 overflow-x-auto sm:-mx-5">
              <table className="table-cards w-full divide-y divide-line text-sm" aria-label="Resultados por canal">
                <thead>
                  <tr className="border-b border-line">
                    <th className={th}>Canal</th>
                    <th className={`${th} text-right`}>Registros</th>
                    <th className={`${th} text-right`}>Respostas</th>
                    <th className={`${th} text-right`}>Taxa</th>
                    <th className={`${th} text-right`}>Reuniões</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {r.byChannel.map((c) => (
                    <tr key={c.kind}>
                      <td className="px-3 py-2">{KIND_LABEL[c.kind as ActivityKind] ?? c.kind}</td>
                      <td data-label="Registros" className={`${td} text-right`}>{num(c.records)}</td>
                      <td data-label="Respostas" className={`${td} text-right`}>{num(c.replies)}</td>
                      <td data-label="Taxa" className={`${td} text-right`}>{pctTxt(c.replies, c.records)}</td>
                      <td data-label="Reuniões" className={`${td} text-right`}>{num(c.meetings)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      <div className="mt-6">
        <Card title="Chance estimada × resposta real">
          {r.byChance.length === 0 ? (
            <p className="text-sm text-muted">
              Ainda sem leads vindos das Oportunidades neste período. A comparação aparece assim que os contatos começarem pelo modo prospecção.
            </p>
          ) : (
            <div className="-mx-4 overflow-x-auto sm:-mx-5">
              <table className="table-cards w-full divide-y divide-line text-sm md:min-w-[30rem]" aria-label="Chance estimada × resposta real">
                <thead>
                  <tr className="border-b border-line">
                    <th className={th}>Grupo no contato</th>
                    <th className={`${th} text-right`}>Leads</th>
                    <th className={`${th} text-right`}>Responderam</th>
                    <th className={`${th} text-right`}>Taxa</th>
                    <th className={`${th} text-right`}>Reuniões</th>
                    <th className={`${th} text-right`}>Clientes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {r.byChance.map((c) => (
                    <tr key={c.group}>
                      <td className="px-3 py-2">{CHANCE_LABEL[c.group] ?? c.group}</td>
                      <td data-label="Leads" className={`${td} text-right`}>{num(c.leads)}</td>
                      <td data-label="Responderam" className={`${td} text-right`}>{num(c.replied)}</td>
                      <td data-label="Taxa" className={`${td} text-right`}>{pctTxt(c.replied, c.contacted)}</td>
                      <td data-label="Reuniões" className={`${td} text-right`}>{num(c.meetings)}</td>
                      <td data-label="Clientes" className={`${td} text-right`}>{num(c.clients)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="mt-3 text-xs text-muted">
            Se os Quentes respondem mais que os Mornos e os Frios, a estimativa está funcionando. Com cerca de 30 leads por grupo, os pesos da nota são
            recalibrados com estes números.
          </p>
        </Card>
      </div>

      <div className="mt-6">
        <Card title="Por nicho">
          {r.byNiche.length === 0 ? (
            <p className="text-sm text-muted">Nenhum lead entrou no funil neste período.</p>
          ) : (
            <div className="-mx-4 overflow-x-auto sm:-mx-5">
              <table className="table-cards w-full divide-y divide-line text-sm md:min-w-[34rem]" aria-label="Resultados por nicho">
                <thead>
                  <tr className="border-b border-line">
                    <th className={th}>Nicho</th>
                    <th className={`${th} text-right`}>Leads</th>
                    <th className={`${th} text-right`}>Contatados</th>
                    <th className={`${th} text-right`}>Responderam</th>
                    <th className={`${th} text-right`}>Propostas</th>
                    <th className={`${th} text-right`}>Clientes</th>
                    <th className={`${th} text-right`}>Conversão</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {r.byNiche.map((n) => (
                    <tr key={n.niche_id ?? "sem"}>
                      <td className="px-3 py-2">{n.niche_id ? (r.nicheName.get(n.niche_id) ?? "—") : "Sem nicho"}</td>
                      <td data-label="Leads" className={`${td} text-right`}>{num(n.leads)}</td>
                      <td data-label="Contatados" className={`${td} text-right`}>{num(n.contacted)}</td>
                      <td data-label="Responderam" className={`${td} text-right`}>{num(n.replied)}</td>
                      <td data-label="Propostas" className={`${td} text-right`}>{num(n.proposals)}</td>
                      <td data-label="Clientes" className={`${td} text-right`}>{num(n.clients)}</td>
                      <td data-label="Conversão" className={`${td} text-right`}>{pctTxt(n.clients, n.leads)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="mt-3 text-xs text-muted">Conversão = clientes ÷ leads do nicho que entraram no período.</p>
        </Card>
      </div>
    </>
  );
}
