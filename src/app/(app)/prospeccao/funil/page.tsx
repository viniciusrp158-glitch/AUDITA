import { Suspense } from "react";
import Link from "next/link";
import { AlguemRespondeu } from "@/components/hoje/alguem-respondeu";
import { Alert } from "@/components/form";
import { PageHeader } from "@/components/page";
import { SavedFilters } from "@/components/saved-filters";
import { TestBadge } from "@/components/ui";
import { requireAppUser } from "@/lib/auth";
import { isProduction } from "@/lib/env";
import { todaySaoPaulo } from "@/lib/format";
import { FASES, faseDaEtapa, haQuantosDias, isFase, motivoDoEncerramento, MOTIVO_LABEL, proximoPasso, type Fase } from "@/lib/prospect/fases";
import { STAGES } from "@/lib/prospect/labels";
import { companyDisplayName } from "@/lib/prospect/messages";
import { FUNIL_POR_FASE, getNiches, listFunil, type FunilCard } from "@/lib/prospect/queries";
import { paraLeadResposta, type LinhaBusca } from "@/lib/prospect/resposta";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Funil comercial" };

/** Ordem em que o celular escolhe a fase aberta: primeiro o que precisa da pessoa. */
const PRIMEIRA_FASE: Fase[] = ["conversando", "diagnostico", "proposta", "aguardando"];

/**
 * Funil (V3, docs/ESPEC_V3_FUNIL_GESTAO.md 3.4): "Alguém respondeu?" no topo, os chips das fases com a contagem e a
 * lista da fase escolhida em cartões compactos (nome, cidade, há quantos dias, próximo passo). No computador, o quadro
 * em colunas por fase (Aguardando separado por etapa guardada).
 */
