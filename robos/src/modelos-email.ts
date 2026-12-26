/**
 * E-mail da cadência (D2, D7, D14) montado a partir do texto APROVADO pelo Diretor (audita.message_templates).
 * Campos do texto: {nome} (primeiro nome de quem assina), {empresa} (nome da empresa como se fala) e {segmento}
 * ("indústrias", "construtoras"…). Sempre com o descadastro (link + cabeçalho List-Unsubscribe), como o e-mail de
 * apresentação do módulo de e-mail. Função pura.
 */
import { OPT_OUT_LINE, companyDisplayName, segmentPhrase } from "../../src/lib/prospect/messages";

export const DESCADASTRO_BASE = "https://audita.seg.br/empresa/descadastro";
const NAVY = "#031b35";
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

const linkar = (s: string) => esc(s).replace(/https?:\/\/[^\s<]+[^\s<.,;:!?)]/g, (u) => `<a href="${u}" style="color:${NAVY};">${u}</a>`);

export function montarEmailCadencia(v: { assunto: string; corpo: string; campos: CamposEmail; token: string }): EmailPronto {
  if (!/^[0-9a-f]{48}$/.test(v.token)) throw new Error("Código de descadastro inválido");
  const descadastro = `${DESCADASTRO_BASE}?t=${v.token}`;
  const assunto = preencher(v.assunto, v.campos).replace(/\s+/g, " ").trim().slice(0, 300);
  const corpo = preencher(v.corpo, v.campos).replace(/\r\n/g, "\n").trim();
  const texto = `${corpo}\n\n${OPT_OUT_LINE} Para não receber mais: ${descadastro}`;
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
  <tr><td style="background:#f4f7fa;padding:16px 28px;font-size:12px;line-height:1.6;color:#5d6b79;">
    <p style="margin:0;"><strong style="color:${NAVY};">AUDITA | SSMA &amp; SGI</strong> · Sorocaba/SP · (15) 99689-1049 · <a href="https://audita.seg.br" style="color:${NAVY};">audita.seg.br</a></p>
    <p style="margin:8px 0 0;">${esc(OPT_OUT_LINE)} <a href="${esc(descadastro)}" style="color:${NAVY};">Não quero receber mais e-mails</a>. Usamos dados públicos de empresas (Receita Federal e site da própria empresa) conforme a LGPD — <a href="https://audita.seg.br/privacidade" style="color:${NAVY};">privacidade</a>.</p>
  </td></tr>
</table>
</td></tr></table>
</body></html>`;
  return { assunto, texto, html, descadastro, cabecalhos: { "List-Unsubscribe": `<${descadastro}>` } };
}
