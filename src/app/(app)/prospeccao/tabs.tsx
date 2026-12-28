"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ChevronDown, Compass } from "lucide-react";

/**
 * V3 (docs/ESPEC_V3_FUNIL_GESTAO.md, 3.4): 3 abas — Contatos (painel do dia e oportunidades), Funil e Resultados — e o
 * botão "Explorar" com Pesquisar, Regiões e Nichos. As páginas e rotas antigas continuam existindo.
 */
const TABS = [
  { href: "/prospeccao", label: "Contatos", tambem: ["/prospeccao/oportunidades"] },
  { href: "/prospeccao/funil", label: "Funil", tambem: ["/prospeccao/leads"] },
  { href: "/prospeccao/resultados", label: "Resultados", tambem: [] },
];
export const EXPLORAR = [
  { href: "/prospeccao/pesquisar", label: "Pesquisar empresas", emoji: "🔎", dica: "Na base pública da Receita, por nicho e região" },
  { href: "/prospeccao/regioes", label: "Regiões", emoji: "🗺️", dica: "Cidades atendidas e distância de Sorocaba" },
  { href: "/prospeccao/nichos", label: "Nichos e palavras-chave", emoji: "🏷️", dica: "Segmentos-alvo e o que o robô procura" },
];

/** Aba em segmento (como o SEGMENTED_NAV da UI), com menos folga lateral para as 3 caberem ao lado do Explorar. */
const abaCls = (on: boolean) =>
  `inline-flex min-h-10 flex-1 items-center justify-center whitespace-nowrap rounded-full px-2 text-sm transition sm:flex-none sm:px-5 ${
    on ? "bg-white font-bold text-ink shadow-card" : "font-medium text-muted hover:text-ink"
  }`;

const dentro = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);

export function ProspectTabs() {
  const pathname = usePathname().replace(/^\/empresa/, "");
  const [aberto, setAberto] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);
  const active = (t: (typeof TABS)[number]) => (t.href === "/prospeccao" ? pathname === "/prospeccao" : dentro(pathname, t.href)) || t.tambem.some((h) => dentro(pathname, h));
  const explorando = EXPLORAR.find((e) => dentro(pathname, e.href));

  // Fecha o menu ao navegar, ao tocar fora e com Esc
  useEffect(() => setAberto(false), [pathname]);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: PointerEvent) => !caixa.current?.contains(e.target as Node) && setAberto(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setAberto(false);
    document.addEventListener("pointerdown", fora);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", fora);
      document.removeEventListener("keydown", esc);
    };
  }, [aberto]);

  return (
    <div className="mb-5 flex items-center gap-2">
      <nav aria-label="Seções da prospecção" className="flex min-w-0 flex-1 gap-1 rounded-full bg-tint p-1 sm:flex-none">
        {TABS.map((t) => (
          <Link key={t.href} href={t.href} aria-current={active(t) ? "page" : undefined} className={abaCls(active(t))}>
            {t.label}
          </Link>
        ))}
      </nav>
      <div ref={caixa} className="relative shrink-0">
        <button
          type="button"
          onClick={() => setAberto((v) => !v)}
          aria-expanded={aberto}
          aria-controls="menu-explorar"
          className={`flex min-h-12 flex-col items-center justify-center rounded-2xl px-2.5 text-[11px] font-bold leading-none transition active:scale-95 sm:min-h-10 sm:flex-row sm:gap-1.5 sm:rounded-full sm:px-4 sm:text-sm ${
            explorando ? "bg-navy text-white" : "border border-line/70 bg-white text-ink"
          }`}
        >
          <Compass size={18} aria-hidden />
          <span className="mt-0.5 sm:mt-0">Explorar</span>
          <ChevronDown size={14} className={`hidden transition sm:block ${aberto ? "rotate-180" : ""}`} aria-hidden />
        </button>
        {aberto && (
          <div
            id="menu-explorar"
            role="navigation"
            aria-label="Explorar"
            className="absolute right-0 top-full z-30 mt-2 w-[min(20rem,calc(100vw-2rem))] overflow-hidden rounded-3xl border border-line/70 bg-white shadow-float"
          >
            <ul className="divide-y divide-line/70">
              {EXPLORAR.map((e) => (
                <li key={e.href}>
                  <Link href={e.href} aria-current={explorando?.href === e.href ? "page" : undefined} className="flex min-h-14 items-center gap-3 px-4 py-2.5 active:bg-tint aria-[current=page]:bg-tint">
                    <span className="text-xl" aria-hidden>
                      {e.emoji}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[15px] font-semibold text-ink">{e.label}</span>
                      <span className="block truncate text-xs text-muted">{e.dica}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
