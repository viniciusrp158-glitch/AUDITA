"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronRight, History } from "lucide-react";
import { useRecents } from "./recent";
import { RECENT_KIND, sinceLabel } from "./recent-core";

/** "Continue de onde parou" (Início V2): os últimos registros abertos neste aparelho; 3 à vista e "Mostrar mais". */
export function ContinueList() {
  const items = useRecents();
  const [all, setAll] = useState(false);
  const now = Date.now();

  if (items === null) return <div className="h-40 animate-pulse rounded-3xl bg-white/60" aria-hidden />;
  if (!items.length)
    return (
      <div className="flex items-center gap-3 rounded-3xl border border-dashed border-line bg-white/60 p-4 text-sm text-muted" data-testid="continue-empty">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-tint text-navy" aria-hidden>
          <History size={22} />
        </span>
        Abra um cliente, lead, demanda ou orçamento e ele aparece aqui para você voltar com um toque.
      </div>
    );

  const shown = all ? items : items.slice(0, 3);
  return (
    <div>
      <ul className="divide-y divide-line/70 overflow-hidden rounded-3xl border border-line/70 bg-white shadow-card" data-testid="continue-list">
        {shown.map((i) => {
          const k = RECENT_KIND[i.kind];
          const Icon = k.icon;
          return (
            <li key={i.href}>
              <Link href={i.href} className="flex min-h-[68px] items-center gap-3 px-3.5 py-2.5 transition active:bg-tint">
                <span className={`grid size-12 shrink-0 place-items-center rounded-2xl ${k.tile}`} aria-hidden>
                  <Icon size={22} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-bold text-ink">{i.title}</span>
                  <span className="mt-0.5 flex min-w-0 items-center gap-1 text-xs text-muted">
                    <Icon size={12} className="shrink-0" aria-hidden />
                    <span className="truncate">
                      {k.label}
                      {i.detail ? ` · ${i.detail}` : ""} · {sinceLabel(i.at, now)}
                    </span>
                  </span>
                </span>
                <ChevronRight size={18} className="shrink-0 text-muted" aria-hidden />
              </Link>
            </li>
          );
        })}
      </ul>
      {items.length > 3 && (
        <button
          type="button"
          onClick={() => setAll((v) => !v)}
          className="mt-2 min-h-11 px-1 text-sm font-bold text-navy underline-offset-4 hover:underline"
          aria-expanded={all}
        >
          {all ? "Mostrar menos" : "Mostrar mais"}
        </button>
      )}
    </div>
  );
}
