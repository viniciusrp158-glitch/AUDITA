/**
 * Textos das notificações (docs/ESPEC_APP_CELULAR_E_ROBOS.md, seção 6). Curtos, com emoji, e que CABEM INTEIROS na
 * notificação do iPhone: título até 32 caracteres e texto até 90, contando emoji como 2 (a mesma conta de
 * audita.aviso_tamanho no banco, que recusa o que passar). Regras em audita.robo_criar_aviso e robo_avisos_pendentes:
 * o resumo das 8h sempre sai (fora do limite); os demais, no máximo 3 por dia por pessoa; nenhum push entre 20h e 7h
 * (exceto o teste pedido no app); alertas do guardião da madrugada só depois do resumo. Ao tocar, abre /empresa/hoje.
 * Funções puras: recebem os números já calculados no banco.
 */
import { NOME_DIA, diaDaSemana } from "./tempo";

export const LIMITE_TITULO = 32;
export const LIMITE_TEXTO = 90;
export const MAX_AVISOS_POR_DIA = 3;
export const SILENCIO_INICIO = 20; // 20h
export const SILENCIO_FIM = 7; // 7h

export const URL_HOJE = "/empresa/hoje";
export const URL_PERFIL = "/empresa/perfil";
export const URL_EMAIL = "/empresa/configuracoes/email-prospeccao";

/** Mesmos textos fixos do gatilho audita.notifications_guard (notificação de teste pedida no app). */
export const TITULO_TESTE = "🔔 Notificação de teste";
export const TEXTO_TESTE = "Tudo certo! Os avisos da AUDITA chegam neste aparelho.";

export type TipoAviso = "resumo_dia" | "resumo_fim_semana" | "aprovacao" | "guardiao" | "guardiao_acao" | "semana" | "teste" | "lembrete";

export type Aviso = {
  tipo: TipoAviso;
  titulo: string;
  texto: string;
  /** Endereço ao tocar (sempre dentro de /empresa). */
  url: string;
  /** Número do selo no ícone do app (pendências do dia); null = não mexe no selo. */
  selo: number | null;
  /** Chave para não repetir o mesmo aviso (um por assunto e dia). */
  chave: string;
};

const INVISIVEIS = /[\uFE0F\u200D]/gu;
const PICTOGRAFICOS = /[\u2190-\u21FF\u2300-\u23FF\u2460-\u24FF\u25A0-\u27BF\u2900-\u297F\u2B00-\u2BFF\u{1F000}-\u{1FAFF}]/gu;

/** Tamanho como aparece no iPhone: emoji conta 2; seletor de variação (U+FE0F) e junção (U+200D) não contam. */
export function tamanhoAviso(s: string): number {
  const limpo = s.replace(INVISIVEIS, "");
  return [...limpo].length + (limpo.match(PICTOGRAFICOS)?.length ?? 0);
}

export const cabeTitulo = (s: string) => tamanhoAviso(s) <= LIMITE_TITULO;
export const cabeTexto = (s: string) => tamanhoAviso(s) <= LIMITE_TEXTO;

/** Fora do silêncio (7h às 20h, em São Paulo). */
export const podeNotificar = (horaSP: number) => horaSP >= SILENCIO_FIM && horaSP < SILENCIO_INICIO;

function garantir(a: Aviso): Aviso {
  if (!cabeTitulo(a.titulo) || !cabeTexto(a.texto)) {
    throw new Error(`Aviso maior que a notificação do iPhone: ${a.tipo}`);
  }
  return a;
}

const n999 = (n: number) => Math.max(0, Math.min(999, Math.floor(Number(n) || 0)));
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** "☀️ Bom dia, Vinícius!" — encurta o nome (com …) ou o tira, se não couber. */
export function tituloComNome(prefixo: string, nome: string, sufixo = "!"): string {
  const limpo = (nome ?? "").replace(/[\p{C}]/gu, "").replace(/\s+/g, " ").trim();
  if (!limpo) return `${prefixo}${sufixo}`;
  const cheio = `${prefixo}, ${limpo}${sufixo}`;
  if (cabeTitulo(cheio)) return cheio;
  const letras = [...limpo];
  for (let k = letras.length - 1; k >= 2; k--) {
    const t = `${prefixo}, ${letras.slice(0, k).join("").trimEnd()}…${sufixo}`;
    if (cabeTitulo(t)) return t;
  }
  return `${prefixo}${sufixo}`;
}

