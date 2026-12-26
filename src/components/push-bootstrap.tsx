"use client";
/**
 * Casca do app: registra o service worker das notificações (public/sw.js) ao abrir, SEM pedir permissão — a permissão
 * só é pedida no toque em "Ativar notificações" (Perfil). Assim o toque numa notificação abre o app já pronto.
 */
import { useEffect } from "react";
import { pushSupported, registerServiceWorker } from "@/lib/push/client";

export function PushBootstrap() {
  useEffect(() => {
    if (pushSupported()) void registerServiceWorker();
  }, []);
  return null;
}
