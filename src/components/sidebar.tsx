"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { ChevronLeft, Crown, UserRound } from "lucide-react";
import { Logo, Signature } from "@/components/brand";
import { GlobalSearch } from "@/components/global-search";
import { activeHref, activeTab, navGroupsFor, tabsFor } from "@/components/nav-items";
import { SignOutButton } from "@/components/sign-out";
import { ThemeToggle, type ThemeValue } from "@/components/theme-toggle";
import { Avatar } from "@/components/ui";
import { telaMae, registrar } from "@/lib/nav/parent";
import { ROLE_LABEL, homeFor, type Role } from "@/lib/permissions";

export { NAV, NAV_GROUPS } from "@/components/nav-items";

type ShellProps = {
  userName: string;
  userEmail: string;
  role: Role;
  isMaster: boolean;
  theme: ThemeValue;
  badges?: Record<string, number>;
  /** Texto de ajuda de cada selo (ao passar o mouse). */
  badgeTitles?: Record<string, string>;
};

/**
 * Casca do sistema (V2, 25/12/2026). No computador, a barra lateral com o menu completo por área. No celular, uma
 * barra superior compacta (com Voltar nas telas internas, já que o app instalado não tem o botão do navegador) e a
 * barra inferior flutuante em pílula (Início · Hoje · Prospectar · Perfil). O menu completo de módulos fica no Início
 * e no Perfil; nada fica inacessível.
 */
