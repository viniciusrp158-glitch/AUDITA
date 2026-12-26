/**
 * Tela Hoje (`/hoje`, abre pela notificação das 8h) — tipos da camada de dados (src/lib/hoje). O agente App monta a
 * tela com `getHoje()` (queries.ts) e as ações de actions.ts; tudo pela sessão do usuário (RLS).
 * Datas em "AAAA-MM-DD" (dia de São Paulo); instantes em ISO 8601 (UTC). Os textos já vêm prontos em pt-BR.
 */
import type { LeadResposta } from "@/lib/prospect/resposta";

/** Resultado de um contato da fila, marcado em um toque. */
export type SituacaoContato = "pendente" | "enviado" | "sem_whatsapp" | "pulado" | "nao_contatar" | "respondeu" | "quer_diagnostico";
/** O que o usuário pode marcar (hoje_marcar). "pendente" é só o estado inicial. */
export type MarcacaoContato = Exclude<SituacaoContato, "pendente">;

export const ROTULO_SITUACAO: Record<SituacaoContato, string> = {
  pendente: "A fazer",
  enviado: "✅ Enviei",
  sem_whatsapp: "🚫 Sem WhatsApp",
  pulado: "⏭️ Pulei",
  nao_contatar: "⛔ Não contatar",
  respondeu: "💬 Respondeu",
  quer_diagnostico: "🎯 Quer o diagnóstico",
};

/** Meta diária de contatos (a mesma da prospecção: DAILY_GOAL). */
export const META_DIA = 20;

/**
 * Envios reais (decisão do Diretor, 26/12/2026): só estes contam na meta de 20 ("x de 20"). "Sem WhatsApp" não conta
 * (e abre uma vaga: outra empresa entra na fila) e "pulado" ainda está por fazer.
 */
export const ENVIOS_REAIS = ["enviado", "respondeu", "quer_diagnostico", "nao_contatar"] as const satisfies readonly SituacaoContato[];
export const envioReal = (s: SituacaoContato) => (ENVIOS_REAIS as readonly SituacaoContato[]).includes(s);

/** Números do topo da tela (anel "x de 20") e do selo da aba Hoje. */
export type HojeResumo = {
  dia: string;
  diaUtil: boolean;
  /** Nome do feriado nacional, quando houver. */
  feriado: string | null;
  proximoDiaUtil: string;
  /** Contatos na fila de hoje, sem os números sem WhatsApp (as reposições ocupam as vagas). */
  filaTotal: number;
  /** Envios reais de hoje (ENVIOS_REAIS): o "x" do anel "x de 20". */
  feitos: number;
  /** Ainda por fazer (pendente; "pulado" volta para o fim). */
  pendentes: number;
  meta: number;
  retornos: number;
  retornosAtrasados: number;
  /** Itens de "Precisa de você". */
  decisoes: number;
  /** Número do selo (aba Hoje / ícone do app): pendentes + retornos + decisões, até 999. */
  selo: number;
};

/** Um contato da fila do dia (modo contato a contato). */
export type ContatoFila = {
  id: string;
  posicao: number;
  leadId: string;
  /** Nome como se fala ("Metalúrgica Alfa", sem LTDA). */
  empresa: string;
  razaoSocial: string;
  /** Rótulo curto: Indústria, Construção, Logística, Oficina, Posto, Resíduos. */
  segmento: string;
  cidade: string;
  /** Por que foi escolhida (frase curta). */
  motivo: string;
  motivos: string[];
  grupo: "quente" | "morno";
  /** 55 + DDD + número. */
  whatsapp: string;
  /** "(15) 99689-1049". */
  telefone: string;
  celular: boolean;
  /** Página do site da empresa onde o WhatsApp está publicado. */
  evidencia: string;
  situacao: SituacaoContato;
  marcadoEm: string | null;
  /** Mensagem pronta (texto aprovado pelo Diretor ou o padrão dele). */
  mensagem: string;
  /** Link oficial wa.me com a mensagem (quem envia é o usuário, no WhatsApp dele). */
  linkWhatsapp: string;
  /** Código do texto usado: "whatsapp_diagnostico_v<N>" ou "whatsapp_padrao_diretor". */
  modelo: string;
  /** Ficha do lead. */
  href: string;
  teste: boolean;
  /** Reposição: id do item marcado "sem WhatsApp" que este substitui (null = veio na fila do robô). */
  substitui?: string | null;
};

