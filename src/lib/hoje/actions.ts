"use server";
/**
 * Tela Hoje — ações (server actions), com a sessão do usuário. As regras ficam no banco:
 * - marcarContato → audita.hoje_marcar (registra o contato no lead, agenda o retorno, "não contatar" vira supressão);
 * - aprovarTexto / pedirAjusteTexto → audita.message_templates (só o Diretor; o texto não muda, só a situação);
 * - concluirLembrete → audita.reminders (só os próprios).
 * Todas devolvem AcaoHoje ({ ok, mensagem } ou { ok: false, erro }) com texto pronto em pt-BR; nenhuma lança erro.
 */
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getAppUser } from "@/lib/auth";
import { mensagemSemWhatsapp } from "@/components/hoje/regras";
import { createClient } from "@/lib/supabase/server";
import type { AcaoHoje, MarcacaoContato } from "./types";

const uuid = z.string().uuid();
const MARCACOES = ["enviado", "sem_whatsapp", "pulado", "nao_contatar", "respondeu", "quer_diagnostico"] as const satisfies readonly MarcacaoContato[];
const marcacao = z.enum(MARCACOES);

const MENSAGEM_MARCACAO: Record<MarcacaoContato, string> = {
  enviado: "✅ Registrado. Retorno agendado em 2 dias úteis.",
  sem_whatsapp: "🚫 Anotado: número sem WhatsApp.",
  pulado: "⏭️ Pulado. Ele volta no fim da fila.",
  nao_contatar: "⛔ Pronto. Essa empresa não será mais contatada.",
  respondeu: "💬 Anotado. Responda até amanhã.",
  quer_diagnostico: "🎯 Ótimo! Agende o diagnóstico até amanhã.",
};

function erroDoBanco(code: string | undefined, padrao: string): string {
  if (code === "42501") return "Você não tem permissão para isso.";
  if (code === "P0002") return "Esse contato não está mais na fila de hoje.";
  if (code === "22023") return "Essa mudança não é permitida agora. Atualize a tela.";
  if (code === "23505") return "Isso já foi registrado.";
  return padrao;
}

