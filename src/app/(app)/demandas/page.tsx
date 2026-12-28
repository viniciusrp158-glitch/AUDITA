import { Suspense } from "react";
import { SavedFilters } from "@/components/saved-filters";
import Link from "next/link";
import { Plus, Search } from "lucide-react";
import { DemandStatusPill, isOverdue, OverdueBadge, RecurringBadge, WaitingBadge } from "@/components/demand-status";
import { BOARD_CARD, Board, ExportLink, ViewToggle } from "@/components/board";
import { DEMAND_TONE, countByStatus, demandUrgency, sortDemandsByUrgency } from "@/components/gestao-core";
import { GestaoCard, StatusChips, StatusSection, UrgencyText, type ChipItem } from "@/components/gestao-ui";
import { PageHeader } from "@/components/page";
import { ButtonLink, TestBadge, ACTIONS_ROW, Fab } from "@/components/ui";
import { requireAppUser } from "@/lib/auth";
import { OPERATE } from "@/lib/permissions";
import { CLOSED_STATUSES, DEMAND_STATUS, DEMAND_STATUS_KEYS, OPEN_STATUSES, WAITING_LIMIT_HOURS, waitingHours, type DemandStatus } from "@/lib/demands/labels";
import { countWaitingTooLong, listDemands, PAGE_SIZE, type DemandListRow } from "@/lib/demands/queries";
import { formatDay, todaySaoPaulo } from "@/lib/format";
import { DemandTabs } from "./servicos/shared";
import { DemandCardButton, DemandSheetProvider } from "./demand-status-sheet";

export const metadata = { title: "Demandas" };

/** Quantas demandas o quadro e a visão por situação carregam de uma vez (o restante, pela pesquisa ou pela lista). */
const BOARD_LIMIT = 500;
/** Cartões por situação no celular antes do "Ver mais". */
const SECTION_SHOWN = 5;

const GRUPOS = [
  { value: "abertas", label: "Em aberto" },
  { value: "encerradas", label: "Encerradas" },
  { value: "todas", label: "Todas" },
] as const;

/**
 * Demandas (V3 Gestão, docs/ESPEC_V3_FUNIL_GESTAO.md §5). Celular: resumo por situação em pastilhas com a contagem,
 * cartões curtos por situação (os mais urgentes primeiro) e a mudança de situação por toque numa folha. Computador:
 * as mesmas pastilhas, a tabela e o quadro em colunas de antes.
 */
