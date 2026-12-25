/*
 * AUDITA — service worker das notificações (escopo /empresa/). Mostra os avisos que o robô envia (Web Push) e, ao
 * tocar, abre a tela indicada (padrão: /empresa/hoje). NÃO guarda dados de negócio: não há cache nem interceptação de
 * requisições (sem evento "fetch").
 */
const BASE = "/empresa";
const PADRAO = BASE + "/hoje";
const ICONE = BASE + "/brand/app-icon-192.png";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

/** Só endereços do próprio sistema (nunca leva para fora de /empresa). */
function enderecoSeguro(url) {
  try {
    const u = new URL(url || PADRAO, self.location.origin);
    if (u.origin === self.location.origin && (u.pathname === BASE || u.pathname.startsWith(BASE + "/"))) return u.href;
  } catch {
    /* endereço inválido: usa o padrão */
  }
  return self.location.origin + PADRAO;
}

self.addEventListener("push", (event) => {
  let d = {};
  try {
    d = event.data ? event.data.json() : {};
  } catch {
    d = { body: event.data ? event.data.text() : "" };
  }
  const titulo = typeof d.title === "string" && d.title ? d.title : "AUDITA";
  const opcoes = {
    body: typeof d.body === "string" ? d.body : "",
    tag: typeof d.tag === "string" && d.tag ? d.tag : "audita",
    icon: ICONE,
    badge: ICONE,
    lang: "pt-BR",
    timestamp: Date.now(),
    data: { url: enderecoSeguro(d.url), id: typeof d.id === "string" ? d.id : null },
  };
  event.waitUntil(
    (async () => {
      // A notificação vem sempre primeiro (o iPhone exige mostrar algo a cada push)
      await self.registration.showNotification(titulo, opcoes);
      try {
        if (typeof d.badge === "number" && "setAppBadge" in self.navigator) {
          if (d.badge > 0) await self.navigator.setAppBadge(d.badge);
          else await self.navigator.clearAppBadge();
        }
      } catch {
        /* selo do ícone não suportado: segue */
      }
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const dados = event.notification.data || {};
  const url = enderecoSeguro(dados.url);
  event.waitUntil(
    (async () => {
      if (dados.id) {
        fetch(BASE + "/api/push/aberta", {
          method: "POST",
          credentials: "same-origin",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ id: dados.id }),
        }).catch(() => undefined);
      }
      const janelas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const janela of janelas) {
        if (!new URL(janela.url).pathname.startsWith(BASE)) continue;
        try {
          const focada = await janela.focus();
          if (focada && focada.url !== url && "navigate" in focada) await focada.navigate(url);
          return;
        } catch {
          /* janela que não aceita navegar: abre outra */
        }
      }
      if (self.clients.openWindow) await self.clients.openWindow(url);
    })(),
  );
});

// O navegador trocou a inscrição (raro): inscreve de novo com a mesma chave e avisa o sistema
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    (async () => {
      const chave = event.oldSubscription && event.oldSubscription.options && event.oldSubscription.options.applicationServerKey;
      const nova = event.newSubscription || (chave ? await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chave }) : null);
      if (!nova) return;
      await fetch(BASE + "/api/push/subscribe", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ subscription: nova.toJSON(), device: null }),
      });
    })().catch(() => undefined),
  );
});
