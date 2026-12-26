import "server-only";
import { normalizeSearch } from "@/lib/clients/queries";
import { OPEN_STATUSES, type DemandStatus } from "@/lib/demands/labels";
import type { QuoteStatus } from "@/lib/pricing/labels";
import { createClient } from "@/lib/supabase/server";
import type { RevisionInfo } from "@/components/gestao-core";

/**
 * Consultas da tela de Orçamentos (V3 Gestão). Somente leitura, pela RLS do usuário.
 * Os valores vêm da revisão vigente (totais congelados pelo motor AUDDOC011 na conclusão da revisão): o operador não
 * lê revisões (política restritiva do I9.1), então para ele os valores vêm vazios e a tela não mostra preço.
 */

export type QuoteOverviewRow = {
  id: string;
  quote_code: string;
  status: QuoteStatus;
  is_test: boolean;
  updated_at: string;
  demands: { demand_code: string; summary: string; due_on: string | null } | null;
  clients: { client_code: string; legal_name: string; trade_name: string | null } | null;
  quote_items: { id: string }[];
  revision: RevisionInfo;
  /** Prazo pretendido da demanda (urgência do rascunho). */
  due_on: string | null;
};

/** Até quantos orçamentos a visão geral carrega (contagem exata vem junto; acima disso a tela avisa). */
export const OVERVIEW_LIMIT = 500;

/** Todos os orçamentos que atendem à pesquisa (sem filtro de situação), para as contagens, somas e cartões. */
export async function listQuotesOverview(q: string): Promise<{ rows: QuoteOverviewRow[]; total: number; error: boolean }> {
  const supabase = await createClient();
  let query = supabase
    .from("quotes")
    .select(
      `id, quote_code, status, is_test, updated_at,
       demands(demand_code, summary, due_on),
       clients(client_code, legal_name, trade_name),
       quote_items(id),
       quote_revisions!quotes_current_revision_id_fkey(revision_number, status, total_once, total_monthly, valid_until, emitted_at)`,
      { count: "exact" },
    )
    .order("updated_at", { ascending: false })
    .limit(OVERVIEW_LIMIT);
  const term = normalizeSearch(q);
  if (term) {
    // Mesma pesquisa da lista: código da cotação, código/resumo da demanda ou cadastro do cliente
    const [{ data: clients }, { data: demands }] = await Promise.all([
      supabase.from("clients").select("id").ilike("search_text", `%${term}%`).limit(200),
      supabase.from("demands").select("id").ilike("search_text", `%${term}%`).limit(200),
    ]);
    const filters = [`quote_code.ilike."%${term}%"`];
    const cids = (clients ?? []).map((c) => c.id);
    const dids = (demands ?? []).map((d) => d.id);
    if (cids.length) filters.push(`client_id.in.(${cids.join(",")})`);
    if (dids.length) filters.push(`demand_id.in.(${dids.join(",")})`);
    query = query.or(filters.join(","));
  }
  const { data, count, error } = await query;
  if (error) console.error("listQuotesOverview", error.code, error.message);
  type Raw = Omit<QuoteOverviewRow, "revision" | "due_on"> & { quote_revisions: RevisionInfo | RevisionInfo[] | null };
  const rows = ((data ?? []) as unknown as Raw[]).map(({ quote_revisions, ...r }) => ({
    ...r,
    revision: (Array.isArray(quote_revisions) ? (quote_revisions[0] ?? null) : quote_revisions) ?? null,
    due_on: r.demands?.due_on ?? null,
  }));
  return { rows, total: count ?? rows.length, error: Boolean(error) };
}

export type QuoteCandidate = {
  id: string;
  demand_code: string;
  summary: string;
  status: DemandStatus;
  received_on: string;
  due_on: string | null;
  is_test: boolean;
  client: string;
};

/** Demandas em aberto que ainda não têm cotação (a cotação é sempre criada a partir de uma demanda — uma por demanda). */
export async function listQuoteCandidates(): Promise<QuoteCandidate[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("demands")
    .select("id, demand_code, summary, status, received_on, due_on, is_test, clients(legal_name, trade_name), quotes(id)")
    .in("status", OPEN_STATUSES)
    .order("received_on", { ascending: false })
    .limit(300);
  if (error) console.error("listQuoteCandidates", error.code, error.message);
  type Raw = Omit<QuoteCandidate, "client"> & {
    clients: { legal_name: string; trade_name: string | null } | null;
    quotes: { id: string } | { id: string }[] | null;
  };
  return ((data ?? []) as unknown as Raw[])
    .filter((d) => !d.quotes || (Array.isArray(d.quotes) && d.quotes.length === 0))
    .map(({ clients, quotes: _q, ...d }) => {
      void _q;
      return { ...d, client: clients?.trade_name || clients?.legal_name || "" };
    });
}