/** Dados de audita.robo_resumo_do_dia (jsonb). */
export type ResumoDia = {
  primeiro_nome: string;
  dia: string;
  dia_util: boolean;
  /** 1 = segunda … 7 = domingo (ISO). */
  dia_semana: number;
  feriado: string | null;
  proximo_dia_util: string;
  fila_total: number;
  contatos_prontos: number;
  retornos: number;
  retornos_atrasados: number;
  aprovacoes: number;
  rascunhos: number;
  lembretes: number;
  alertas: number;
  demandas: number;
  propostas: number;
  /** V4: contas do Caixa (a pagar ou a receber) que vencem hoje ou estão atrasadas (só para o administrador). */
  contas?: number;
  contas_atrasadas?: number;
};

/** "Precisa de você": aprovações, rascunhos da Biblioteca, lembretes e alertas do robô que pedem ação. */
export const decisoes = (r: ResumoDia) => n999(r.aprovacoes) + n999(r.rascunhos) + n999(r.lembretes) + n999(r.alertas);
/** Selo do ícone: contatos prontos + retornos + decisões. */
export const pendencias = (r: ResumoDia) => Math.min(999, n999(r.contatos_prontos) + n999(r.retornos) + decisoes(r));

/** Resumo das 8h (todos os dias): dia útil ou fim de semana/feriado. */
export function avisoResumo(r: ResumoDia): Aviso {
  const d = Math.min(999, decisoes(r));
  const ret = n999(r.retornos);
  const base = { url: URL_HOJE, selo: pendencias(r), chave: `resumo:${r.dia}` };
  if (!r.dia_util) {
    const qual = r.feriado ? "feriado" : r.dia_semana === 6 ? "sábado" : r.dia_semana === 7 ? "domingo" : "feriado";
    const proximo = NOME_DIA[diaDaSemana(r.proximo_dia_util)];
    let texto: string;
    const cx = n999(r.contas ?? 0);
    if (!ret && !d && !cx) texto = "Nada urgente hoje. Bom descanso!";
    else {
      const ini = d ? `Sem pressa: ✋ ${plural(d, "decisão sua", "decisões suas")}.` : "Nada urgente hoje.";
      const fim = ret ? ` 🔁 ${plural(ret, "retorno fica", "retornos ficam")} para ${proximo}.` : "";
      const contas = cx ? ` 💰 ${plural(cx, "conta vencendo", "contas vencendo")}.` : "";
      texto = cabeTexto(`${ini}${fim}${contas}`) ? `${ini}${fim}${contas}` : `${ini}${fim}`;
    }
    return garantir({ tipo: "resumo_fim_semana", titulo: tituloComNome(`🌤️ Bom ${qual}`, r.primeiro_nome), texto, ...base });
  }
  const c = n999(r.contatos_prontos);
  const partes = [
    c ? `📲 ${plural(c, "contato pronto", "contatos prontos")}` : "",
    ret ? `🔁 ${plural(ret, "retorno", "retornos")}` : "",
    d ? `✋ ${plural(d, "decisão sua", "decisões suas")}` : "",
    n999(r.contas ?? 0) ? `💰 ${plural(n999(r.contas ?? 0), "conta", "contas")}` : "",
  ].filter(Boolean);
  if (partes.length > 1 && !cabeTexto(`${partes.join(" · ")}.`)) partes.pop();
  let texto: string;
  if (!partes.length) texto = n999(r.fila_total) ? "✅ Fila do dia em dia. Bom trabalho!" : "✅ Nada pendente hoje. Bom trabalho!";
  else {
    texto = `${partes.join(" · ")}. Comece por aqui.`;
    if (!cabeTexto(texto)) texto = `${partes.join(" · ")}.`;
  }
  return garantir({ tipo: "resumo_dia", titulo: tituloComNome("☀️ Bom dia", r.primeiro_nome), texto, ...base });
}

/** Dados de audita.robo_resumo_semana (jsonb). */
export type ResumoSemana = { primeiro_nome: string; contatos: number; respostas: number; diagnosticos: number; dias_uteis: number; meta: number };

