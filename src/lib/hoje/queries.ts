/**
 * Tela Hoje — consultas (só leitura, pela RLS do usuário). Uma chamada monta tudo o que a tela mostra:
 * resumo e anel "x de 20", "Por onde começar", fila do dia com mensagem pronta, retornos, "Precisa de você" (textos
 * para aprovar, rascunhos da Biblioteca, lembretes e avisos do robô), demandas e propostas (do "Meu dia" do Início) e
 * a saúde dos robôs (só administradores).
 */
import "server-only";
import { getAppUser } from "@/lib/auth";
import { BASE_PATH } from "@/lib/base-path";
import { isProduction } from "@/lib/env";
import { todaySaoPaulo } from "@/lib/format";
import { getMyDay, type RetornoFunil } from "@/lib/indicators/meu-dia";
import { FASE_LABEL, faseDaEtapa } from "@/lib/prospect/fases";
import { isMobile } from "@/lib/prospect/labels";
import { companyDisplayName } from "@/lib/prospect/messages";
import { paraLeadResposta, type LinhaBusca } from "@/lib/prospect/resposta";
import { createClient } from "@/lib/supabase/server";
import { textosPendentes, type LinhaTexto } from "./textos";
import { calcularSelo, porOndeComecar, saudeRobos, type ExecucaoRobo } from "./comecar";
import { exemploTexto, linkWhatsapp, mensagemWhatsapp, telefoneLegivel, type ModeloWhatsapp } from "./mensagem";
import { envioReal, META_DIA, type ContatoFila, type Hoje, type HojeResumo, type PrecisaDeVoce, type Retorno, type SituacaoContato, type TextoParaAprovar } from "./types";

/** Linha de audita.funil_retornos (V3: só o que precisa da pessoa; quem só aguarda resposta não entra). */
type LinhaRetorno = {
  id: string;
  legal_name: string;
  trade_name: string | null;
  stage: string;
  next_action_at: string;
  next_action_note: string | null;
  phone_confirmed: string | null;
  whatsapp_confirmed: string | null;
};
/** Retornos mostrados no bloco (o total vai no contador). */
const RETORNOS_LISTA = 6;

function paraRetorno(l: LinhaRetorno, inicioHoje: number): Retorno {
  return {
    leadId: l.id,
    href: `/prospeccao/leads/${l.id}`,
    empresa: companyDisplayName(l.trade_name, l.legal_name),
    detalhe: l.next_action_note || FASE_LABEL[faseDaEtapa(l.stage)],
    quando: l.next_action_at,
    atrasado: new Date(l.next_action_at).getTime() < inicioHoje,
    telefone: l.phone_confirmed,
    whatsapp: l.whatsapp_confirmed ?? (isMobile(l.phone_confirmed) ? l.phone_confirmed : null),
  };
}

const NOME_TEXTO: Record<TextoParaAprovar["codigo"], string> = {
  whatsapp_diagnostico: "WhatsApp do diagnóstico gratuito",
  email_d2: "E-mail de 2 dias depois",
  email_d7: "E-mail de 7 dias depois",
  email_d14: "E-mail de 14 dias depois (último)",
};

const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const ddmm = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
/** "/empresa/perfil" → "/perfil" (o <Link> do Next já põe o prefixo). */
const semBase = (url: string) => (url.startsWith(`${BASE_PATH}/`) ? url.slice(BASE_PATH.length) : url === BASE_PATH ? "/" : url);

/**
 * Tudo da tela Hoje. `today` no formato AAAA-MM-DD (São Paulo). `includeTest`: dados de teste entram por padrão só no
 * desenvolvimento (como no Início). Lança erro se não houver sessão válida (a página chama requireAppUser antes).
 */
