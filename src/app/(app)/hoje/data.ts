import "server-only";
/**
 * Dados provisórios da tela Hoje e do selo da aba (V2, onda 1): reaproveita o "Meu dia" (retornos, demandas e
 * propostas a vencer). Na onda 2 a tela passa a usar `getHoje` (src/lib/hoje), entregue pelo agente Robôs.
 * `cache`: a casca (selo) e a tela Hoje consultam uma vez só por requisição.
 */
import { cache } from "react";
import { isProduction } from "@/lib/env";
import { todaySaoPaulo } from "@/lib/format";
import { getMyDay, type MyDay } from "@/lib/indicators/meu-dia";

/** Dados de teste: fora em produção; no desenvolvimento (só há dados fictícios) entram, como no painel. */
export const INCLUDE_TEST_DEFAULT = !isProduction;

export const getTodayData = cache((includeTest: boolean = INCLUDE_TEST_DEFAULT): Promise<MyDay> => getMyDay(todaySaoPaulo(), includeTest));

/** Quantas coisas pedem ação hoje (selo da aba Hoje). */
export function pendingCount(d: Pick<MyDay, "followUpsTotal" | "demandsTotal" | "proposalsTotal">): number {
  return d.followUpsTotal + d.demandsTotal + d.proposalsTotal;
}
