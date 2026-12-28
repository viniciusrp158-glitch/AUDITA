/**
 * Tela Hoje (V2, onda 2) — abre pela notificação das 8h. De cima para baixo: anel "x de 20", UM cartão "Por onde
 * começar", "Alguém respondeu?" (V3: registrar a resposta em 2 toques), contato a contato, retornos (só o que precisa
 * da pessoa), "Precisa de você", demandas e propostas e o rodapé dos robôs (só admin).
 * Até 3 itens por bloco, com "ver todos". Usada por /hoje (dados reais, getHoje) e /hoje/exemplo (dados fictícios).
 */
import Link from "next/link";
import { ArrowRight, ChevronRight, MessageCircle, Phone } from "lucide-react";
import { ProgressRing } from "@/components/progress-ring";
import { formatDateTime, formatDay } from "@/lib/format";
import type { ContatoFila, Hoje, ItemDia, Retorno } from "@/lib/hoje/types";
import { whatsappLink } from "@/lib/prospect/labels";
import { AlguemRespondeu } from "./alguem-respondeu";
import { ContatoAContato } from "./contato-a-contato";
import { AprovarTexto, ItemComAcao } from "./precisa-de-voce";
import { comecarSemNumero, corRobos, fraseAnel, primeiros, ultimaExecucao } from "./regras";

type Props = {
  hoje: Hoje;
  /** "qui., 25 de dezembro · Boa tarde, Vinicius" */
  subtitulo: string;
  podeAprovar: boolean;
  /** Solicitações de cadastro de cliente pendentes (só administrador). */
  cadastros?: number;
  simular?: boolean;
  /** Só no exemplo: empresas fictícias para simular a reposição do "sem WhatsApp". */
  reservas?: ContatoFila[];
};

export function TelaHoje({ hoje, subtitulo, podeAprovar, cadastros = 0, simular = false, reservas }: Props) {
  const { resumo } = hoje;
  const comecar = comecarSemNumero(hoje.comecar, resumo);
  const ancora = comecar.href.startsWith("#");
  const metaBatida = resumo.feitos >= resumo.meta;
  const totalPrecisa = hoje.precisaDeVoce.length + (cadastros > 0 ? 1 : 0);

  return (
    <div className="anim-rise space-y-5" data-testid="hoje">
      <header>
        <h1 className="text-[32px] font-extrabold leading-tight tracking-tight text-ink">Hoje</h1>
        <p className="text-[15px] font-medium text-muted first-letter:uppercase">{subtitulo}</p>
      </header>

      <section className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]" aria-label="Resumo do dia">
        <div className="flex items-center gap-4 rounded-3xl border border-line/70 bg-white p-4 shadow-card">
          <ProgressRing value={resumo.feitos} total={resumo.meta} label="contatos hoje" size={92} />
          <div className="min-w-0">
            <p className="text-[17px] font-extrabold leading-tight text-ink">{metaBatida ? "Meta batida! 🔥" : "Contatos de hoje"}</p>
            {/* Um número só no topo (o anel); aqui só a frase */}
            <p className="mt-1 text-sm text-muted">{fraseAnel(resumo)}</p>
          </div>
        </div>

        <article className="relative overflow-hidden rounded-3xl bg-marinho p-5 text-branco shadow-float dark:ring-1 dark:ring-branco/10" data-testid="por-onde-comecar" data-tipo={comecar.tipo}>
          <p className="text-xs font-bold uppercase tracking-wider text-green">Por onde começar</p>
          <h2 className="mt-2 line-clamp-2 text-[20px] font-extrabold leading-snug">
            <span aria-hidden className="mr-1.5">
              {comecar.emoji}
            </span>
            {comecar.titulo}
          </h2>
          <p className="mt-1 line-clamp-2 text-sm text-branco/75">{comecar.detalhe}</p>
          {ancora ? (
            <a href={comecar.href} className={CTA}>
              {comecar.acao} <ArrowRight size={18} aria-hidden />
            </a>
          ) : (
            <Link href={comecar.href} className={CTA}>
              {comecar.acao} <ArrowRight size={18} aria-hidden />
            </Link>
          )}
        </article>
      </section>

      <AlguemRespondeu sugestoes={hoje.respostas} hoje={resumo.dia} simular={simular} />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start" data-testid="meu-dia">
        <ContatoAContato fila={hoje.fila} proximoId={hoje.proximo?.id ?? null} diaUtil={resumo.diaUtil} simular={simular} reservas={reservas} />

        <div className="space-y-4">
          <Bloco id="retornos" emoji="🔁" titulo="Retornos" total={hoje.retornosTotal} vazio="Nenhum para hoje" mais={{ href: "/prospeccao/funil?fase=conversando", rotulo: "Ver todos" }} mostrados={hoje.retornos.length}>
            {primeiros(hoje.retornos).visiveis.map((r) => (
              <LinhaRetorno key={r.leadId + r.quando} r={r} />
            ))}
          </Bloco>

          {(podeAprovar || totalPrecisa > 0) && (
            <Bloco id="precisa" emoji="✋" titulo="Precisa de você" total={totalPrecisa} vazio="Nada agora">
              <PrecisaLista hoje={hoje} cadastros={cadastros} podeAprovar={podeAprovar} simular={simular} />
            </Bloco>
          )}

          <div id="dia" className="scroll-mt-20 space-y-4">
            <Bloco emoji="📋" titulo="Demandas" total={hoje.demandasTotal} vazio="Nada atrasado" mais={{ href: "/demandas", rotulo: "Ver todas" }} mostrados={Math.min(3, hoje.demandas.length)}>
              {primeiros(hoje.demandas).visiveis.map((i) => (
                <LinhaDia key={i.href} i={i} />
              ))}
            </Bloco>
            <Bloco emoji="📄" titulo="Propostas" total={hoje.propostasTotal} vazio="Nenhuma vencendo" mais={{ href: "/orcamentos", rotulo: "Ver todas" }} mostrados={Math.min(3, hoje.propostas.length)}>
              {primeiros(hoje.propostas).visiveis.map((i) => (
                <LinhaDia key={i.href} i={i} />
              ))}
            </Bloco>
          </div>
        </div>
      </div>

      {hoje.robos && <RodapeRobos robos={hoje.robos} />}
    </div>
  );
}

