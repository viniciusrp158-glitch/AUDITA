/**
 * V3 — fases visíveis do funil (docs/ESPEC_V3_FUNIL_GESTAO.md, seção 3.3). Lugar ÚNICO do mapeamento entre as etapas
 * guardadas no banco (src/lib/prospect/labels.ts, sem mudança) e as 5 fases + Encerrados que a pessoa vê. Usado pelo
 * funil, pela ficha do lead, pela tela Hoje e pelo painel de resultados. O mesmo mapeamento está no banco, em
 * audita.funil_etapa_aguardando (migração 20261227120000_v3_funil.sql) — mudar os dois juntos.
 *
 * Regras do funil sem manutenção (decisão do Diretor em 26/12/2026):
 *   - só se registra quem RESPONDE; quem recebeu o contato fica "Aguardando" sem nenhuma ação;
 *   - 21 dias corridos sem resposta depois do primeiro contato → o robô encerra como "Sem retorno";
 *   - o "Sem retorno" volta à fila 6 meses depois (1º encerramento); do 2º em diante, só depois de 18 meses;
 *   - "não contatar", cliente e encerrado por outro motivo nunca voltam sozinhos.
 * Arquivo puro (sem banco), testado em tests/unit/v3-funil-fases.test.ts.
 */
import type { Stage } from "./labels";

export type Fase = "aguardando" | "conversando" | "diagnostico" | "proposta" | "cliente" | "encerrados";

export const FASES: readonly { value: Fase; label: string; emoji: string; etapas: readonly Stage[]; dica: string }[] = [
  {
    value: "aguardando",
    label: "Aguardando",
    emoji: "⏳",
    etapas: ["identificada", "importado", "qualificado", "primeiro_contato", "aguardando_retorno"],
    dica: "Contato feito, esperando resposta. Sai sozinho em 21 dias sem resposta.",
  },
  { value: "conversando", label: "Conversando", emoji: "💬", etapas: ["negociacao"], dica: "Respondeu: tem interesse ou pediu para falar depois." },
  { value: "diagnostico", label: "Diagnóstico", emoji: "🎯", etapas: ["reuniao"], dica: "Diagnóstico gratuito marcado." },
  { value: "proposta", label: "Proposta", emoji: "📄", etapas: ["proposta"], dica: "Proposta emitida, aguardando o aceite." },
  { value: "cliente", label: "Cliente", emoji: "🏆", etapas: ["cliente"], dica: "Cliente conquistado." },
  { value: "encerrados", label: "Encerrados", emoji: "📦", etapas: ["perdido"], dica: "Sem retorno, sem interesse, não contatar ou contato errado." },
] as const;

export const FASE_LABEL: Record<Fase, string> = Object.fromEntries(FASES.map((f) => [f.value, f.label])) as Record<Fase, string>;
export const isFase = (v: string | null | undefined): v is Fase => FASES.some((f) => f.value === v);

/** Fase visível de uma etapa guardada (etapa desconhecida → Aguardando, o início do funil). */
export function faseDaEtapa(stage: string | null | undefined): Fase {
  return FASES.find((f) => (f.etapas as readonly string[]).includes(stage ?? ""))?.value ?? "aguardando";
}

/** Etapas guardadas de uma fase (para filtrar no banco). */
export function etapasDaFase(fase: Fase): Stage[] {
  return [...(FASES.find((f) => f.value === fase)?.etapas ?? [])];
}

export const ETAPAS_AGUARDANDO = etapasDaFase("aguardando");

// ---------------------------------------------------------------------------------------------------------------------
// Encerrados: motivo
// ---------------------------------------------------------------------------------------------------------------------
export type MotivoEncerramento = "sem_retorno" | "sem_interesse" | "nao_contatar" | "contato_errado" | "outro";

export const MOTIVOS_ENCERRAMENTO: readonly { value: MotivoEncerramento; label: string; volta: boolean }[] = [
  { value: "sem_retorno", label: "Sem retorno", volta: true },
  { value: "sem_interesse", label: "Sem interesse", volta: false },
  { value: "nao_contatar", label: "Não contatar", volta: false },
  { value: "contato_errado", label: "Contato errado", volta: false },
  { value: "outro", label: "Outro motivo", volta: false },
] as const;
export const MOTIVO_LABEL: Record<MotivoEncerramento, string> = Object.fromEntries(MOTIVOS_ENCERRAMENTO.map((m) => [m.value, m.label])) as Record<
  MotivoEncerramento,
  string
