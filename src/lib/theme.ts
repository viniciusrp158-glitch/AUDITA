import "server-only";
import { cookies } from "next/headers";

/**
 * Tema da interface (V2, 25/12/2026): "auto" segue o aparelho (modo claro/escuro do iPhone), "claro" ou "escuro".
 * Quem nunca escolheu fica no automático. Guardado na conta do usuário (automático = sem escolha, `null`) e num cookie
 * para a página já abrir no tema certo: o `<html data-theme>` sai pronto do servidor e o CSS resolve o automático pela
 * preferência do aparelho, sem script e sem piscar ao abrir.
 */
export type Theme = "claro" | "escuro" | "auto";
export const THEME_COOKIE = "audita_tema";

export function parseTheme(v: unknown): Theme {
  return v === "escuro" || v === "claro" ? v : "auto";
}

/** Valor guardado na conta: o automático não grava escolha (a coluna aceita só claro/escuro ou vazio). */
export function themeForAccount(theme: Theme): "claro" | "escuro" | null {
  return theme === "auto" ? null : theme;
}

export async function getThemeCookie(): Promise<Theme> {
  return parseTheme((await cookies()).get(THEME_COOKIE)?.value);
}

export async function setThemeCookie(theme: Theme) {
  (await cookies()).set(THEME_COOKIE, theme, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
  });
}
