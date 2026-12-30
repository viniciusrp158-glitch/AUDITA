"use client";
/**
 * Modo contato a contato da tela Hoje (V2, onda 2): um contato por vez, com a mensagem pronta, o botão "Abrir WhatsApp"
 * (quem envia é o usuário, no WhatsApp dele) e o resultado em um toque (marcarContato → audita.hoje_marcar). Depois de
 * marcar, segue para o próximo. Só os envios reais contam no "x/20"; "Sem WhatsApp" abre uma vaga e entra outra empresa
 * (o banco repõe; no exemplo, a reposição sai das `reservas` fictícias). Na página de exemplo (`simular`), nada é gravado.
 */
import Link from "next/link";
import { useMemo, useRef, useState, useTransition } from "react";
import { ChevronRight, MessageCircle, Phone } from "lucide-react";
import { marcarContato } from "@/lib/hoje/actions";
import { MaisFila } from "./mais-fila";
import { envioReal, META_DIA, ROTULO_SITUACAO, type ContatoFila, type MarcacaoContato } from "@/lib/hoje/types";
import { BOTOES_RESULTADO, MENSAGEM_EXEMPLO, aplicarMarcacoes, contatoFeito, filaDepois, mensagemSemWhatsapp, primeiros, progressoMeta, proximoContato } from "./regras";

type Aviso = { ok: boolean; texto: string } | null;

