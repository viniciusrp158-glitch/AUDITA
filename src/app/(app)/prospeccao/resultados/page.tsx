import Link from "next/link";
import { ChevronRight, Lightbulb } from "lucide-react";
import { Alert } from "@/components/form";
import { requireAppUser } from "@/lib/auth";
import { OPERATE } from "@/lib/permissions";
import { isPeriod } from "@/lib/prospect/results";
import { getPainel, getPainelFila } from "@/lib/indicators/painel";
import {
  anel as calcAnel,
  contar,
  funil,
  META_CLIENTES_MES,
  META_CONTATOS_DIA,
  oQueMelhorar,
  paraChegar,
  pioresNichos,
  qualidadeFila,
  semaforo,
  type FilaDados,
} from "@/lib/indicators/painel-calc";
import { AnelClientes, BarraSemana, BarrasFunil, SeloSemaforo } from "@/lib/indicators/painel-graficos";
import { ResultadosDetalhes } from "./detalhes";

type Busca = { searchParams: Promise<{ periodo?: string }> };

export async function generateMetadata({ searchParams }: Busca) {
  return { title: (await searchParams).periodo ? "Detalhes dos resultados" : "Resultados da prospecção" };
}

/** Link do painel para os detalhes (período padrão de 30 dias, como era a aba). */
const DETALHES_HREF = "/prospeccao/resultados?periodo=30";

