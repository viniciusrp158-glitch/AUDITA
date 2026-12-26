/**
 * Mapa de navegação do sistema (V2, 25/12/2026): menu da barra lateral do computador, abas da barra inferior do
 * celular, círculos e cartões do Início e a grade "Todos os módulos" do Perfil. Cada item só aparece para o nível que
 * tem acesso (NAV_ROLES) — a proteção efetiva continua no servidor e no banco.
 */
import {
  BookOpen,
  Building2,
  Calculator,
  CalendarCheck2,
  ChartColumn,
  ClipboardList,
  GraduationCap,
  House,
  Settings,
  Target,
  Wallet,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { NAV_ROLES, type Role } from "@/lib/permissions";

export type NavItem = { href: string; label: string; icon: LucideIcon; short?: string };

/** Menu por área (Frente A, A3) com Hoje e Indicadores (V2). */
export const NAV_GROUPS: { title: string | null; items: NavItem[] }[] = [
  {
    title: null,
    items: [
      { href: "/", label: "Início", icon: House },
      { href: "/hoje", label: "Hoje", icon: CalendarCheck2 },
    ],
  },
  {
    title: "Comercial",
    items: [
      { href: "/prospeccao", label: "Prospecção", icon: Target },
      { href: "/clientes", label: "Clientes", icon: Building2 },
      { href: "/demandas", label: "Demandas", icon: ClipboardList },
      { href: "/orcamentos", label: "Orçamentos", icon: Calculator },
    ],
  },
  {
    title: "Operação",
    items: [
      { href: "/demandas/servicos", label: "Serviços em execução", icon: Wrench, short: "Serviços" },
      { href: "/treinamentos", label: "Audita Academy", icon: GraduationCap, short: "Academy" },
    ],
  },
  {
    title: "Gestão",
    items: [
      { href: "/indicadores", label: "Indicadores", icon: ChartColumn },
      { href: "/caixa", label: "Caixa", icon: Wallet },
      { href: "/biblioteca", label: "Biblioteca", icon: BookOpen },
      { href: "/configuracoes", label: "Configurações", icon: Settings },
    ],
  },
];
export const NAV: NavItem[] = NAV_GROUPS.flatMap((g) => g.items);

/** Páginas sem restrição de nível (qualquer usuário ativo): Perfil e Minha conta. */
const OPEN = ["/perfil", "/conta"];

export function canSee(role: Role, href: string): boolean {
  return OPEN.includes(href) || Boolean(NAV_ROLES[href]?.includes(role));
}

export function navGroupsFor(role: Role) {
  return NAV_GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => canSee(role, i.href)) })).filter((g) => g.items.length);
}

/** Todos os módulos que o nível acessa (grade do Perfil), na ordem do menu. */
export function modulesFor(role: Role): NavItem[] {
  return NAV.filter((i) => canSee(role, i.href));
}

export type Tab = { href: string; label: string; icon: LucideIcon | null; kind?: "perfil" };

/**
 * Abas da barra inferior: Início · Hoje · Prospectar · Perfil. Quem não tem o Início (operador) vê no lugar a sua
 * página inicial (Clientes); as demais só aparecem para quem tem acesso. O Perfil é de todos e leva aos demais módulos.
 */
export function tabsFor(role: Role): Tab[] {
  const tabs: Tab[] = [];
  if (canSee(role, "/")) tabs.push({ href: "/", label: "Início", icon: House });
  else if (canSee(role, "/clientes")) tabs.push({ href: "/clientes", label: "Clientes", icon: Building2 });
  if (canSee(role, "/hoje")) tabs.push({ href: "/hoje", label: "Hoje", icon: CalendarCheck2 });
  if (canSee(role, "/prospeccao")) tabs.push({ href: "/prospeccao", label: "Prospectar", icon: Target });
  tabs.push({ href: "/perfil", label: "Perfil", icon: null, kind: "perfil" });
  return tabs;
}

/** Item ativo: o de endereço mais longo que contém a página (Serviços em execução ganha de Demandas). */
export function activeHref(pathname: string, hrefs: string[]): string | null {
  let best: string | null = null;
  for (const h of hrefs) {
    const hit = h === "/" ? pathname === "/" : pathname === h || pathname.startsWith(`${h}/`);
    if (hit && (!best || h.length > best.length)) best = h;
  }
  return best;
}

/** Aba ativa: Minha conta e a Ajuda contam como Perfil; o restante segue o endereço. */
export function activeTab(pathname: string, tabs: Tab[]): string | null {
  if (pathname === "/conta" || pathname.startsWith("/conta/")) return "/perfil";
  return activeHref(pathname, tabs.map((t) => t.href));
}

/** Primeiro nome para saudações e a inicial do avatar (ignora marcas como "[TESTE]" no começo do nome). */
export function firstName(fullName: string): string {
  return fullName.replace(/^(\s*\[[^\]]*\])+/, "").trim().split(/\s+/)[0] ?? "";
}
export function initialOf(fullName: string): string {
  return (firstName(fullName)[0] ?? "?").toLocaleUpperCase("pt-BR");
}
