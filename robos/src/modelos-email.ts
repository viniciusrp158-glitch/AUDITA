/**
 * E-mail da cadência (D2, D7, D14) montado a partir do texto APROVADO pelo Diretor (audita.message_templates).
 * Campos do texto: {nome} (primeiro nome de quem assina), {empresa} (nome da empresa como se fala) e {segmento}
 * ("indústrias", "construtoras"…). Sempre com o descadastro (link + cabeçalho List-Unsubscribe), como o e-mail de
 * apresentação do módulo de e-mail. Função pura.
 *
 * V3 (decisão do Diretor em 26/12/2026, "texto curto + panfleto"): abaixo do texto vai o panfleto de serviços da
 * AUDITA (arquivo do Diretor, público em /empresa/brand/email/), 600 px, com os serviços também em texto (alt e versão
 * só texto) e link para o WhatsApp comercial. O rodapé (saída, descadastro e LGPD) não muda.
 */
import { OPT_OUT_LINE, companyDisplayName, segmentPhrase } from "../../src/lib/prospect/messages";

export const DESCADASTRO_BASE = "https://audita.seg.br/empresa/descadastro";
const NAVY = "#031b35";
export const PANFLETO_URL = "https://audita.seg.br/empresa/brand/email/panfleto-servicos.jpg";
export const WHATSAPP_COMERCIAL = "https://wa.me/5515996891049";
/** Os serviços do panfleto, em texto (leitores de tela, e-mail com imagens bloqueadas e versão só texto). */
export const PANFLETO_ALT =
  "AUDITA — Segurança, Saúde, Meio Ambiente e Sistemas de Gestão. O que fazemos: consultoria de SST (inspeções, EPIs, " +
  "CIPA e brigada); documentos técnicos (PGR/GRO, APR, ordens de serviço e procedimentos); treinamentos por NR; " +
  "auditorias e SGI (NRs e ISO 9001, 14001 e 45001); meio ambiente (vencimentos e registros de resíduos); plataformas " +
  "Audita PRO e Audita HUB. Consultoria mensal ou pontual e treinamentos por turma. Peça seu orçamento pelo WhatsApp " +
  "(15) 99689-1049. Sorocaba/SP.";
const PANFLETO_TEXTO =
  "O que fazemos: consultoria de SST, documentos técnicos (PGR/GRO, APR), treinamentos por NR, auditorias e SGI " +
  "(ISO 9001, 14001 e 45001), meio ambiente e as plataformas Audita PRO e Audita HUB.";
const GREEN = "#80bb08";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export type CamposEmail = { nome: string; razaoSocial: string; nomeFantasia: string | null; nicho: string | null };
export type EmailPronto = { assunto: string; texto: string; html: string; descadastro: string; cabecalhos: Record<string, string> };

/** Primeiro nome de quem assina, a partir do remetente configurado ("Vinícius | AUDITA" → "Vinícius"). */
export function primeiroNomeRemetente(remetente: string | null | undefined): string {
  const n = (remetente ?? "").split("|")[0].replace(/\[TESTE\]/gi, "").trim().split(/\s+/)[0];
  return n || "Equipe AUDITA";
}

/** Troca os campos; campo desconhecido é erro (melhor não enviar do que enviar "{campo}" para o cliente). */
export function preencher(modelo: string, c: CamposEmail): string {
  const valores: Record<string, string> = {
    nome: c.nome,
    empresa: companyDisplayName(c.nomeFantasia, c.razaoSocial),
    segmento: segmentPhrase(c.nicho),
  };
  const saida = modelo.replace(/\{([a-z_]+)\}/g, (inteiro, campo: string) => valores[campo] ?? inteiro);
  const sobra = /\{[a-z_]+\}/.exec(saida);
  if (sobra) throw new Error(`Texto com campo desconhecido: ${sobra[0]}`);
  return saida;
}

const PANFLETO_HTML = `  <tr><td style="padding:6px 0 0;font-size:0;line-height:0;">
    <a href="${WHATSAPP_COMERCIAL}" style="display:block;text-decoration:none;"><img src="${PANFLETO_URL}" width="600" alt="${esc(PANFLETO_ALT)}" style="display:block;width:100%;max-width:600px;height:auto;border:0;outline:none;text-decoration:none;font-size:13px;line-height:1.5;color:#1d2b3a;"></a>
  </td></tr>
`;

const linkar = (s: string) => esc(s).replace(/https?:\/\/[^\s<]+[^\s<.,;:!?)]/g, (u) => `<a href="${u}" style="color:${NAVY};">${u}</a>`);

/** O panfleto só acompanha os textos curtos (versão 2 em diante): o Diretor aprovou "texto curto + panfleto". */
export const VERSAO_MINIMA_PANFLETO = 2;
export const levaPanfleto = (versao: number | null | undefined) => Number(versao) >= VERSAO_MINIMA_PANFLETO;

/** `versao`: versão do texto aprovado (message_templates.version). A v1 (texto longo) sai sem o panfleto. */
export function montarEmailCadencia(v: { assunto: string; corpo: string; campos: CamposEmail; token: string; versao?: number | null }): EmailPronto {
  const panfleto = levaPanfleto(v.versao);
  if (!/^[0-9a-f]{48}$/.test(v.token)) throw new Error("Código de descadastro inválido");
  const descadastro = `${DESCADASTRO_BASE}?t=${v.token}`;
  const assunto = preencher(v.assunto, v.campos).replace(/\s+/g, " ").trim().slice(0, 300);
  const corpo = preencher(v.corpo, v.campos).replace(/\r\n/g, "\n").trim();
  const texto = `${corpo}\n\n${panfleto ? `${PANFLETO_TEXTO}\nWhatsApp: ${WHATSAPP_COMERCIAL}\n\n` : ""}${OPT_OUT_LINE} Para não receber mais: ${descadastro}`;
  const paragrafos = corpo
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 14px;">${p.split("\n").map(linkar).join("<br>")}</p>`)
    .join("\n    ");
  const html = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><title>${esc(assunto)}</title></head>
<body style="margin:0;padding:0;background:#eef2f6;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef2f6;"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:14px;overflow:hidden;font-family:Arial,Helvetica,sans-serif;color:#1d2b3a;">
  <tr><td style="height:6px;background:${GREEN};font-size:0;line-height:0;">&nbsp;</td></tr>
  <tr><td style="padding:24px 28px 10px;font-size:15px;line-height:1.6;">
    ${paragrafos}
  </td></tr>
${panfleto ? PANFLETO_HTML : ""}  <tr><td style="background:#f4f7fa;padding:16px 28px;font-size:12px;line-height:1.6;color:#5d6b79;">
    <p style="margin:0;"><strong style="color:${NAVY};">AUDITA | SSMA &amp; SGI</strong> · Sorocaba/SP · (15) 99689-1049 · <a href="https://audita.seg.br" style="color:${NAVY};">audita.seg.br</a></p>
    <p style="margin:8px 0 0;">${esc(OPT_OUT_LINE)} <a href="${esc(descadastro)}" style="color:${NAVY};">Não quero receber mais e-mails</a>. Usamos dados públicos de empresas (Receita Federal e site da própria empresa) conforme a LGPD — <a href="https://audita.seg.br/privacidade" style="color:${NAVY};">privacidade</a>.</p>
  </td></tr>
</table>
</td></tr></table>
</body></html>`;
  return { assunto, texto, html, descadastro, cabecalhos: { "List-Unsubscribe": `<${descadastro}>` } };
}