const CTA =
  "mt-4 inline-flex min-h-12 items-center gap-2 rounded-full bg-green px-5 text-[15px] font-extrabold text-on-green transition active:scale-95";

function Bloco({
  id,
  emoji,
  titulo,
  total,
  vazio,
  mais,
  mostrados,
  children,
}: {
  id?: string;
  emoji: string;
  titulo: string;
  total: number;
  vazio: string;
  mais?: { href: string; rotulo: string };
  mostrados?: number;
  children: React.ReactNode;
}) {
  return (
    <section id={id} aria-label={titulo} className="scroll-mt-20 overflow-hidden rounded-3xl border border-line/70 bg-white shadow-card">
      <header className="flex min-h-14 items-center gap-3 px-4">
        <span className="text-xl" aria-hidden>
          {emoji}
        </span>
        <h2 className="flex-1 text-[16px] font-bold text-ink">{titulo}</h2>
        {total > 0 ? (
          <span className="grid h-7 min-w-7 place-items-center rounded-full bg-navy px-2 text-sm font-extrabold tabular-nums text-white" data-testid="contador">
            {total}
          </span>
        ) : (
          <span className="text-sm text-muted" data-testid="contador">
            {vazio}
          </span>
        )}
      </header>
      {total > 0 && <ul className="divide-y divide-line/70 border-t border-line/70">{children}</ul>}
      {mais && mostrados !== undefined && total > Math.min(mostrados, 3) && (
        <Link href={mais.href} className="flex min-h-12 items-center border-t border-line/70 px-4 text-sm font-bold text-navy">
          {mais.rotulo} ({total}) <ChevronRight size={16} className="ml-auto" aria-hidden />
        </Link>
      )}
    </section>
  );
}

