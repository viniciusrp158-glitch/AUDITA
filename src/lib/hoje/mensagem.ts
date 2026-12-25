/**
 * Mensagem pronta do WhatsApp da fila do dia (arquivo puro, sem banco): o texto aprovado pelo Diretor
 * (message_templates "whatsapp_diagnostico") com {nome}, {empresa} e {segmento} preenchidos; sem texto aprovado, a
 * mensagem padrão definida por ele em 19/11/2026 (whatsappMessage).
 */
import { companyDisplayName, segmentPhrase, whatsappMessage } from "@/lib/prospect/messages";

export type ModeloWhatsapp = { versao: number; corpo: string } | null;
export const MODELO_PADRAO = "whatsapp_padrao_diretor";

const CAMPOS = /\{(nome|empresa|segmento)\}/g;

/** Primeiro nome de quem envia (como se apresenta na conversa). */
export function primeiroNome(nomeCompleto: string): string {
  return nomeCompleto.trim().split(/\s+/)[0] || "Equipe AUDITA";
}

/** Preenche os campos do texto aprovado; campo desconhecido fica como está (o banco só aprova os três conhecidos). */
export function preencherTexto(corpo: string, v: { nome: string; empresa: string; nicho: string | null }): string {
  return corpo.replace(CAMPOS, (_, campo: string) => (campo === "nome" ? v.nome : campo === "empresa" ? v.empresa : segmentPhrase(v.nicho)));
}

/** Mensagem e código do texto usado (registrado no contato do lead por hoje_marcar). */
export function mensagemWhatsapp(
  modelo: ModeloWhatsapp,
  v: { usuario: string; nomeFantasia: string | null; razaoSocial: string; nicho: string | null },
): { mensagem: string; modelo: string } {
  const nome = primeiroNome(v.usuario);
  const empresa = companyDisplayName(v.nomeFantasia, v.razaoSocial);
  if (modelo) return { mensagem: preencherTexto(modelo.corpo, { nome, empresa, nicho: v.nicho }), modelo: `whatsapp_diagnostico_v${modelo.versao}` };
  return { mensagem: whatsappMessage({ userName: nome, company: empresa, nicheCode: v.nicho }), modelo: MODELO_PADRAO };
}

/** Link oficial wa.me com a mensagem (o número da fila já vem com 55). */
export function linkWhatsapp(numero: string, mensagem: string): string {
  return `https://wa.me/${numero.replace(/\D/g, "")}?text=${encodeURIComponent(mensagem)}`;
}

/** "(15) 99689-1049" a partir de 55 + DDD + número. */
export function telefoneLegivel(numero: string): string {
  const d = numero.replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return numero;
}

/** Exemplo do texto para o Diretor ler antes de aprovar (empresa fictícia, só na tela). */
export function exemploTexto(corpo: string, assunto: string | null, usuario: string): string {
  const v = { nome: primeiroNome(usuario), empresa: "Metalúrgica Exemplo", nicho: "industria" };
  const texto = preencherTexto(corpo, v);
  return assunto ? `Assunto: ${preencherTexto(assunto, v)}\n\n${texto}` : texto;
}
