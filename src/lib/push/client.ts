"use client";
/**
 * Notificações no celular — funções do navegador para as telas (o agente App monta a interface).
 *
 * No iPhone, o Web Push só funciona com o AUDITA adicionado à Tela de Início (Compartilhar → "Adicionar à Tela de
 * Início", iOS 16.4 ou mais novo) e aberto por esse ícone: confira `isStandalone()` antes de oferecer o botão.
 * A permissão precisa ser pedida num toque do usuário (chame `enablePush()` dentro do onClick).
 *
 * Nenhuma função lança erro: todas devolvem `{ ok, mensagem }` com texto pronto para mostrar (pt-BR).
 */
import { withBase } from "@/lib/base-path";

export type PushResult = { ok: boolean; mensagem: string };

/** Situação deste aparelho: sem suporte / precisa instalar na Tela de Início / bloqueado / desligado / ligado. */
export type PushStatus = "sem_suporte" | "instalar" | "bloqueado" | "desligado" | "ligado";

const SW_URL = withBase("/sw.js");
const SW_ESCOPO = withBase("/");

/** O navegador tem o necessário para Web Push (service worker + PushManager + Notification). */
export function pushSupported(): boolean {
  return typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

/** Aberto como app da Tela de Início (tela cheia), não numa aba do navegador. */
export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || window.matchMedia?.("(display-mode: standalone)").matches === true;
}

/** iPhone/iPad (inclui iPad que se apresenta como Mac). */
export function isIos(): boolean {
  if (typeof navigator === "undefined") return false;
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);
}

/** Registra (ou reaproveita) o service worker das notificações, no escopo /empresa/. */
export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return null;
  try {
    const atual = await navigator.serviceWorker.getRegistration(SW_ESCOPO);
    if (atual?.active?.scriptURL.endsWith("/sw.js")) return atual;
    await navigator.serviceWorker.register(SW_URL, { scope: SW_ESCOPO, updateViaCache: "none" });
    return await navigator.serviceWorker.ready;
  } catch (e) {
    console.error("service worker", e);
    return null;
  }
}

/** Situação atual das notificações neste aparelho (para decidir o que a tela mostra). */
export async function pushStatus(): Promise<PushStatus> {
  if (!pushSupported()) return isIos() && !isStandalone() ? "instalar" : "sem_suporte";
  if (isIos() && !isStandalone()) return "instalar";
  if (Notification.permission === "denied") return "bloqueado";
  const reg = await navigator.serviceWorker.getRegistration(SW_ESCOPO);
  const inscricao = await reg?.pushManager.getSubscription();
  return inscricao && Notification.permission === "granted" ? "ligado" : "desligado";
}

function chaveParaBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64url.length % 4)) % 4);
  const bruto = atob((base64url + padding).replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = new Uint8Array(new ArrayBuffer(bruto.length));
  for (let i = 0; i < bruto.length; i++) bytes[i] = bruto.charCodeAt(i);
  return bytes;
}

async function enviar(caminho: string, metodo: "POST" | "DELETE", corpo?: unknown): Promise<{ ok: boolean; status: number; dados: Record<string, unknown> }> {
  const r = await fetch(withBase(caminho), {
    method: metodo,
    credentials: "same-origin",
    headers: corpo === undefined ? undefined : { "content-type": "application/json" },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
    cache: "no-store",
  });
  const dados = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: r.ok, status: r.status, dados };
}

const erroDe = (dados: Record<string, unknown>, padrao: string) => (typeof dados.erro === "string" ? dados.erro : padrao);

/**
 * Liga as notificações neste aparelho: pede a permissão, inscreve no serviço de push do navegador e guarda a inscrição
 * no sistema. Chame num toque do usuário. `device` (opcional) é o nome mostrado na lista de aparelhos, ex.: "iPhone".
 */
