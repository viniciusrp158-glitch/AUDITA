/**
 * Chave pública VAPID (Web Push), lida do ambiente em tempo de execução. É pública por natureza (o navegador precisa
 * dela para se inscrever); a privada fica só no robô. Rota liberada no middleware.
 */
import { json, vapidPublicKey } from "@/lib/push/server";

export const dynamic = "force-dynamic";

export function GET() {
  const key = vapidPublicKey();
  if (!key) return json({ erro: "As notificações ainda não foram configuradas no servidor." }, 503);
  return json({ key });
}
