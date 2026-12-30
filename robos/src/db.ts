/**
 * Acesso ao banco com o papel audita_robo: só as funções robo_* (SECURITY DEFINER), nenhuma tabela direta.
 */
import postgres from "postgres";
import type { Execucao, Tarefa } from "./agenda";
import type { ResultadoPesquisa } from "./pesquisa";
import type { ResumoDia, ResumoSemana, TipoAviso } from "./textos";

export type Sql = postgres.Sql;

export function conectar(url: string): Sql {
  return postgres(url, {
    max: 4,
    idle_timeout: 60,
    connect_timeout: 15,
    connection: { application_name: "audita-robos", timezone: "America/Sao_Paulo" },
    onnotice: () => undefined,
  });
}

export const ping = async (sql: Sql) => (await sql`select 1 as ok`)[0]?.ok === 1;

// Execuções ------------------------------------------------------------------------------------------------------------
export async function iniciar(sql: Sql, tarefa: Tarefa, previsto: Date | null, tentativa: number): Promise<string> {
  const [r] = await sql`select audita.robo_iniciar(${tarefa}, ${previsto}, ${tentativa}) as id`;
  return r.id as string;
}
export async function concluir(sql: Sql, id: string, situacao: "ok" | "falhou" | "pulado", itens: number | null, mensagem: string | null) {
  await sql`select audita.robo_concluir(${id}, ${situacao}, ${itens}, ${mensagem ? mensagem.slice(0, 300) : null})`;
}
export async function encerrarOrfas(sql: Sql): Promise<number> {
  const [r] = await sql`select audita.robo_encerrar_orfas() as n`;
  return Number(r.n);
}
export async function jaExecutou(sql: Sql, tarefa: Tarefa, previsto: Date): Promise<boolean> {
  const [r] = await sql`select audita.robo_ja_executou(${tarefa}, ${previsto}) as j`;
  return Boolean(r.j);
}

// Pesquisa e fila ----------------------------------------------------------------------------------------------------
export type Candidato = { cnpj: string; email: string; dominio: string; empresa: string; tentativas: number };
export const candidatosPesquisa = (sql: Sql, qtd: number) => sql<Candidato[]>`select * from audita.robo_candidatos_pesquisa(${qtd})`;

export async function registrarPesquisa(sql: Sql, cnpj: string, r: ResultadoPesquisa, teste: boolean) {
  await sql`select audita.robo_registrar_pesquisa(${cnpj}, ${r.situacao}, ${r.site}, ${r.whatsapp}, ${r.celular}, ${r.evidencia}, ${r.email}, ${r.erro ? r.erro.slice(0, 300) : null}, ${teste})`;
}
export async function contatosProntos(sql: Sql): Promise<number> {
  const [r] = await sql`select audita.robo_contatos_prontos() as n`;
  return Number(r.n);
}
export async function montarFila(sql: Sql, dia: string, qtd: number, teste: boolean): Promise<number> {
  const [r] = await sql`select audita.robo_montar_fila(${dia}::date, ${qtd}, ${teste}) as n`;
  return Number(r.n);
}
/** V3: encerra como "Sem retorno" quem aguarda resposta há 21 dias corridos (idempotente; nada no silêncio). */
export async function encerrarSemRetorno(sql: Sql, agora: Date, teste: boolean): Promise<number> {
  const [r] = await sql`select audita.robo_encerrar_sem_retorno(${agora}, ${teste}) as n`;
  return Number(r.n);
}

// Pessoas, resumos e avisos ------------------------------------------------------------------------------------------
/** mestre = mestre ou comestre (alertas do guardião); diretor = só o usuário mestre (resumos das 8h e da semana). */
export type Destinatario = { usuario: string; primeiro_nome: string; mestre: boolean; inscricoes: number; aparelho: string | null; diretor: boolean };
export const destinatarios = (sql: Sql, teste: boolean) => sql<Destinatario[]>`select * from audita.robo_destinatarios(${teste})`;

