import Link from "next/link";
import { Download, List, SquareKanban } from "lucide-react";
import { withBase } from "@/lib/base-path";

/** Quadro em colunas por etapa (Frente A, A7) — o mesmo desenho do funil da prospecção, usado em Demandas e Orçamentos.
 *  No celular as colunas rolam para o lado dentro do quadro, sem rolar a página. */
export function Board({
  columns,
  max = 60,
  moreHint = "use a pesquisa para encontrar",
}: {
  columns: { key: string; label: string; items: { id: string; node: React.ReactNode }[] }[];
  max?: number;
  moreHint?: string;
}) {
  return (
    <div className="no-scrollbar -mx-4 snap-x snap-mandatory overflow-x-auto scroll-px-4 px-4 pb-4 sm:-mx-8 sm:scroll-px-8 sm:px-8" data-testid="quadro">
      <div className="flex min-w-max items-start gap-3">
        {columns.map((c) => (
          <section key={c.key} aria-label={c.label} className="w-[78vw] max-w-72 shrink-0 snap-start rounded-3xl bg-tint/70 p-2.5 sm:w-64">
            <header className="mb-2 flex items-center justify-between px-1.5 pt-0.5">
              <h2 className="text-sm font-bold text-ink">{c.label}</h2>
              <span className="rounded-full bg-white px-2 text-xs font-bold tabular-nums text-ink">{c.items.length}</span>
            </header>
            <ul className="space-y-2">
              {c.items.slice(0, max).map((i) => (
                <li key={i.id}>{i.node}</li>
              ))}
              {c.items.length === 0 && <li className="px-1 py-2 text-xs text-muted">Nenhum item</li>}
              {c.items.length > max && (
                <li className="px-1 text-xs text-muted">
                  + {c.items.length - max} — {moreHint}
                </li>
              )}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

/** Classe do cartão do quadro. */
export const BOARD_CARD = "block rounded-2xl border border-line/70 bg-white p-3 shadow-card transition hover:border-navy/30 active:scale-[0.99]";

/** Alternância Lista | Quadro (mantém os demais filtros). */
export function ViewToggle({ board, listHref, boardHref }: { board: boolean; listHref: string; boardHref: string }) {
  const cls = (on: boolean) =>
    `inline-flex min-h-9 items-center gap-1.5 rounded-full px-3.5 text-sm ${on ? "bg-white font-bold text-ink shadow-card" : "text-muted hover:text-navy"}`;
  return (
    <div className="inline-flex gap-1 rounded-full bg-tint p-1" role="group" aria-label="Forma de exibição">
      <Link href={listHref} className={cls(!board)} aria-current={!board ? "page" : undefined}>
        <List size={15} /> Lista
      </Link>
      <Link href={boardHref} className={cls(board)} aria-current={board ? "page" : undefined}>
        <SquareKanban size={15} /> Quadro
      </Link>
    </div>
  );
}

/** Botão de exportar CSV: link comum (download de arquivo, não navegação do Next), com o prefixo /empresa. */
export function ExportLink({ href }: { href: string }) {
  return (
    <a
      href={withBase(href)}
      download
      className="inline-flex min-h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-full border border-line bg-white px-4 py-2 text-[13px] font-bold text-ink transition hover:border-navy/40 sm:min-h-11 sm:text-sm"
      title="Baixa a lista com os filtros atuais em planilha (CSV, até 1000 linhas)"
    >
      <Download size={16} /> Exportar
    </a>
  );
}
