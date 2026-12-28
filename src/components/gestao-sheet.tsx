"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef } from "react";

/**
 * Folha que sobe de baixo (V3 Gestão): no celular encosta na base da tela, ao alcance do polegar; no computador vira
 * uma janela centralizada. Usa o <dialog> nativo (foco preso, Esc fecha, toque fora fecha). O conteúdo só existe
 * enquanto está aberta, para não duplicar campos ocultos na página.
 */
export function GestaoSheet({
  open,
  onClose,
  title,
  subtitle,
  children,
  testId,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: React.ReactNode;
  children: React.ReactNode;
  testId?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    let cleanup: (() => void) | undefined;
    if (open && !d.open) {
      // devolve o foco a quem abriu a folha quando ela fechar ou sair da tela (acessibilidade)
      const quemAbriu = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      cleanup = () => quemAbriu?.isConnected && quemAbriu.focus();
      try {
        d.showModal();
      } catch {
        d.setAttribute("open", "");
      }
    } else if (!open && d.open) d.close();
    return () => cleanup?.();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      data-testid={testId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClose={() => {
        if (open) onClose();
      }}
      onClick={(e) => {
        // Toque no fundo escurecido (fora da folha)
        if (e.target === e.currentTarget) onClose();
      }}
      className="gestao-sheet m-0 mt-auto max-h-[90dvh] w-full max-w-none overflow-y-auto overscroll-contain rounded-t-[28px] border-0 bg-white p-0 text-ink shadow-float backdrop:bg-[rgb(3_27_53/0.5)] sm:m-auto sm:max-w-lg sm:rounded-3xl"
    >
      {open && (
        <div className="px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-3 sm:pb-6">
          <div aria-hidden className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-line sm:hidden" />
          <div className="mb-4 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 id={titleId} className="text-lg font-extrabold leading-tight tracking-tight text-ink">
                {title}
              </h2>
              {subtitle && <div className="mt-0.5 text-sm text-muted">{subtitle}</div>}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar"
              className="-mr-2 -mt-1 grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-tint hover:text-ink"
            >
              <X size={20} />
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}
