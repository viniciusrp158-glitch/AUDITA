import "server-only";
/**
 * Painel de metas da prospecção (ESPEC V3, seção 4): lê os números agregados de audita.painel_prospeccao (só contagens,
 * sem dado pessoal; a função confere se quem consulta pode operar). Dados de teste só fora da produção.
 */
import { isProduction } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import type { FilaDados, PainelDados } from "./painel-calc";

export async function getPainel(): Promise<PainelDados | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("painel_prospeccao", { p_include_test: !isProduction });
  if (error || !data) return null;
  return data as PainelDados;
}

/** Qualidade da fila do dia (audita.painel_fila): oferecidas, envios reais, sem WhatsApp, pulados, não contatar, reposições. */
export async function getPainelFila(): Promise<FilaDados | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("painel_fila", { p_include_test: !isProduction });
  if (error || !data) return null;
  return data as FilaDados;
}
