/**
 * Leitura de páginas públicas do site da empresa, com cuidado:
 *  - 8 segundos por página, no máximo 1,5 MB, só HTML (e texto, para o robots.txt);
 *  - até 5 redirecionamentos, conferidos um a um;
 *  - nunca acessa endereço interno (rede local, loopback, link-local…): a resolução de nome é feita e conferida aqui,
 *    e a conexão usa o endereço conferido (sem "troca de DNS" no meio do caminho);
 *  - identifica-se como AUDITA-robo/1.0 (+https://audita.seg.br).
 */
import { lookup as dnsLookup } from "node:dns";
import http from "node:http";
import https from "node:https";
import { isIP, type LookupFunction } from "node:net";
import zlib from "node:zlib";
import { USER_AGENT } from "./site";

export const TEMPO_LIMITE_MS = 8_000;
export const TAMANHO_MAX = 1_500_000;
const MAX_REDIRECIONAMENTOS = 5;

export class ErroLeitura extends Error {
  constructor(
    readonly tipo: "sem_site" | "bloqueado" | "erro",
    mensagem: string,
  ) {
    super(mensagem);
  }
}

/** Endereço que não pode ser acessado (rede interna, reservado, documentação…). */
export function enderecoProibido(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b, c] = ip.split(".").map(Number);
    return (
      a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 192 && b === 0 && (c === 0 || c === 2)) || (a === 198 && (b === 18 || b === 19)) ||
      (a === 198 && b === 51 && c === 100) || (a === 203 && b === 0 && c === 113) || a >= 224
    );
  }
  if (isIP(ip) === 6) {
    const s = ip.toLowerCase();
    if (s === "::" || s === "::1") return true;
    const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(s);
    if (v4) return enderecoProibido(v4[1]);
    return /^(fc|fd|fe8|fe9|fea|feb|ff)/.test(s) || s.startsWith("2001:db8") || s.startsWith("64:ff9b");
  }
  return true;
}

const lookupSeguro: LookupFunction = (host, opcoes, callback) => {
  dnsLookup(host, { ...opcoes, all: true }, (erro, enderecos) => {
    if (erro) return callback(erro, "", 0);
    const lista = (enderecos as unknown as { address: string; family: number }[]) ?? [];
    const bom = lista.find((e) => !enderecoProibido(e.address));
    if (!bom || lista.some((e) => enderecoProibido(e.address))) {
      const e = new Error(`Endereço interno recusado: ${host}`) as NodeJS.ErrnoException;
      e.code = "EAUDITAINTERNO";
      return callback(e, "", 0);
    }
    if ((opcoes as { all?: boolean }).all) return (callback as unknown as (e: null, a: { address: string; family: number }[]) => void)(null, [bom]);
    callback(null, bom.address, bom.family);
  });
};

export type Pagina = { url: string; status: number; tipo: string; corpo: string };

function umaRequisicao(url: URL, aceitar: string): Promise<{ status: number; local: string | null; tipo: string; corpo: string }> {
  return new Promise((resolve, reject) => {
    if (isIP(url.hostname.replace(/^\[|\]$/g, ""))) return reject(new ErroLeitura("bloqueado", "Endereço por número não é lido"));
    const mod = url.protocol === "https:" ? https : http;
    const req = mod.request(
      url,
      {
        method: "GET",
        lookup: lookupSeguro,
        headers: { "user-agent": USER_AGENT, accept: aceitar, "accept-language": "pt-BR,pt;q=0.9", "accept-encoding": "gzip, deflate, br" },
        timeout: TEMPO_LIMITE_MS,
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const local = typeof res.headers.location === "string" ? res.headers.location : null;
        const tipo = String(res.headers["content-type"] ?? "").toLowerCase();
        if (status >= 300 && status < 400) {
          res.resume();
          return resolve({ status, local, tipo, corpo: "" });
        }
        const enc = String(res.headers["content-encoding"] ?? "").toLowerCase();
        const fluxo = enc === "gzip" ? res.pipe(zlib.createGunzip()) : enc === "deflate" ? res.pipe(zlib.createInflate()) : enc === "br" ? res.pipe(zlib.createBrotliDecompress()) : res;
        const partes: Buffer[] = [];
        let total = 0;
        fluxo.on("data", (c: Buffer) => {
          total += c.length;
          if (total > TAMANHO_MAX) {
            req.destroy();
            resolve({ status, local, tipo, corpo: Buffer.concat(partes).toString("utf8") });
            return;
          }
          partes.push(c);
        });
        fluxo.on("end", () => resolve({ status, local, tipo, corpo: Buffer.concat(partes).toString("utf8") }));
        fluxo.on("error", (e) => reject(e));
      },
    );
    const limite = setTimeout(() => req.destroy(new ErroLeitura("erro", "Tempo esgotado (8 s)")), TEMPO_LIMITE_MS);
    req.on("close", () => clearTimeout(limite));
    req.on("timeout", () => req.destroy(new ErroLeitura("erro", "Tempo esgotado (8 s)")));
    req.on("error", (e) => reject(e));
    req.end();
  });
}

/** Lê a página seguindo até 5 redirecionamentos (http/https). */
export async function lerPagina(endereco: string, aceitar = "text/html,application/xhtml+xml;q=0.9,*/*;q=0.1"): Promise<Pagina> {
  let url = new URL(endereco);
  for (let i = 0; i <= MAX_REDIRECIONAMENTOS; i++) {
    if (url.protocol !== "https:" && url.protocol !== "http:") throw new ErroLeitura("bloqueado", "Endereço não é http/https");
    if (url.port && !["80", "443"].includes(url.port)) throw new ErroLeitura("bloqueado", "Porta fora do padrão");
    let r: Awaited<ReturnType<typeof umaRequisicao>>;
    try {
      r = await umaRequisicao(url, aceitar);
    } catch (e) {
      if (e instanceof ErroLeitura) throw e;
      const code = (e as NodeJS.ErrnoException).code ?? "";
      if (code === "EAUDITAINTERNO") throw new ErroLeitura("bloqueado", "Endereço interno recusado");
      if (["ENOTFOUND", "EAI_AGAIN", "ENODATA", "ECONNREFUSED"].includes(code)) throw new ErroLeitura("sem_site", `Site não responde (${code})`);
      throw new ErroLeitura("erro", `Falha na leitura (${code || String(e).slice(0, 80)})`);
    }
    if (r.status >= 300 && r.status < 400 && r.local) {
      url = new URL(r.local, url);
      continue;
    }
    return { url: url.toString(), status: r.status, tipo: r.tipo, corpo: r.corpo };
  }
  throw new ErroLeitura("erro", "Redirecionamentos demais");
}
