"use client";

import Link from "next/link";
import { Plus, Search } from "lucide-react";
import { useMemo, useState, useTransition } from "react";
import { GestaoSheet } from "@/components/gestao-sheet";
import { SubmitButton } from "@/components/form";
import { TestBadge } from "@/components/ui";
import { DEMAND_STATUS } from "@/lib/demands/labels";
import { formatDay } from "@/lib/format";
import { createQuoteAction, loadQuoteCandidatesAction } from "./actions";
import type { QuoteCandidate } from "./dados";

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/**
 * "Novo orçamento" (V3 Gestão): o orçamento nasce sempre de uma demanda (uma cotação por demanda, AUDDOC009/I5).
 * O botão flutuante abre uma folha com as demandas em aberto que ainda não têm cotação; um toque cria a cotação
 * (a mesma ação "Criar cotação" da demanda). Se o pedido ainda não foi registrado, leva para "Nova demanda".
 */
export function NewQuoteButton({ variant }: { variant: "cabecalho" | "flutuante" }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<QuoteCandidate[] | null>(null);
  const [q, setQ] = useState("");
  const [loading, start] = useTransition();

  const openSheet = () => {
    setOpen(true);
    start(async () => setItems(await loadQuoteCandidatesAction()));
  };
  const shown = useMemo(() => {
    const t = norm(q.trim());
    const list = items ?? [];
    return t ? list.filter((d) => norm(`${d.demand_code} ${d.summary} ${d.client}`).includes(t)) : list;
  }, [items, q]);

  return (
    <>
      {variant === "cabecalho" ? (
        // Computador: no cabeçalho
        <button
          type="button"
          onClick={openSheet}
          className="hidden min-h-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-navy px-5 py-2 text-sm font-bold text-white transition hover:bg-navy-700 active:scale-[0.97] lg:inline-flex"
        >
          <Plus size={16} /> Novo orçamento
        </button>
      ) : (
        // Celular: botão flutuante, igual ao de "Nova demanda"
        <button
          type="button"
          onClick={openSheet}
          className="fab fixed bottom-[calc(var(--tabbar-space)+0.75rem)] right-4 z-20 inline-flex min-h-14 items-center gap-2 rounded-full bg-green px-5 text-[15px] font-extrabold text-on-green shadow-float transition active:scale-95 lg:hidden"
        >
          <Plus size={20} strokeWidth={2.5} /> Novo orçamento
        </button>
      )}

      {open && (
        <GestaoSheet open onClose={() => setOpen(false)} title="Novo orçamento" subtitle="Escolha a demanda do cliente" testId="new-quote-sheet">
          <label className="relative mb-3 block">
            <span className="sr-only">Pesquisar demanda</span>
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Cliente, DEM-… ou resumo"
              className="min-h-11 w-full rounded-full border border-line bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-navy focus:ring-2 focus:ring-navy/15"
            />
          </label>
          {loading && !items ? (
            <p className="py-6 text-center text-sm text-muted">Carregando as demandas…</p>
          ) : shown.length === 0 ? (
            <p className="rounded-2xl bg-surface px-4 py-4 text-sm text-muted">
              {items?.length ? "Nenhuma demanda encontrada nesta pesquisa." : "Todas as demandas em aberto já têm orçamento."}
            </p>
          ) : (
            <ol className="space-y-2" data-testid="quote-candidates">
              {shown.slice(0, 40).map((d) => (
                <li key={d.id} className="rounded-2xl border border-line/70 bg-white p-3">
                  <p className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-muted">
                    <span className="font-mono">{d.demand_code}</span> · {DEMAND_STATUS[d.status].label}
                    {d.due_on ? ` · prazo ${formatDay(d.due_on)}` : ""}
                    {d.is_test && <TestBadge />}
                  </p>
                  <p className="mt-0.5 line-clamp-2 break-words text-sm font-bold text-ink">{d.summary}</p>
                  <p className="truncate text-xs text-muted">{d.client}</p>
                  <form action={createQuoteAction.bind(null, d.id)} className="mt-2">
                    <SubmitButton pendingText="Criando…" variant="secondary">
                      Criar orçamento desta demanda
                    </SubmitButton>
                  </form>
                </li>
              ))}
            </ol>
          )}
          <Link
            href="/demandas/nova"
            className="mt-4 flex min-h-12 items-center justify-center gap-2 rounded-full border border-dashed border-navy/40 text-sm font-bold text-navy"
          >
            <Plus size={16} /> O pedido ainda não foi registrado? Nova demanda
          </Link>
        </GestaoSheet>
      )}
    </>
  );
}