export async function enablePush(device?: string): Promise<PushResult> {
  if (!pushSupported()) {
    return { ok: false, mensagem: isIos() ? "Adicione o AUDITA à Tela de Início e abra por lá para receber avisos." : "Este navegador não recebe notificações." };
  }
  if (isIos() && !isStandalone()) return { ok: false, mensagem: "Abra o AUDITA pelo ícone da Tela de Início para ativar os avisos." };
  try {
    const permissao = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
    if (permissao !== "granted") {
      return { ok: false, mensagem: isIos() ? "Avisos bloqueados. Ative em Ajustes → Notificações → AUDITA." : "Avisos bloqueados. Libere as notificações nas configurações do navegador." };
    }
    const reg = await registerServiceWorker();
    if (!reg) return { ok: false, mensagem: "Não foi possível preparar o aparelho. Recarregue e tente de novo." };
    const v = await fetch(withBase("/api/push/vapid"), { cache: "no-store" });
    const { key } = (await v.json().catch(() => ({}))) as { key?: string };
    if (!v.ok || !key) return { ok: false, mensagem: "As notificações ainda não foram configuradas no servidor." };
    const chave = chaveParaBytes(key);
    let inscricao = await reg.pushManager.getSubscription();
    // Inscrição feita com outra chave (troca no servidor): refaz
    const atualChave = inscricao?.options.applicationServerKey;
    if (inscricao && atualChave && !iguais(new Uint8Array(atualChave), chave)) {
      await inscricao.unsubscribe();
      inscricao = null;
    }
    inscricao ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chave });
    const r = await enviar("/api/push/subscribe", "POST", { subscription: inscricao.toJSON(), device: device ?? null });
    if (!r.ok) return { ok: false, mensagem: erroDe(r.dados, "Não foi possível ativar agora. Tente de novo.") };
    return { ok: true, mensagem: "Pronto! Os avisos da AUDITA chegam neste aparelho." };
  } catch (e) {
    console.error("enablePush", e);
    return { ok: false, mensagem: "Não foi possível ativar agora. Tente de novo." };
  }
}

function iguais(a: Uint8Array, b: Uint8Array) {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

/** Desliga as notificações neste aparelho (cancela no navegador e desativa no sistema). */
export async function disablePush(): Promise<PushResult> {
  try {
    if (!pushSupported()) return { ok: true, mensagem: "Avisos desligados neste aparelho." };
    const reg = await navigator.serviceWorker.getRegistration(SW_ESCOPO);
    const inscricao = await reg?.pushManager.getSubscription();
    if (!inscricao) return { ok: true, mensagem: "Avisos desligados neste aparelho." };
    const r = await enviar("/api/push/subscribe", "DELETE", { endpoint: inscricao.endpoint });
    await inscricao.unsubscribe().catch(() => false);
    if (!r.ok) return { ok: false, mensagem: erroDe(r.dados, "Desligado no aparelho, mas o sistema não confirmou. Tente de novo.") };
    return { ok: true, mensagem: "Avisos desligados neste aparelho." };
  } catch (e) {
    console.error("disablePush", e);
    return { ok: false, mensagem: "Não foi possível desligar agora. Tente de novo." };
  }
}

/** Pede uma notificação de teste (o robô envia em até ~1 minuto; até 3 a cada 10 minutos). */
export async function requestTestNotification(): Promise<PushResult> {
  try {
    const r = await enviar("/api/push/teste", "POST");
    if (!r.ok) return { ok: false, mensagem: erroDe(r.dados, "Não foi possível pedir o teste agora.") };
    return { ok: true, mensagem: typeof r.dados.mensagem === "string" ? r.dados.mensagem : "Pronto! A notificação chega em até 1 minuto." };
  } catch {
    return { ok: false, mensagem: "Sem conexão. Tente de novo." };
  }
}

/** Zera o número no ícone do app (ex.: ao abrir a tela Hoje). Silencioso onde não há suporte. */
export async function clearBadge(): Promise<void> {
  try {
    const nav = navigator as Navigator & { clearAppBadge?: () => Promise<void> };
    await nav.clearAppBadge?.();
  } catch {
    /* sem suporte */
  }
}
