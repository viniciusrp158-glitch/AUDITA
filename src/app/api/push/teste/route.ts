/**
 * Notificação de teste pedida no app. O banco fixa o texto ("🔔 Notificação de teste") e limita a 3 a cada
 * 10 minutos; o robô a envia em até ~30 segundos (o servidor web não envia push).
 */
import { getAppUser } from "@/lib/auth";
import { json, mesmaOrigem } from "@/lib/push/server";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!mesmaOrigem(req)) return json({ erro: "Pedido de outro site recusado." }, 403);
  const user = await getAppUser();
  if (!user) return json({ erro: "Sessão expirada. Entre de novo." }, 401);
  const supabase = await createClient();
  const { count } = await supabase.from("push_subscriptions").select("id", { count: "exact", head: true }).eq("active", true);
  if (!count) return json({ erro: "Ative as notificações neste aparelho primeiro." }, 409);
  const { error } = await supabase.from("notifications").insert({ kind: "teste" });
  if (error) {
    if (error.code === "23514") return json({ erro: "Aguarde alguns minutos para pedir outro teste." }, 429);
    console.error("notifications teste", error.code, error.message);
    return json({ erro: "Não foi possível pedir o teste agora." }, error.code === "42501" ? 403 : 500);
  }
  return json({ ok: true, mensagem: "Pronto! A notificação chega em até 1 minuto." }, 201);
}
