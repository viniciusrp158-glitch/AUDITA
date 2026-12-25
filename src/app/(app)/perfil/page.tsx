import Link from "next/link";
import { BookOpen, ChevronRight, CircleHelp, Crown, Settings, UserRound, type LucideIcon } from "lucide-react";
import { canSee, modulesFor } from "@/components/nav-items";
import { NotificationsCard } from "@/components/notifications-card";
import { SignOutButton } from "@/components/sign-out";
import { ThemeToggle } from "@/components/theme-toggle";
import { Avatar } from "@/components/ui";
import { requireAppUser } from "@/lib/auth";
import { ROLE_LABEL } from "@/lib/permissions";
import { getThemeCookie } from "@/lib/theme";

export const metadata = { title: "Perfil" };

type Big = { href: string; label: string; sub: string; icon: LucideIcon; tone: string };

const BIG: Big[] = [
  { href: "/conta", label: "Minha conta", sub: "Dados, senha e segurança", icon: UserRound, tone: "bg-green text-on-green" },
  { href: "/configuracoes", label: "Configurações", sub: "Parâmetros e serviços", icon: Settings, tone: "bg-marinho text-white" },
  { href: "/biblioteca", label: "Biblioteca", sub: "Documentos AUDDOC", icon: BookOpen, tone: "bg-blue/15 text-blue" },
  { href: "/perfil/ajuda", label: "Ajuda", sub: "Como usar no celular", icon: CircleHelp, tone: "bg-warn/15 text-warn" },
];

/**
 * Perfil (V2, 25/12/2026): a conta em cartões grandes, o tema, o espaço das notificações (onda 2), todos os módulos em
 * grade e Sair. É daqui que, no celular, se chega a qualquer módulo que não está na barra inferior.
 */
export default async function PerfilPage() {
  const user = await requireAppUser();
  const theme = await getThemeCookie();
  const modules = modulesFor(user.role);

  return (
    <div className="anim-rise space-y-7">
      <header className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-[32px] font-extrabold leading-tight tracking-tight text-ink">Perfil</h1>
          <p className="truncate text-[15px] font-semibold text-ink" data-testid="perfil-nome">
            {user.fullName}
          </p>
          <p className="flex items-center gap-1 truncate text-sm text-muted">
            {user.isMaster && <Crown size={14} className="shrink-0 text-green-dark" aria-hidden />}
            {user.isMaster ? "Usuário mestre" : ROLE_LABEL[user.role]}
          </p>
        </div>
        <Avatar name={user.fullName} size={72} className="shadow-card" />
      </header>

      <section aria-labelledby="conta-titulo">
        <h2 id="conta-titulo" className="mb-3 text-[22px] font-extrabold tracking-tight text-ink">
          Gerencie sua conta
        </h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {BIG.filter((b) => b.href === "/perfil/ajuda" || canSee(user.role, b.href)).map(({ href, label, sub, icon: Icon, tone }) => (
            <Link
              key={href}
              href={href}
              className="flex aspect-[1/0.92] flex-col justify-between rounded-3xl border border-line/70 bg-white p-4 shadow-card transition active:scale-[0.97] lg:aspect-[4/3]"
            >
              <span className={`grid size-14 place-items-center rounded-2xl ${tone}`} aria-hidden>
                <Icon size={26} strokeWidth={1.9} />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-[17px] font-extrabold text-ink">{label}</span>
                <span className="block truncate text-xs text-muted">{sub}</span>
              </span>
            </Link>
          ))}
          <div className="col-span-2 lg:col-span-4">
            <NotificationsCard />
          </div>
        </div>
      </section>

      <section aria-labelledby="tema-titulo">
        <h2 id="tema-titulo" className="mb-1 text-[22px] font-extrabold tracking-tight text-ink">
          Aparência
        </h2>
        <p className="mb-3 text-sm text-muted">Automático acompanha o modo claro/escuro do iPhone.</p>
        <div className="max-w-md">
          <ThemeToggle initial={theme} />
        </div>
      </section>

      <section aria-labelledby="modulos-titulo">
        <h2 id="modulos-titulo" className="mb-3 text-[22px] font-extrabold tracking-tight text-ink">
          Todos os módulos
        </h2>
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-7" data-testid="todos-modulos">
          {modules.map(({ href, label, short, icon: Icon }) => (
            <li key={href}>
              <Link
                href={href}
                className="flex h-full min-h-[104px] flex-col items-center justify-center gap-2 rounded-3xl bg-white p-2 text-center shadow-card transition active:scale-[0.96]"
              >
                <span className="grid size-12 place-items-center rounded-full bg-tint text-navy" aria-hidden>
                  <Icon size={22} strokeWidth={1.9} />
                </span>
                <span className="line-clamp-2 text-[13px] font-bold leading-tight text-ink">{short ?? label}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-2">
        <Link href="/conta" className="flex min-h-14 items-center gap-3 rounded-3xl bg-white px-4 shadow-card">
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-ink">{user.email}</span>
            <span className="block text-xs text-muted">E-mail de acesso</span>
          </span>
          <ChevronRight size={18} className="text-muted" aria-hidden />
        </Link>
        <SignOutButton
          label="Sair da conta"
          iconSize={18}
          className="flex min-h-14 w-full items-center justify-center gap-2 rounded-3xl border border-danger/30 bg-white text-[15px] font-bold text-danger transition active:scale-[0.99]"
        />
      </section>
    </div>
  );
}
