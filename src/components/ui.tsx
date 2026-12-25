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
}: {
  href: string;
  children: React.ReactNode;
  variant?: "primary" | "secondary";
}) {
  const styles =
    variant === "primary"
      ? "bg-navy text-white hover:bg-navy-700"
      : "border border-line bg-white text-ink hover:border-navy/40";
  return (
    <Link href={href} className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 py-2 text-sm font-bold transition active:scale-[0.97] ${styles}`}>
      {children}
    </Link>
  );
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
    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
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
