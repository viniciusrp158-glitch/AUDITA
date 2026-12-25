/**
 * WhatsApp publicado no site da própria empresa (pesquisador). Só lê links de WhatsApp (wa.me, api/web.whatsapp.com,
 * whatsapp://) — nunca consulta serviço nenhum para saber se um número tem WhatsApp. Funções puras.
 */

/** Expressão definida na especificação (seção 4): o número fica no grupo 1. */
export const REGEX_WHATSAPP =
  /(?:wa\.me\/|api\.whatsapp\.com\/send\/?\?(?:[^"'<>]*?&)?phone=|web\.whatsapp\.com\/send\/?\?(?:[^"'<>]*?&)?phone=|whatsapp:\/\/send\?phone=)\+?(\d{10,13})/gi;

/** Desfaz o que costuma aparecer dentro de href: &amp;, &#38;, %2B/&#43; (o "+"), barras escapadas de JSON. */
export function prepararHtml(html: string): string {
  return html
    .replace(/&amp;|&#0*38;|&#x0*26;/gi, "&")
    .replace(/%2B|&#0*43;|&#x0*2b;/gi, "+")
    .replace(/\\\//g, "/")
    .replace(/%3D/gi, "=")
    .replace(/%3F/gi, "?")
    .replace(/%26/gi, "&");
}

/**
 * Número no formato 55 + DDD + número (12 ou 13 dígitos) ou null se não for um telefone brasileiro válido.
 * Celular antigo de 8 dígitos (6–9 no início, antes do nono dígito) ganha o 9 na frente.
 */
export function normalizarWhatsapp(bruto: string): string | null {
  let d = (bruto ?? "").replace(/\D/g, "");
  if (d.length === 10 || d.length === 11) d = `55${d}`;
  if (!/^55\d{10,11}$/.test(d)) return null;
  const ddd = d.slice(2, 4);
  let numero = d.slice(4);
  if (!/^[1-9][1-9]$/.test(ddd)) return null;
  if (numero.length === 8 && /^[6-9]/.test(numero)) numero = `9${numero}`;
  if (numero.length === 9 && numero[0] !== "9") return null;
  if (numero.length === 8 && !/^[2-5]/.test(numero)) return null;
  if (/^(\d)\1+$/.test(numero)) return null; // 99999-9999, 00000000…
  return `55${ddd}${numero}`;
}

/** Celular (55 + DDD + 9 + 8 dígitos). */
export const ehCelular = (n: string | null | undefined) => /^55\d{2}9\d{8}$/.test(n ?? "");

/** Todos os números de WhatsApp válidos da página, na ordem em que aparecem, sem repetição. */
export function extrairWhatsapps(html: string): string[] {
  const vistos = new Set<string>();
  for (const m of prepararHtml(html ?? "").matchAll(REGEX_WHATSAPP)) {
    const n = normalizarWhatsapp(m[1]);
    if (n) vistos.add(n);
  }
  return [...vistos];
}

/** O número a usar: o primeiro celular; se não houver, o primeiro válido (WhatsApp Business também roda em fixo). */
export function escolherWhatsapp(html: string): { numero: string; celular: boolean } | null {
  const todos = extrairWhatsapps(html);
  const cel = todos.find(ehCelular);
  const numero = cel ?? todos[0];
  return numero ? { numero, celular: ehCelular(numero) } : null;
}

/** (15) 99689-1049 */
export function formatarTelefone(n: string): string {
  const d = n.replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return n;
}
