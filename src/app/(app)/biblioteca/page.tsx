import Link from "next/link";
import { Plus, Search } from "lucide-react";
import { PageHeader } from "@/components/page";
import { ButtonLink, Fab } from "@/components/ui";
import { requireAppUser } from "@/lib/auth";
import { ADMIN_ONLY } from "@/lib/permissions";
import { PHASES, type Phase } from "@/lib/library/labels";
import { currentRevision, listLibrary } from "@/lib/library/queries";
import { getMasterListState, MASTER_LIST_TITLE } from "@/lib/library/master-list";
import { LibraryList } from "./library-list";

export const metadata = { title: "Biblioteca" };

/** Revisão em rascunho (aguardando aprovação) de um documento, se houver. */
const draftOf = (d: { library_revisions: { revision: string; status: string }[] }) =>
  d.library_revisions.filter((r) => r.status === "rascunho").sort((a, b) => b.revision.localeCompare(a.revision))[0]?.revision ?? null;

export default async function BibliotecaPage({ searchParams }: { searchParams: Promise<{ q?: string; fase?: string; familia?: string; rascunho?: string }> }) {
  const me = await requireAppUser(ADMIN_ONLY);
  const sp = await searchParams;
  const q = (sp.q ?? "").slice(0, 80);
  const fase = Object.keys(PHASES).includes(sp.fase ?? "") ? (sp.fase as Phase) : "";
  const familia = (sp.familia ?? "").slice(0, 80);
  const onlyDrafts = sp.rascunho === "1";
  const [{ rows: all, families, error }, master] = await Promise.all([listLibrary({ q, fase, familia }), getMasterListState()]);
  const rows = onlyDrafts ? all.filter((d) => draftOf(d)) : all;
  const vigentes = rows.filter((d) => d.library_revisions.some((r) => r.status === "vigente")).length;
  const drafts = all.filter((d) => draftOf(d));

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-x-4">
        <PageHeader
          title="Biblioteca"
          description="Documentos oficiais AUDDOC e anexos aprovados, com revisões preservadas. Arquivos privados, baixados por link temporário."
        />
        {me.role === "admin" && (
          <ButtonLink href="/biblioteca/novo" desktopOnly>
            <Plus size={16} /> Novo documento
          </ButtonLink>
        )}
      </div>
      {me.role === "admin" && (
        <Fab href="/biblioteca/novo">
          <Plus size={20} strokeWidth={2.5} /> Novo documento
        </Fab>
      )}

      {/* Aviso da lista mestra só quando há algo a fazer (a lista continua no AUDDOC019 e em /biblioteca/lista-mestra) */}
      {!master.upToDate && (
        <Link
          href="/biblioteca/lista-mestra"
          className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-warn/40 bg-warn/10 px-4 py-3 text-sm"
          data-testid="master-list-banner"
        >
          <span className="text-ink">
            <strong>{MASTER_LIST_TITLE}</strong>{" "}
            {`— ${master.vigente ? `o catálogo mudou desde a ${master.vigente.revision}` : "ainda não publicada"}: aprove a ${master.nextRevision}.`}
          </span>
          <span className="font-semibold text-navy">Abrir</span>
        </Link>
      )}

      {drafts.length > 0 && (
        <section aria-label="Aguardando sua aprovação" className="mb-4 rounded-2xl border border-warn/40 bg-warn/10 px-4 py-3 text-sm">
          <p className="font-semibold text-ink">Aguardando sua aprovação</p>
          <ul className="mt-1 space-y-1">
            {drafts.map((d) => (
              <li key={d.id}>
                <Link href={`/biblioteca/${d.id}`} className="text-navy hover:underline">
                  <span className="font-mono text-xs font-semibold">{d.doc_code}</span> {draftOf(d)} — {d.title}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {onlyDrafts && (
        <p className="mb-3 text-sm text-muted">
          Mostrando só documentos com revisão em rascunho.{" "}
          <Link href="/biblioteca" className="font-semibold text-navy hover:underline">
            Ver todos
          </Link>
        </p>
      )}

      <form className="mb-4 flex flex-wrap items-end gap-3" role="search">
        <label className="min-w-0 flex-1 basis-48">
          <span className="sr-only">Pesquisar</span>
          <span className="relative block">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input
              name="q"
              defaultValue={q}
              placeholder="Código (AUDDOC010…), título ou família"
              className="w-full min-h-11 rounded-full border border-line bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-navy focus:ring-2 focus:ring-navy/15"
            />
          </span>
        </label>
        <label className="min-w-0 flex-1 basis-44 sm:flex-none">
          <span className="sr-only">Fase</span>
          <select name="fase" defaultValue={fase} className="w-full min-h-11 rounded-lg border border-line bg-white px-3 py-2 text-sm outline-none focus:border-navy">
            <option value="">Todas as fases</option>
            {(Object.keys(PHASES) as Phase[]).map((k) => (
              <option key={k} value={k}>
                {PHASES[k].label}
              </option>
            ))}
          </select>
        </label>
        <label className="min-w-0 flex-1 basis-44 sm:flex-none">
          <span className="sr-only">Família</span>
          <select name="familia" defaultValue={familia} className="w-full min-h-11 rounded-lg border border-line bg-white px-3 py-2 text-sm outline-none focus:border-navy">
            <option value="">Todas as famílias</option>
            {families.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="min-h-11 rounded-full border border-line bg-white px-4 py-2 text-sm font-semibold text-ink hover:border-navy/40">
          Filtrar
        </button>
      </form>

      {error ? (
        <p role="alert" className="rounded-2xl border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger">
          Não foi possível carregar a biblioteca.
        </p>
      ) : (
        <>
          <LibraryList
            expandAll={Boolean(q)}
            rows={rows.map((d) => {
              const r = currentRevision(d);
              return {
                id: d.id,
                doc_code: d.doc_code,
                title: d.title,
                family: d.family,
                parent_id: d.parent_id,
                approved_on: r?.approved_on ?? null,
                revision: r?.revision ?? null,
                status: r?.status ?? null,
                draft: r?.status === "rascunho" ? null : draftOf(d),
                inactive: d.status === "inativo",
              };
            })}
          />

          {rows.length === 0 && (
            <p className="rounded-3xl border border-line/70 bg-white shadow-card px-4 py-10 text-center text-sm text-muted">
              {q || fase || familia ? "Nenhum documento encontrado." : "Nenhum documento cadastrado."}
            </p>
          )}
          <p className="mt-4 text-sm text-muted">
            {rows.length} documento{rows.length === 1 ? "" : "s"} · {vigentes} com revisão vigente
          </p>
        </>
      )}
    </>
  );
}
