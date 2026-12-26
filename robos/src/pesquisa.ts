/**
 * Pesquisa de uma empresa: a partir do domínio do e-mail próprio, lê a página inicial (https, depois www, depois http)
 * e /contato, respeitando o robots.txt, e procura um link de WhatsApp publicado pela própria empresa.
 * A leitura é injetável (testes usam páginas falsas).
 */
import { ErroLeitura, lerPagina, type Pagina } from "./http";
import { emailsDoSite, enderecosIniciais, mesmoSite, paginaContato, robotsPermite } from "./site";
import { escolherWhatsapp } from "./whatsapp";

export type ResultadoPesquisa = {
  situacao: "encontrado" | "sem_whatsapp" | "sem_site" | "bloqueado" | "erro";
  site: string | null;
  whatsapp: string | null;
  celular: boolean | null;
  evidencia: string | null;
  email: string | null;
  erro: string | null;
};

export type Leitor = (url: string, aceitar?: string) => Promise<Pagina>;

const ehHtml = (p: Pagina) => p.status >= 200 && p.status < 300 && /text\/html|application\/xhtml/.test(p.tipo);

/** robots.txt da origem: null = sem regras (404 etc.); "erro" = servidor fora do ar (tentar outro dia). */
async function lerRobots(origem: string, ler: Leitor): Promise<string | null | "erro"> {
  try {
    const r = await ler(`${origem}/robots.txt`, "text/plain,*/*;q=0.1");
    if (r.status >= 500) return "erro";
    if (r.status >= 400) return null;
    return r.tipo.includes("text/html") ? null : r.corpo; // página "não encontrado" com status 200
  } catch (e) {
    if (e instanceof ErroLeitura && e.tipo === "sem_site") throw e;
    return "erro";
  }
}

export async function pesquisarSite(dominio: string, ler: Leitor = lerPagina): Promise<ResultadoPesquisa> {
  const base: ResultadoPesquisa = { situacao: "sem_site", site: null, whatsapp: null, celular: null, evidencia: null, email: null, erro: null };
  let ultimoErro: ErroLeitura | null = null;
  for (const inicio of enderecosIniciais(dominio)) {
    const origem = new URL(inicio).origin;
    try {
      const robots = await lerRobots(origem, ler);
      if (robots === "erro") {
        ultimoErro = new ErroLeitura("erro", "robots.txt indisponível");
        continue;
      }
      if (!robotsPermite(robots, "/")) return { ...base, situacao: "bloqueado", site: inicio, erro: "O robots.txt não permite a leitura" };
      const home = await ler(inicio);
      if (!mesmoSite(home.url, dominio)) return { ...base, situacao: "sem_site", site: home.url.slice(0, 300), erro: "O endereço leva para outro site" };
      if (!ehHtml(home)) {
        ultimoErro = new ErroLeitura(home.status >= 500 ? "erro" : "sem_site", `Página inicial respondeu ${home.status}`);
        continue;
      }
      const site = new URL(home.url).origin + "/";
      const email = emailsDoSite(home.corpo, dominio)[0] ?? null;
      const achado = escolherWhatsapp(home.corpo);
      if (achado) return { ...base, situacao: "encontrado", site, whatsapp: achado.numero, celular: achado.celular, evidencia: home.url.slice(0, 500), email };
      // Página de contato (no mesmo endereço que respondeu, se o robots.txt deixar)
      const contato = paginaContato(home.url);
      const robotsFinal = new URL(home.url).origin === origem ? robots : await lerRobots(new URL(home.url).origin, ler);
      if (robotsFinal !== "erro" && robotsPermite(robotsFinal, "/contato")) {
        try {
          const pc = await ler(contato);
          if (ehHtml(pc) && mesmoSite(pc.url, dominio)) {
            const noContato = escolherWhatsapp(pc.corpo);
            const emailContato = email ?? emailsDoSite(pc.corpo, dominio)[0] ?? null;
            if (noContato) return { ...base, situacao: "encontrado", site, whatsapp: noContato.numero, celular: noContato.celular, evidencia: pc.url.slice(0, 500), email: emailContato };
            return { ...base, situacao: "sem_whatsapp", site, email: emailContato };
          }
        } catch {
          /* sem página de contato: vale a inicial */
        }
      }
      return { ...base, situacao: "sem_whatsapp", site, email };
    } catch (e) {
      ultimoErro = e instanceof ErroLeitura ? e : new ErroLeitura("erro", String(e).slice(0, 120));
      if (ultimoErro.tipo === "bloqueado") return { ...base, situacao: "bloqueado", site: inicio, erro: ultimoErro.message };
    }
  }
  if (!ultimoErro || ultimoErro.tipo === "sem_site") return { ...base, situacao: "sem_site", erro: ultimoErro?.message ?? null };
  return { ...base, situacao: "erro", erro: ultimoErro.message };
}

/** Executa tarefas com no máximo `limite` ao mesmo tempo. */
export async function emParalelo<T>(itens: T[], limite: number, fn: (item: T) => Promise<void>): Promise<void> {
  let i = 0;
  const trabalhador = async () => {
    while (i < itens.length) {
      const item = itens[i++];
      await fn(item);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limite, itens.length) }, trabalhador));
}
