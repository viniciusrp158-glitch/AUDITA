import Link from "next/link";
import {
  BookOpen,
  Building2,
  Calculator,
  CalendarCheck2,
  ChartColumn,
  ClipboardList,
  GraduationCap,
  Target,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { Logo } from "@/components/brand";
import { ContinueList } from "@/components/continue-list";
import { GlobalSearch } from "@/components/global-search";
import { greeting, shortDate } from "@/components/greeting";
import { canSee, firstName } from "@/components/nav-items";
import { Avatar } from "@/components/ui";
import { requireAppUser } from "@/lib/auth";
import { NAV_ROLES } from "@/lib/permissions";
import { getGoalProgress } from "@/lib/prospect/goal";
import { getNeedsYou, getTodayData, pendingCount } from "./hoje/data";

export const metadata = { title: "Início" };

type Circle = { href: string; label: string; icon: LucideIcon; tone: string };
type Slide = { href: string; title: string; sub?: string; icon: LucideIcon; card: string; chip: string; testid: string };

const CIRCLES: Circle[] = [
  { href: "/prospeccao", label: "Prospectar", icon: Target, tone: "bg-green text-on-green" },
  { href: "/clientes", label: "Clientes", icon: Building2, tone: "bg-tint text-navy" },
  { href: "/orcamentos", label: "Orçamentos", icon: Calculator, tone: "bg-tint text-navy" },
  { href: "/demandas", label: "Demandas", icon: ClipboardList, tone: "bg-tint text-navy" },
];

/**
 * Início (V2, 25/12/2026 — pedido do Diretor, celular primeiro): saudação, botões grandes em círculo para o que mais se
 * usa, cartões em carrossel com os demais módulos e "Continue de onde parou". Os indicadores foram para /indicadores.
 */
export default async function InicioPage() {
  const user = await requireAppUser(NAV_ROLES["/"]);
  const now = new Date();
  const [day, needs, goal] = await Promise.all([
    canSee(user.role, "/hoje") ? getTodayData().catch(() => null) : Promise.resolve(null),
    canSee(user.role, "/hoje") ? getNeedsYou(user.role).catch(() => []) : Promise.resolve([]),
    canSee(user.role, "/prospeccao") ? getGoalProgress(user.id).catch(() => null) : Promise.resolve(null),
  ]);
  const pend = day ? pendingCount(day, needs) : 0;

  const slides: Slide[] = [
    {
      href: "/hoje",
      title: pend > 0 ? `${pend} ${pend === 1 ? "coisa pede" : "coisas pedem"} ação hoje` : "Hoje está tudo em dia",
      sub: goal ? `${goal.today} de ${goal.goal} contatos` : undefined,
      icon: CalendarCheck2,
      card: "bg-green text-on-green",
      chip: "bg-white/45",
      testid: "slide-hoje",
    },
    { href: "/treinamentos", title: "Audita Academy", sub: "Cursos e alunos", icon: GraduationCap, card: "bg-marinho text-white dark:ring-1 dark:ring-white/10", chip: "bg-white/15", testid: "slide-academy" },
    { href: "/biblioteca", title: "Biblioteca de documentos", icon: BookOpen, card: "bg-blue/15 text-ink", chip: "bg-white/70 dark:bg-white/10", testid: "slide-biblioteca" },
    { href: "/caixa", title: "Caixa do mês", sub: "Entradas e saídas", icon: Wallet, card: "bg-tint text-ink", chip: "bg-white/80 dark:bg-white/10", testid: "slide-caixa" },
    { href: "/indicadores", title: "Indicadores e metas", icon: ChartColumn, card: "bg-white text-ink border border-line/70", chip: "bg-tint", testid: "slide-indicadores" },
  ].filter((s) => canSee(user.role, s.href));

  return (
    <div className="anim-rise -mt-1 space-y-7 pt-[env(safe-area-inset-top)] lg:mt-0 lg:pt-0">
      <header className="space-y-4">
        <div className="flex items-center justify-between gap-3 lg:hidden">
          <Logo width={136} />
          <div className="flex items-center gap-2">
            <GlobalSearch compact />
            <Link href="/perfil" aria-label="Perfil" className="rounded-full transition active:scale-95">
              <Avatar name={user.fullName} size={44} />
            </Link>
          </div>
        </div>
        <div>
          <h1 className="text-[28px] font-extrabold leading-tight tracking-tight text-ink sm:text-3xl" data-testid="saudacao">
            {greeting(now)}, {firstName(user.fullName)}
          </h1>
          <p className="mt-0.5 text-[15px] font-medium text-muted first-letter:uppercase">{shortDate(now)}</p>
        </div>
      </header>

      {/* Botões grandes em círculo: o que mais se usa no dia */}
      <nav aria-label="Atalhos principais" className="grid grid-cols-4 gap-2 sm:max-w-xl">
        {CIRCLES.filter((c) => canSee(user.role, c.href)).map(({ href, label, icon: Icon, tone }) => (
          <Link key={href} href={href} className="group flex min-w-0 flex-col items-center gap-2 text-center">
            <span className={`grid size-[68px] place-items-center rounded-full shadow-card transition group-active:scale-95 sm:size-[76px] ${tone}`}>
              <Icon size={28} strokeWidth={1.75} aria-hidden />
            </span>
            <span className="max-w-full truncate text-[13px] font-bold text-ink">{label}</span>
          </Link>
        ))}
      </nav>

      {/* Cartões em carrossel (desliza para o lado no celular) */}
      {slides.length > 0 && (
        <section aria-label="Módulos">
          <ul className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 sm:-mx-8 sm:px-8 lg:mx-0 lg:grid lg:grid-cols-5 lg:overflow-visible lg:px-0">
            {slides.map(({ href, title, sub, icon: Icon, card, chip, testid }) => (
              <li key={href} className="w-[42%] max-w-[190px] shrink-0 snap-start lg:w-auto lg:max-w-none">
                <Link
                  href={href}
                  data-testid={testid}
                  className={`flex aspect-[1/1.05] flex-col justify-between rounded-3xl p-4 shadow-card transition active:scale-[0.97] lg:aspect-[4/3] ${card}`}
                >
                  <span className={`grid size-10 place-items-center rounded-full ${chip}`} aria-hidden>
                    <Icon size={20} />
                  </span>
                  <span>
                    <span className="line-clamp-2 text-[17px] font-extrabold leading-tight">{title}</span>
                    {sub && <span className="mt-1 block truncate text-xs font-semibold opacity-75">{sub}</span>}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="continue-titulo">
        <h2 id="continue-titulo" className="text-[22px] font-extrabold tracking-tight text-ink">
          Continue de onde parou
        </h2>
        <p className="mb-3 text-sm text-muted">Os últimos registros que você abriu neste aparelho.</p>
        <ContinueList />
      </section>
    </div>
  );
}
