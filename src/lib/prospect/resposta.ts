/**
 * V3 — "Alguém respondeu?" (docs/ESPEC_V3_FUNIL_GESTAO.md, seção 3.2): o único registro manual do funil. Arquivo puro
 * (usado no servidor e no navegador; testado em tests/unit/v3-funil-resposta.test.ts). O registro em si é
 * audita.funil_resposta (migração 20261227120000_v3_funil.sql), pela sessão de quem registra.
 */
import { faseDaEtapa, haQuantosDias, motivoDoEncerramento, MOTIVO_LABEL, type Fase } from "./fases";
import { OUTCOME_LABEL, type Outcome } from "./labels";
import { companyDisplayName } from "./messages";

/** Lead como aparece na busca do "Alguém respondeu?". */
export type LeadResposta = {
  id: string;
  empresa: string;
  /** "Sorocaba · WhatsApp há 3 dias" */
  detalhe: string;
  fase: Fase;
  /** Saiu "sem retorno" (a resposta reabre a conversa). */
  encerrado: boolean;
  teste: boolean;
  href: string;
};

/** Linha devolvida por audita.funil_buscar. */
export type LinhaBusca = {
  id: string;
  legal_name: string;
  trade_name: string | null;
  stage: string;
  lost_kind: string | null;
  cidade: string | null;
  aguardando_desde: string | null;
  respondeu: boolean | null;
  last_activity_at: string | null;
  is_test: boolean;
};

export function paraLeadResposta(r: LinhaBusca, agora: Date = new Date()): LeadResposta {
  const fase = faseDaEtapa(r.stage);
  const motivo = motivoDoEncerramento(r);
  const quando =
    fase === "encerrados"
      ? `Encerrado: ${motivo ? MOTIVO_LABEL[motivo].toLowerCase() : "sem motivo"}`
      : fase === "aguardando" && r.aguardando_desde
        ? `Contato ${haQuantosDias(r.aguardando_desde, agora)}`
        : fase === "aguardando"
          ? "Ainda sem contato"
          : r.last_activity_at
            ? `Última conversa ${haQuantosDias(r.last_activity_at, agora)}`
            : "";
  return {
    id: r.id,
    empresa: companyDisplayName(r.trade_name, r.legal_name),
    detalhe: [r.cidade, quando].filter(Boolean).join(" · "),
    fase,
    encerrado: fase === "encerrados",
    teste: r.is_test,
    href: `/prospeccao/leads/${r.id}`,
  };
}

/** Os 3 botões grandes e o menu secundário (ordem da tela). */
export const BOTOES_RESPOSTA = [
  { tipo: "interesse", rotulo: "Tem interesse", emoji: "💬" },
  { tipo: "depois", rotulo: "Falar depois", emoji: "📅" },
  { tipo: "sem_interesse", rotulo: "Não tem interesse", emoji: "🙅" },
] as const;
export const OUTRAS_RESPOSTAS = [
  { tipo: "nao_contatar", rotulo: "Pediu para não ser contatado", emoji: "⛔", confirmar: true },
  { tipo: "contato_errado", rotulo: "Contato errado", emoji: "📵", confirmar: false },
] as const;

/** Mensagem de erro do banco em pt-BR (funil_resposta). */
export function erroResposta(code: string | undefined, message = ""): string {
  if (code === "42501") return "Você não tem permissão para isso.";
  if (code === "P0002") return "Esse lead não está mais no funil. Atualize a tela.";
  if (code === "23514" || message.includes("não contatar")) return "Empresa na lista \"não contatar\": o contato está bloqueado.";
  if (message.includes("já é cliente")) return "Esta empresa já é cliente.";
  if (message.includes("data e a hora")) return "Escolha a data e a hora do diagnóstico.";
  if (message.includes("a partir de amanhã")) return "Escolha uma data a partir de amanhã.";
  if (code === "22023") return "Essa resposta não vale para este lead agora. Atualize a tela.";
  return "Não foi possível registrar agora. Tente de novo.";
}

/** "2026-12-30T14:30" (campo datetime-local, hora de São Paulo) → ISO. */
export function dataHoraLocalParaIso(v: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) return null;
  const d = new Date(`${v}:00-03:00`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Rótulo do resultado de uma atividade, incluindo o "não tem interesse" do V3 (fora da lista do formulário antigo). */
export function rotuloResultado(outcome: string | null | undefined): string | null {
  if (!outcome) return null;
  if (outcome === "sem_interesse") return "Respondeu: não tem interesse";
  return OUTCOME_LABEL[outcome as Outcome] ?? outcome;
}
