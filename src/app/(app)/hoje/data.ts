import "server-only";
/**
 * Dados provisórios da tela Hoje e do selo da aba (V2, onda 1): reaproveita o "Meu dia" (retornos, demandas e
 * propostas a vencer) e as pendências que já existem para o administrador. Na onda 2 a tela passa a usar `getHoje`
 * (src/lib/hoje), entregue pelo agente Robôs. `cache`: a casca (selo) e a tela consultam uma vez só por requisição.
 */
import { cache } from "react";
import { isProduction } from "@/lib/env";
import { todaySaoPaulo } from "@/lib/format";
import { getMyDay, type MyDay } from "@/lib/indicators/meu-dia";
import type { Role } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import type { NeedItem } from "./start";
export { pendingCount, startHere, type NeedItem, type StartAction } from "./start";

/** Dados de teste: fora em produção; no desenvolvimento (só há dados fictícios) entram, como no painel. */
export const INCLUDE_TEST_DEFAULT = !isProduction;

export const getTodayData = cache((includeTest: boolean = INCLUDE_TEST_DEFAULT): Promise<MyDay> => getMyDay(todaySaoPaulo(), includeTest));

/**
 * "Precisa de você" (provisório): o que só o administrador resolve e já existe no sistema — solicitações de cadastro
 * de cliente pendentes e revisões de documento em rascunho aguardando aprovação na Biblioteca. Só leitura, pela RLS.
 */
export const getNeedsYou = cache(async (role: Role): Promise<NeedItem[]> => {
  if (role !== "admin") return [];
  const supabase = await createClient();
  const [req, drafts] = await Promise.all([
    supabase.from("client_registration_requests").select("id", { count: "exact", head: true }).eq("status", "pendente"),
    supabase.from("library_revisions").select("id", { count: "exact", head: true }).eq("status", "rascunho"),
  ]);
  const out: NeedItem[] = [];
  const r = req.count ?? 0;
  const d = drafts.count ?? 0;
  if (r > 0) out.push({ href: "/clientes/solicitacoes", title: `${r} cadastro(s) de cliente para aprovar`, detail: "Solicitações pelo link de autocadastro", count: r });
  if (d > 0) out.push({ href: "/biblioteca?rascunho=1", title: `${d} revisão(ões) de documento para aprovar`, detail: "Rascunhos na Biblioteca", count: d });
  return out;
});
