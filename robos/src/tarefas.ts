/**
 * As tarefas do robô. Cada uma devolve a situação para audita.robot_runs (ok, falhou, pulado), o número de itens e uma
 * mensagem curta. Nada aqui dispara WhatsApp: o robô só prepara a fila; quem envia é a pessoa, pelo app.
 */
import { createHash, randomBytes } from "node:crypto";
import { avaliarGuardiao, type TarefaAgendada } from "./agenda";
import { devolucoesRecentes, enviarEmail } from "./brevo";
import { abrirSegredo } from "./cifra";
import type { Config } from "./config";
import * as db from "./db";
import { montarEmailCadencia, primeiroNomeRemetente } from "./modelos-email";
import { emParalelo, pesquisarSite } from "./pesquisa";
import { enviarPush } from "./push";
import { dominioDoEmail } from "./site";
import { diaDaSemana, diaSP, segundaDaSemana } from "./tempo";
import { avisoAprovacao, avisoEmailParado, avisoGuardiao, avisoPushParou, avisoResumo, avisoSemana, type MotivoEmail, type TarefaAviso } from "./textos";

export type Contexto = { sql: db.Sql; cfg: Config; agora: () => Date; log: (msg: string) => void };
export type Resultado = { situacao: "ok" | "falhou" | "pulado"; itens: number | null; mensagem: string | null };

const teste = (ctx: Contexto) => !ctx.cfg.producao;
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** "1 contato", "2 contatos" */
export const qtd = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** Contatos prontos que bastam: o pesquisador para ao chegar aqui (3 dias de fila). */
export const META_CONTATOS_PRONTOS = 60;
const LOTE_PESQUISA = 20;
const SITES_AO_MESMO_TEMPO = 4;

/** Pesquisador: madrugada, até `ate` ou até haver 60 contatos prontos. */
export async function pesquisador(ctx: Contexto, ate: Date): Promise<Resultado> {
  let pesquisadas = 0;
  let encontrados = 0;
  let prontos = await db.contatosProntos(ctx.sql);
  if (prontos >= META_CONTATOS_PRONTOS) return { situacao: "pulado", itens: 0, mensagem: `Já há ${qtd(prontos, "contato pronto", "contatos prontos")}` };
  while (ctx.agora() < ate && prontos < META_CONTATOS_PRONTOS) {
    const lote = await db.candidatosPesquisa(ctx.sql, LOTE_PESQUISA);
    if (!lote.length) break;
    await emParalelo([...lote], SITES_AO_MESMO_TEMPO, async (c) => {
      if (ctx.agora() >= ate) return;
      const dominio = dominioDoEmail(c.email);
      const r = dominio
        ? await pesquisarSite(dominio)
        : { situacao: "sem_site" as const, site: null, whatsapp: null, celular: null, evidencia: null, email: null, erro: "E-mail sem domínio próprio" };
      await db.registrarPesquisa(ctx.sql, c.cnpj, r, teste(ctx));
      pesquisadas += 1;
      if (r.situacao === "encontrado") encontrados += 1;
    });
    prontos = await db.contatosProntos(ctx.sql);
  }
  return { situacao: "ok", itens: pesquisadas, mensagem: `${qtd(pesquisadas, "empresa pesquisada", "empresas pesquisadas")} · ${encontrados} com WhatsApp no site · ${qtd(prontos, "contato pronto", "contatos prontos")}` };
}

/** Fila do dia (dias úteis, 7h30): até 20 contatos. */
export async function fila(ctx: Contexto): Promise<Resultado> {
  const dia = diaSP(ctx.agora());
  const n = await db.montarFila(ctx.sql, dia, 20, teste(ctx));
  return { situacao: "ok", itens: n, mensagem: n ? `${qtd(n, "contato", "contatos")} na fila de hoje` : "Sem contatos prontos para a fila de hoje" };
}

/**
 * Funil sem manutenção (V3, todos os dias a partir das 7h): quem recebeu o contato e não respondeu em 21 dias sai
 * sozinho como "Sem retorno" (volta à fila depois de 6 meses; do 2º encerramento em diante, de 18 meses).
 */
export async function funil(ctx: Contexto): Promise<Resultado> {
  const n = await db.encerrarSemRetorno(ctx.sql, ctx.agora(), teste(ctx));
  return { situacao: "ok", itens: n, mensagem: n ? `${qtd(n, "lead saiu", "leads saíram")} sem retorno (21 dias)` : "Nenhum lead com 21 dias sem resposta" };
}