>;

/**
 * Motivo do encerramento. Os leads encerrados antes do V3 não têm `lost_kind` gravado: o motivo sai do texto (o
 * "não contatar" grava "Não contatar: ..."; o resto vira "Outro motivo"). Fora de "perdido" não há motivo.
 */
export function motivoDoEncerramento(lead: { stage: string; lost_kind?: string | null; lost_reason?: string | null }): MotivoEncerramento | null {
  if (lead.stage !== "perdido") return null;
  if (MOTIVOS_ENCERRAMENTO.some((m) => m.value === lead.lost_kind)) return lead.lost_kind as MotivoEncerramento;
  const r = (lead.lost_reason ?? "").trim().toLowerCase();
  if (r.startsWith("não contatar") || r.startsWith("nao contatar")) return "nao_contatar";
  if (r.startsWith("sem interesse")) return "sem_interesse";
  if (r.startsWith("contato errado")) return "contato_errado";
  return "outro";
}

// ---------------------------------------------------------------------------------------------------------------------
// Prazos (os mesmos do banco: robo_encerrar_sem_retorno e funil_volta_em)
// ---------------------------------------------------------------------------------------------------------------------
export const DIAS_SEM_RETORNO = 21;
export const MESES_VOLTA_PRIMEIRA = 6;
export const MESES_VOLTA_DEPOIS = 18;

const TZ = "America/Sao_Paulo";
const diaFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
/** Data (aaaa-mm-dd) de um instante no fuso de São Paulo. */
export const diaSaoPaulo = (d: Date | string): string => diaFmt.format(typeof d === "string" ? new Date(d) : d);

/** Diferença em dias corridos entre duas datas aaaa-mm-dd. */
export function diasEntre(de: string, ate: string): number {
  return Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86_400_000);
}

