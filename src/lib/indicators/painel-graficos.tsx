/**
 * Gráficos do painel de metas (ESPEC V3, seção 4) — SVG simples, renderizado no servidor, sem biblioteca e sem script.
 * Cores da marca pelos tokens do tema (legíveis no claro e no escuro): navy nas barras, verde escuro no que é meta/cliente,
 * fundo das trilhas em --color-tint; status (ok/atenção/atraso) sempre com ícone e rótulo, nunca só a cor.
 * O verde claro da marca (#80bb08) fica de fora dos traços: no tema claro tem contraste 2,3:1 com o branco.
 * Leitor de tela: cada gráfico tem texto alternativo com os números por extenso (porExtenso).
 */
import { AlertTriangle, CheckCircle2, CircleDashed, OctagonAlert } from "lucide-react";
import { pct, pctExtenso, porExtenso, type Anel, type CorSemaforo, type LinhaFunil, type Semaforo } from "./painel-calc";

const num = (n: number) => n.toLocaleString("pt-BR");

/** Anel "Clientes no mês: X de 1". `decorativo`: o texto ao lado já diz o número (cartão do Início) — o leitor de tela pula. */
export function AnelClientes({ anel, size = 112, testid = "anel-clientes", decorativo = false }: { anel: Anel; size?: number; testid?: string; decorativo?: boolean }) {
  const stroke = size >= 90 ? 11 : 7;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const alt =
    `Clientes no mês: ${porExtenso(anel.valor)} de ${porExtenso(anel.meta)}. ` +
    (anel.batida ? "Meta do mês alcançada." : "Meta do mês ainda não alcançada.") +
    ` Dia ${porExtenso(anel.dia)} de ${porExtenso(anel.dias)}.`;
  return (
    <div
      className="relative shrink-0"
      style={{ width: size, height: size }}
      {...(decorativo ? { "aria-hidden": true } : { role: "img", "aria-label": alt })}
      data-testid={testid}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--color-tint)" strokeWidth={stroke} />
        {anel.fracao > 0 && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="var(--color-green-dark)"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={c * (1 - anel.fracao)}
          />
        )}
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center" aria-hidden>
        <span>
          <span className={`block font-extrabold leading-none tabular-nums text-ink ${size >= 90 ? "text-[34px]" : "text-xl"}`}>{num(anel.valor)}</span>
          <span className={`block font-semibold text-muted ${size >= 90 ? "text-xs" : "text-[10px]"}`}>de {num(anel.meta)}</span>
        </span>
      </div>
    </div>
  );
}

/** Funil em barras horizontais, com a taxa de cada etapa sobre a anterior. */
export function BarrasFunil({ linhas, rotulo = "Funil do mês", testid = "funil-mes" }: { linhas: LinhaFunil[]; rotulo?: string; testid?: string }) {
  // Os data-testid de cada linha só no funil principal (o de 90 dias usa o prefixo do próprio testid)
  const pre = testid === "funil-mes" ? "funil" : testid;
  return (
    <ol className="space-y-2" aria-label={rotulo} data-testid={testid}>
      {linhas.map((l, i) => {
        const anterior = i > 0 ? linhas[i - 1].rotulo.toLowerCase() : null;
        const fala =
          `${l.rotulo}: ${porExtenso(l.valor)}` +
          (anterior === null ? "." : l.taxa === null ? `; sem ${anterior} para calcular a taxa.` : `; ${pctExtenso(l.taxa)} dos ${anterior}.`);
        const cor = l.chave === "clientes" ? "var(--color-green-dark)" : "var(--color-navy)";
        return (
          <li key={l.chave} className="grid grid-cols-[5.75rem_minmax(0,1fr)_2.25rem_2.75rem] items-center gap-2" data-testid={`${pre}-${l.chave}`}>
            <span className="sr-only">{fala}</span>
            <span className="truncate text-[13px] font-semibold text-ink" aria-hidden>
              {l.rotulo}
            </span>
            <svg className="h-3 w-full overflow-visible" aria-hidden>
              <rect x="0" y="0" width="100%" height="12" rx="4" fill="var(--color-tint)" />
              {l.largura > 0 && (
                <rect x="0" y="0" width={`${(l.largura * 100).toFixed(1)}%`} height="12" rx="4" fill={cor}>
                  <title>{`${l.rotulo}: ${num(l.valor)}`}</title>
                </rect>
              )}
            </svg>
            <span className="text-right text-[15px] font-extrabold tabular-nums text-ink" aria-hidden data-testid={`${pre}-${l.chave}-valor`}>
              {num(l.valor)}
            </span>
            <span className="text-right text-xs font-semibold tabular-nums text-muted" aria-hidden data-testid={`${pre}-${l.chave}-taxa`}>
              {i === 0 ? "" : l.taxa === null ? "—" : pct(l.taxa)}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

const SEM: Record<CorSemaforo, { cls: string; cor: string; Icon: typeof CheckCircle2 }> = {
  verde: { cls: "text-ok", cor: "var(--color-ok)", Icon: CheckCircle2 },
  amarelo: { cls: "text-warn", cor: "var(--color-warn)", Icon: AlertTriangle },
  vermelho: { cls: "text-danger", cor: "var(--color-danger)", Icon: OctagonAlert },
  neutro: { cls: "text-muted", cor: "var(--color-navy)", Icon: CircleDashed },
};

/** Selo do semáforo: ícone + rótulo (nunca só a cor). */
export function SeloSemaforo({ s }: { s: Semaforo }) {
  const { cls, Icon } = SEM[s.cor];
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-bold ${cls}`} data-testid="semaforo" data-cor={s.cor}>
      <Icon size={14} aria-hidden />
      {s.rotulo}
    </span>
  );
}

/** Barra da semana: contatos feitos sobre a meta da semana; o traço marca o esperado até ontem. */
export function BarraSemana({ s }: { s: Semaforo }) {
  const total = Math.max(s.metaSemana, s.feitos, 1);
  const feito = Math.min(1, s.feitos / total);
  const marca = s.metaSemana > 0 ? Math.min(1, s.esperado / total) : 0;
  const alt =
    `Semana: ${porExtenso(s.feitos)} contatos de ${porExtenso(s.metaSemana)}. ` +
    (s.esperado > 0 ? `Esperado até ontem: ${porExtenso(s.esperado)}. ` : "") +
    `Situação: ${s.rotulo}.`;
  return (
    <svg className="h-3 w-full overflow-visible" role="img" aria-label={alt} data-testid="barra-semana">
      <rect x="0" y="0" width="100%" height="12" rx="4" fill="var(--color-tint)" />
      {feito > 0 && <rect x="0" y="0" width={`${(feito * 100).toFixed(1)}%`} height="12" rx="4" fill={SEM[s.cor].cor} />}
      {marca > 0 && marca < 1 && <rect x={`${(marca * 100).toFixed(1)}%`} y="-3" width="2" height="18" rx="1" fill="var(--color-ink)" />}
    </svg>
  );
}
