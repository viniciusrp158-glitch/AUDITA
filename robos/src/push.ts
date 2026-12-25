/**
 * Envio das notificações (Web Push com VAPID). Só o robô envia push. O conteúdo vai cifrado para o serviço do
 * navegador (Apple, Google…), que entrega no aparelho; o service worker (public/sw.js) mostra a notificação.
 */
import webpush from "web-push";

export type Carga = { title: string; body: string; url: string; tag: string; badge: number | null; id: string };
export type ResultadoPush = { codigo: number; erro: string | null };

export function configurarVapid(v: { publica: string; privada: string; assunto: string }) {
  webpush.setVapidDetails(v.assunto, v.publica, v.privada);
}

/** Tópico do Web Push (substitui uma notificação ainda não entregue do mesmo tipo): até 32 caracteres base64url. */
export const topico = (tag: string) => tag.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32) || "audita";

export async function enviarPush(inscricao: { endpoint: string; p256dh: string; auth: string }, carga: Carga): Promise<ResultadoPush> {
  try {
    const r = await webpush.sendNotification(
      { endpoint: inscricao.endpoint, keys: { p256dh: inscricao.p256dh, auth: inscricao.auth } },
      JSON.stringify(carga),
      { TTL: 6 * 3600, urgency: "normal", topic: topico(carga.tag), timeout: 10_000 },
    );
    return { codigo: r.statusCode, erro: null };
  } catch (e) {
    const err = e as { statusCode?: number; body?: string; message?: string };
    return { codigo: err.statusCode ?? 0, erro: String(err.body || err.message || e).slice(0, 300) };
  }
}

/** Chaves VAPID novas (comando "gerar-vapid", rodado uma vez no servidor). */
export const gerarChavesVapid = () => webpush.generateVAPIDKeys();
