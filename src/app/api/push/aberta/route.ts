/**
 * O usuário tocou na notificação (chamado pelo service worker): marca o aviso como aberto e lido. Pela RLS, só os
 * próprios avisos.
 */
import { getAppUser } from "@/lib/auth";
import { abertaSchema, json, mesmaOrigem } from "@/lib/push/server";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!mesmaOrigem(req)) return json({ erro: "Pedido de outro site recusado." }, 403);
  const user = await getAppUser();
  if (!user) return json({ erro: "Sessão expirada." }, 401);
  const parsed = abertaSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ erro: "Aviso inválido." }, 400);
  const supabase = await createClient();
  const agora = new Date().toISOString();
  const { error } = await supabase.from("notifications").update({ opened_at: agora, read_at: agora }).eq("id", parsed.data.id);
  if (error) console.error("notifications aberta", error.code, error.message);
  return json({ ok: !error });
}
