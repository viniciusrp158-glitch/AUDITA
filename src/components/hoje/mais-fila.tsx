"use client";
/** V4: botão "Mais 10 empresas" — inclui mais empresas com WhatsApp confirmado na fila de hoje e atualiza a tela. */
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Plus } from "lucide-react";
import { maisNaFila } from "@/lib/hoje/actions";

export function MaisFila({ qtd = 10, variante = "suave" }: { qtd?: number; variante?: "suave" | "forte" }) {
  const router = useRouter();
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const [pendente, iniciar] = useTransition();
  const cls =
    variante === "forte"
      ? "bg-green text-on-green"
      : "bg-tint text-navy dark:text-branco";
  return (
    <div className="flex flex-col items-center gap-2" data-testid="mais-fila">
      <button
        type="button"
        disabled={pendente}
        onClick={() =>
          iniciar(async () => {
            const r = await maisNaFila(qtd);
            setAviso(r.ok ? { ok: true, texto: r.mensagem } : { ok: false, texto: r.erro });
            if (r.ok) router.refresh();
          })
        }
        className={`inline-flex min-h-12 items-center gap-1.5 rounded-full px-5 text-sm font-extrabold transition active:scale-95 disabled:opacity-60 ${cls}`}
      >
        <Plus size={18} aria-hidden /> {pendente ? "Buscando…" : `Mais ${qtd} empresas`}
      </button>
      <p role="status" aria-live="polite" className="empty:hidden">
        {aviso && <span className={`block text-center text-sm font-semibold ${aviso.ok ? "text-ink" : "text-danger"}`}>{aviso.texto}</span>}
      </p>
    </div>
  );
}