/** Resumo das 8h (todos os dias), só para o Diretor (usuário mestre; decisão do Diretor em 12/2026). */
export async function resumo(ctx: Contexto): Promise<Resultado> {
  const agora = ctx.agora();
  const dia = diaSP(agora);
  // V4: antes do resumo, as recorrentes do Caixa geram as contas do mês (o resumo avisa as que vencem hoje)
  const contas = await db.caixaGerar(ctx.sql, dia);
  let n = 0;
  for (const d of (await db.destinatarios(ctx.sql, teste(ctx))).filter((x) => x.diretor)) {
    const r = await db.resumoDoDia(ctx.sql, d.usuario, dia, teste(ctx));
    if (!r) continue;
    await db.criarAviso(ctx.sql, { usuario: d.usuario, ...avisoResumo(r) }, agora, teste(ctx));
    n += 1;
  }
  return { situacao: "ok", itens: n, mensagem: `${qtd(n, "resumo criado", "resumos criados")}${contas ? ` · ${qtd(contas, "conta gerada", "contas geradas")}` : ""}` };
}

/** Resumo da semana (sexta, 17h), só para o Diretor. */
export async function semana(ctx: Contexto): Promise<Resultado> {
  const agora = ctx.agora();
  const segunda = segundaDaSemana(diaSP(agora));
  let n = 0;
  for (const d of (await db.destinatarios(ctx.sql, teste(ctx))).filter((x) => x.diretor)) {
    const s = await db.resumoSemana(ctx.sql, d.usuario, segunda, teste(ctx));
    await db.criarAviso(ctx.sql, { usuario: d.usuario, ...avisoSemana(s, segunda) }, agora, teste(ctx));
    n += 1;
  }
  return { situacao: "ok", itens: n, mensagem: `${qtd(n, "resumo da semana criado", "resumos da semana criados")}` };
}

export const ERRO_CHAVE = "A chave do Brevo não abre no servidor";

/** Cadência de e-mails (dias úteis, 9h–11h): só textos aprovados; fora da produção, só simula. */
export async function cadencia(ctx: Contexto, ate: Date): Promise<Resultado> {
  const conf = await db.emailConfig(ctx.sql);
  if (!conf?.configured || !conf.api_key_cipher || !conf.sender_name) {
    await db.cadenciaDevida(ctx.sql, ctx.agora()); // mantém a programação e os cancelamentos em dia
    return { situacao: "pulado", itens: 0, mensagem: "E-mail da prospecção não configurado" };
  }
  let chave: string | null = null;
  if (ctx.cfg.producao) {
    if (!ctx.cfg.segredos) return { situacao: "falhou", itens: 0, mensagem: ERRO_CHAVE };
    try {
      chave = abrirSegredo(conf.api_key_cipher, ctx.cfg.segredos);
    } catch {
      return { situacao: "falhou", itens: 0, mensagem: ERRO_CHAVE };
    }
    await db.marcarDevolucoes(ctx.sql, await devolucoesRecentes(chave)); // a pausa por devolução considera o que voltou
  }
  const devidos = await db.cadenciaDevida(ctx.sql, ctx.agora());
  const nome = primeiroNomeRemetente(conf.sender_name);
  let enviados = 0;
  let falhas = 0;
  const versoes = new Map<string, number | null>(); // versão de cada texto, uma consulta por texto
  for (const e of devidos) {
    if (ctx.agora() >= ate) break;
    const token = randomBytes(24).toString("hex");
    let situacao: "enviado" | "simulado" | "falhou" = "simulado";
    let providerId: string | null = null;
    let erro: string | null = null;
    let assunto = e.assunto;
    try {
      if (!versoes.has(e.modelo)) versoes.set(e.modelo, await db.versaoModelo(ctx.sql, e.modelo));
      const m = montarEmailCadencia({ assunto: e.assunto, corpo: e.corpo, token, versao: versoes.get(e.modelo), campos: { nome, razaoSocial: e.razao_social, nomeFantasia: e.nome_fantasia, nicho: e.nicho } });
      assunto = m.assunto;
      if (chave) {
        const r = await enviarEmail(
          { nome: conf.sender_name, email: conf.sender_email, responderPara: conf.reply_to, chave },
          { para: e.email, assunto: m.assunto, html: m.html, texto: m.texto, cabecalhos: m.cabecalhos },
        );
        if (r.ok) {
          situacao = "enviado";
          providerId = r.id;
        } else {
          situacao = "falhou";
          erro = r.erro;
        }
      }
    } catch (x) {
      situacao = "falhou";
      erro = String((x as Error).message ?? x).slice(0, 300);
    }
    await db.registrarEnvio(ctx.sql, { cadencia: e.cadencia, situacao, token, assunto, providerId, erro, modelo: e.modelo }, teste(ctx));
    if (situacao === "falhou") falhas += 1;
    else enviados += 1;
    await espera(1500);
  }
  const verbo = ctx.cfg.producao ? (enviados === 1 ? "enviado" : "enviados") : enviados === 1 ? "simulado" : "simulados";
  if (falhas && !enviados) return { situacao: "falhou", itens: 0, mensagem: `${qtd(falhas, "e-mail recusado", "e-mails recusados")} pelo Brevo` };
  return { situacao: "ok", itens: enviados, mensagem: `${enviados} ${enviados === 1 ? "e-mail" : "e-mails"} ${verbo}${falhas ? ` · ${qtd(falhas, "falhou", "falharam")}` : ""}` };
}

