"use client";

import { Moon, Sun, SunMoon, type LucideIcon } from "lucide-react";
import { useState, useTransition } from "react";
import { setThemeAction } from "@/app/(app)/conta/actions";

export type ThemeValue = "auto" | "claro" | "escuro";

const OPTIONS: { value: ThemeValue; label: string; short: string; icon: LucideIcon }[] = [
  { value: "auto", label: "Automático (segue o aparelho)", short: "Automático", icon: SunMoon },
  { value: "claro", label: "Tema claro", short: "Claro", icon: Sun },
  { value: "escuro", label: "Tema escuro", short: "Escuro", icon: Moon },
];

/**
 * Escolha do tema (V2): Automático (segue o iPhone), Claro ou Escuro. Troca na hora (o CSS resolve o automático pela
 * preferência do aparelho) e guarda a escolha na conta e no cookie, para a próxima abertura já vir no tema certo.
 */
export function ThemeToggle({ initial, compact = false }: { initial: ThemeValue; compact?: boolean }) {
  const [theme, setTheme] = useState<ThemeValue>(initial);
  const [, start] = useTransition();

  function choose(t: ThemeValue) {
    if (t === theme) return;
    setTheme(t);
    document.documentElement.dataset.theme = t;
    start(() => {
      void setThemeAction(t);
    });
  }

  return (
    <div
      role="radiogroup"
      aria-label="Tema da interface"
      data-testid="theme-toggle"
      className={`grid grid-cols-3 gap-1 rounded-full bg-tint p-1 ${compact ? "text-xs" : "text-sm"}`}
    >
      {OPTIONS.map(({ value, label, short, icon: Icon }) => {
        const on = theme === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={label}
            title={label}
            data-testid={`theme-${value}`}
            onClick={() => choose(value)}
            className={`flex items-center justify-center gap-1.5 rounded-full px-2 font-semibold transition ${compact ? "min-h-9" : "min-h-11"} ${
              on ? "bg-white text-ink shadow-card" : "text-muted hover:text-ink"
            }`}
          >
            <Icon size={compact ? 15 : 17} aria-hidden />
            {/* Na barra lateral (compacto), só o ícone; o nome aparece ao passar o mouse e para o leitor de tela */}
            {!compact && <span className="truncate">{short}</span>}
          </button>
        );
      })}
    </div>
  );
}
