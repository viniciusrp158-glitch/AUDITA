import { Suspense } from "react";
import { SavedFilters } from "@/components/saved-filters";
import Link from "next/link";
import { Search } from "lucide-react";
import { BOARD_CARD, Board, ExportLink, ViewToggle } from "@/components/board";
import { QUOTE_OPEN, QUOTE_TONE, quoteUrgency, quoteValue, sortQuotesByUrgency, totalsByQuoteStatus } from "@/components/gestao-core";
import { GestaoCard, StatusChips, StatusSection, UrgencyText, type ChipItem } from "@/components/gestao-ui";
import { PageHeader } from "@/components/page";
import { QUOTE_STATUS, type QuoteStatus } from "@/lib/pricing/labels";
import { QuoteStatusPill } from "@/components/pricing-status";
import { TestBadge } from "@/components/ui";
import { requireAppUser } from "@/lib/auth";
import { OPERATE } from "@/lib/permissions";
import { formatDateTime, todaySaoPaulo } from "@/lib/format";
import { formatBRL } from "@/lib/pricing/engine";
import { listQuotes, QUOTES_PAGE_SIZE } from "@/lib/pricing/queries";
import { listQuotesOverview, OVERVIEW_LIMIT, type QuoteOverviewRow } from "./dados";
import { NewQuoteButton } from "./novo-orcamento";
import { QuoteCardButton, QuoteSheetProvider } from "./quote-actions-sheet";

export const metadata = { title: "Orçamentos" };

/** Cartões por situação no celular antes do "Ver mais". */
const SECTION_SHOWN = 5;

/** "R$ 4.237,59 · R$ 350,00/mês" — único e mensal nunca somados entre si. */
function moneyLine(v: { once: string | null; monthly: string | null }): string | null {
  const parts = [v.once ? formatBRL(v.once) : null, v.monthly ? `${formatBRL(v.monthly)}/mês` : null].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}

/**
 * Orçamentos (V3 Gestão, docs/ESPEC_V3_FUNIL_GESTAO.md §5). Celular: pastilhas por situação com a contagem e a soma em
 * R$ (valores congelados nas revisões; só o administrador vê), cartões curtos por situação ordenados pela urgência
 * (validade da proposta ou prazo da demanda), folha para mudar a situação e botão flutuante "Novo orçamento".
 * Computador: as mesmas pastilhas, a tabela e o quadro em colunas.
 */