export function Sidebar({ userName, userEmail, role, isMaster, theme, badges = {}, badgeTitles = {} }: ShellProps) {
  const pathname = usePathname();
  const groups = navGroupsFor(role);
  const all = groups.flatMap((g) => g.items);
  const active = activeHref(pathname, all.map((i) => i.href).concat("/conta", "/perfil"));

  return (
    <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 p-3 pr-0 lg:block" aria-label="Menu principal">
      <div className="flex h-full flex-col overflow-hidden rounded-3xl border border-line/70 bg-white shadow-card">
        <div className="flex flex-col gap-1 px-5 pb-2 pt-4">
          <Link href={homeFor(role)} aria-label="AUDITA, página inicial" className="self-start">
            <Logo width={116} />
          </Link>
          <Signature />
        </div>
        <div className="px-3 pb-1">
          <GlobalSearch />
        </div>

        <nav className="flex-1 overflow-y-auto px-3 pb-2">
          {groups.map((g) => (
            <div key={g.title ?? "inicio"} className={g.title ? "mt-2.5" : "mt-1"}>
              {g.title && <p className="px-3 pb-0.5 text-[11px] font-semibold uppercase tracking-wider text-muted">{g.title}</p>}
              <div className="space-y-px">
                {g.items.map(({ href, label, icon: Icon }) => {
                  const on = active === href;
                  const n = badges[href] ?? 0;
                  return (
                    <Link
                      key={href}
                      href={href}
                      aria-current={on ? "page" : undefined}
                      className={`group flex items-center gap-3 rounded-full px-3 py-[7px] text-sm transition ${
                        on ? "bg-navy font-semibold text-white" : "text-ink hover:bg-tint"
                      }`}
                    >
                      <Icon size={18} className={on ? "text-green" : "text-muted group-hover:text-navy"} aria-hidden />
                      <span className="flex-1">{label}</span>
                      {n > 0 && (
                        <span className="rounded-full bg-danger px-1.5 text-xs font-bold text-white dark:text-marinho" title={badgeTitles[href] ?? String(n)}>
                          {n}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="space-y-2 border-t border-line px-3 pb-3 pt-2.5" data-testid="user-box">
          <Link
            href="/perfil"
            aria-current={active === "/perfil" ? "page" : undefined}
            className="flex items-center gap-2.5 rounded-2xl px-2 py-1 hover:bg-tint"
            title={userEmail}
          >
            <Avatar name={userName} size={34} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-ink">{userName}</span>
              <span className="flex items-center gap-1 truncate text-[11px] font-medium text-muted">
                {isMaster && <Crown size={12} className="text-green-dark" aria-hidden />}
                {isMaster ? "Usuário mestre" : ROLE_LABEL[role]}
              </span>
            </span>
          </Link>
          <div className="flex items-center gap-1">
            <Link
              href="/conta"
              aria-current={active === "/conta" ? "page" : undefined}
              className="flex flex-1 items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-semibold text-muted hover:bg-tint hover:text-navy"
            >
              <UserRound size={15} aria-hidden /> Minha conta
            </Link>
            <SignOutButton
              iconSize={15}
              className="flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-semibold text-muted hover:bg-tint hover:text-navy"
            />
          </div>
          <ThemeToggle initial={theme} compact />
        </div>
      </div>
    </aside>
  );
}

/** Barra superior compacta do celular: Voltar (telas internas), logotipo e busca. No Início, o cabeçalho é a própria tela. */
export function MobileTopBar({ role }: { role: Role }) {
  const pathname = usePathname();
  const router = useRouter();
  // Telas visitadas DENTRO do app nesta aba (o document.referrer não muda na navegação interna do app instalado)
  const pilha = useRef<string[]>([]);
  useEffect(() => {
    pilha.current = registrar(pilha.current, pathname);
  }, [pathname]);
  if (pathname === "/") return null;
  const parts = pathname.split("/").filter(Boolean);
  const nested = parts.length >= 2;
  const back = () => {
    // Veio de outra tela do app: volta para ela; aberto direto (ícone ou notificação): sobe para a tela-mãe que existe
    if (pilha.current.length > 1) router.back();
    else router.push(telaMae(pathname));
  };
  return (
    <header className="sticky top-0 z-30 border-b border-line/60 bg-glass pt-[env(safe-area-inset-top)] lg:hidden">
      <div className="flex h-14 items-center gap-1 px-2">
        {nested ? (
          <button
            type="button"
            onClick={back}
            aria-label="Voltar"
            className="grid size-11 shrink-0 place-items-center rounded-full text-navy active:bg-tint"
          >
            <ChevronLeft size={26} aria-hidden />
          </button>
        ) : (
          <span className="w-2" aria-hidden />
        )}
        <Link href={homeFor(role)} aria-label="AUDITA, página inicial" className="flex min-w-0 flex-1 items-center">
          <Logo width={92} />
        </Link>
        <GlobalSearch compact />
      </div>
    </header>
  );
}

/** Barra inferior flutuante em pílula (celular). A aba ativa ganha uma pílula mais clara por trás; Hoje mostra o selo
 *  de pendências e Perfil, a inicial do nome em círculo. */
export function TabBar({ userName, role, badges = {} }: { userName: string; role: Role; badges?: Record<string, number> }) {
  const pathname = usePathname();
  const tabs = tabsFor(role);
  const active = activeTab(pathname, tabs);
  return (
    <nav
      aria-label="Atalhos"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-3 pb-[calc(env(safe-area-inset-bottom)+0.625rem)] lg:hidden"
    >
      <div
        className="pointer-events-auto grid w-full max-w-md gap-1 rounded-full border border-line/60 bg-glass p-1.5 shadow-float"
        style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
      >
        {tabs.map(({ href, label, icon: Icon, kind }) => {
          const on = active === href;
          const n = badges[href] ?? 0;
          return (
            <Link
              key={href}
              href={href}
              aria-current={on ? "page" : undefined}
              className={`relative flex h-[52px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-full text-[11px] transition active:scale-95 ${
                on ? "bg-navy/10 font-bold text-navy" : "font-medium text-muted"
              }`}
            >
              {kind === "perfil" ? (
                <Avatar name={userName} size={24} className={on ? "ring-2 ring-navy/70 ring-offset-1 ring-offset-transparent" : ""} />
              ) : (
                Icon && <Icon size={22} strokeWidth={on ? 2.4 : 2} aria-hidden />
              )}
              <span className="max-w-full truncate">{label}</span>
              {n > 0 && (
                <>
                  <span
                    aria-hidden
                    className="absolute left-1/2 top-1 ml-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-danger px-1 text-[10px] font-bold leading-none text-white dark:text-marinho"
                  >
                    {n > 99 ? "99+" : n}
                  </span>
                  <span className="sr-only">, {n} pendência(s)</span>
                </>
              )}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