function PrecisaLista({ hoje, cadastros, podeAprovar, simular }: { hoje: Hoje; cadastros: number; podeAprovar: boolean; simular: boolean }) {
  const itens = hoje.precisaDeVoce.map((p) => {
    if (p.tipo === "texto") return <AprovarTexto key={p.id} titulo={p.titulo} detalhe={p.detalhe} texto={p.texto} podeAprovar={podeAprovar} simular={simular} />;
    if (p.tipo === "lembrete") return <ItemComAcao key={p.id} tipo="lembrete" id={p.id} titulo={p.titulo} detalhe={p.detalhe} href={p.href} atrasado={p.atrasado} simular={simular} />;
    if (p.tipo === "robo") return <ItemComAcao key={p.id} tipo="robo" id={p.id} titulo={p.titulo} detalhe={p.detalhe} href={p.href} simular={simular} />;
    return <LinhaLink key={p.id} href={p.href} titulo={p.titulo} detalhe={p.detalhe} />;
  });
  if (cadastros > 0) {
    itens.push(<LinhaLink key="cadastros" href="/clientes/solicitacoes" titulo={`🏢 ${cadastros} ${cadastros === 1 ? "cadastro de cliente" : "cadastros de cliente"}`} detalhe="Pelo link de autocadastro" />);
  }
  const { visiveis, resto } = primeiros(itens);
  return (
    <>
      {visiveis}
      {resto.length > 0 && (
        <li>
          <details>
            <summary className="flex min-h-12 cursor-pointer items-center px-4 text-sm font-bold text-navy">Ver todos ({itens.length})</summary>
            <ul className="divide-y divide-line/70 border-t border-line/70">{resto}</ul>
          </details>
        </li>
      )}
    </>
  );
}

function LinhaLink({ href, titulo, detalhe }: { href: string; titulo: string; detalhe: string }) {
  return (
    <li>
      <Link href={href} className="flex min-h-14 items-center gap-3 px-4 py-2.5 active:bg-tint">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold text-ink">{titulo}</span>
          <span className="block truncate text-xs text-muted">{detalhe}</span>
        </span>
        <ChevronRight size={18} className="shrink-0 text-muted" aria-hidden />
      </Link>
    </li>
  );
}

function LinhaRetorno({ r }: { r: Retorno }) {
  return (
    <li className="flex items-stretch">
      <Link href={r.href} className="flex min-h-14 min-w-0 flex-1 items-center gap-3 px-4 py-2.5 active:bg-tint">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold text-ink">{r.empresa}</span>
          {r.detalhe && <span className="block truncate text-xs text-muted">{r.detalhe}</span>}
        </span>
        <span className={`shrink-0 text-xs tabular-nums ${r.atrasado ? "font-bold text-danger" : "text-muted"}`}>{formatDateTime(r.quando)}</span>
      </Link>
      {(r.whatsapp || r.telefone) && (
        <span className="flex shrink-0 items-center gap-1.5 pr-3">
          {r.whatsapp && (
            <a
              href={whatsappLink(r.whatsapp, "") ?? undefined}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`WhatsApp de ${r.empresa}`}
              className="grid size-11 place-items-center rounded-full bg-ok text-white dark:text-marinho"
            >
              <MessageCircle size={18} />
            </a>
          )}
          {r.telefone && (
            <a href={`tel:+55${r.telefone}`} aria-label={`Ligar para ${r.empresa}`} className="grid size-11 place-items-center rounded-full bg-tint text-navy">
              <Phone size={18} />
            </a>
          )}
        </span>
      )}
    </li>
  );
}

function LinhaDia({ i }: { i: ItemDia }) {
  return (
    <li>
      <Link href={i.href} className="flex min-h-14 items-center gap-3 px-4 py-2.5 active:bg-tint">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold text-ink">{i.titulo}</span>
          {i.detalhe && <span className="block truncate text-xs text-muted">{i.detalhe}</span>}
        </span>
        <span className={`shrink-0 text-xs tabular-nums ${i.atrasado ? "font-bold text-danger" : "text-muted"}`}>{i.quando.length > 10 ? formatDateTime(i.quando) : formatDay(i.quando)}</span>
      </Link>
    </li>
  );
}

const COR_PONTO = { verde: "bg-ok", amarelo: "bg-warn", vermelho: "bg-danger" } as const;

function RodapeRobos({ robos }: { robos: NonNullable<Hoje["robos"]> }) {
  const cor = corRobos(robos.situacao);
  const ultima = ultimaExecucao(robos.tarefas);
  return (
    <footer className="flex justify-center" data-testid="robos-rodape" data-cor={cor}>
      <p className="inline-flex max-w-full items-center gap-2 rounded-full border border-line/70 bg-white px-4 py-2 text-xs text-ink shadow-card">
        <span className={`size-2.5 shrink-0 rounded-full ${COR_PONTO[cor]}`} aria-hidden />
        <span className="truncate font-semibold">{robos.texto}</span>
        {ultima && <span className="shrink-0 text-muted">· {ultima}</span>}
      </p>
    </footer>
  );
}
