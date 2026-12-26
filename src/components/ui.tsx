import Link from "next/link";

export function StatusBadge({ status }: { status: "ativo" | "inativo" | string }) {
  const active = status === "ativo";
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${
        active ? "bg-ok/10 text-ok" : "bg-surface text-muted"
      }`}
    >
      <span aria-hidden className={`size-1.5 rounded-full ${active ? "bg-ok" : "bg-muted"}`} />
      {active ? "Ativo" : "Inativo"}
    </span>
  );
}

export function TestBadge() {
  return (
    <span className="inline-flex rounded-full bg-warn/10 px-2 py-0.5 text-xs font-semibold text-warn" title="Registro fictício de teste">
      TESTE
    </span>
  );
}

export function CodeBadge({ code }: { code: string }) {
  return (
    <span className="inline-flex rounded-lg bg-navy px-2 py-0.5 font-mono text-xs font-semibold tracking-wide text-white">
      {code}
    </span>
  );
}

export function ButtonLink({
  href,
  children,
  variant = "primary",
  desktopOnly = false,
}: {
  href: string;
  children: React.ReactNode;
  variant?: "primary" | "secondary";
  /** Só no computador: no celular a mesma ação fica no botão flutuante (Fab), ao alcance do polegar. */
  desktopOnly?: boolean;
}) {
  const styles =
    variant === "primary"
      ? "min-h-11 px-5 text-sm bg-navy text-white hover:bg-navy-700"
      : "min-h-10 px-4 text-[13px] sm:min-h-11 sm:text-sm border border-line bg-white text-ink hover:border-navy/40";
  return (
    <Link
      href={href}
      className={`${desktopOnly ? "hidden lg:inline-flex" : "inline-flex"} shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full py-2 font-bold transition active:scale-[0.97] ${styles}`}
    >
      {children}
    </Link>
  );
}

/** Botão principal flutuante do celular, acima da barra inferior (no computador, use o ButtonLink do cabeçalho). */
export function Fab({ href, children, label }: { href: string; children: React.ReactNode; label?: string }) {
  return (
    <Link
      href={href}
      aria-label={label}
      className="fab fixed bottom-[calc(var(--tabbar-space)+0.75rem)] right-4 z-20 inline-flex min-h-14 items-center gap-2 rounded-full bg-green px-5 text-[15px] font-extrabold text-on-green shadow-float transition active:scale-95 lg:hidden"
    >
      {children}
    </Link>
  );
}

/** Faixa de ações secundárias do cabeçalho: no celular desliza para o lado em vez de ocupar várias linhas. */
export const ACTIONS_ROW = "no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0";

/** Seletor segmentado (2–3 seções do mesmo módulo), largura cheia no celular. */
export const SEGMENTED_NAV = "mb-5 flex w-full gap-1 rounded-full bg-tint p-1 sm:inline-flex sm:w-auto";
export function segCls(on: boolean): string {
  return `inline-flex min-h-10 flex-1 items-center justify-center whitespace-nowrap rounded-full px-4 text-sm transition sm:flex-none ${
    on ? "bg-white font-bold text-ink shadow-card" : "font-medium text-muted hover:text-ink"
  }`;
}

/** Abas em pílula (seções e filtros rápidos), roláveis no celular. */
export const TABS_NAV = "no-scrollbar relative -mx-4 mb-5 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0";
export function tabCls(on: boolean): string {
  return `inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-sm transition active:scale-[0.97] ${
    on ? "bg-navy font-bold text-white" : "border border-line/70 bg-white font-medium text-muted hover:text-ink"
  }`;
}

export function Card({ title, actions, children }: { title?: string; actions?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-3xl border border-line/70 bg-white shadow-card">
      {(title || actions) && (
        <div className="flex items-center justify-between gap-3 border-b border-line/70 px-4 py-3.5 sm:px-5">
          {title && <h2 className="text-[15px] font-bold text-ink">{title}</h2>}
          {actions}
        </div>
      )}
      <div className="p-4 sm:p-5">{children}</div>
    </section>
  );
}

export function DefinitionList({ items }: { items: { label: string; value: React.ReactNode }[] }) {
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:gap-x-6 lg:grid-cols-3">
      {items.map((i) => (
        <div key={i.label} className="min-w-0">
          <dt className="text-xs font-semibold text-muted">{i.label}</dt>
          <dd className="mt-0.5 break-words text-sm text-ink">{i.value || <span className="text-muted">—</span>}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Avatar com a inicial do nome em círculo verde (texto sobre verde sempre azul-marinho — AUDDOC003). */
export function Avatar({ name, size = 32, className = "" }: { name: string; size?: number; className?: string }) {
  const initial = (name.replace(/^(\s*\[[^\]]*\])+/, "").trim()[0] ?? "?").toLocaleUpperCase("pt-BR");
  return (
    <span
      aria-hidden
      className={`grid shrink-0 place-items-center rounded-full bg-green font-bold text-on-green ${className}`}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.45) }}
    >
      {initial}
    </span>
  );
}
