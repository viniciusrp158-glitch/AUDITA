import "server-only";
/**
 * Notificações no celular — partes do servidor web (as rotas /api/push/*). O servidor web NÃO envia push: só guarda as
 * inscrições (pela RLS, cada um as suas) e cria a notificação de teste; quem envia é o robô (audita-robos).
 * A chave pública VAPID é lida do ambiente em tempo de execução (VAPID_PUBLIC_KEY no web.env); a privada fica só no
 * robos.env.
 */
import { z } from "zod";

export const VAPID_PUBLICA = /^[A-Za-z0-9_-]{80,100}$/;
/**
 * Serviços de push dos navegadores, por host exato (o mesmo filtro da tabela audita.push_subscriptions):
 * fcm.googleapis.com, *.push.apple.com, (updates.)push.services.mozilla.com e *.notify.windows.com.
 */
export const ENDPOINT_PERMITIDO =
  /^https:\/\/(fcm\.googleapis\.com|([a-z0-9-]+\.)+push\.apple\.com|(updates\.)?push\.services\.mozilla\.com|([a-z0-9-]+\.)+notify\.windows\.com)\//;

export function vapidPublicKey(): string | null {
  const k = (process.env.VAPID_PUBLIC_KEY ?? "").trim();
  return VAPID_PUBLICA.test(k) ? k : null;
}

export const inscricaoSchema = z.object({
  subscription: z.object({
    endpoint: z.string().max(1000).regex(ENDPOINT_PERMITIDO, "Serviço de notificação não reconhecido"),
    keys: z.object({
      p256dh: z.string().regex(/^[A-Za-z0-9_-]{40,200}={0,2}$/),
      auth: z.string().regex(/^[A-Za-z0-9_-]{10,100}={0,2}$/),
    }),
  }),
  device: z.string().trim().max(60).nullish(),
});

export const cancelamentoSchema = z.object({ endpoint: z.string().max(1000).regex(ENDPOINT_PERMITIDO) });
export const abertaSchema = z.object({ id: z.string().uuid() });

/** Nome curto do aparelho a partir do navegador (quando o app não informa). */
export function nomeDoAparelho(userAgent: string | null): string {
  const ua = userAgent ?? "";
  if (/iPhone/i.test(ua)) return "iPhone";
  if (/iPad/i.test(ua)) return "iPad";
  if (/Android/i.test(ua)) return "Android";
  if (/Macintosh|Mac OS X/i.test(ua)) return "Mac";
  if (/Windows/i.test(ua)) return "Windows";
  return "Computador";
}

/** Pedido vindo do próprio sistema (proteção extra contra envio a partir de outro site). */
export function mesmaOrigem(req: Request): boolean {
  const origem = req.headers.get("origin");
  if (!origem) return true; // navegadores enviam Origin em POST/DELETE; ferramentas de linha de comando não têm cookie de sessão
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  try {
    return new URL(origem).host === host;
  } catch {
    return false;
  }
}

export const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