/** Marca o resultado de um contato da fila do dia (um toque) e devolve o próximo a fazer. */
export async function marcarContato(itemId: string, situacao: MarcacaoContato): Promise<AcaoHoje> {
  const id = uuid.safeParse(itemId);
  const s = marcacao.safeParse(situacao);
  if (!id.success || !s.success) return { ok: false, erro: "Pedido inválido. Atualize a tela." };
  const user = await getAppUser();
  if (!user) return { ok: false, erro: "Sessão expirada. Entre de novo." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("hoje_marcar", { p_item: id.data, p_situacao: s.data });
  if (error) {
    console.error("hoje_marcar", error.code, error.message);
    return { ok: false, erro: erroDoBanco(error.code, "Não foi possível registrar agora. Tente de novo.") };
  }
  const r = (Array.isArray(data) ? data[0] : data) as { proximo: string | null; feitos: number; total: number } | undefined;
  // "Sem WhatsApp" abre uma vaga: o banco já incluiu outra empresa (audita.fila_repor), se havia candidata
  let mensagem = MENSAGEM_MARCACAO[s.data];
  if (s.data === "sem_whatsapp") {
    const repo = await supabase.from("daily_queue").select("id").eq("replaces_id", id.data).maybeSingle();
    mensagem = mensagemSemWhatsapp(!!repo.data);
  }
  revalidatePath("/hoje");
  return { ok: true, mensagem, proximo: r?.proximo ?? null, feitos: r?.feitos ?? 0, total: r?.total ?? 0 };
}

/** O Diretor aprova o texto (a versão aprovada anterior do mesmo canal/passo passa a "substituída"). */
export async function aprovarTexto(textoId: string): Promise<AcaoHoje> {
  const id = uuid.safeParse(textoId);
  if (!id.success) return { ok: false, erro: "Pedido inválido. Atualize a tela." };
  const user = await getAppUser();
  if (!user) return { ok: false, erro: "Sessão expirada. Entre de novo." };
  if (!user.isMaster) return { ok: false, erro: "Só a diretoria aprova os textos." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("message_templates").update({ status: "aprovado" }).eq("id", id.data).select("id, channel").maybeSingle();
  if (error || !data) {
    if (error) console.error("aprovarTexto", error.code, error.message);
    return { ok: false, erro: erroDoBanco(error?.code, "Não foi possível aprovar agora. Tente de novo.") };
  }
  revalidatePath("/hoje");
  return { ok: true, mensagem: data.channel === "email" ? "✅ Aprovado. O robô usa este e-mail a partir de agora." : "✅ Aprovado. A fila usa esta mensagem a partir de agora." };
}

/** O Diretor pede ajuste (com o que mudar, 3 a 500 caracteres). O texto não é alterado: uma nova versão será proposta. */
export async function pedirAjusteTexto(textoId: string, observacao: string): Promise<AcaoHoje> {
  const id = uuid.safeParse(textoId);
  const nota = z.string().trim().min(3, "Diga em poucas palavras o que mudar.").max(500, "Use até 500 caracteres.").safeParse(observacao);
  if (!id.success) return { ok: false, erro: "Pedido inválido. Atualize a tela." };
  if (!nota.success) return { ok: false, erro: nota.error.issues[0]?.message ?? "Diga em poucas palavras o que mudar." };
  const user = await getAppUser();
  if (!user) return { ok: false, erro: "Sessão expirada. Entre de novo." };
  if (!user.isMaster) return { ok: false, erro: "Só a diretoria revisa os textos." };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("message_templates")
    .update({ status: "ajuste_pedido", review_note: nota.data })
    .eq("id", id.data)
    .select("id")
    .maybeSingle();
  if (error || !data) {
    if (error) console.error("pedirAjusteTexto", error.code, error.message);
    return { ok: false, erro: erroDoBanco(error?.code, "Não foi possível registrar agora. Tente de novo.") };
  }
  revalidatePath("/hoje");
  return { ok: true, mensagem: "✍️ Ajuste pedido. A nova versão aparece aqui para seu OK." };
}

/** Marca um lembrete como feito. */
export async function concluirLembrete(lembreteId: string): Promise<AcaoHoje> {
  const id = uuid.safeParse(lembreteId);
  if (!id.success) return { ok: false, erro: "Pedido inválido. Atualize a tela." };
  const user = await getAppUser();
  if (!user) return { ok: false, erro: "Sessão expirada. Entre de novo." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("reminders").update({ done_at: new Date().toISOString() }).eq("id", id.data).is("done_at", null).select("id").maybeSingle();
  if (error || !data) {
    if (error) console.error("concluirLembrete", error.code, error.message);
    return { ok: false, erro: error ? erroDoBanco(error.code, "Não foi possível concluir agora.") : "Esse lembrete já foi concluído." };
  }
  revalidatePath("/hoje");
  return { ok: true, mensagem: "📌 Lembrete concluído." };
}

/** Marca um aviso do robô ("Precisa de você") como visto, para sair da lista. */
export async function dispensarAviso(avisoId: string): Promise<AcaoHoje> {
  const id = uuid.safeParse(avisoId);
  if (!id.success) return { ok: false, erro: "Pedido inválido. Atualize a tela." };
  const user = await getAppUser();
  if (!user) return { ok: false, erro: "Sessão expirada. Entre de novo." };
  const supabase = await createClient();
  const { error } = await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", id.data);
  if (error) {
    console.error("dispensarAviso", error.code, error.message);
    return { ok: false, erro: "Não foi possível agora. Tente de novo." };
  }
  revalidatePath("/hoje");
  return { ok: true, mensagem: "Aviso marcado como visto." };
}

/**
 * V4 (29/12/2026): põe mais empresas na fila de hoje (audita.fila_mais), pelas mesmas regras do robô: só WhatsApp
 * achado no site da empresa (nunca o telefone da Receita). Até 20 por vez.
 */
export async function maisNaFila(qtd = 10): Promise<AcaoHoje> {
  const n = z.number().int().min(1).max(20).safeParse(qtd);
  if (!n.success) return { ok: false, erro: "Pedido inválido. Atualize a tela." };
  const user = await getAppUser();
  if (!user) return { ok: false, erro: "Sessão expirada. Entre de novo." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fila_mais", { p_qtd: n.data });
  if (error) {
    console.error("fila_mais", error.code, error.message);
    return { ok: false, erro: erroDoBanco(error.code, "Não foi possível buscar mais empresas agora. Tente de novo.") };
  }
  const novos = Number(data ?? 0);
  revalidatePath("/hoje");
  revalidatePath("/prospeccao");
  if (!novos) return { ok: true, mensagem: "Por hoje acabaram as empresas com WhatsApp confirmado. O robô pesquisa mais toda noite." };
  return { ok: true, mensagem: `➕ ${novos} ${novos === 1 ? "empresa entrou" : "empresas entraram"} na fila.` };
}
