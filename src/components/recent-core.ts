/**
 * "Continue de onde parou" (Início V2): os últimos registros abertos, guardados só neste aparelho (localStorage) e só
 * para o usuário que os abriu. Aqui fica a lógica pura (testada em tests/unit/v2-app.test.ts); o acesso ao aparelho
 * está em components/recent.tsx.
 */
import { Building2, Calculator, ClipboardList, Target, type LucideIcon } from "lucide-react";

export type RecentKind = "cliente" | "lead" | "demanda" | "orcamento";
export type RecentItem = { kind: RecentKind; href: string; title: string; detail?: string; at: number };
export type RecentStore = { owner: string | null; items: RecentItem[] };

export const RECENT_KEY = "audita:recentes:v1";
export const RECENT_MAX = 8;

/** Miniatura por tipo de registro (não temos fotos): quadrado arredondado com ícone e cor própria. */
export const RECENT_KIND: Record<RecentKind, { label: string; icon: LucideIcon; tile: string }> = {
  lead: { label: "Lead", icon: Target, tile: "bg-green text-on-green" },
  cliente: { label: "Cliente", icon: Building2, tile: "bg-blue/15 text-blue" },
  demanda: { label: "Demanda", icon: ClipboardList, tile: "bg-warn/15 text-warn" },
  orcamento: { label: "Orçamento", icon: Calculator, tile: "bg-marinho text-branco" },
};

const KINDS = Object.keys(RECENT_KIND) as RecentKind[];

/** Coloca o registro no topo, sem repetir o mesmo endereço, e guarda no máximo RECENT_MAX. */
export function pushRecent(items: RecentItem[], item: Omit<RecentItem, "at">, now: number): RecentItem[] {
  const clean: RecentItem = {
    kind: item.kind,
    href: item.href,
    title: item.title.trim().slice(0, 120),
    ...(item.detail ? { detail: item.detail.trim().slice(0, 120) } : {}),
    at: now,
  };
  return [clean, ...items.filter((i) => i.href !== item.href)].slice(0, RECENT_MAX);
}

/** Lê o que está guardado, descartando qualquer coisa fora do formato (aparelho com dado antigo ou alterado). */
export function parseStore(raw: string | null): RecentStore {
  try {
    const v = raw ? (JSON.parse(raw) as Partial<RecentStore>) : null;
    const items = Array.isArray(v?.items)
      ? v.items.filter(
          (i): i is RecentItem =>
            !!i && KINDS.includes(i.kind) && typeof i.href === "string" && i.href.startsWith("/") && !i.href.startsWith("//") && typeof i.title === "string" && typeof i.at === "number",
        )
      : [];
    return { owner: typeof v?.owner === "string" ? v.owner : null, items: items.slice(0, RECENT_MAX) };
  } catch {
    return { owner: null, items: [] };
  }
}

/** Outro usuário entrou no mesmo aparelho: a lista começa vazia (ninguém vê o que o outro abriu). */
export function forOwner(store: RecentStore, owner: string): RecentStore {
  return store.owner === owner ? store : { owner, items: [] };
}

/** "há 5 min", "há 2 h", "ontem", "há 3 dias" ou a data (dd/mm). */
export function sinceLabel(at: number, now: number): string {
  const min = Math.max(0, Math.round((now - at) / 60000));
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.round(h / 24);
  if (d === 1) return "ontem";
  if (d < 7) return `há ${d} dias`;
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" }).format(new Date(at));
}