export default async function OrcamentosPage({ searchParams }: { searchParams: Promise<{ q?: string; p?: string; situacao?: string; visao?: string }> }) {
  const user = await requireAppUser(OPERATE);
  const isAdmin = user.role === "admin";
  const sp = await searchParams;
  const q = (sp.q ?? "").slice(0, 80);
  const situacao = sp.situacao && sp.situacao in QUOTE_STATUS ? (sp.situacao as QuoteStatus) : "";
  const page = Math.max(1, Number(sp.p) || 1);
  const board = sp.visao === "quadro";
  const [{ rows, total, error }, overview] = await Promise.all([
    board ? Promise.resolve({ rows: [], total: 0, error: false }) : listQuotes({ q, situacao, page, size: QUOTES_PAGE_SIZE }),
    listQuotesOverview(q),
  ]);
  const today = todaySaoPaulo();
  const pages = Math.max(1, Math.ceil(total / QUOTES_PAGE_SIZE));
  const filters = { ...(q && { q }), ...(situacao && { situacao }) };
  const qs = (p: number) => `/orcamentos?${new URLSearchParams({ ...filters, p: String(p) })}`;
  const listHref = `/orcamentos?${new URLSearchParams(filters)}`;
  const boardHref = `/orcamentos?${new URLSearchParams({ ...filters, visao: "quadro" })}`;
  const clientName = (r: { clients: { trade_name: string | null; legal_name: string } | null }) => r.clients?.trade_name || r.clients?.legal_name;
  const statusKeys = Object.keys(QUOTE_STATUS) as QuoteStatus[];
  const loadError = error || overview.error;

  // Resumo por situação: contagem e (para o administrador) soma exata dos valores congelados
  const totals = totalsByQuoteStatus(overview.rows, statusKeys);
  const chipHref = (extra: Record<string, string>) => `/orcamentos?${new URLSearchParams({ ...(q && { q }), ...extra, ...(board && { visao: "quadro" }) })}`;
  const chips: ChipItem[] = [
    { key: "todos", label: "Todos", count: overview.total, href: chipHref({}), active: !situacao, tone: "navy" },
    ...statusKeys.map((k) => ({
      key: k,
      label: QUOTE_STATUS[k].label,
      count: totals[k].count,
      href: chipHref({ situacao: k }),
      active: situacao === k,
      tone: QUOTE_TONE[k],
      detail: isAdmin ? moneyLine(totals[k]) : null,
    })),
  ];

  // Celular: cartões por situação, os mais urgentes primeiro
  const sorted = sortQuotesByUrgency(situacao ? overview.rows.filter((r) => r.status === situacao) : overview.rows, today);
  const sectionKeys = statusKeys.filter((k) => sorted.some((r) => r.status === k));
  const firstSection = sectionKeys.find((k) => QUOTE_OPEN.includes(k)) ?? sectionKeys[0];
  const card = (r: QuoteOverviewRow) => (
    <GestaoCard
      key={r.id}
      href={`/orcamentos/${r.id}`}
      tone={QUOTE_TONE[r.status]}
      code={r.quote_code}
      badges={
        <>
          <QuoteStatusPill status={r.status} />
          {r.is_test && <TestBadge />}
        </>
      }
      title={r.demands?.summary ?? r.quote_code}
      subtitle={[clientName(r), `${r.quote_items?.length ?? 0} ite${(r.quote_items?.length ?? 0) === 1 ? "m" : "ns"}`].filter(Boolean).join(" · ")}
      urgency={quoteUrgency(r, today)}
      right={isAdmin ? moneyLine(quoteValue(r)) : null}
      action={isAdmin ? <QuoteCardButton target={{ id: r.id, code: r.quote_code, title: r.demands?.summary ?? r.quote_code, status: r.status, emittedOn: r.revision?.emitted_at?.slice(0, 10) ?? null }} /> : null}
    />
  );
  const boardRows = situacao ? overview.rows.filter((r) => r.status === situacao) : overview.rows;
  const isEmpty = board ? boardRows.length === 0 : rows.length === 0;
  const emptyText = q || situacao ? "Nenhum orçamento encontrado." : "Nenhum orçamento ainda. Toque em “Novo orçamento” e escolha a demanda do cliente.";

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-x-4">
        <PageHeader title="Orçamentos" description="Cotações calculadas pela metodologia AUDDOC011 (uma por demanda)." />
        <div className="mb-4 hidden items-center gap-2 lg:flex">
          <NewQuoteButton variant="cabecalho" />
        </div>
      </div>

      <div className="mb-4">
        <StatusChips items={chips} label="Filtro de situação" testId="quote-chips" />
        {!isAdmin && <p className="mt-2 text-xs text-muted">Valores e preços ficam com o administrador (AUDDOC017 §10).</p>}
      </div>

      <form className="mb-4 flex flex-wrap items-end gap-3" role="search">
        {board && <input type="hidden" name="visao" value="quadro" />}
        <label className="min-w-0 flex-1 basis-48">
          <span className="sr-only">Pesquisar</span>
          <span className="relative block">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input
              name="q"
              defaultValue={q}
              placeholder="PROP-…, DEM-…, resumo ou cliente"
              className="w-full min-h-11 rounded-full border border-line bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-navy focus:ring-2 focus:ring-navy/15"
            />
          </span>
        </label>
        <label className="hidden min-w-0 flex-none basis-44 lg:block">
          <span className="sr-only">Situação</span>
          <select name="situacao" defaultValue={situacao} className="w-full min-h-11 rounded-lg border border-line bg-white px-3 py-2 text-sm outline-none focus:border-navy">
            <option value="">Qualquer situação</option>
            {statusKeys.map((k) => (
              <option key={k} value={k}>
                {QUOTE_STATUS[k].label}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="min-h-11 rounded-full border border-line bg-white px-4 py-2 text-sm font-semibold text-ink hover:border-navy/40">
          Filtrar
        </button>
        <span className="ml-auto hidden lg:block">
          <ViewToggle board={board} listHref={listHref} boardHref={boardHref} />
        </span>
      </form>
      <Suspense>
        <SavedFilters listKey="orcamentos" />
      </Suspense>

      {loadError ? (
        <p role="alert" className="rounded-2xl border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger">
          Não foi possível carregar os orçamentos.
        </p>
      ) : (
        <QuoteSheetProvider>
          {/* Computador (vem primeiro: os links de orçamento/demanda visíveis no computador são os da tabela): tabela ou quadro em colunas, como antes */}
          <div className="hidden lg:block">
            {board ? (
              <>
                <Board
                  columns={(situacao ? [situacao] : statusKeys).map((k) => ({
                    key: k,
                    label: QUOTE_STATUS[k].label,
                    items: sortQuotesByUrgency(
                      boardRows.filter((r) => r.status === k),
                      today,
                    ).map((r) => ({
                      id: r.id,
                      node: (
                        <Link href={`/orcamentos/${r.id}`} className={BOARD_CARD}>
                          <span className="font-mono text-xs font-semibold text-navy">{r.quote_code}</span>
                          <span className="mt-0.5 block break-words text-sm font-semibold leading-snug text-ink">{r.demands?.summary}</span>
                          <span className="mt-1 block text-xs text-muted">{clientName(r)}</span>
                          {isAdmin && moneyLine(quoteValue(r)) && <span className="mt-1 block text-xs font-bold tabular-nums text-navy">{moneyLine(quoteValue(r))}</span>}
                          <span className="mt-1 flex flex-wrap items-center gap-1 text-xs text-muted">
                            <UrgencyText urgency={quoteUrgency(r, today)} />
                            {r.is_test && <TestBadge />}
                          </span>
                        </Link>
                      ),
                    })),
                  }))}
                />
                {overview.total > overview.rows.length && (
                  <p className="mt-2 text-xs text-muted">
                    Mostrando {overview.rows.length} de {overview.total} orçamentos. Use a pesquisa ou a lista para ver os demais.
                  </p>
                )}
              </>
            ) : (
              rows.length > 0 && (
                <div className="overflow-hidden rounded-3xl border border-line/70 bg-white shadow-card">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-line/70 bg-tint/60 text-xs text-muted">
                      <tr>
                        <th className="px-4 py-2.5 font-semibold">Código</th>
                        <th className="px-4 py-2.5 font-semibold">Demanda</th>
                        <th className="px-4 py-2.5 font-semibold">Cliente</th>
                        <th className="px-4 py-2.5 font-semibold">Itens</th>
                        <th className="px-4 py-2.5 font-semibold">Atualizada</th>
                        <th className="px-4 py-2.5 font-semibold">Situação</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {rows.map((r) => (
                        <tr key={r.id} className="align-top hover:bg-surface/60">
                          <td className="whitespace-nowrap px-4 py-2.5">
                            <Link href={`/orcamentos/${r.id}`} className="font-mono text-xs font-semibold text-navy hover:underline">
                              {r.quote_code}
                            </Link>
                          </td>
                          <td className="px-4 py-2.5">
                            <span className="font-mono text-xs text-muted">{r.demands?.demand_code}</span>
                            <span className="block text-ink">{r.demands?.summary}</span>
                          </td>
                          <td className="px-4 py-2.5 text-muted">
                            <span className="font-mono text-xs">{r.clients?.client_code}</span> {clientName(r)}
                          </td>
                          <td className="px-4 py-2.5 tabular-nums text-muted">{r.quote_items?.length ?? 0}</td>
                          <td className="whitespace-nowrap px-4 py-2.5 tabular-nums text-muted">{formatDateTime(r.updated_at)}</td>
                          <td className="px-4 py-2.5">
                            <span className="flex flex-wrap items-center gap-1">
                              <QuoteStatusPill status={r.status} />
                              {r.is_test && <TestBadge />}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            )}
          </div>

          {/* Celular e tablet: cartões por situação (sem quadro arrastável nem tabela larga) */}
          <div className="lg:hidden" data-testid="quote-sections">
            {situacao || sectionKeys.length === 1 ? (
              <ul className="space-y-2">{sorted.map(card)}</ul>
            ) : (
              <div className="divide-y divide-line/70">
                {sectionKeys.map((k) => {
                  const list = sorted.filter((r) => r.status === k);
                  return (
                    <StatusSection
                      key={k}
                      label={QUOTE_STATUS[k].label}
                      tone={QUOTE_TONE[k]}
                      count={list.length}
                      detail={isAdmin ? moneyLine(totals[k]) : null}
                      open={QUOTE_OPEN.includes(k) || k === firstSection}
                      moreHref={list.length > SECTION_SHOWN ? `/orcamentos?${new URLSearchParams({ ...(q && { q }), situacao: k })}` : undefined}
                      moreCount={list.length - SECTION_SHOWN}
                    >
                      {list.slice(0, SECTION_SHOWN).map(card)}
                    </StatusSection>
                  );
                })}
              </div>
            )}
            {overview.total > overview.rows.length && (
              <p className="mt-2 text-xs text-muted">Mostrando os {OVERVIEW_LIMIT} atualizados mais recentemente. Use a pesquisa para achar os demais.</p>
            )}
          </div>

          {isEmpty && <p className="rounded-3xl border border-line/70 bg-white px-4 py-10 text-center text-sm text-muted shadow-card">{emptyText}</p>}

          {!board && (
            <nav className="mt-4 hidden items-center justify-between text-sm text-muted lg:flex" aria-label="Paginação">
              <span>
                {total} orçamento{total === 1 ? "" : "s"} · página {page} de {pages}
              </span>
              <span className="flex gap-3">
                {page > 1 && (
                  <Link href={qs(page - 1)} className="text-navy hover:underline">
                    Anterior
                  </Link>
                )}
                {page < pages && (
                  <Link href={qs(page + 1)} className="text-navy hover:underline">
                    Próxima
                  </Link>
                )}
              </span>
            </nav>
          )}
        </QuoteSheetProvider>
      )}

      {/* Exportar no fim da tela: a planilha é uma ação de apoio (os links de orçamento vêm primeiro) */}
      <div className="mt-4 flex justify-end">
        <ExportLink href={`/orcamentos/exportar?${new URLSearchParams(filters)}`} />
      </div>

      {/* Botão flutuante no celular (o do computador fica no cabeçalho) */}
      <NewQuoteButton variant="flutuante" />
    </>
  );
}