/** Soma dias corridos a uma data aaaa-mm-dd. */
export function somarDias(dia: string, n: number): string {
  return new Date(Date.parse(`${dia}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

/** Soma meses a uma data aaaa-mm-dd como o PostgreSQL (31/08 + 6 meses = 28/02). */
export function somarMeses(dia: string, meses: number): string {
  const [a, m, d] = dia.split("-").map(Number);
  const total = a * 12 + (m - 1) + meses;
  const ano = Math.floor(total / 12);
  const mes = (total % 12) + 1;
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  return `${ano}-${String(mes).padStart(2, "0")}-${String(Math.min(d, ultimo)).padStart(2, "0")}`;
}

/** Dia em que o lead que aguarda resposta sai sozinho como "Sem retorno" (21 dias corridos depois do 1º contato). */
export function saiEm(aguardandoDesde: Date | string): string {
  return somarDias(diaSaoPaulo(aguardandoDesde), DIAS_SEM_RETORNO);
}

/** Meses até voltar à fila: 6 no 1º encerramento sem retorno; 18 do 2º em diante. */
export const mesesParaVoltar = (encerramentos: number): number => (encerramentos <= 1 ? MESES_VOLTA_PRIMEIRA : MESES_VOLTA_DEPOIS);

/** Dia (São Paulo) em que o lead encerrado sem retorno pode voltar à fila. */
export function voltaEm(encerramentos: number, encerradoEm: Date | string): string {
  return somarMeses(diaSaoPaulo(encerradoEm), mesesParaVoltar(encerramentos));
}

/** Há quantos dias (corridos, no fuso de SP) — para os cartões ("há 3 dias"). */
export function haQuantosDias(desde: Date | string, agora: Date = new Date()): string {
  const n = Math.max(0, diasEntre(diaSaoPaulo(desde), diaSaoPaulo(agora)));
  return n === 0 ? "hoje" : n === 1 ? "há 1 dia" : `há ${n} dias`;
}

/** dd/mm/aaaa de uma data aaaa-mm-dd. */
export const ddmmaaaa = (dia: string): string => `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}`;

// ---------------------------------------------------------------------------------------------------------------------
// Próximo passo (texto curto do cartão do funil e da ficha)
// ---------------------------------------------------------------------------------------------------------------------
export type LeadParaPasso = {
  stage: string;
  lost_kind?: string | null;
  lost_reason?: string | null;
  next_action_at?: string | null;
  next_action_note?: string | null;
  /** Primeiro contato de saída do ciclo atual, sem resposta (audita.funil_ciclo). */
  aguardando_desde?: string | null;
  respondeu?: boolean | null;
  no_reply_closures?: number | null;
  no_reply_closed_at?: string | null;
};

const dataHora = (iso: string) => {
  const d = new Date(iso);
  const dia = ddmmaaaa(diaSaoPaulo(d));
  const hora = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(d);
  return hora === "09:00" ? dia : `${dia} às ${hora}`;
};

/** O que acontece a seguir com o lead, em uma frase. */
export function proximoPasso(l: LeadParaPasso, agora: Date = new Date()): { texto: string; atrasado: boolean; automatico: boolean } {
  const fase = faseDaEtapa(l.stage);
  const vencido = !!l.next_action_at && new Date(l.next_action_at) <= agora;
  if (fase === "encerrados") {
    const motivo = motivoDoEncerramento(l);
    if (motivo === "sem_retorno" && l.no_reply_closed_at)
      return { texto: `Volta à fila em ${ddmmaaaa(voltaEm(l.no_reply_closures ?? 1, l.no_reply_closed_at))}`, atrasado: false, automatico: true };
    return { texto: motivo ? `Encerrado: ${MOTIVO_LABEL[motivo].toLowerCase()}` : "Encerrado", atrasado: false, automatico: false };
  }
  if (fase === "cliente") return { texto: "Cliente: acompanhar pelas demandas", atrasado: false, automatico: false };
  if (fase === "aguardando" && l.aguardando_desde && !l.respondeu) {
    return { texto: `Aguardando resposta · sai sozinho em ${ddmmaaaa(saiEm(l.aguardando_desde))}`, atrasado: false, automatico: true };
  }
  if (l.next_action_at) {
    const nota = l.next_action_note?.trim() || "Retorno";
    return { texto: `${nota} · ${dataHora(l.next_action_at)}`, atrasado: vencido, automatico: false };
  }
  if (fase === "aguardando") return { texto: "Mandar o primeiro WhatsApp", atrasado: false, automatico: false };
  if (fase === "conversando") return { texto: "Combinar o diagnóstico gratuito", atrasado: false, automatico: false };
  if (fase === "diagnostico") return { texto: "Fazer o diagnóstico e emitir a proposta", atrasado: false, automatico: false };
  return { texto: "Acompanhar o aceite da proposta", atrasado: false, automatico: false };
}

// ---------------------------------------------------------------------------------------------------------------------
// "Alguém respondeu?" — respostas e atalhos de data
// ---------------------------------------------------------------------------------------------------------------------
export type TipoResposta = "interesse" | "diagnostico" | "depois" | "sem_interesse" | "nao_contatar" | "contato_errado";
export const TIPOS_RESPOSTA: readonly TipoResposta[] = ["interesse", "diagnostico", "depois", "sem_interesse", "nao_contatar", "contato_errado"];
export const isTipoResposta = (v: unknown): v is TipoResposta => TIPOS_RESPOSTA.includes(v as TipoResposta);

export const RESPOSTA_OK: Record<TipoResposta, string> = {
  interesse: "💬 Anotado: tem interesse. Ficou em Conversando, com retorno no próximo dia útil.",
  diagnostico: "🎯 Diagnóstico marcado.",
  depois: "📅 Combinado. Te lembro no dia.",
  sem_interesse: "Anotado: sem interesse. Saiu do funil.",
  nao_contatar: "Registrado em \"não contatar\". A empresa não recebe mais contatos.",
  contato_errado: "Anotado: contato errado. Saiu do funil.",
};

/** Atalhos do "Falar depois": 1 semana, 1 mês e 3 meses a partir de hoje (São Paulo). */
export function atalhosFalarDepois(hoje: string): { label: string; dia: string }[] {
  return [
    { label: "1 semana", dia: somarDias(hoje, 7) },
    { label: "1 mês", dia: somarMeses(hoje, 1) },
    { label: "3 meses", dia: somarMeses(hoje, 3) },
  ];
}

/** Instante (ISO) de um dia aaaa-mm-dd e hora hh:mm no fuso de São Paulo (sem horário de verão desde 2019: -03:00). */
export const instanteSaoPaulo = (dia: string, hora = "09:00"): string => new Date(`${dia}T${hora}:00-03:00`).toISOString();