export async function getHoje(today: string = todaySaoPaulo(), includeTest: boolean = !isProduction): Promise<Hoje> {
  const user = await getAppUser();
  if (!user) throw new Error("Sessão expirada");
  const supabase = await createClient();
  const admin = user.role === "admin";
  const mestre = user.isMaster;
  const inicioHoje = `${today}T03:00:00Z`; // 00h em São Paulo (UTC−3, sem horário de verão desde 2019)
  const semanaPassada = new Date(Date.now() - 7 * 864e5).toISOString();
  const ano = Number(today.slice(0, 4));

  let filaQ = supabase
    .from("daily_queue")
    .select("id, position, lead_id, legal_name, trade_name, niche_code, segment, city, reason, reasons, group_code, whatsapp, whatsapp_mobile, evidence_url, status, marked_at, is_test, replaces_id")
    .eq("day", today)
    .order("position");
  let textosQ = supabase
    .from("message_templates")
    .select("id, code, channel, step, version, subject, body, notes, status, created_at, is_test")
    .in("status", mestre ? ["aprovado", "aguardando_aprovacao"] : ["aprovado"])
    .order("code")
    .order("version");
  if (!includeTest) {
    filaQ = filaQ.eq("is_test", false);
    textosQ = textosQ.eq("is_test", false);
  }
  const vazio = Promise.resolve({ data: [] as never[], error: null });

  const fimHoje = `${addDays(today, 1)}T03:00:00Z`;
  // Retornos consultados uma vez só: a lista (até 500), o total e os atrasados; o Meu dia aproveita o mesmo resultado
  const retornosP = Promise.all([
    supabase.rpc("funil_retornos", { p_ate: fimHoje, p_teste: includeTest }),
    supabase.rpc("funil_retornos_contar", { p_ate: fimHoje, p_teste: includeTest }),
    supabase.rpc("funil_retornos_contar", { p_ate: inicioHoje, p_teste: includeTest }),
  ]);
  const retornosMeuDia = retornosP.then(([l, t]) => {
    const linhas = (l.data ?? []) as RetornoFunil[];
    return { linhas, total: typeof t.data === "number" ? t.data : linhas.length };
  });
  const [[retornosR, totalR, atrasadosR], fila, respostasR, textos, meuDia, rascunhos, lembretes, alertas, proximo, feriados, robos] = await Promise.all([
    retornosP,
    filaQ,
    supabase.rpc("funil_buscar", { p_termo: null, p_limite: 8, p_teste: includeTest }),
    textosQ,
    getMyDay(today, includeTest, retornosMeuDia),
    mestre
      ? supabase.from("library_revisions").select("id, revision, document_id, created_at, library_documents(doc_code, title)").eq("status", "rascunho").order("created_at")
      : vazio,
    supabase.from("reminders").select("id, due_on, title, detail, url").eq("status", "ativo").is("done_at", null).lte("due_on", today).order("due_on"),
    supabase
      .from("notifications")
      .select("id, title, body, url, created_at")
      .eq("kind", "guardiao_acao")
      .is("read_at", null)
      .gt("created_at", semanaPassada)
      .order("created_at", { ascending: false }),
    supabase.rpc("proximo_dia_util", { p_dia: today }),
    supabase.rpc("feriados_nacionais", { p_ano: ano }),
    admin ? supabase.rpc("robos_resumo") : vazio,
  ]);
  for (const r of [fila, retornosR, totalR, atrasadosR, respostasR, textos, lembretes, alertas, proximo, feriados]) {
    if (r.error) console.error("getHoje", r.error.code, r.error.message);
  }

  // Textos: o aprovado do WhatsApp monta a mensagem; os aguardando vão para "Precisa de você" (só o Diretor aprova)
  const todosTextos = (textos.data ?? []) as {
    id: string;
    code: TextoParaAprovar["codigo"];
    channel: "whatsapp" | "email";
    step: TextoParaAprovar["passo"];
    version: number;
    subject: string | null;
    body: string;
    notes: string | null;
    status: string;
    created_at: string;
  }[];
  const aprovadoWhats = todosTextos.find((t) => t.code === "whatsapp_diagnostico" && t.status === "aprovado");
  const modelo: ModeloWhatsapp = aprovadoWhats ? { versao: aprovadoWhats.version, corpo: aprovadoWhats.body } : null;

  const contatos: ContatoFila[] = (fila.data ?? []).map((q) => {
    const { mensagem, modelo: codigo } = mensagemWhatsapp(modelo, { usuario: user.fullName, nomeFantasia: q.trade_name, razaoSocial: q.legal_name, nicho: q.niche_code });
    return {
      id: q.id,
      posicao: q.position,
      leadId: q.lead_id,
      empresa: companyDisplayName(q.trade_name, q.legal_name),
      razaoSocial: q.legal_name,
      segmento: q.segment,
      cidade: q.city,
      motivo: q.reason,
      motivos: q.reasons ?? [],
      grupo: q.group_code,
      whatsapp: q.whatsapp,
      telefone: telefoneLegivel(q.whatsapp),
      celular: q.whatsapp_mobile,
      evidencia: q.evidence_url,
      situacao: q.status as SituacaoContato,
      marcadoEm: q.marked_at,
      mensagem,
      linkWhatsapp: linkWhatsapp(q.whatsapp, mensagem),
      modelo: codigo,
      href: `/prospeccao/leads/${q.lead_id}`,
      teste: q.is_test,
      substitui: q.replaces_id ?? null,
    };
  });

  const precisa: PrecisaDeVoce[] = [];
  // V3: só a versão aguardando mais nova de cada texto (a v2 com panfleto substitui a v1 que ainda não foi aprovada)
  // e nunca uma versão mais antiga que a aprovada (a v1 esquecida não volta depois que a v2 for aprovada)
  const textosAguardando = textosPendentes(todosTextos);
  for (const t of todosTextos.filter((x) => textosAguardando.has(x.id))) {
    const texto: TextoParaAprovar = {
      id: t.id,
      codigo: t.code,
      canal: t.channel,
      passo: t.step,
      versao: t.version,
      assunto: t.subject,
      corpo: t.body,
      observacao: t.notes,
      exemplo: exemploTexto(t.body, t.subject, user.fullName),
      criadoEm: t.created_at,
    };
    precisa.push({ tipo: "texto", id: t.id, titulo: `✍️ ${NOME_TEXTO[t.code]}`, detalhe: `Versão ${t.version} · aguarda seu OK`, href: "#precisa", texto });
  }
  for (const r of (rascunhos.data ?? []) as { id: string; revision: string; document_id: string; library_documents: unknown }[]) {
    const doc = r.library_documents as { doc_code: string; title: string } | null;
    precisa.push({
      tipo: "documento",
      id: r.id,
      titulo: `📄 ${doc?.doc_code ?? "Documento"} ${r.revision} em rascunho`,
      detalhe: doc?.title ?? "Revisão aguardando sua aprovação na Biblioteca",
      href: `/biblioteca/${r.document_id}`,
    });
  }
  for (const l of (lembretes.data ?? []) as { id: string; due_on: string; title: string; detail: string | null; url: string | null }[]) {
    const atrasado = l.due_on < today;
    precisa.push({
      tipo: "lembrete",
      id: l.id,
      titulo: `📌 ${l.title}`,
      detalhe: l.detail || (atrasado ? `Desde ${ddmm(l.due_on)}` : "Para hoje"),
      href: l.url ? semBase(l.url) : null,
      atrasado,
    });
  }
  for (const n of (alertas.data ?? []) as { id: string; title: string; body: string; url: string }[]) {
    precisa.push({ tipo: "robo", id: n.id, titulo: n.title, detalhe: n.body, href: semBase(n.url) });
  }

  const inicio = new Date(inicioHoje).getTime();
  const todosRetornos = ((retornosR.data ?? []) as LinhaRetorno[]).map((l) => paraRetorno(l, inicio));
  const agora = new Date();
  const respostas = ((respostasR.data ?? []) as LinhaBusca[]).map((r) => paraLeadResposta(r, agora));

  // Só os envios reais contam na meta; "sem WhatsApp" abre uma vaga (reposição) e não ocupa a fila
  const feitos = contatos.filter((c) => envioReal(c.situacao)).length;
  const pendentes = contatos.filter((c) => c.situacao === "pendente").length;
  const proximoDiaUtil = (proximo.data as string | null) ?? today;
  const feriado = ((feriados.data ?? []) as { dia: string; nome: string }[]).find((f) => f.dia === today)?.nome ?? null;
  const diaUtil = proximoDiaUtil === today;
  const resumoBase = {
    dia: today,
    diaUtil,
    feriado,
    // Em dia não útil, o próximo; em dia útil, o seguinte (para "fica para amanhã")
    proximoDiaUtil: diaUtil ? await proximoDepois(supabase, today) : proximoDiaUtil,
    filaTotal: contatos.filter((c) => c.situacao !== "sem_whatsapp").length,
    feitos,
    pendentes,
    meta: META_DIA,
    retornos: typeof totalR.data === "number" ? totalR.data : todosRetornos.length,
    retornosAtrasados: typeof atrasadosR.data === "number" ? atrasadosR.data : todosRetornos.filter((r) => r.atrasado).length,
    decisoes: precisa.length,
  };
  const resumo: HojeResumo = { ...resumoBase, selo: calcularSelo(resumoBase) };

  return {
    resumo,
    comecar: porOndeComecar(resumo, { demandas: meuDia.demandsTotal, propostas: meuDia.proposalsTotal }),
    fila: contatos,
    proximo: contatos.find((c) => c.situacao === "pendente") ?? contatos.find((c) => c.situacao === "pulado") ?? null,
    retornos: todosRetornos.slice(0, RETORNOS_LISTA),
    retornosTotal: typeof totalR.data === "number" ? totalR.data : todosRetornos.length,
    respostas,
    precisaDeVoce: precisa,
    demandas: meuDia.demands.map((d) => ({ href: d.href, titulo: d.title, detalhe: d.detail, quando: d.when, atrasado: d.late })),
    demandasTotal: meuDia.demandsTotal,
    propostas: meuDia.proposals.map((p) => ({ href: p.href, titulo: p.title, detalhe: p.detail, quando: p.when, atrasado: p.late })),
    propostasTotal: meuDia.proposalsTotal,
    robos: admin ? saudeRobos((robos.data ?? []) as ExecucaoRobo[]) : null,
    incluiTeste: includeTest,
  };
}

