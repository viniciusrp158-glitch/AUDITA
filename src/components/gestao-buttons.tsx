"use client";

import { useFormStatus } from "react-dom";
import { actionTileCls } from "./gestao-ui";

/** Botão de envio no formato de "ação grande" (mostra que está trabalhando enquanto o servidor responde). */
export function TileSubmit({ children, pendingText, primary = false }: { children: React.ReactNode; pendingText: string; primary?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={`${actionTileCls(primary)} disabled:cursor-wait disabled:opacity-70`}>
      {pending ? pendingText : children}
    </button>
  );
}

/** Botão comum no formato de "ação grande" (abre uma folha, por exemplo). */
export function TileButton({ children, onClick, primary = false, label }: { children: React.ReactNode; onClick: () => void; primary?: boolean; label?: string }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} className={actionTileCls(primary)}>
      {children}
    </button>
  );
}