/** V4: cria as contas do mês das recorrentes do Caixa (até 40 dias à frente). */
export async function caixaGerar(sql: Sql, dia: string): Promise<number> {
  const [r] = await sql`select audita.robo_caixa_gerar(${dia}::date) as n`;
  return Number(r?.n ?? 0);
}
export async function resumoDoDia(sql: Sql, usuario: string, dia: string, teste: boolean): Promise<ResumoDia | null> {
  const [r] = await sql`select audita.robo_resumo_do_dia(${usuario}, ${dia}::date, ${teste}) as r`;
  return (r?.r ?? null) as ResumoDia | null;
}
export async function resumoSemana(sql: Sql, usuario: string, segunda: string, teste: boolean): Promise<ResumoSemana> {
  const [r] = await sql`select audita.robo_resumo_semana(${usuario}, ${segunda}::date, ${teste}) as r`;
  return r.r as ResumoSemana;
}
export async function criarAviso(
  sql: Sql,
  a: { usuario: string; tipo: TipoAviso; titulo: string; texto: string; url: string; selo: number | null; chave: string },
  agora: Date,
  teste: boolean,
  /** false = só na central, sem push */
  push = true,
): Promise<string> {
  const [r] = await sql`select audita.robo_criar_aviso(${a.usuario}, ${a.tipo}, ${a.titulo}, ${a.texto}, ${a.url}, ${a.selo}, ${a.chave}, ${agora}, ${teste}, ${push}) as id`;
  return r.id as string;
}

export type Pendente = {
  aviso: string;
  inscricao: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  titulo: string;
  texto: string;
  url: string;
  tag: string;
  selo: number | null;
  tentativas: number;
};
export const avisosPendentes = (sql: Sql, agora: Date, limite = 50) => sql<Pendente[]>`select * from audita.robo_avisos_pendentes(${agora}, ${limite})`;
export async function registrarPush(sql: Sql, aviso: string, inscricao: string, codigo: number, erro: string | null) {
  await sql`select audita.robo_registrar_push(${aviso}, ${inscricao}, ${codigo}, ${erro ? erro.slice(0, 300) : null})`;
}
export async function concluirAviso(sql: Sql, aviso: string, entregues: number) {
  await sql`select audita.robo_concluir_aviso(${aviso}, ${entregues})`;
}

// E-mail ---------------------------------------------------------------------------------------------------------------
export type EmailConfig = {
  sender_name: string | null;
  sender_email: string;
  reply_to: string;
  api_key_cipher: string | null;
  configured: boolean;
  batch_allowed: boolean;
  daily_limit: number;
  sent_today: number;
  paused: boolean;
};
export async function emailConfig(sql: Sql): Promise<EmailConfig | null> {
  const [r] = await sql<EmailConfig[]>`select * from audita.robo_email_config()`;
  return r ?? null;
}
export async function marcarDevolucoes(sql: Sql, ids: string[]): Promise<number> {
  if (!ids.length) return 0;
  const [r] = await sql`select audita.robo_marcar_devolucoes(${ids}::text[]) as n`;
  return Number(r.n);
}
export type EmailDevido = {
  cadencia: string;
  lead_id: string;
  cnpj: string;
  email: string;
  passo: "D2" | "D7" | "D14";
  razao_social: string;
  nome_fantasia: string | null;
  nicho: string | null;
  modelo: string;
  assunto: string;
  corpo: string;
};
export const cadenciaDevida = (sql: Sql, agora: Date) => sql<EmailDevido[]>`select * from audita.robo_cadencia_devida(${agora})`;
/** Versão do texto aprovado usado no e-mail (null se não achar: sai sem o panfleto). */
export async function versaoModelo(sql: Sql, modelo: string): Promise<number | null> {
  const [r] = await sql`select audita.robo_modelo_versao(${modelo}::uuid) as v`;
  return r?.v == null ? null : Number(r.v);
}
export async function registrarEnvio(
  sql: Sql,
  v: { cadencia: string; situacao: "enviado" | "simulado" | "falhou"; token: string; assunto: string; providerId: string | null; erro: string | null; modelo: string },
  teste: boolean,
) {
  await sql`select audita.robo_registrar_envio(${v.cadencia}, ${v.situacao}, ${v.token}, ${v.assunto}, ${v.providerId}, ${v.erro ? v.erro.slice(0, 300) : null}, ${v.modelo}, ${teste})`;
}

// Saúde ----------------------------------------------------------------------------------------------------------------
export type Saude = {
  execucoes: Execucao[];
  inscricoes_recusadas: { usuario: string; aparelho: string | null; quando: string }[];
  aprovacoes: { ids: string[]; canais: string[] };
  cadencia: { devidos: number; configurado: boolean; pausado: boolean; lote_liberado: boolean };
  contatos_prontos: number;
};
export async function saude(sql: Sql): Promise<Saude> {
  const [r] = await sql`select audita.robo_saude() as s`;
  return r.s as Saude;
}