/** Sexta, 17h. */
export function avisoSemana(s: ResumoSemana, segunda: string): Aviso {
  const texto = `${plural(n999(s.contatos), "contato", "contatos")} · ${plural(n999(s.respostas), "resposta", "respostas")} · ${plural(
    n999(s.diagnosticos),
    "diagnóstico",
    "diagnósticos",
  )}. Meta: ${n999(s.meta)} contatos.`;
  return garantir({ tipo: "semana", titulo: "📊 Sua semana na AUDITA", texto, url: URL_HOJE, selo: null, chave: `semana:${segunda}` });
}

/** Textos que chegam ao cliente aguardando o OK do Diretor. */
export function avisoAprovacao(canais: string[], chave: string): Aviso {
  const w = canais.includes("whatsapp");
  const e = canais.includes("email");
  const texto =
    w && e
      ? "Os novos textos de WhatsApp e e-mail aguardam seu OK."
      : w
        ? "O novo texto do WhatsApp aguarda seu OK."
        : "Os textos dos e-mails de prospecção aguardam seu OK.";
  return garantir({ tipo: "aprovacao", titulo: "✍️ Aprovação pendente", texto, url: URL_HOJE, selo: null, chave });
}

export type TarefaAviso = "pesquisador" | "fila" | "resumo" | "cadencia" | "semana" | "despachante";
export const NOME_TAREFA: Record<TarefaAviso, string> = {
  pesquisador: "A pesquisa da noite",
  fila: "A fila do dia",
  resumo: "O resumo das 8h",
  cadencia: "O envio dos e-mails",
  semana: "O resumo da semana",
  despachante: "O envio dos avisos",
};
export type MotivoGuardiao = "falhou" | "nao_rodou" | "travada";

/** Guardião, resolvendo sozinho: avisa, mas não pede nada. */
export function avisoGuardiao(tarefa: TarefaAviso, motivo: MotivoGuardiao, dia: string): Aviso {
  const n = NOME_TAREFA[tarefa];
  const texto =
    motivo === "falhou"
      ? `${n} falhou. Já tentei de novo; nada a fazer agora.`
      : motivo === "nao_rodou"
        ? `${n} não rodou no horário. Já estou cuidando; nada a fazer agora.`
        : `${n} parou de responder. Já estou cuidando; nada a fazer agora.`;
  return garantir({ tipo: "guardiao", titulo: "⚠️ Robô com problema", texto, url: URL_HOJE, selo: null, chave: `guardiao:${tarefa}:${dia}` });
}

/** Guardião, precisa do Diretor: as notificações pararam num aparelho (a Apple/Google recusou a inscrição). */
export function avisoPushParou(aparelho: string | null | undefined, dia: string): Aviso {
  const a = (aparelho ?? "").replace(/[^\p{L}\p{N} ]/gu, "").trim().slice(0, 20) || "aparelho";
  let texto = `As notificações pararam no seu ${a}. Toque para reativar.`;
  if (!cabeTexto(texto)) texto = "As notificações pararam num aparelho. Toque para reativar.";
  return garantir({ tipo: "guardiao_acao", titulo: "🛠️ Preciso de você", texto, url: URL_PERFIL, selo: null, chave: `push:${dia}` });
}

export type MotivoEmail = "nao_configurado" | "pausado" | "sem_validacao" | "chave_invalida";
const MOTIVO_EMAIL: Record<MotivoEmail, string> = {
  nao_configurado: "falta configurar o envio",
  pausado: "devoluções acima de 3%",
  sem_validacao: "falta registrar a validação jurídica",
  chave_invalida: "a chave do Brevo não abre no servidor",
};

/** Guardião, precisa do Diretor: há e-mails da cadência devidos, mas o envio está travado. */
/** Semanal: `semana` = segunda-feira da semana (uma entrada por semana na central). */
export function avisoEmailParado(motivo: MotivoEmail, semana: string): Aviso {
  return garantir({
    tipo: "guardiao_acao",
    titulo: "🛠️ Preciso de você",
    texto: `Os e-mails automáticos estão parados: ${MOTIVO_EMAIL[motivo]}.`,
    url: URL_EMAIL,
    selo: null,
    chave: `email:${motivo}:${semana}`,
  });
}