async function proximoDepois(supabase: Awaited<ReturnType<typeof createClient>>, today: string): Promise<string> {
  const { data } = await supabase.rpc("proximo_dia_util", { p_dia: addDays(today, 1) });
  return (data as string | null) ?? addDays(today, 1);
}

/**
 * Só o número do selo da aba Hoje (barra inferior), sem montar a tela inteira: contatos pendentes + retornos até o fim
 * do dia + decisões. Leve o bastante para a casca do app chamar em toda página. V3: os retornos são só os que precisam
 * da pessoa (audita.funil_retornos); quem só aguarda resposta não conta mais (era o que levava o selo a "99+").
 */
export async function getHojeSelo(today: string = todaySaoPaulo(), includeTest: boolean = !isProduction): Promise<number> {
  const user = await getAppUser();
  if (!user || (user.role !== "admin" && user.role !== "operador")) return 0;
  const supabase = await createClient();
  const fimHoje = `${addDays(today, 1)}T03:00:00Z`;
  const semanaPassada = new Date(Date.now() - 7 * 864e5).toISOString();
  let filaQ = supabase.from("daily_queue").select("id", { count: "exact", head: true }).eq("day", today).eq("status", "pendente");
  let textosQ = supabase.from("message_templates").select("id, code, version, status").in("status", ["aprovado", "aguardando_aprovacao"]);
  if (!includeTest) {
    filaQ = filaQ.eq("is_test", false);
    textosQ = textosQ.eq("is_test", false);
  }
  const zero = Promise.resolve({ count: 0, data: [] as LinhaTexto[] });
  const [fila, retornos, textos, rascunhos, lembretes, alertas] = await Promise.all([
    filaQ,
    supabase.rpc("funil_retornos_contar", { p_ate: fimHoje, p_teste: includeTest }),
    user.isMaster ? textosQ : zero,
    user.isMaster ? supabase.from("library_revisions").select("id", { count: "exact", head: true }).eq("status", "rascunho") : zero,
    supabase.from("reminders").select("id", { count: "exact", head: true }).eq("status", "ativo").is("done_at", null).lte("due_on", today),
    supabase.from("notifications").select("id", { count: "exact", head: true }).eq("kind", "guardiao_acao").is("read_at", null).gt("created_at", semanaPassada),
  ]);
  return calcularSelo({
    pendentes: fila.count ?? 0,
    retornos: retornos.error || typeof retornos.data !== "number" ? 0 : retornos.data,
    // um aviso por texto, mesmo com duas versões aguardando (v1 e v2)
    decisoes: textosPendentes((textos.data ?? []) as LinhaTexto[]).size + (rascunhos.count ?? 0) + (lembretes.count ?? 0) + (alertas.count ?? 0),
  });
}