export default async function FunilPage({ searchParams }: { searchParams: Promise<{ meus?: string; nicho?: string; q?: string; etapa?: string; fase?: string }> }) {
  const user = await requireAppUser();
  const sp = await searchParams;
  const niches = await getNiches();
  const nicheId = niches.find((n) => n.code === sp.nicho)?.id;
  const supabase = await createClient();
  const [{ fases, error }, sugestoes] = await Promise.all([
    listFunil({ owner: sp.meus === "1" ? user.id : undefined, niche: nicheId, q: sp.q }),
    supabase.rpc("funil_buscar", { p_termo: null, p_limite: 8, p_teste: !isProduction }),
  ]);
  const agora = new Date();
  const respostas = ((sugestoes.data ?? []) as LinhaBusca[]).map((r) => paraLeadResposta(r, agora));

  // Celular: uma fase por vez (?fase=, ou a fase da etapa dos links antigos ?etapa=)
  const pedida: Fase | null = isFase(sp.fase) ? sp.fase : sp.etapa ? faseDaEtapa(sp.etapa) : null;
  const faseAberta: Fase = pedida ?? PRIMEIRA_FASE.find((f) => fases[f].total > 0) ?? "aguardando";
  const aberta = FASES.find((f) => f.value === faseAberta)!;
  const keep = { ...(sp.q && { q: sp.q }), ...(sp.nicho && { nicho: sp.nicho }), ...(sp.meus === "1" && { meus: "1" }) };
  const sel = "min-h-11 rounded-lg border border-line bg-white px-3 py-2 text-sm text-ink outline-none focus:border-navy";

  const card = (l: FunilCard, big = false) => {
    const fase = faseDaEtapa(l.stage);
    const passo = proximoPasso(l, agora);
    const motivo = fase === "encerrados" ? motivoDoEncerramento(l) : null;
    const desde = fase === "aguardando" && l.aguardando_desde ? `contato ${haQuantosDias(l.aguardando_desde, agora)}` : l.last_activity_at ? haQuantosDias(l.last_activity_at, agora) : null;
    return (
      <Link
        href={`/prospeccao/leads/${l.id}`}
        className={`block rounded-2xl border border-line/70 bg-white shadow-card transition hover:border-navy/30 active:scale-[0.99] ${big ? "px-4 py-3" : "p-3"}`}
      >
        <span className={`flex items-start justify-between gap-x-2 gap-y-1 ${big ? "" : "flex-wrap"}`}>
          <span className={`${big ? "text-[15px]" : "text-sm"} min-w-0 break-words font-semibold leading-snug text-ink`}>{companyDisplayName(l.trade_name, l.legal_name)}</span>
          {motivo && <span className="shrink-0 rounded-full bg-tint px-2 py-0.5 text-[11px] font-bold text-muted">{MOTIVO_LABEL[motivo]}</span>}
        </span>
        <span className="mt-0.5 block truncate text-xs text-muted">{[l.municipality, desde].filter(Boolean).join(" · ") || "—"}</span>
        {/* Encerrado por outro motivo: o chip já diz tudo; sem retorno mostra quando volta à fila */}
        {(!motivo || motivo === "sem_retorno") && (
          <span className={`mt-1 block text-xs ${passo.atrasado ? "font-bold text-danger" : passo.automatico ? "text-muted" : "font-semibold text-navy"}`}>
            {passo.automatico ? "⏳ " : "→ "}
            {passo.texto}
          </span>
        )}
        {l.is_test && <TestBadge />}
      </Link>
    );
  };

  const lista = (rows: FunilCard[], total: number, big: boolean) => (
    <ul className="space-y-2">
      {rows.map((l) => (
        <li key={l.id}>{card(l, big)}</li>
      ))}
      {total > rows.length && <li className="px-1 text-xs text-muted">+ {(total - rows.length).toLocaleString("pt-BR")} — use a pesquisa para encontrar</li>}
    </ul>
  );

  return (
    <>
      <PageHeader title="Funil comercial" description="Você só registra quem responde. Quem recebeu o contato aguarda sozinho e sai em 21 dias sem resposta." />

      <div className="mb-4">
        <AlguemRespondeu sugestoes={respostas} hoje={todaySaoPaulo()} />
      </div>

      <form className="mb-4 flex flex-wrap items-center gap-2 sm:gap-3" role="search">
        {pedida && <input type="hidden" name="fase" value={pedida} />}
        <label className="w-full sm:w-auto sm:min-w-56 sm:flex-1">
          <span className="sr-only">Pesquisar no funil</span>
          <input name="q" defaultValue={sp.q ?? ""} placeholder="Nome ou CNPJ" className="min-h-11 w-full rounded-full border border-line bg-white px-4 py-2 text-sm text-ink outline-none focus:border-navy" />
        </label>
        <label className="min-w-0 flex-1 sm:flex-none">
          <span className="sr-only">Nicho</span>
          <select name="nicho" defaultValue={sp.nicho ?? ""} className={`w-full ${sel}`}>
            <option value="">Todos os nichos</option>
            {niches.map((n) => (
              <option key={n.code} value={n.code}>
                {n.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-h-11 items-center gap-2 whitespace-nowrap text-sm text-ink">
          <input type="checkbox" name="meus" value="1" defaultChecked={sp.meus === "1"} className="size-5 accent-navy md:size-4" /> Só os meus
        </label>
        <button type="submit" className="min-h-11 rounded-full border border-line bg-white px-4 py-2 text-sm font-semibold text-ink hover:border-navy/40">
          Filtrar
        </button>
      </form>
      <Suspense>
        <SavedFilters listKey="funil" />
      </Suspense>
      {error && <Alert kind="error">{error}</Alert>}

      {/* Celular: chips das fases com a contagem + lista da fase escolhida */}
      <div className="md:hidden">
        <nav aria-label="Fases do funil" className="no-scrollbar -mx-4 mb-2 flex gap-2 overflow-x-auto px-4 pb-1">
          {FASES.map((f) => {
            const on = f.value === faseAberta;
            const n = fases[f.value].total;
            return (
              <Link
                key={f.value}
                href={`?${new URLSearchParams({ ...keep, fase: f.value })}`}
                aria-current={on ? "page" : undefined}
                scroll={false}
                className={`flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-sm transition active:scale-[0.97] ${
                  on ? "border-navy bg-navy font-bold text-white" : n ? "border-line/70 bg-white text-ink" : "border-line/70 bg-white text-muted"
                }`}
              >
                <span aria-hidden>{f.emoji}</span>
                {f.label}
                <span className={`rounded-full px-1.5 text-xs font-bold tabular-nums ${on ? "bg-white/20" : "bg-tint"}`}>{n.toLocaleString("pt-BR")}</span>
              </Link>
            );
          })}
        </nav>
        <p className="mb-3 text-xs text-muted">{aberta.dica}</p>
        <section aria-label={`Leads em ${aberta.label}`} data-testid="funil-lista" data-fase={aberta.value}>
          {fases[aberta.value].rows.length === 0 ? (
            <p className="rounded-3xl border border-dashed border-line bg-white p-6 text-center text-sm text-muted">Nenhum lead nesta fase.</p>
          ) : (
            lista(fases[aberta.value].rows, fases[aberta.value].total, true)
          )}
        </section>
      </div>

      {/* Computador: quadro em colunas por fase */}
      <div className="-mx-4 hidden overflow-x-auto px-4 pb-4 sm:-mx-8 sm:px-8 md:block" data-testid="funil-quadro">
        <div className="grid min-w-[64rem] grid-cols-6 items-start gap-2.5">
          {FASES.map((f) => {
            const { rows, total } = fases[f.value];
            // Aguardando: separado pela etapa guardada (ainda sem contato / contato feito), como no quadro antigo
            const grupos = f.etapas.length > 1 ? STAGES.filter((s) => (f.etapas as readonly string[]).includes(s.value)).map((s) => ({ ...s, rows: rows.filter((r) => r.stage === s.value) })) : [];
            return (
              <section key={f.value} aria-label={f.label} className="min-w-0 rounded-3xl bg-tint/70 p-2">
                <header className="mb-2 flex items-center justify-between gap-2 px-1.5 pt-0.5" title={f.dica}>
                  <h2 className="truncate text-sm font-bold text-ink">
                    <span aria-hidden className="mr-1">
                      {f.emoji}
                    </span>
                    {f.label}
                  </h2>
                  <span className="rounded-full bg-white px-2 text-xs font-bold tabular-nums text-ink">{total.toLocaleString("pt-BR")}</span>
                </header>
                {grupos.length ? (
                  <div className="space-y-3">
                    {grupos
                      .filter((gr) => gr.rows.length)
                      .map((gr) => (
                        <section key={gr.value} aria-label={gr.label}>
                          <h3 className="mb-1.5 px-1.5 text-[11px] font-bold uppercase tracking-wide text-muted">
                            {gr.label} · {gr.rows.length}
                          </h3>
                          {lista(gr.rows, gr.rows.length, false)}
                        </section>
                      ))}
                    {total > rows.length && <p className="px-1 text-xs text-muted">+ {(total - rows.length).toLocaleString("pt-BR")} — use a pesquisa para encontrar</p>}
                  </div>
                ) : (
                  lista(rows, total, false)
                )}
              </section>
            );
          })}
        </div>
        <p className="mt-2 text-xs text-muted">Até {FUNIL_POR_FASE} leads por fase. Use a pesquisa para encontrar os demais.</p>
      </div>
    </>
  );
}
