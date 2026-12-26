import "server-only";
/**
 * Painel de metas da prospecção (ESPEC V3, seção 4): lê os números agregados de audita.painel_prospeccao (só contagens,
 * sem dado pessoal; a função confere se quem consulta pode operar). Dados de teste só fora da produção.
 */
import { isProduction } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import type { PainelDados } from "./painel-calc";

export async function getPainel(): Promise<PainelDados | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("painel_prospeccao", { p_include_test: !isProduction });
  if (error || !data) return null;
  return data as PainelDados;
}
