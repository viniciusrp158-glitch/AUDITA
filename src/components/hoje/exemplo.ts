/**
 * Dados FICTÍCIOS da página de exemplo da tela Hoje (/hoje/exemplo, só fora da produção e só para administradores):
 * mostram a fila contato a contato e a aprovação de textos enquanto o ambiente não tem a fila real do robô.
 * Tudo identificado com "[TESTE]"; nada é gravado (a tela de exemplo simula as ações no próprio navegador).
 */
import { calcularSelo, porOndeComecar, saudeRobos, type ExecucaoRobo } from "@/lib/hoje/comecar";
import { exemploTexto, linkWhatsapp, mensagemWhatsapp, telefoneLegivel } from "@/lib/hoje/mensagem";
import type { LeadResposta } from "@/lib/prospect/resposta";
import { envioReal, META_DIA, type ContatoFila, type Hoje, type HojeResumo, type PrecisaDeVoce, type SituacaoContato, type TextoParaAprovar } from "@/lib/hoje/types";

const id = (n: number) => `00000000-0000-4000-8000-00000000e${String(n).padStart(3, "0")}`;

type EmpresaExemplo = { nome: string; nicho: string; segmento: string; cidade: string; motivo: string; grupo: "quente" | "morno"; situacao: SituacaoContato };
const EMPRESAS: EmpresaExemplo[] = [
  { nome: "Metalúrgica Alfa", nicho: "industria", segmento: "Indústria", cidade: "Sorocaba", motivo: "Indústria com 40 funcionários e WhatsApp no site", grupo: "quente", situacao: "enviado" },
  { nome: "Construtora Beta", nicho: "construcao", segmento: "Construção", cidade: "Votorantim", motivo: "Obra nova aberta este mês", grupo: "quente", situacao: "enviado" },
  { nome: "Transportes Gama", nicho: "logistica", segmento: "Logística", cidade: "Itu", motivo: "Frota própria e vagas de motorista abertas", grupo: "quente", situacao: "pendente" },
  { nome: "Auto Center Delta", nicho: "oficina", segmento: "Oficina", cidade: "Salto", motivo: "Oficina com pintura (risco químico)", grupo: "morno", situacao: "pendente" },
  { nome: "Posto Épsilon", nicho: "posto", segmento: "Posto", cidade: "Sorocaba", motivo: "Posto com loja de conveniência", grupo: "morno", situacao: "pulado" },
  { nome: "Reciclagem Zeta", nicho: "residuos", segmento: "Resíduos", cidade: "Indaiatuba", motivo: "Triagem de resíduos com 25 funcionários", grupo: "morno", situacao: "pendente" },
  { nome: "Usinagem Eta", nicho: "industria", segmento: "Indústria", cidade: "Sorocaba", motivo: "Indústria nova no distrito industrial", grupo: "morno", situacao: "pendente" },
];

/** Reservas do exemplo: entram na fila (simulada) quando um número é marcado "sem WhatsApp". */
const RESERVAS: EmpresaExemplo[] = [
  { nome: "Ferragens Mu", nicho: "industria", segmento: "Indústria", cidade: "Itu", motivo: "Indústria com WhatsApp no site", grupo: "morno", situacao: "pendente" },
  { nome: "Madeireira Nu", nicho: "construcao", segmento: "Construção", cidade: "Salto", motivo: "Depósito de materiais com equipe própria", grupo: "morno", situacao: "pendente" },
];

