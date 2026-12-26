import { Hammer } from "lucide-react";

/**
 * Cabeçalho das telas (V2): título grande e direto; a descrição só aparece a partir do tablet. `actions`: botão principal ao lado do título (no celular, abaixo dele, em largura cheia).
 */
export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: React.ReactNode }) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-3 sm:mb-6">
      <div className="min-w-0 flex-1 basis-64">
        <h1 className="text-[26px] font-extrabold leading-tight tracking-tight text-ink sm:text-3xl">{title}</h1>
        {/* No celular o cabeçalho fica só com o título (direto ao ponto); a explicação aparece no computador */}
        {description && <p className="mt-1 hidden max-w-3xl text-sm text-muted sm:block">{description}</p>}
      </div>
      {actions && <div className="flex w-full flex-wrap gap-2 sm:w-auto [&>*]:flex-1 sm:[&>*]:flex-none">{actions}</div>}
    </header>
  );
}

/** Placeholder honesto para módulos ainda não desenvolvidos (sem dados simulados). */
export function UnderConstruction({ increment, items }: { increment: string; items: string[] }) {
  return (
    <section className="rounded-3xl border border-dashed border-line bg-white p-6">
      <div className="flex items-center gap-2 text-sm font-semibold text-navy">
        <Hammer size={16} className="text-green-dark" /> Módulo previsto no {increment}
      </div>
      <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-muted">
        {items.map((i) => (
          <li key={i}>{i}</li>
        ))}
      </ul>
    </section>
  );
}