export default async function DemandasPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; grupo?: string; situacao?: string; p?: string; alerta?: string; visao?: string }>;
}) {
  const user = await requireAppUser(OPERATE);
  const sp = await searchParams;
  const q = (sp.q ?? "").slice(0, 80);
  const grupo = (GRUPOS.find((g) => g.value === sp.grupo)?.value ?? "abertas") as "abertas" | "encerradas" | "todas";
  const situacao = (DEMAND_STATUS_KEYS as string[]).includes(sp.situacao ?? "") ? (sp.situacao as DemandStatus) : "";
  const page = Math.max(1, Number(sp.p) || 1);
  const waiting = sp.alerta === "aguardando";
  const board = sp.visao === "quadro";
  // Encerradas só são carregadas quando a tela vai mostrá-las (senão basta a contagem)
  const needClosed = grupo !== "abertas" || (situacao !== "" && !DEMAND_STATUS[situacao].open);
  const [{ rows, total, error }, waitingCount, open, closed] = await Promise.all([
    listDemands({ q, grupo, situacao, page: board ? 1 : page, waiting, size: board ? BOARD_LIMIT : PAGE_SIZE }),
    countWaitingTooLong(),
    listDemands({ q, grupo: "abertas", page: 1, size: BOARD_LIMIT }),
    listDemands({ q, grupo: "encerradas", page: 1, size: needClosed ? BOARD_LIMIT : 1 }),
  ]);
  const now = Date.now();
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const today = todaySaoPaulo();
  const filters = { ...(q && { q }), grupo, ...(situacao && { situacao }), ...(waiting && { alerta: "aguardando" }) };
  const qs = (p: number) => `/demandas?${new URLSearchParams({ ...filters, p: String(p) })}`;
  const listHref = `/demandas?${new URLSearchParams(filters)}`;
  const boardHref = `/demandas?${new URLSearchParams({ ...filters, visao: "quadro" })}`;
  // Colunas do quadro: as situações do grupo escolhido (ou só a situação filtrada)
  const columnKeys = situacao ? [situacao as DemandStatus] : waiting ? (["aguardando_cliente"] as DemandStatus[]) : grupo === "abertas" ? OPEN_STATUSES : grupo === "encerradas" ? CLOSED_STATUSES : DEMAND_STATUS_KEYS;
  const loadError = error || open.error || closed.error;

  // Resumo por situação (pastilhas): grupo + situações em andamento com a contagem
  const openCounts = countByStatus(open.rows, OPEN_STATUSES);
  const chipHref = (extra: Record<string, string>) => `/demandas?${new URLSearchParams({ ...(q && { q }), ...extra, ...(board && { visao: "quadro" }) })}`;
  const chips: ChipItem[] = [
    { key: "abertas", label: "Em aberto", count: open.total, href: chipHref({ grupo: "abertas" }), active: grupo === "abertas" && !situacao && !waiting, tone: "green" },
    ...OPEN_STATUSES.filter((k) => openCounts[k] > 0 || situacao === k).map((k) => ({
      key: k,
      label: DEMAND_STATUS[k].label,
      count: openCounts[k],
      href: chipHref({ grupo: "abertas", situacao: k }),
      active: situacao === k && !waiting,
      tone: DEMAND_TONE[k],
    })),
    { key: "encerradas", label: "Encerradas", count: closed.total, href: chipHref({ grupo: "encerradas" }), active: grupo === "encerradas" && !situacao && !waiting, tone: "muted" },
    { key: "todas", label: "Todas", count: open.total + closed.total, href: chipHref({ grupo: "todas" }), active: grupo === "todas" && !situacao && !waiting, tone: "navy" },
  ];

  // Celular: cartões por situação, os mais urgentes primeiro
  const pool: DemandListRow[] = [...open.rows, ...(needClosed ? closed.rows : [])];
  const shownRows = waiting
    ? pool.filter((d) => waitingHours(d, now) !== null)
    : situacao
      ? pool.filter((d) => d.status === situacao)
      : grupo === "abertas"
        ? open.rows
        : grupo === "encerradas"
          ? closed.rows
          : pool;
  const sorted = sortDemandsByUrgency(shownRows, today, now);
  const sectionKeys = DEMAND_STATUS_KEYS.filter((k) => sorted.some((d) => d.status === k));
  const firstOpenSection = sectionKeys.find((k) => DEMAND_STATUS[k].open) ?? sectionKeys[0];
  const single = Boolean(situacao) || waiting || sectionKeys.length === 1;
  const truncated = (grupo !== "encerradas" && open.total > open.rows.length) || (needClosed && closed.total > closed.rows.length);

  const card = (d: DemandListRow) => (
    <GestaoCard
      key={d.id}
      href={`/demandas/${d.id}`}
      tone={DEMAND_TONE[d.status]}
      code={d.demand_code}
      badges={
        <>
          <DemandStatusPill status={d.status} />
          {d.is_recurring && <RecurringBadge />}
          {d.is_test && <TestBadge />}
        </>
      }
      title={d.summary}
      subtitle={d.clients?.trade_name || d.clients?.legal_name}
      urgency={demandUrgency(d, today, now)}
      action={<DemandCardButton target={{ id: d.id, code: d.demand_code, summary: d.summary, status: d.status }} />}
    />
  );
  const emptyText = q || situacao || waiting ? "Nenhuma demanda encontrada." : "Nenhuma demanda nesta situação.";
  // Mesma lista filtrada nas duas telas: uma única mensagem quando não há nada
  const isEmpty = rows.length === 0;

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-x-4">
        <PageHeader title="Demandas" description="Registro Único de Atendimento (AUDDOC009): solicitações, análise, acompanhamento e encerramento." />
        <div className={`mb-4 ${ACTIONS_ROW}`}>
          <ExportLink href={`/demandas/exportar?${new URLSearchParams(filters)}`} />
          <ButtonLink href="/demandas/nova" desktopOnly>
            <Plus size={16} /> Nova demanda
          </ButtonLink>
        </div>
      </div>
      <DemandTabs active="demandas" showServices={user.role === "admin"} />

      {waitingCount > 0 && (
        <div
          role="status"
          className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-warn/40 bg-warn/10 px-4 py-3 text-sm text-ink"
          data-testid="waiting-alert"
        >
          <span>
            <strong>
              {waitingCount} demanda{waitingCount === 1 ? "" : "s"}
            </strong>{" "}
            em &ldquo;Aguardando cliente&rdquo; há mais de {WAITING_LIMIT_HOURS} horas: cobre o retorno do cliente ou atualize a situação.
          </span>
          <Link href={waiting ? "/demandas" : "/demandas?alerta=aguardando"} className="font-semibold text-navy hover:underline">
            {waiting ? "Ver todas" : "Ver quais"}
          </Link>
        </div>
      )}

      <div className="mb-4">
        <StatusChips items={chips} label="Filtro de situação" testId="demand-chips" />
      </div>

      <form className="mb-4 flex flex-wrap items-end gap-3" role="search">
        <input type="hidden" name="grupo" value={grupo} />
        {board && <input type="hidden" name="visao" value="quadro" />}
        <label className="min-w-0 flex-1 basis-48">
          <span className="sr-only">Pesquisar</span>
          <span className="relative block">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input
              name="q"
              defaultValue={q}
              placeholder="Código (DEM-…), resumo ou cliente"
              className="w-full min-h-11 rounded-full border border-line bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-navy focus:ring-2 focus:ring-navy/15"
            />
          </span>
        </label>
        <label className="hidden min-w-0 flex-none basis-44 lg:block">
          <span className="sr-only">Situação</span>
          <select name="situacao" defaultValue={situacao} className="w-full min-h-11 rounded-lg border border-line bg-white px-3 py-2 text-sm outline-none focus:border-navy">
            <option value="">Qualquer situação</option>
            {DEMAND_STATUS_KEYS.map((k) => (
              <option key={k} value={k}>
                {DEMAND_STATUS[k].label}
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
        <SavedFilters listKey="demandas" />
      </Suspense>

      {loadError ? (
        <p role="alert" className="rounded-2xl border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger">
          Não foi possível carregar as demandas.
        </p>
      ) : (
        <DemandSheetProvider>
          {/* Computador (vem primeiro: os links de orçamento/demanda visíveis no computador são os da tabela): quadro em colunas ou tabela, como antes */}
          <div className="hidden lg:block">
            {board ? (
              <>
                <Board
                  columns={columnKeys.map((k) => ({
                    key: k,
                    label: DEMAND_STATUS[k].label,
                    items: sortDemandsByUrgency(
                      rows.filter((d) => d.status === k),
                      today,
                      now,
                    ).map((d) => ({
                      id: d.id,
                      node: (
                        <Link href={`/demandas/${d.id}`} className={BOARD_CARD}>
                          <span className="font-mono text-xs font-semibold text-navy">{d.demand_code}</span>
                          <span className="mt-0.5 block text-sm font-semibold leading-snug text-ink">{d.summary}</span>
                          <span className="mt-1 block text-xs text-muted">{d.clients?.trade_name || d.clients?.legal_name}</span>
                          <span className="mt-1 flex flex-wrap items-center gap-1 text-xs text-muted">
                            <UrgencyText urgency={demandUrgency(d, today, now)} />
                            {d.is_test && <TestBadge />}
                          </span>
                        </Link>
                      ),
                    })),
                  }))}
                />
                {total > rows.length && (
                  <p className="mt-2 text-xs text-muted">
                    Mostrando {rows.length} de {total} demandas. Use a pesquisa ou a lista para ver as demais.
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
                        <th className="px-4 py-2.5 font-semibold">Solicitação</th>
                        <th className="px-4 py-2.5 font-semibold">Cliente</th>
                        <th className="px-4 py-2.5 font-semibold">Recebida</th>
                        <th className="px-4 py-2.5 font-semibold">Prazo</th>
                        <th className="px-4 py-2.5 font-semibold">Situação</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {rows.map((d) => (
                        <tr key={d.id} className="align-top hover:bg-surface/60">
                          <td className="whitespace-nowrap px-4 py-2.5 font-mono text-xs font-semibold text-navy">{d.demand_code}</td>
                          <td className="px-4 py-2.5">
                            <Link href={`/demandas/${d.id}`} className="font-medium text-ink hover:text-navy hover:underline">
                              {d.summary}
                            </Link>
                            {d.services && (
                              <span className="block text-xs text-muted">
                                {d.services.service_code} — {d.services.name}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-muted">
                            <span className="font-mono text-xs">{d.clients?.client_code}</span> {d.clients?.trade_name || d.clients?.legal_name}
                          </td>
                          <td className="whitespace-nowrap px-4 py-2.5 tabular-nums text-muted">{formatDay(d.received_on)}</td>
                          <td className="whitespace-nowrap px-4 py-2.5 tabular-nums text-muted">{formatDay(d.due_on) || "—"}</td>
                          <td className="px-4 py-2.5">
                            <span className="flex flex-wrap items-center gap-1">
                              <DemandStatusPill status={d.status} />
                              {isOverdue(d, today) && <OverdueBadge />}
                              {waitingHours(d, now) !== null && <WaitingBadge hours={waitingHours(d, now)!} />}
                              {d.is_recurring && <RecurringBadge />}
                              {d.is_test && <TestBadge />}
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

          {/* Celular e tablet: cartões por situação (nada de quadro arrastável nem tabela larga) */}
          <div className="lg:hidden" data-testid="demand-sections">
            {single ? (
              <ul className="space-y-2">{sorted.map(card)}</ul>
            ) : (
              <div className="divide-y divide-line/70">
                {sectionKeys.map((k) => {
                  const list = sorted.filter((d) => d.status === k);
                  return (
                    <StatusSection
                      key={k}
                      label={DEMAND_STATUS[k].label}
                      tone={DEMAND_TONE[k]}
                      count={list.length}
                      open={DEMAND_STATUS[k].open || k === firstOpenSection}
                      moreHref={list.length > SECTION_SHOWN ? `/demandas?${new URLSearchParams({ ...(q && { q }), grupo: DEMAND_STATUS[k].open ? "abertas" : "encerradas", situacao: k })}` : undefined}
                      moreCount={list.length - SECTION_SHOWN}
                    >
                      {list.slice(0, SECTION_SHOWN).map(card)}
                    </StatusSection>
                  );
                })}
              </div>
            )}
            {truncated && <p className="mt-2 text-xs text-muted">Mostrando as {BOARD_LIMIT} mais recentes de cada grupo. Use a pesquisa para achar as demais.</p>}
          </div>

          {isEmpty && (
            <p className="rounded-3xl border border-line/70 bg-white px-4 py-10 text-center text-sm text-muted shadow-card">{emptyText}</p>
          )}

          {!board && (
            <nav className="mt-4 hidden items-center justify-between text-sm text-muted lg:flex" aria-label="Paginação">
              <span>
                {total} demanda{total === 1 ? "" : "s"} · página {page} de {pages}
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
        </DemandSheetProvider>
      )}

      <Fab href="/demandas/nova">
        <Plus size={20} strokeWidth={2.5} /> Nova demanda
      </Fab>
    </>
  );
}
