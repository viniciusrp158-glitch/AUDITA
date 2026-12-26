"use server";
/**
 * V3 — "Alguém respondeu?" (server actions), pela sessão de quem usa (RLS). A busca é audita.funil_buscar e o
 * registro é audita.funil_resposta (tudo no banco: fase, retorno, "não contatar", fila do dia). Nenhuma lança erro.
 */
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getAppUser } from "@/lib/auth";
import { isProduction } from "@/lib/env";
import { OPERATE } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { RESPOSTA_OK, TIPOS_RESPOSTA, type TipoResposta } from "./fases";
import { erroResposta, paraLeadResposta, type LeadResposta, type LinhaBusca } from "./resposta";

export type AcaoResposta = { ok: true; mensagem: string; etapa: string; proximoEm: string | null } | { ok: false; erro: string };

const schema = z.object({
  lead: z.string().uuid(),
  tipo: z.enum(TIPOS_RESPOSTA as unknown as [TipoResposta, ...TipoResposta[]]),
  quando: z.string().datetime({ offset: true }).nullable(),
});

/** Busca por nome, telefone ou cidade (sem termo: os últimos contatados que aguardam resposta). */
export async function buscarParaResposta(termo: string): Promise<LeadResposta[]> {
  const user = await getAppUser();
  if (!user || !OPERATE.includes(user.role)) return [];
  const supabase = await createClient();
  const t = String(termo ?? "").trim().slice(0, 80);
  const { data, error } = await supabase.rpc("funil_buscar", { p_termo: t || null, p_limite: 8, p_teste: !isProduction });
  if (error) {
    console.error("funil_buscar", error.code, error.message);
    return [];
  }
  const agora = new Date();
  return ((data ?? []) as LinhaBusca[]).map((r) => paraLeadResposta(r, agora));
}

/** Registra a resposta em um toque (interesse, diagnóstico, falar depois, sem interesse, não contatar, contato errado). */
export async function registrarResposta(leadId: string, tipo: TipoResposta, quando: string | null = null): Promise<AcaoResposta> {
  const p = schema.safeParse({ lead: leadId, tipo, quando });
  if (!p.success) return { ok: false, erro: tipo === "depois" || tipo === "diagnostico" ? "Escolha a data." : "Pedido inválido. Atualize a tela." };
  const user = await getAppUser();
  if (!user) return { ok: false, erro: "Sessão expirada. Entre de novo." };
  if (!OPERATE.includes(user.role)) return { ok: false, erro: "Seu perfil não registra respostas. Peça a quem opera a prospecção." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("funil_resposta", { p_lead: p.data.lead, p_tipo: p.data.tipo, p_quando: p.data.quando, p_nota: null });
  if (error) {
    console.error("funil_resposta", error.code, error.message);
    return { ok: false, erro: erroResposta(error.code, error.message) };
  }
  const r = (Array.isArray(data) ? data[0] : data) as { etapa: string; proximo_em: string | null } | undefined;
  revalidatePath("/hoje");
  revalidatePath("/prospeccao", "layout");
  let mensagem = RESPOSTA_OK[p.data.tipo];
  if (p.data.tipo === "depois" && r?.proximo_em) {
    const dia = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(r.proximo_em));
    mensagem = `📅 Combinado. Te lembro em ${dia}.`;
  }
  return { ok: true, mensagem, etapa: r?.etapa ?? "", proximoEm: r?.proximo_em ?? null };
}
