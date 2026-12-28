"use client";

import { useEffect, useRef } from "react";
import { ChevronRight } from "lucide-react";

/**
 * Bloco recolhido no celular e aberto no computador (V3: "Dados da empresa" da ficha do lead). Abre sozinho só uma vez,
 * ao carregar, quando a tela tem 1024 px ou mais; depois a pessoa abre e fecha como quiser.
 */
export function Recolhivel({ titulo, detalhe, children, id }: { titulo: string; detalhe?: string; children: React.ReactNode; id?: string }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (ref.current && window.matchMedia("(min-width: 1024px)").matches) ref.current.open = true;
    // Link para um campo de dentro (ex.: #registrar): abre antes de rolar
    const abrirSeAlvo = () => {
      const alvo = window.location.hash && document.querySelector(window.location.hash);
      if (ref.current && alvo && ref.current.contains(alvo)) {
        ref.current.open = true;
        alvo.scrollIntoView({ block: "start" });
      }
    };
    abrirSeAlvo();
    window.addEventListener("hashchange", abrirSeAlvo);
    return () => window.removeEventListener("hashchange", abrirSeAlvo);
  }, []);
  return (
    <details ref={ref} id={id} className="group scroll-mt-20 rounded-3xl border border-line/70 bg-white shadow-card">
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">
          <span className="block text-[16px] font-bold text-ink">{titulo}</span>
          {detalhe && <span className="block truncate text-xs text-muted">{detalhe}</span>}
        </span>
        <ChevronRight size={18} className="shrink-0 text-muted transition group-open:rotate-90" aria-hidden />
      </summary>
      <div className="border-t border-line/70 p-4">{children}</div>
    </details>
  );
}
