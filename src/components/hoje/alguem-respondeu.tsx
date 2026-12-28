"use client";
/**
 * V3 — "Alguém respondeu?" (docs/ESPEC_V3_FUNIL_GESTAO.md, 3.2): o único registro manual do funil. Na tela Hoje e no
 * topo do Funil: os últimos contatados já aparecem (sem digitar) e a busca acha por nome, telefone ou cidade. Toque no
 * lead → 3 botões grandes (Tem interesse · Falar depois · Não tem interesse) e, no menu "Outras respostas", "Pediu
 * para não ser contatado" (com confirmação) e "Contato errado". Registrar leva 2 toques a partir do Hoje.
 * Na ficha do lead (`fixo`) aparecem só os botões. Na página de exemplo (`simular`) nada é gravado.
 */
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { ChevronRight, Search, X } from "lucide-react";
import { atalhosFalarDepois, ddmmaaaa, instanteSaoPaulo, RESPOSTA_OK, somarDias, type TipoResposta } from "@/lib/prospect/fases";
import { BOTOES_RESPOSTA, OUTRAS_RESPOSTAS, dataHoraLocalParaIso, type LeadResposta } from "@/lib/prospect/resposta";
import { buscarParaResposta, registrarResposta } from "@/lib/prospect/resposta-actions";

type Passo = "botoes" | "depois" | "interesse" | "diagnostico" | "confirmar" | "feito";
type Aviso = { ok: boolean; texto: string } | null;

const semAcento = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

