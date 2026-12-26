/**
 * Site da empresa a partir do e-mail de domínio próprio, regras do robots.txt e utilidades da leitura das páginas.
 * Funções puras (a leitura em si fica em http.ts).
 */

export const USER_AGENT = "AUDITA-robo/1.0 (+https://audita.seg.br)";
/** Nome do robô para as regras do robots.txt. */
export const NOME_ROBO = "audita-robo";

/** Provedores gratuitos: e-mail deles não aponta para o site da empresa. A mesma lista está em audita.email_dominio_proprio. */
export const PROVEDORES_GRATUITOS = new Set([
  "gmail.com", "googlemail.com", "hotmail.com", "hotmail.com.br", "outlook.com", "outlook.com.br", "live.com", "live.com.br",
  "msn.com", "yahoo.com", "yahoo.com.br", "ymail.com", "uol.com.br", "bol.com.br", "terra.com.br", "ig.com.br", "icloud.com",
  "me.com", "mac.com", "globo.com", "globomail.com", "r7.com", "zipmail.com.br", "oi.com.br", "aol.com", "protonmail.com",
  "proton.me", "gmx.com", "yandex.com", "mail.com",
]);

const DOMINIO = /^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;

/** Domínio do site a partir do e-mail (sem "www."), ou null se for provedor gratuito ou inválido. */
export function dominioDoEmail(email: string | null | undefined): string | null {
  const m = /^[^\s@]+@([^\s@]+)$/.exec((email ?? "").trim().toLowerCase());
  if (!m) return null;
  const d = m[1].replace(/^www\./, "").replace(/\.$/, "");
  if (!DOMINIO.test(d) || PROVEDORES_GRATUITOS.has(d)) return null;
  return d;
}

/** Ordem da especificação: https, depois www (https), depois http. */
export const enderecosIniciais = (dominio: string) => [`https://${dominio}/`, `https://www.${dominio}/`, `http://${dominio}/`];

/** O endereço final (depois dos redirecionamentos) ainda é do site da empresa (o domínio ou um subdomínio dele)? */
export function mesmoSite(url: string, dominio: string): boolean {
  try {
    const h = new URL(url).hostname.toLowerCase().replace(/\.$/, "");
    return h === dominio || h.endsWith(`.${dominio}`);
  } catch {
    return false;
  }
}

/** Página de contato no mesmo endereço da página inicial que respondeu. */
export const paginaContato = (urlInicial: string) => new URL("/contato", urlInicial).toString();

/** E-mails de mailto: do próprio domínio (para guardar o e-mail achado no site). */
export function emailsDoSite(html: string, dominio: string): string[] {
  const achados = new Set<string>();
  for (const m of (html ?? "").matchAll(/mailto:([^"'?<>\s]+)/gi)) {
    let e: string;
    try {
      e = decodeURIComponent(m[1]).trim().toLowerCase();
    } catch {
      continue;
    }
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && dominioDoEmail(e) === dominio && e.length <= 254) achados.add(e);
  }
  return [...achados];
}

// ---------------------------------------------------------------------------------------------------------------------
// robots.txt (RFC 9309): grupo do nosso robô ou "*"; vale a regra mais longa que casar; empate → Allow.
// ---------------------------------------------------------------------------------------------------------------------
type Regra = { permitir: boolean; caminho: string };

export function regrasRobots(texto: string, robo = NOME_ROBO): Regra[] {
  const grupos: { agentes: string[]; regras: Regra[] }[] = [];
  let atual: { agentes: string[]; regras: Regra[] } | null = null;
  let ultimaFoiAgente = false;
  for (const linhaBruta of (texto ?? "").split(/\r?\n/)) {
    const linha = linhaBruta.replace(/#.*$/, "").trim();
    const m = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(linha);
    if (!m) continue;
    const campo = m[1].toLowerCase();
    const valor = m[2].trim();
    if (campo === "user-agent") {
      if (!atual || !ultimaFoiAgente) {
        atual = { agentes: [], regras: [] };
        grupos.push(atual);
      }
      atual.agentes.push(valor.toLowerCase());
      ultimaFoiAgente = true;
    } else if (campo === "allow" || campo === "disallow") {
      ultimaFoiAgente = false;
      if (!atual) continue;
      if (campo === "disallow" && valor === "") continue; // "Disallow:" vazio = tudo liberado
      atual.regras.push({ permitir: campo === "allow", caminho: valor });
    } else {
      ultimaFoiAgente = false;
    }
  }
  const nome = robo.toLowerCase();
  const nossos = grupos.filter((g) => g.agentes.some((a) => a !== "*" && nome.startsWith(a.replace(/\/.*$/, ""))));
  const escolhidos = nossos.length ? nossos : grupos.filter((g) => g.agentes.includes("*"));
  return escolhidos.flatMap((g) => g.regras);
}

function casa(caminho: string, padrao: string): boolean {
  const ancorado = padrao.endsWith("$");
  const p = ancorado ? padrao.slice(0, -1) : padrao;
  const re = new RegExp(`^${p.split("*").map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*")}${ancorado ? "$" : ""}`);
  return re.test(caminho);
}

/** O robots.txt permite ler este caminho (com a busca, ex.: "/contato?x=1")? */
export function robotsPermite(texto: string | null, caminho: string, robo = NOME_ROBO): boolean {
  if (!texto) return true;
  let melhor: Regra | null = null;
  for (const r of regrasRobots(texto, robo)) {
    if (!casa(caminho, r.caminho)) continue;
    if (!melhor || r.caminho.length > melhor.caminho.length || (r.caminho.length === melhor.caminho.length && r.permitir)) melhor = r;
  }
  return melhor ? melhor.permitir : true;
}