const num = (n: number) => n.toLocaleString("pt-BR");
const mesAno = (dia: string) => {
  const t = new Date(`${dia}T12:00:00Z`).toLocaleDateString("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });
  return t.charAt(0).toUpperCase() + t.slice(1);
};
const diaMes = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
const CARD = "rounded-3xl border border-line/70 bg-white p-4 shadow-card sm:p-5";

/**
 * Resultados da prospecção — painel de metas (V3, docs/ESPEC_V3_FUNIL_GESTAO.md, seção 4; pedido do Diretor em
 * 26/12/2026: "simples, minimalista, visual", meta de 1 cliente por mês). Uma tela no iPhone: anel de clientes do mês,
 * "o que melhorar", funil do mês, semana × meta e "para chegar a 1 cliente/mês" com as taxas reais dos últimos 90 dias.
 * Com "?periodo=" a mesma rota abre os detalhes por período, canal, nicho e chance (AUDDOC020 RP-13, ./detalhes.tsx):
 * nada do que existia se perde e os links antigos continuam valendo (sem tela nova na lista do botão Voltar).
 */
export default async function ResultadosPage({ searchParams }: Busca) {
  await requireAppUser(OPERATE);
  const sp = await searchParams;
  if (sp.periodo) return <ResultadosDetalhes period={isPeriod(sp.periodo) ? sp.periodo : "30"} />;

  const [d, fila] = await Promise.all([getPainel(), getPainelFila()]);
  if (!d) {
    return (
      <>
        <h1 className="mb-4 text-[26px] font-extrabold leading-tight tracking-tight text-ink sm:text-3xl">Resultados</h1>
        <Alert kind="error">Não foi possível carregar o painel agora. Tente de novo em instantes.</Alert>
        <Link href={DETALHES_HREF} className="mt-4 inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-navy">
          Ver detalhes <ChevronRight size={16} aria-hidden />
        </Link>
      </>
    );
  }

  const a = calcAnel(d);
  const linhas = funil(d.mes);
  const s = semaforo(d.semana);
  const pc = paraChegar(d);
  const frase = oQueMelhorar(d);

  return (
    <div className="anim-rise" data-testid="painel-resultados">
      <header className="mb-3 sm:mb-5">
        <h1 className="text-[22px] font-extrabold leading-tight tracking-tight text-ink sm:text-3xl">Resultados</h1>
        <p className="text-[13px] font-medium text-muted sm:text-sm">
          {mesAno(d.hoje)} · meta: {contar(META_CLIENTES_MES, "cliente", "clientes")} por mês
          {d.inclui_teste && <span className="text-[11px]"> · inclui dados de teste</span>}
        </p>
      </header>

      <div className="grid gap-3 lg:grid-cols-2 lg:gap-5">
        {/* 1. Clientes no mês */}
        <section className={`${CARD} flex items-center gap-4`} aria-labelledby="t-clientes" data-testid="bloco-clientes">
          <AnelClientes anel={a} size={88} />
          <div className="min-w-0">
            <h2 id="t-clientes" className="text-[15px] font-bold leading-snug text-ink">
              Clientes no mês: {num(a.valor)} de {num(a.meta)}
            </h2>
            <p className={`mt-0.5 text-sm font-semibold ${a.batida ? "text-green-dark" : "text-muted"}`}>
              {a.batida ? "Meta do mês alcançada" : a.faltamDias > 0 ? `Dia ${a.dia} de ${a.dias} · faltam ${contar(a.faltamDias, "dia", "dias")}` : "Último dia do mês"}
            </p>
            <p className="mt-0.5 text-xs text-muted" data-testid="ritmo-clientes">
              {a.ritmo90 === null ? "Ritmo: sem contatos em 90 dias" : `Ritmo em 90 dias: ${a.ritmo90.toLocaleString("pt-BR")} cliente/mês`}
            </p>
          </div>
        </section>

        {/* 5. O que melhorar (logo abaixo do anel: é a ação do dia) */}
        <section
          className="flex items-start gap-3 rounded-3xl border border-green-dark/30 bg-green/10 px-4 py-3 lg:col-start-1"
          aria-labelledby="t-melhorar"
          data-testid="bloco-melhorar"
        >
          <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-green text-on-green" aria-hidden>
            <Lightbulb size={16} />
          </span>
          <div className="min-w-0">
            <h2 id="t-melhorar" className="text-[11px] font-bold uppercase tracking-wide text-green-dark">
              O que melhorar
            </h2>
            <p className="text-[14px] font-semibold leading-snug text-ink sm:text-[15px]" data-testid="frase-melhorar">
              {frase}
            </p>
          </div>
        </section>

        {/* 2. Funil do mês (no computador, ao lado, com a base dos últimos 90 dias) */}
        <section className={`${CARD} lg:col-start-2 lg:row-span-3 lg:row-start-1`} aria-labelledby="t-funil" data-testid="bloco-funil">
          <div className="mb-2.5 flex items-baseline justify-between gap-2">
            <h2 id="t-funil" className="text-[15px] font-bold text-ink">
              Funil do mês
            </h2>
            <span className="text-[11px] font-semibold text-muted" aria-hidden>
              nº · % da etapa anterior
            </span>
          </div>
          <BarrasFunil linhas={linhas} />
          <div className="mt-4 hidden border-t border-line pt-3 lg:block" data-testid="funil-90">
            <h3 className="text-[13px] font-bold text-ink">Últimos 90 dias — base das taxas</h3>
            <p className="mb-2.5 text-[11px] text-muted">
              De {diaMes(d.ultimos_90.inicio)} até hoje. É com estes números que o painel calcula quantos contatos levam a um cliente.
            </p>
            <BarrasFunil linhas={funil(d.ultimos_90)} rotulo="Funil dos últimos 90 dias" testid="funil-90-barras" />
          </div>
          <p className="mt-3 hidden text-[11px] leading-snug text-muted lg:block">
            Empresas com cada passo no período. Taxas limitadas a 100%: uma resposta deste mês pode ser de um contato do mês anterior.
          </p>
        </section>

        <div className="grid grid-cols-2 gap-3 lg:col-start-1 lg:gap-5">
          {/* 3. Semana */}
          <section className={`${CARD} flex min-w-0 flex-col`} aria-labelledby="t-semana" data-testid="bloco-semana">
            <h2 id="t-semana" className="text-[13px] font-bold text-ink">
              Semana
            </h2>
            <p className="mt-1 text-[22px] font-extrabold leading-none tabular-nums text-ink" data-testid="semana-contatos">
              {num(s.feitos)}
              <span className="text-sm font-semibold text-muted"> de {num(s.metaSemana)}</span>
            </p>
            <p className="mb-2 mt-0.5 text-[11px] text-muted">
              {d.semana.dias_uteis} {d.semana.dias_uteis === 1 ? "dia útil" : "dias úteis"} × {META_CONTATOS_DIA}
            </p>
            <BarraSemana s={s} />
            <div className="mt-auto pt-2">
              <SeloSemaforo s={s} />
              {s.faltam > 0 && (
                <p className="text-[11px] text-muted">
                  {s.faltam === 1 ? "falta" : "faltam"} {num(s.faltam)} até ontem
                </p>
              )}
            </div>
          </section>

          {/* 4. Para chegar a 1 cliente/mês */}
          <section className={`${CARD} flex min-w-0 flex-col`} aria-labelledby="t-chegar" data-testid="bloco-chegar">
            <h2 id="t-chegar" className="text-[13px] font-bold leading-snug text-ink">
              Para {contar(META_CLIENTES_MES, "cliente", "clientes")}/mês
            </h2>
            {pc.ok ? (
              <>
                <p className="mt-1 text-[22px] font-extrabold leading-none tabular-nums text-ink" data-testid="chegar-necessario">
                  {num(pc.necessarioMes)}
                </p>
                <p className="mt-0.5 text-[11px] text-muted">contatos por mês</p>
                <p className="mt-auto pt-2 text-[11px] leading-snug text-muted">
                  1 cliente a cada {num(pc.contatosPorCliente)} contatos (90 dias). Ritmo atual: {num(pc.ritmoMes)}/mês
                  {pc.necessarioMes > pc.capacidadeMes ? ` · acima da meta do mês (${num(pc.capacidadeMes)})` : ""}.
                </p>
              </>
            ) : (
              <>
                <p className="mt-1 text-sm font-bold leading-snug text-ink" data-testid="chegar-sem-dados">
                  Ainda sem dados para calcular
                </p>
                <p className="mt-auto pt-2 text-[11px] leading-snug text-muted">{pc.motivo}</p>
              </>
            )}
          </section>
        </div>
      </div>

      {fila && <QualidadeFila d={fila} />}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <Link href={DETALHES_HREF} className="inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-navy" data-testid="ver-detalhes">
          Detalhes por período, canal e nicho <ChevronRight size={16} aria-hidden />
        </Link>
      </div>

      <details className="mt-1 rounded-2xl border border-line/70 bg-white px-4 py-2 text-sm" data-testid="como-contamos">
        <summary className="min-h-10 cursor-pointer content-center font-semibold text-ink">Como contamos</summary>
        <ul className="mb-2 mt-1 list-disc space-y-1 pl-5 text-xs leading-relaxed text-muted">
          <li>
            <strong className="text-ink">Contato:</strong> empresa que recebeu WhatsApp, ligação ou e-mail registrado por uma pessoa. Os e-mails
            automáticos (D2, D7, D14) não contam; o registro de uma resposta não conta de novo como contato.
          </li>
          <li>
            <strong className="text-ink">Resposta:</strong> a empresa respondeu (tem interesse, reunião marcada, pediu contato depois, sem interesse
            ou pediu para não ser contatada), ou foi marcada &quot;Respondeu&quot;/&quot;Quer diagnóstico&quot; no Hoje, ou passou para Conversando.
          </li>
          <li>
            <strong className="text-ink">Diagnóstico:</strong> passou para a fase Diagnóstico ou teve reunião marcada/realizada registrada.
          </li>
          <li>
            <strong className="text-ink">Proposta</strong> e <strong className="text-ink">Cliente:</strong> passou para a fase (o orçamento foi
            emitido / aceito).
          </li>
          <li>
            <strong className="text-ink">Funil do mês:</strong> empresas com cada passo do dia 1º até hoje; a porcentagem é sobre a etapa anterior,
            limitada a 100% (uma resposta deste mês pode ser de um contato do mês anterior).
          </li>
          <li>
            <strong className="text-ink">Semana:</strong> de segunda a domingo; meta = dias úteis × {META_CONTATOS_DIA} (sem feriados nacionais).
            O semáforo compara com o esperado até ontem: verde no ritmo, amarelo a partir de 75%, vermelho abaixo.
          </li>
          <li>
            <strong className="text-ink">Qualidade da fila:</strong> empresas oferecidas na fila do dia (com as reposições). Envios reais = enviado,
            respondeu, quer diagnóstico e não contatar: só eles contam na meta de {META_CONTATOS_DIA} por dia. Cada número sem WhatsApp abre uma
            vaga e entra outra empresa (reposição); &quot;Número sem WhatsApp / errado&quot; também não conta como contato.
          </li>
          <li>
            <strong className="text-ink">Para 1 cliente/mês:</strong> contatos ÷ clientes dos últimos 90 dias. Sem cliente nos 90 dias, não há
            taxa real para calcular — nenhuma taxa de mercado é usada.
          </li>
        </ul>
      </details>
    </div>
  );
}

/** Qualidade da fila do dia (mês e 90 dias) e os nichos com mais números sem WhatsApp — dado para melhorar o pesquisador. */
function QualidadeFila({ d }: { d: FilaDados }) {
  const linhas = qualidadeFila(d);
  const nichos = pioresNichos(d);
  return (
    <section className={`${CARD} mt-3 lg:mt-5`} aria-labelledby="t-fila" data-testid="bloco-fila">
      <h2 id="t-fila" className="text-[15px] font-bold text-ink">
        Qualidade da fila
      </h2>
      <table className="mt-2 w-full text-sm" data-testid="fila-tabela">
        <thead>
          <tr className="text-[11px] font-semibold text-muted">
            <th scope="col" className="py-1 text-left font-semibold">
              <span className="sr-only">Indicador</span>
            </th>
            <th scope="col" className="py-1 text-right font-semibold">
              Mês
            </th>
            <th scope="col" className="py-1 pl-3 text-right font-semibold">
              90 dias
            </th>
          </tr>
        </thead>
        <tbody>
          {linhas.map((l) => (
            <tr key={l.chave} className="border-t border-line/60" data-testid={`fila-${l.chave}`}>
              <th scope="row" className="py-1.5 text-left font-medium text-ink">
                {l.rotulo}
              </th>
              <td className="py-1.5 text-right font-bold tabular-nums text-ink">{l.mes}</td>
              <td className="py-1.5 pl-3 text-right tabular-nums text-muted">{l.d90}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {nichos.length > 0 && (
        <div className="mt-3 border-t border-line/60 pt-2" data-testid="fila-nichos">
          <h3 className="text-[12px] font-bold text-ink">Mais sem WhatsApp por nicho (90 dias)</h3>
          <ul className="mt-1 space-y-0.5 text-[12px] text-muted">
            {nichos.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
