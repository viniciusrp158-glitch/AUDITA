/**
 * Inscrição de notificação deste aparelho (POST) e cancelamento (DELETE), com a sessão do usuário: a RLS só deixa
 * cada um criar e desativar as próprias inscrições (audita.push_subscriptions).
 */
import { getAppUser } from "@/lib/auth";
import { cancelamentoSchema, inscricaoSchema, json, mesmaOrigem, nomeDoAparelho } from "@/lib/push/server";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const PODE = new Set(["admin", "operador"]);

export async function POST(req: Request) {
  if (!mesmaOrigem(req)) return json({ erro: "Pedido de outro site recusado." }, 403);
  const user = await getAppUser();
  if (!user) return json({ erro: "Sessão expirada. Entre de novo." }, 401);
  if (!PODE.has(user.role)) return json({ erro: "As notificações são para quem opera o sistema." }, 403);
  const parsed = inscricaoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ erro: "Inscrição inválida." }, 400);
  const { subscription: s, device } = parsed.data;
  const supabase = await createClient();
  // Já inscrito com as mesmas chaves: nada a fazer
  const { data: atual } = await supabase
    .from("push_subscriptions")
    .select("id, p256dh, auth")
    .eq("endpoint", s.endpoint)
    .eq("active", true)
    .maybeSingle();
  if (atual && atual.p256dh === s.keys.p256dh && atual.auth === s.keys.auth) return json({ ok: true });
  const { error } = await supabase.from("push_subscriptions").insert({
    endpoint: s.endpoint,
    p256dh: s.keys.p256dh,
    auth: s.keys.auth,
    device: (device || nomeDoAparelho(req.headers.get("user-agent"))).slice(0, 60),
  });
  if (error) {
    console.error("push_subscriptions insert", error.code, error.message);
    return json({ erro: "Não foi possível ativar as notificações agora. Tente de novo." }, error.code === "42501" ? 403 : 500);
  }
  return json({ ok: true }, 201);
}

export async function DELETE(req: Request) {
  if (!mesmaOrigem(req)) return json({ erro: "Pedido de outro site recusado." }, 403);
  const user = await getAppUser();
  if (!user) return json({ erro: "Sessão expirada. Entre de novo." }, 401);
  const parsed = cancelamentoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ erro: "Inscrição inválida." }, 400);
  const supabase = await createClient();
  const { error } = await supabase.from("push_subscriptions").update({ active: false }).eq("endpoint", parsed.data.endpoint).eq("active", true);
  if (error) {
    console.error("push_subscriptions update", error.code, error.message);
    return json({ erro: "Não foi possível desativar agora. Tente de novo." }, 500);
  }
  return json({ ok: true });
}
