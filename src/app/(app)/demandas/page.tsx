import { Suspense } from "react";
import { SavedFilters } from "@/components/saved-filters";
import Link from "next/link";
import { Plus, Search } from "lucide-react";
import { DemandStatusPill, isOverdue, OverdueBadge, RecurringBadge, WaitingBadge } from "@/components/demand-status";
import { BOARD_CARD, Board, ExportLink, ViewToggle } from "@/components/board";
import { PageHeader } from "@/components/page";
import { ButtonLink, TestBadge } from "@/components/ui";
import { requireAppUser } from "@/lib/auth";
import { OPERATE } from "@/lib/permissions";
import { CLOSED_STATUSES, DEMAND_STATUS, DEMAND_STATUS_KEYS, OPEN_STATUSES, WAITING_LIMIT_HOURS, waitingHours, type DemandStatus } from "@/lib/demands/labels";
import { countWaitingTooLong, listDemands, PAGE_SIZE } from "@/lib/demands/queries";
import { formatDay, todaySaoPaulo } from "@/lib/format";
import { DemandTabs } from "./servicos/shared";

export const metadata = { title: "Demandas" };

/** Quantas demandas o quadro carrega de uma vez (o restante, pela pesquisa ou pela lista). */
const BOARD_LIMIT = 500;

const GRUPOS = [
  { value: "abertas", label: "Em aberto" },
  { value: "encerradas", label: "Encerradas" },
  { value: "todas", label: "Todas" },
] as const;

