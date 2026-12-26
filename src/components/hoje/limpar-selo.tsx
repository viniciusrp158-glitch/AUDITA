"use client";
/** Ao abrir a tela Hoje, zera o número no ícone do app (o robô volta a pôr no próximo aviso). */
import { useEffect } from "react";
import { clearBadge } from "@/lib/push/client";

export function LimparSelo() {
  useEffect(() => {
    void clearBadge();
  }, []);
  return null;
}