/** Avisos pendentes → push para cada aparelho ativo; inscrição recusada (404/410) é desativada. */
export async function despachante(ctx: Contexto): Promise<{ avisos: number; entregas: number; falhas: number }> {
  if (!ctx.cfg.vapid) throw new Error("Chaves VAPID ausentes: notificações não podem ser enviadas");
  const pendentes = await db.avisosPendentes(ctx.sql, ctx.agora(), 50);
  const porAviso = new Map<string, db.Pendente[]>();
  for (const p of pendentes) porAviso.set(p.aviso, [...(porAviso.get(p.aviso) ?? []), p]);
  let entregas = 0;
  let falhas = 0;
  for (const [aviso, lista] of porAviso) {
    let entregues = 0;
    for (const p of lista) {
      const r = await enviarPush(p, { title: p.titulo, body: p.texto, url: p.url, tag: p.tag, badge: p.selo, id: p.aviso });
      await db.registrarPush(ctx.sql, aviso, p.inscricao, r.codigo, r.erro);
      if (r.codigo >= 200 && r.codigo < 300) entregues += 1;
      else falhas += 1;
    }
    await db.concluirAviso(ctx.sql, aviso, entregues);
    entregas += entregues;
  }
  return { avisos: porAviso.size, entregas, falhas };
}

type AvisoSemUsuario = Omit<Parameters<typeof db.criarAviso>[1], "usuario">;
const hash = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 16);

/**
 * Guardião (a cada 15 min): tenta de novo o que falhou (até 2 vezes), roda o que não rodou e avisa o Diretor
 * (no máximo 1 alerta por problema por dia). Também avisa quando precisa dele: notificações recusadas num aparelho,
 * textos aguardando aprovação e e-mails da cadência parados.
 */
export async function guardiao(ctx: Contexto, repetir: (tarefa: TarefaAgendada, previsto: Date, tentativa: number) => void): Promise<Resultado> {
  const agora = ctx.agora();
  const dia = diaSP(agora);
  const s = await db.saude(ctx.sql);
  const pessoas = await db.destinatarios(ctx.sql, teste(ctx));
  const mestres = pessoas.filter((p) => p.mestre);
  const avisar = async (usuarios: { usuario: string }[], a: AvisoSemUsuario, push = true) => {
    for (const u of usuarios) await db.criarAviso(ctx.sql, { usuario: u.usuario, ...a }, agora, teste(ctx), push);
  };
  let acoes = 0;
  for (const acao of avaliarGuardiao(agora, s.execucoes)) {
    acoes += 1;
    if (acao.tipo === "repetir") repetir(acao.tarefa, acao.previsto, acao.tentativa);
    else await avisar(mestres, avisoGuardiao(acao.tarefa as TarefaAviso, acao.motivo, dia));
  }
  // Notificações recusadas pelo serviço (Apple/Google): pede para reativar no aparelho
  const ativos = new Set(pessoas.map((p) => p.usuario));
  for (const r of s.inscricoes_recusadas) {
    if (!ativos.has(r.usuario)) continue;
    await avisar([r], avisoPushParou(r.aparelho, dia));
    acoes += 1;
  }
  // Textos que chegam ao cliente aguardando o OK do Diretor (um aviso por conjunto de textos)
  if (s.aprovacoes.ids.length) {
    await avisar(mestres, avisoAprovacao(s.aprovacoes.canais, `aprovacao:${hash([...s.aprovacoes.ids].sort().join(","))}`));
  }
  // E-mails da cadência devidos, mas o envio está travado
  if (s.cadencia.devidos > 0) {
    const ultimaCadencia = s.execucoes.filter((e) => e.tarefa === "cadencia").sort((a, b) => b.inicio.localeCompare(a.inicio))[0];
    const motivo: MotivoEmail | null = !s.cadencia.configurado
      ? "nao_configurado"
      : s.cadencia.pausado
        ? "pausado"
        : !s.cadencia.lote_liberado
          ? "sem_validacao"
          : ultimaCadencia?.situacao === "falhou" && ultimaCadencia.mensagem === ERRO_CHAVE
            ? "chave_invalida"
            : null;
    // Um aviso por semana na central; push só às segundas-feiras (o Diretor quer poucas notificações)
    if (motivo) await avisar(mestres, avisoEmailParado(motivo, segundaDaSemana(dia)), diaDaSemana(dia) === 1);
  }
  return { situacao: "ok", itens: acoes, mensagem: acoes ? qtd(acoes, "providência", "providências") : "Tudo em ordem" };
}