export default async function DemandasPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; grupo?: string; situacao?: string; p?: string; alerta?: string; visao?: string }>;
}) {
  const user = await requireAppUser(OPERATE);
  const sp = await searchParams;
  const q = (sp.q ?? "").slice(0, 80);
  const grupo = (GRUPOS.find((g) => g.value === sp.grupo)?.value ?? "abertas") as "abertas" | "encerradas" | "todas";
  const situacao = (DEMAND_STATUS_KEYS as string[]).includes(sp.situacao ?? "") ? sp.situacao! : "";
  const page = Math.max(1, Number(sp.p) || 1);
  const waiting = sp.alerta === "aguardando";
  const board = sp.visao === "quadro";
  const [{ rows, total, error }, waitingCount] = await Promise.all([
    listDemands({ q, grupo, situacao, page: board ? 1 : page, waiting, size: board ? BOARD_LIMIT : PAGE_SIZE }),
    countWaitingTooLong(),
  ]);
  const now = Date.now();
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const today = todaySaoPaulo();
  const filters = { ...(q && { q }), grupo, ...(situacao && { situacao }), ...(waiting && { alerta: "aguardando" }) };
  const qs = (p: number) => `?${new URLSearchParams({ ...filters, p: String(p) })}`;
  const listHref = `?${new URLSearchParams(filters)}`;
  const boardHref = `?${new URLSearchParams({ ...filters, visao: "quadro" })}`;
  // Colunas do quadro: as situações do grupo escolhido (ou só a situação filtrada)
  const columnKeys = situacao ? [situacao as DemandStatus] : waiting ? (["aguardando_cliente"] as DemandStatus[]) : grupo === "abertas" ? OPEN_STATUSES : grupo === "encerradas" ? CLOSED_STATUSES : DEMAND_STATUS_KEYS;

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageHeader title="Demandas" description="Registro Único de Atendimento (AUDDOC009): solicitações, análise, acompanhamento e encerramento." />
        <div className="flex flex-wrap gap-2">
          <ExportLink href={`/demandas/exportar${listHref}`} />
          <ButtonLink href="/demandas/nova">
            <Plus size={16} /> Nova demanda
          </ButtonLink>
        </div>
      </div>
      <DemandTabs active="demandas" showServices={user.role === "admin"} />

      {waitingCount > 0 && (
        <div
          role="status"
          className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-md border border-warn/40 bg-warn/10 px-3 py-2 text-sm text-ink"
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

      <nav className="mb-4 flex gap-1 overflow-x-auto border-b border-line" aria-label="Filtro de situação">
        {GRUPOS.map((g) => (
          <Link
            key={g.value}
            href={`?${new URLSearchParams({ ...(q && { q }), grupo: g.value, ...(board && { visao: "quadro" }) })}`}
            aria-current={g.value === grupo && !situacao ? "page" : undefined}
            className={`-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm ${g.value === grupo && !situacao ? "border-green font-semibold text-navy" : "border-transparent text-muted hover:text-navy"}`}
          >
            {g.label}
          </Link>
        ))}
      </nav>

      <form className="mb-4 flex flex-wrap items-end gap-3" role="search">
        <input type="hidden" name="grupo" value={grupo} />
        {board && <input type="hidden" name="visao" value="quadro" />}
        <label className="min-w-0 flex-1 basis-64">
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
        <label className="min-w-0 flex-1 basis-44 sm:flex-none">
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
        <span className="ml-auto">
          <ViewToggle board={board} listHref={listHref} boardHref={boardHref} />
        </span>
      </form>
      <Suspense>
        <SavedFilters listKey="demandas" />
      </Suspense>

      {error ? (
        <p role="alert" className="rounded-md border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger">
          Não foi possível carregar as demandas.
        </p>
      ) : board ? (
        <>
          <Board
            columns={columnKeys.map((k) => ({
              key: k,
              label: DEMAND_STATUS[k].label,
              items: rows
                .filter((d) => d.status === k)
                .map((d) => ({
                  id: d.id,
                  node: (
                    <Link href={`/demandas/${d.id}`} className={BOARD_CARD}>
                      <span className="font-mono text-xs font-semibold text-navy">{d.demand_code}</span>
                      <span className="mt-0.5 block text-sm font-semibold leading-snug text-ink">{d.summary}</span>
                      <span className="mt-1 block text-xs text-muted">{d.clients?.trade_name || d.clients?.legal_name}</span>
                      <span className="mt-1 flex flex-wrap items-center gap-1 text-xs text-muted">
                        {d.due_on ? `Prazo ${formatDay(d.due_on)}` : `Recebida ${formatDay(d.received_on)}`}
                        {isOverdue(d, today) && <OverdueBadge />}
                        {waitingHours(d, now) !== null && <WaitingBadge hours={waitingHours(d, now)!} />}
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
        <>
          <div className="hidden overflow-hidden rounded-3xl border border-line/70 bg-white shadow-card md:block">
            <table className="w-full text-left text-sm">
              <thead className="bg-navy text-xs uppercase tracking-wide text-white">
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
                      {d.services && <span className="block text-xs text-muted">{d.services.service_code} — {d.services.name}</span>}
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

          <ul className="space-y-2 md:hidden">
            {rows.map((d) => (
              <li key={d.id}>
                <Link href={`/demandas/${d.id}`} className="block rounded-3xl border border-line/70 bg-white shadow-card p-3 active:bg-surface">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-navy">{d.demand_code}</span>
                    <DemandStatusPill status={d.status} />
                  </div>
                  <p className="mt-1 text-sm font-medium text-ink">{d.summary}</p>
                  <p className="mt-0.5 text-xs text-muted">
                    {d.clients?.client_code} {d.clients?.trade_name || d.clients?.legal_name}
                  </p>
                  <p className="mt-1 flex flex-wrap items-center gap-1 text-xs text-muted">
                    Recebida {formatDay(d.received_on)}
                    {d.due_on ? ` · prazo ${formatDay(d.due_on)}` : ""}
                    {isOverdue(d, today) && <OverdueBadge />}
                    {waitingHours(d, now) !== null && <WaitingBadge hours={waitingHours(d, now)!} />}
                    {d.is_recurring && <RecurringBadge />}
                    {d.is_test && <TestBadge />}
                  </p>
                </Link>
              </li>
            ))}
          </ul>

          {rows.length === 0 && (
            <p className="rounded-3xl border border-line/70 bg-white shadow-card px-4 py-10 text-center text-sm text-muted">
              {q || situacao || waiting ? "Nenhuma demanda encontrada." : "Nenhuma demanda nesta situação."}
            </p>
          )}

          <nav className="mt-4 flex items-center justify-between text-sm text-muted" aria-label="Paginação">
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
        </>
      )}
    </>
  );
}