/**
 * Retorno combinado que precisa da pessoa (V3): respondeu com interesse, "falar depois" vencido e diagnóstico do dia
 * (audita.funil_retornos). Quem só aguarda resposta não entra (sai sozinho em 21 dias).
 */
export type Retorno = {
  leadId: string;
  href: string;
  empresa: string;
  detalhe: string;
  quando: string;
  atrasado: boolean;
  telefone: string | null;
  whatsapp: string | null;
};

/** Item de "✋ Precisa de você". */
export type PrecisaDeVoce =
  | { tipo: "texto"; id: string; titulo: string; detalhe: string; href: string; texto: TextoParaAprovar }
  | { tipo: "documento"; id: string; titulo: string; detalhe: string; href: string }
  | { tipo: "lembrete"; id: string; titulo: string; detalhe: string; href: string | null; atrasado: boolean }
  | { tipo: "robo"; id: string; titulo: string; detalhe: string; href: string };

/** Texto de prospecção aguardando o OK do Diretor (WhatsApp ou e-mail D2/D7/D14). */
export type TextoParaAprovar = {
  id: string;
  codigo: "whatsapp_diagnostico" | "email_d2" | "email_d7" | "email_d14";
  canal: "whatsapp" | "email";
  passo: "D2" | "D7" | "D14" | null;
  versao: number;
  assunto: string | null;
  corpo: string;
  observacao: string | null;
  /** Exemplo preenchido com uma empresa fictícia, para ler como o cliente vai ver. */
  exemplo: string;
  criadoEm: string;
};

/** Item resumido de Demandas e Propostas (vem do "Meu dia" do Início). */
export type ItemDia = { href: string; titulo: string; detalhe: string; quando: string; atrasado: boolean };

/** O único cartão "Por onde começar" (a próxima ação). */
export type Comecar = {
  tipo: "retornos_atrasados" | "contatos" | "retornos" | "decisoes" | "demandas" | "propostas" | "folga" | "tudo_em_dia";
  emoji: string;
  titulo: string;
  detalhe: string;
  /** Rótulo do botão. */
  acao: string;
  /** Destino do botão; "#fila", "#retornos", "#precisa" e "#dia" são âncoras da própria tela. */
  href: string;
};

/** Rodapé "🤖 Robôs em dia · última pesquisa 05h12". */
export type SaudeRobos = {
  situacao: "em_dia" | "atencao" | "sem_dados";
  texto: string;
  tarefas: { tarefa: string; nome: string; situacao: string; fim: string | null; ultimoOk: string | null; mensagem: string | null }[];
};

export type Hoje = {
  resumo: HojeResumo;
  comecar: Comecar;
  fila: ContatoFila[];
  /** Próximo contato a fazer (primeiro pendente; depois os pulados). */
  proximo: ContatoFila | null;
  retornos: Retorno[];
  retornosTotal: number;
  /** "Alguém respondeu?": os últimos contatados que aguardam resposta (audita.funil_buscar sem termo). */
  respostas: LeadResposta[];
  precisaDeVoce: PrecisaDeVoce[];
  demandas: ItemDia[];
  demandasTotal: number;
  propostas: ItemDia[];
  propostasTotal: number;
  /** Só para administradores (as execuções do robô são visíveis só para eles); null para os demais. */
  robos: SaudeRobos | null;
  /** Inclui dados de teste (desenvolvimento). */
  incluiTeste: boolean;
};

/** Resposta das ações (server actions) da tela Hoje. */
export type AcaoHoje = { ok: true; mensagem: string; proximo?: string | null; feitos?: number; total?: number } | { ok: false; erro: string };