export function ContatoAContato({
  fila: filaServidor,
  proximoId,
  diaUtil,
  simular = false,
  reservas = [],
}: {
  fila: ContatoFila[];
  proximoId: string | null;
  diaUtil: boolean;
  simular?: boolean;
  /** Só no exemplo: empresas fictícias que entram quando um número é marcado "sem WhatsApp". */
  reservas?: ContatoFila[];
}) {
  const [marcados, setMarcados] = useState<Record<string, MarcacaoContato>>({});
  const [atualId, setAtualId] = useState<string | null>(proximoId);
  const [confirmar, setConfirmar] = useState<MarcacaoContato | null>(null);
  const [aviso, setAviso] = useState<Aviso>(null);
  const [repostos, setRepostos] = useState<ContatoFila[]>([]);
  const [pendente, iniciar] = useTransition();
  const topo = useRef<HTMLElement>(null);

  const fila = useMemo(() => aplicarMarcacoes([...filaServidor, ...repostos], marcados), [filaServidor, repostos, marcados]);
  const atual = fila.find((c) => c.id === atualId && !contatoFeito(c.situacao)) ?? proximoContato(fila, null);
  const envios = fila.filter((c) => envioReal(c.situacao)).length;
  const depois = filaDepois(fila, atual?.id ?? null);
  const { visiveis, resto } = primeiros(depois);

  function marcar(situacao: MarcacaoContato) {
    if (!atual) return;
    // "Sem WhatsApp" (entra outra empresa no lugar e não volta atrás) e "Não contatar" pedem um segundo toque
    if (BOTOES_RESULTADO.find((b) => b.situacao === situacao)?.confirmar && confirmar !== situacao) {
      setConfirmar(situacao);
      return;
    }
    setConfirmar(null);
    const id = atual.id;
    iniciar(async () => {
      // Exemplo: a reposição sai das reservas fictícias (uma por item, enquanto houver)
      let extra: ContatoFila | null = null;
      if (simular && situacao === "sem_whatsapp" && !repostos.some((c) => c.substitui === id)) {
        const livre = reservas.find((c) => !repostos.some((x) => x.id === c.id));
        if (livre) extra = { ...livre, posicao: filaServidor.length + repostos.length + 1, substitui: id };
      }
      const r = simular
        ? { ok: true as const, mensagem: situacao === "sem_whatsapp" ? mensagemSemWhatsapp(!!extra) : MENSAGEM_EXEMPLO[situacao], proximo: extra?.id ?? null }
        : await marcarContato(id, situacao);
      if (!r.ok) {
        setAviso({ ok: false, texto: r.erro });
        return;
      }
      const novos = { ...marcados, [id]: situacao };
      const comRepostos = extra ? [...repostos, extra] : repostos;
      if (extra) setRepostos(comRepostos);
      setMarcados(novos);
      setAtualId(proximoContato(aplicarMarcacoes([...filaServidor, ...comRepostos], novos), id, r.proximo)?.id ?? null);
      setAviso({ ok: true, texto: r.mensagem });
      topo.current?.scrollIntoView({ block: "start", behavior: "smooth" });
    });
  }

  return (
    <section
      id="fila"
      ref={topo}
      aria-labelledby="fila-titulo"
      data-testid="contato-a-contato"
      className="scroll-mt-20 overflow-hidden rounded-3xl border border-line/70 bg-white shadow-card"
    >
      <header className="flex min-h-14 items-center gap-3 px-4 pt-1">
        <span className="text-xl" aria-hidden>
          📲
        </span>
        <h2 id="fila-titulo" className="flex-1 text-[16px] font-bold text-ink">
          Contato a contato
        </h2>
        {fila.length > 0 && (
          <span
            className="rounded-full bg-tint px-2.5 py-1 text-sm font-extrabold tabular-nums text-ink"
            data-testid="fila-progresso"
            aria-label={`${envios} de ${META_DIA} envios hoje`}
          >
            {envios}/{META_DIA}
          </span>
        )}
      </header>
      {fila.length > 0 && (
        <div className="mx-4 h-1.5 overflow-hidden rounded-full bg-tint" aria-hidden>
          <div className="h-full rounded-full bg-green transition-all duration-500" style={{ width: `${progressoMeta(envios, META_DIA)}%` }} />
        </div>
      )}

      <p role="status" aria-live="polite" className="empty:hidden">
        {aviso && (
          <span
            className={`mx-4 mt-3 block rounded-2xl px-3 py-2 text-sm font-semibold ${aviso.ok ? "bg-green/15 text-ink" : "bg-danger/10 text-danger"}`}
            data-testid="fila-aviso"
          >
            {aviso.texto}
          </span>
        )}
      </p>

      {atual ? (
        <div className={`px-4 pb-4 pt-3 transition-opacity ${pendente ? "opacity-60" : ""}`} data-testid="contato-atual">
          <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-muted">
            <span className="rounded-full bg-tint px-2 py-0.5">{atual.segmento}</span>
            <span>{atual.cidade}</span>
            {atual.grupo === "quente" && <span className="rounded-full bg-green/20 px-2 py-0.5 text-ink">🔥 Quente</span>}
            {atual.situacao === "pulado" && <span className="rounded-full bg-warn/15 px-2 py-0.5 text-warn">Pulado antes</span>}
            {atual.substitui && (
              <span className="rounded-full bg-navy/10 px-2 py-0.5 text-navy" data-testid="contato-reposicao">
                🔄 Reposição
              </span>
            )}
          </div>
          <h3 className="mt-1.5 line-clamp-2 text-[21px] font-extrabold leading-tight text-ink" data-testid="contato-empresa">
            {atual.empresa}
          </h3>
          <p className="mt-0.5 line-clamp-2 text-sm text-muted">{atual.motivo}</p>
          <div className="mt-2 flex items-center gap-2 text-sm">
            <Phone size={15} className="text-muted" aria-hidden />
            <span className="font-semibold tabular-nums text-ink">{atual.telefone}</span>
            <Link href={atual.href} className="ml-auto inline-flex min-h-11 items-center gap-0.5 text-sm font-bold text-navy">
              Ficha <ChevronRight size={16} aria-hidden />
            </Link>
          </div>

          <details className="group mt-1 rounded-2xl bg-tint/70">
            <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-bold text-ink">
              Ver a mensagem pronta
              <ChevronRight size={16} className="ml-auto text-muted transition group-open:rotate-90" aria-hidden />
            </summary>
            <p className="max-h-56 overflow-y-auto whitespace-pre-line px-3 pb-3 text-sm text-ink" data-testid="contato-mensagem">
              {atual.mensagem}
            </p>
          </details>

          <a
            href={atual.linkWhatsapp}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 flex min-h-14 items-center justify-center gap-2 rounded-full bg-green text-[16px] font-extrabold text-on-green shadow-card transition active:scale-[0.98]"
            data-testid="abrir-whatsapp"
          >
            <MessageCircle size={20} aria-hidden /> Abrir WhatsApp
          </a>

          <p className="mt-4 text-xs font-bold uppercase tracking-wider text-muted">Como foi?</p>
          <div className="mt-2 grid grid-cols-2 gap-2" role="group" aria-label="Resultado do contato">
            {BOTOES_RESULTADO.map((b) => {
              const confirmando = b.confirmar && confirmar === b.situacao;
              return (
                <button
                  key={b.situacao}
                  type="button"
                  disabled={pendente}
                  onClick={() => marcar(b.situacao)}
                  className={`flex min-h-12 items-center justify-center gap-1.5 rounded-2xl px-2 text-[14px] font-bold transition active:scale-95 disabled:opacity-60 ${
                    b.situacao === "enviado"
                      ? "bg-marinho text-branco"
                      : confirmando
                        ? "bg-danger text-white"
                        : b.situacao === "nao_contatar"
                          ? "border border-danger/40 text-danger"
                          : "bg-tint text-ink"
                  }`}
                >
                  <span aria-hidden>{b.emoji}</span> {confirmando ? "Confirmar" : b.rotulo}
                </button>
              );
            })}
          </div>
          {confirmar === "nao_contatar" && <p className="mt-2 text-xs text-danger">Toque em Confirmar: a empresa não será mais contatada.</p>}
          {confirmar === "sem_whatsapp" && <p className="mt-2 text-xs text-danger">Toque em Confirmar: o número sai do cadastro e entra outra empresa no lugar.</p>}
        </div>
      ) : (
        <div className="px-4 pb-4 pt-3 text-center" data-testid="fila-vazia">
          {fila.length > 0 ? (
            <>
              <p className="text-3xl" aria-hidden>
                🎉
              </p>
              <p className="mt-1 text-[17px] font-extrabold text-ink">Fila de hoje concluída</p>
              <p className="text-sm text-muted">
                {envios} {envios === 1 ? "envio" : "envios"} hoje. Bom trabalho!
              </p>
              {!simular && (
                <div className="mt-3">
                  <MaisFila />
                </div>
              )}
            </>
          ) : (
            <>
              <p className="text-[16px] font-bold text-ink">{diaUtil ? "A fila de hoje ainda não saiu" : "Sem fila hoje"}</p>
              <p className="text-sm text-muted">{diaUtil ? "O robô monta a fila às 7h30 nos dias úteis." : "A próxima fila sai no próximo dia útil."}</p>
              {!simular && (
                <div className="mt-3">
                  <MaisFila />
                </div>
              )}
            </>
          )}
        </div>
      )}

      {depois.length > 0 && (
        <div className="border-t border-line/70">
          <p className="px-4 pt-3 text-xs font-bold uppercase tracking-wider text-muted">A seguir</p>
          <ul>
            {visiveis.map((c) => (
              <ItemFila key={c.id} c={c} escolher={() => setAtualId(c.id)} />
            ))}
          </ul>
          {resto.length > 0 && (
            <details className="group">
              <summary className="cursor-pointer px-4 py-3 text-sm font-bold text-navy">Ver todos ({depois.length})</summary>
              <ul>
                {resto.map((c) => (
                  <ItemFila key={c.id} c={c} escolher={() => setAtualId(c.id)} />
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </section>
  );
}

function ItemFila({ c, escolher }: { c: ContatoFila; escolher: () => void }) {
  return (
    <li>
      <button type="button" onClick={escolher} className="flex min-h-12 w-full items-center gap-3 px-4 py-2 text-left active:bg-tint">
        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-tint text-xs font-bold tabular-nums text-muted">{c.posicao}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold text-ink">{c.empresa}</span>
          <span className="block truncate text-xs text-muted">
            {c.segmento} · {c.cidade}
          </span>
        </span>
        {c.situacao === "pulado" && <span className="shrink-0 text-xs text-warn">{ROTULO_SITUACAO.pulado}</span>}
      </button>
    </li>
  );
}