function contatoExemplo(e: EmpresaExemplo, i: number, usuario: string, agora: Date): ContatoFila {
  const whatsapp = `5515${990000001 + i}`;
  const { mensagem, modelo } = mensagemWhatsapp(null, { usuario, nomeFantasia: e.nome, razaoSocial: `${e.nome} Ltda`, nicho: e.nicho });
  return {
    id: id(i + 1),
    posicao: i + 1,
    leadId: id(100 + i),
    empresa: `[TESTE] ${e.nome}`,
    razaoSocial: `[TESTE] ${e.nome} Ltda`,
    segmento: e.segmento,
    cidade: e.cidade,
    motivo: e.motivo,
    motivos: [e.motivo],
    grupo: e.grupo,
    whatsapp,
    telefone: telefoneLegivel(whatsapp),
    celular: true,
    evidencia: "https://exemplo.invalid/contato",
    situacao: e.situacao,
    marcadoEm: e.situacao === "pendente" ? null : agora.toISOString(),
    mensagem,
    linkWhatsapp: linkWhatsapp(whatsapp, mensagem),
    modelo,
    href: "/prospeccao/funil",
    teste: true,
    substitui: null,
  };
}

/** Empresas fictícias que a página de exemplo usa para simular a reposição (nada é gravado). */
export function reservasExemplo(usuario: string, agora: Date = new Date()): ContatoFila[] {
  return RESERVAS.map((e, i) => contatoExemplo(e, EMPRESAS.length + i, usuario, agora));
}

/** "Alguém respondeu?" no exemplo: os últimos contatados que aguardam resposta. */
const RESPOSTAS = [
  { nome: "Metalúrgica Alfa", cidade: "Sorocaba", dias: 0 },
  { nome: "Construtora Beta", cidade: "Votorantim", dias: 0 },
  { nome: "Ferramentaria Kappa", cidade: "Itu", dias: 2 },
  { nome: "Cerâmica Lambda", cidade: "Porto Feliz", dias: 5 },
];

const WHATSAPP_PROPOSTO =
  "Olá! Tudo bem? Aqui é {nome}, da AUDITA | SSMA & SGI, de Sorocaba. 👋\n\nAjudamos {segmento} a manter a Segurança do Trabalho em dia. Estou oferecendo à {empresa} um diagnóstico gratuito de 30 minutos, sem compromisso, sobre três pontos: NR-1 (riscos psicossociais), PGR e treinamentos obrigatórios.\n\nVocê sai da conversa com uma lista curta do que priorizar. Faz sentido marcarmos?\n\nSe não fizer sentido agora, é só me avisar que não entro mais em contato.";
const EMAIL_D2_ASSUNTO = "{empresa}: diagnóstico gratuito de 30 minutos";
const EMAIL_D2 =
  "Olá! Tudo bem?\n\nAqui é {nome}, da AUDITA | SSMA & SGI, de Sorocaba. Há poucos dias mandei uma mensagem no WhatsApp da {empresa} e reforço por aqui.\n\nA proposta é simples: uma conversa gratuita de 30 minutos, sem compromisso, sobre NR-1, PGR e treinamentos obrigatórios.\n\nSe fizer sentido, é só responder este e-mail com o melhor dia e horário.";