export function AlguemRespondeu({
  sugestoes = [],
  hoje,
  simular = false,
  fixo,
  titulo,
}: {
  /** Últimos contatados (audita.funil_buscar sem termo), mostrados sem digitar. */
  sugestoes?: LeadResposta[];
  /** Dia de hoje (AAAA-MM-DD, São Paulo), para os atalhos de data. */
  hoje: string;
  simular?: boolean;
  /** Ficha do lead: sem busca, só os botões deste lead. */
  fixo?: LeadResposta;
  titulo?: string;
}) {
  const [termo, setTermo] = useState("");
  const [resultados, setResultados] = useState<LeadResposta[] | null>(null);
  const [lead, setLead] = useState<LeadResposta | null>(fixo ?? null);
  const [passo, setPasso] = useState<Passo>("botoes");
  const [aviso, setAviso] = useState<Aviso>(null);
  const [feitos, setFeitos] = useState<Record<string, true>>({});
  const [outraData, setOutraData] = useState("");
  const [diagnostico, setDiagnostico] = useState("");
  const [buscando, iniciarBusca] = useTransition();
  const [salvando, iniciarSalvar] = useTransition();
  const ultimaBusca = useRef("");
  const painel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (fixo) return;
    const t = termo.trim();
    ultimaBusca.current = t;
    if (t.length < 2) {
      setResultados(null);
      return;
    }
    const espera = setTimeout(() => {
      if (simular) {
        const n = semAcento(t);
        setResultados(sugestoes.filter((s) => semAcento(`${s.empresa} ${s.detalhe}`).includes(n)));
        return;
      }
      iniciarBusca(async () => {
        const r = await buscarParaResposta(t);
        if (ultimaBusca.current === t) setResultados(r);
      });
    }, 300);
    return () => clearTimeout(espera);
  }, [termo, fixo, simular, sugestoes]);

  const lista = (resultados ?? sugestoes).slice(0, 8);

  function escolher(l: LeadResposta) {
    setLead(l);
    setPasso("botoes");
    setAviso(null);
    requestAnimationFrame(() => painel.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  }
  function fechar() {
    if (fixo) {
      setPasso("botoes");
      setAviso(null);
      return;
    }
    setLead(null);
    setPasso("botoes");
    setAviso(null);
  }

  function registrar(tipo: TipoResposta, quando: string | null = null) {
    if (!lead) return;
    const alvo = lead;
    iniciarSalvar(async () => {
      const r = simular
        ? { ok: true as const, mensagem: tipo === "depois" && quando ? `📅 Combinado. Te lembro em ${ddmmaaaa(quando.slice(0, 10))}.` : RESPOSTA_OK[tipo] }
        : await registrarResposta(alvo.id, tipo, quando);
      if (!r.ok) {
        setAviso({ ok: false, texto: r.erro });
        return;
      }
      setAviso({ ok: true, texto: r.mensagem });
      setFeitos((f) => ({ ...f, [alvo.id]: true }));
      setPasso(tipo === "interesse" ? "interesse" : "feito");
    });
  }

  const conteudo = lead && (
    <div ref={painel} className={`scroll-mt-24 transition-opacity ${salvando ? "opacity-60" : ""}`} data-testid="resposta-lead" data-lead={lead.id}>
      {!fixo && (
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <p className="line-clamp-2 text-[18px] font-extrabold leading-tight text-ink" data-testid="resposta-empresa">
              {lead.empresa}
            </p>
            {lead.detalhe && <p className="mt-0.5 truncate text-xs text-muted">{lead.detalhe}</p>}
          </div>
          <button type="button" onClick={fechar} aria-label="Fechar" className="grid size-11 shrink-0 place-items-center rounded-full bg-tint text-muted">
            <X size={18} aria-hidden />
          </button>
        </div>
      )}

      <p role="status" aria-live="polite" className="empty:hidden">
        {aviso && (
          <span className={`mt-2 block rounded-2xl px-3 py-2 text-sm font-semibold ${aviso.ok ? "bg-green/15 text-ink" : "bg-danger/10 text-danger"}`} data-testid="resposta-aviso">
            {aviso.texto}
          </span>
        )}
      </p>

      {passo === "botoes" && (
        <>
          <div className="mt-3 grid grid-cols-3 gap-2" role="group" aria-label="O que a empresa respondeu">
            {BOTOES_RESPOSTA.map((b) => (
              <button
                key={b.tipo}
                type="button"
                disabled={salvando}
                onClick={() => (b.tipo === "depois" ? setPasso("depois") : registrar(b.tipo))}
                className={`flex min-h-[4.75rem] flex-col items-center justify-center gap-1 rounded-2xl px-1.5 text-center text-[13px] font-extrabold leading-tight transition active:scale-95 disabled:opacity-60 ${
                  b.tipo === "interesse" ? "bg-green text-on-green shadow-card" : b.tipo === "depois" ? "bg-tint text-ink" : "border border-line bg-white text-ink"
                }`}
              >
                <span aria-hidden className="text-2xl leading-none">
                  {b.emoji}
                </span>
                {b.rotulo}
              </button>
            ))}
          </div>
          <details className="group mt-2">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 text-sm font-bold text-navy [&::-webkit-details-marker]:hidden">
              Outras respostas <ChevronRight size={16} className="transition group-open:rotate-90" aria-hidden />
            </summary>
            <div className="grid grid-cols-2 gap-2">
              {OUTRAS_RESPOSTAS.map((b) => (
                <button
                  key={b.tipo}
                  type="button"
                  disabled={salvando}
                  onClick={() => (b.confirmar ? setPasso("confirmar") : registrar(b.tipo))}
                  className={`flex min-h-12 items-center justify-center gap-1.5 rounded-2xl px-2 text-[13px] font-bold transition active:scale-95 disabled:opacity-60 ${
                    b.confirmar ? "border border-danger/40 text-danger" : "bg-tint text-ink"
                  }`}
                >
                  <span aria-hidden>{b.emoji}</span> {b.rotulo}
                </button>
              ))}
            </div>
          </details>
        </>
      )}

      {passo === "depois" && (
        <div className="mt-3" data-testid="resposta-depois">
          <p className="text-sm font-bold text-ink">Quando falar de novo?</p>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {atalhosFalarDepois(hoje).map((a) => (
              <button
                key={a.label}
                type="button"
                disabled={salvando}
                onClick={() => registrar("depois", instanteSaoPaulo(a.dia))}
                className="flex min-h-14 flex-col items-center justify-center rounded-2xl bg-marinho px-1 text-[14px] font-extrabold leading-tight text-branco transition active:scale-95 disabled:opacity-60"
              >
                {a.label}
                <span className="text-[11px] font-semibold text-branco/70">{ddmmaaaa(a.dia)}</span>
              </button>
            ))}
          </div>
          <form
            className="mt-2 flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (outraData) registrar("depois", instanteSaoPaulo(outraData));
            }}
          >
            <label className="min-w-0 flex-1 text-xs font-semibold text-muted">
              Outra data
              <input
                type="date"
                value={outraData}
                min={somarDias(hoje, 1)}
                onChange={(e) => setOutraData(e.target.value)}
                className="mt-1 block min-h-12 w-full min-w-0 rounded-2xl border border-line bg-white px-3 text-[16px] text-ink"
              />
            </label>
            <button type="submit" disabled={!outraData || salvando} className="min-h-12 shrink-0 rounded-2xl bg-tint px-4 text-sm font-bold text-ink disabled:opacity-50">
              Salvar
            </button>
          </form>
          <button type="button" onClick={() => setPasso("botoes")} className="mt-1 min-h-11 text-sm font-bold text-navy">
            Voltar
          </button>
        </div>
      )}

      {passo === "interesse" && (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button type="button" onClick={() => setPasso("diagnostico")} className="min-h-12 rounded-2xl bg-marinho px-2 text-[14px] font-extrabold text-branco active:scale-95">
            🎯 Marcar diagnóstico
          </button>
          <button type="button" onClick={fechar} className="min-h-12 rounded-2xl bg-tint px-2 text-[14px] font-bold text-ink active:scale-95">
            Pronto
          </button>
        </div>
      )}

      {passo === "diagnostico" && (
        <form
          className="mt-3"
          data-testid="resposta-diagnostico"
          onSubmit={(e) => {
            e.preventDefault();
            const iso = dataHoraLocalParaIso(diagnostico);
            if (!iso) {
              setAviso({ ok: false, texto: "Escolha a data e a hora do diagnóstico." });
              return;
            }
            registrar("diagnostico", iso);
          }}
        >
          <label className="block text-xs font-semibold text-muted">
            Data e hora do diagnóstico
            <input
              type="datetime-local"
              value={diagnostico}
              min={`${hoje}T00:00`}
              onChange={(e) => setDiagnostico(e.target.value)}
              className="mt-1 block min-h-12 w-full min-w-0 rounded-2xl border border-line bg-white px-3 text-[16px] text-ink"
            />
          </label>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button type="submit" disabled={salvando} className="min-h-12 rounded-2xl bg-green px-2 text-[14px] font-extrabold text-on-green active:scale-95 disabled:opacity-60">
              Marcar diagnóstico
            </button>
            <button type="button" onClick={() => setPasso("interesse")} className="min-h-12 rounded-2xl bg-tint px-2 text-[14px] font-bold text-ink">
              Voltar
            </button>
          </div>
        </form>
      )}

      {passo === "confirmar" && (
        <div className="mt-3 rounded-2xl bg-danger/10 p-3">
          <p className="text-sm text-ink">A empresa entra na lista &quot;não contatar&quot; e não recebe mais WhatsApp nem e-mail.</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button type="button" disabled={salvando} onClick={() => registrar("nao_contatar")} className="min-h-12 rounded-2xl bg-danger px-2 text-[14px] font-extrabold text-white active:scale-95 disabled:opacity-60">
              Confirmar &quot;não contatar&quot;
            </button>
            <button type="button" onClick={() => setPasso("botoes")} className="min-h-12 rounded-2xl bg-white px-2 text-[14px] font-bold text-ink">
              Cancelar
            </button>
          </div>
        </div>
      )}

      {passo === "feito" && (
        <div className="mt-2 flex flex-wrap gap-2">
          {!fixo && (
            <Link href={lead.href} className="inline-flex min-h-11 items-center gap-1 rounded-full bg-tint px-4 text-sm font-bold text-navy">
              Abrir a ficha <ChevronRight size={16} aria-hidden />
            </Link>
          )}
          {!fixo && (
            <button type="button" onClick={fechar} className="inline-flex min-h-11 items-center rounded-full px-3 text-sm font-bold text-navy">
              Registrar outra
            </button>
          )}
        </div>
      )}
    </div>
  );

  if (fixo) {
    return (
      <section aria-label={titulo ?? "A empresa respondeu?"} data-testid="alguem-respondeu" className="rounded-3xl border border-line/70 bg-white p-4 shadow-card">
        <h2 className="text-[16px] font-bold text-ink">💬 {titulo ?? "A empresa respondeu?"}</h2>
        {conteudo}
      </section>
    );
  }

  return (
    <section id="respondeu" aria-label="Alguém respondeu?" data-testid="alguem-respondeu" className="scroll-mt-20 overflow-hidden rounded-3xl border border-line/70 bg-white shadow-card">
      <header className="flex items-center gap-3 px-4 pt-3">
        <span className="text-xl" aria-hidden>
          💬
        </span>
        <h2 className="flex-1 text-[16px] font-bold text-ink">Alguém respondeu?</h2>
      </header>
      <div className="px-4 pt-2">
        <label className="relative block">
          <span className="sr-only">Buscar por nome, telefone ou cidade</span>
          <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
          <input
            type="search"
            value={termo}
            onChange={(e) => setTermo(e.target.value)}
            placeholder="Nome, telefone ou cidade"
            enterKeyHint="search"
            autoComplete="off"
            className="block min-h-12 w-full min-w-0 rounded-2xl border border-line bg-tint/50 pl-10 pr-3 text-[16px] text-ink placeholder:text-muted"
            data-testid="resposta-busca"
          />
        </label>
      </div>
      <p className="px-4 pt-2 text-xs font-semibold text-muted">
        {buscando ? "Buscando…" : resultados ? (lista.length ? "Encontrados" : "Nada encontrado. Tente outro nome ou o telefone.") : lista.length ? "Últimos contatados" : "Ninguém aguardando resposta agora."}
      </p>
      {lista.length > 0 && (
        <ul className="flex snap-x gap-2 overflow-x-auto px-4 pb-3 pt-1.5 [scrollbar-width:none]" data-testid="resposta-sugestoes">
          {lista.map((l) => {
            const ativo = lead?.id === l.id;
            return (
              <li key={l.id} className="snap-start">
                <button
                  type="button"
                  onClick={() => escolher(l)}
                  aria-pressed={ativo}
                  className={`flex min-h-14 w-44 flex-col justify-center rounded-2xl px-3 py-2 text-left transition active:scale-95 ${
                    ativo ? "bg-marinho text-branco" : "bg-tint text-ink"
                  }`}
                >
                  <span className="flex w-full items-center gap-1 truncate text-[14px] font-bold">
                    {feitos[l.id] && <span aria-label="registrado">✅</span>}
                    <span className="truncate">{l.empresa}</span>
                  </span>
                  <span className={`block w-full truncate text-[11px] ${ativo ? "text-branco/70" : "text-muted"}`}>{l.detalhe}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {conteudo && <div className="border-t border-line/70 px-4 pb-4 pt-3">{conteudo}</div>}
    </section>
  );
}