/** Tela Hoje de exemplo para o dia `dia` (AAAA-MM-DD), com o nome de quem está vendo nas mensagens. */
export function hojeExemplo(dia: string, usuario: string, agora: Date = new Date()): Hoje {
  const fila: ContatoFila[] = EMPRESAS.map((e, i) => contatoExemplo(e, i, usuario, agora));

  const textos: TextoParaAprovar[] = [
    { id: id(201), codigo: "whatsapp_diagnostico", canal: "whatsapp", passo: null, versao: 1, assunto: null, corpo: WHATSAPP_PROPOSTO, observacao: "[TESTE] Curto, sem preço e com a linha de saída.", exemplo: exemploTexto(WHATSAPP_PROPOSTO, null, usuario), criadoEm: agora.toISOString() },
    { id: id(202), codigo: "email_d2", canal: "email", passo: "D2", versao: 1, assunto: EMAIL_D2_ASSUNTO, corpo: EMAIL_D2, observacao: null, exemplo: exemploTexto(EMAIL_D2, EMAIL_D2_ASSUNTO, usuario), criadoEm: agora.toISOString() },
  ];
  const precisaDeVoce: PrecisaDeVoce[] = [
    { tipo: "texto", id: textos[0].id, titulo: "✍️ WhatsApp do diagnóstico gratuito", detalhe: "Versão 1 · aguarda seu OK", href: "#precisa", texto: textos[0] },
    { tipo: "texto", id: textos[1].id, titulo: "✍️ E-mail de 2 dias depois", detalhe: "Versão 1 · aguarda seu OK", href: "#precisa", texto: textos[1] },
    { tipo: "lembrete", id: id(301), titulo: "📌 [TESTE] Conferir a pesquisa da semana", detalhe: "Para hoje", href: "/prospeccao", atrasado: false },
    { tipo: "robo", id: id(401), titulo: "🛠️ [TESTE] Aviso do robô", detalhe: "Exemplo de aviso que só você resolve.", href: "/perfil" },
  ];

  const feitos = fila.filter((c) => envioReal(c.situacao)).length;
  const pendentes = fila.filter((c) => c.situacao === "pendente").length;
  const base = { dia, diaUtil: true, feriado: null, proximoDiaUtil: dia, filaTotal: fila.length, feitos, pendentes, meta: META_DIA, retornos: 2, retornosAtrasados: 0, decisoes: precisaDeVoce.length };
  const resumo: HojeResumo = { ...base, selo: calcularSelo(base) };
  const hora = (h: number, m: number) => new Date(`${dia}T${String(h + 3).padStart(2, "0")}:${String(m).padStart(2, "0")}:00Z`).toISOString();
  const execucoes: ExecucaoRobo[] = [
    { tarefa: "pesquisador", situacao: "ok", inicio: hora(5, 0), fim: hora(5, 12), mensagem: null, ultimo_ok: hora(5, 12) },
    { tarefa: "fila", situacao: "ok", inicio: hora(7, 30), fim: hora(7, 31), mensagem: null, ultimo_ok: hora(7, 31) },
    { tarefa: "despachante", situacao: "ok", inicio: agora.toISOString(), fim: agora.toISOString(), mensagem: null, ultimo_ok: agora.toISOString() },
  ];

  return {
    resumo,
    comecar: porOndeComecar(resumo, { demandas: 1, propostas: 1 }),
    fila,
    proximo: fila.find((c) => c.situacao === "pendente") ?? null,
    retornos: [
      { leadId: id(501), href: "/prospeccao/funil", empresa: "[TESTE] Indústria Teta", detalhe: "Pediu para falar depois do almoço", quando: hora(13, 30), atrasado: false, telefone: "15990000011", whatsapp: "15990000011" },
      { leadId: id(502), href: "/prospeccao/funil", empresa: "[TESTE] Logística Iota", detalhe: "Retorno combinado por WhatsApp", quando: hora(16, 0), atrasado: false, telefone: "15990000012", whatsapp: "15990000012" },
    ],
    retornosTotal: 2,
    respostas: RESPOSTAS.map((r, i): LeadResposta => ({
      id: id(600 + i),
      empresa: `[TESTE] ${r.nome}`,
      detalhe: `${r.cidade} · Contato ${r.dias === 0 ? "hoje" : r.dias === 1 ? "há 1 dia" : `há ${r.dias} dias`}`,
      fase: "aguardando",
      encerrado: false,
      teste: true,
      href: "/prospeccao/funil",
    })),
    precisaDeVoce,
    demandas: [{ href: "/demandas", titulo: "[TESTE] DEM-0001 · PGR da Metalúrgica Alfa", detalhe: "Prazo vencido", quando: dia, atrasado: true }],
    demandasTotal: 1,
    propostas: [{ href: "/orcamentos", titulo: "[TESTE] PROP-0001 · Construtora Beta", detalhe: "Vence em 2 dias", quando: dia, atrasado: false }],
    propostasTotal: 1,
    robos: saudeRobos(execucoes, agora),
    incluiTeste: true,
  };
}
