import { Suspense } from "react";
import { EnvBadge } from "@/components/brand";
import { NavProgress } from "@/components/nav-progress";
import { ClearFlashParams } from "@/components/clear-flash";
import { NoPermissionNotice } from "@/components/no-permission";
import { canSee } from "@/components/nav-items";
import { RecentOwner } from "@/components/recent";
import { MobileTopBar, Sidebar, TabBar } from "@/components/sidebar";
import { requireAppUser } from "@/lib/auth";
import { countPendingRequests } from "@/lib/clients/queries";
import { countWaitingTooLong } from "@/lib/demands/queries";
import { OPERATE } from "@/lib/permissions";
import { getThemeCookie } from "@/lib/theme";
import { getNeedsYou, getTodayData, pendingCount } from "./hoje/data";

// Todas as páginas internas exigem usuário autorizado (verificação no servidor, a cada requisição).
export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireAppUser();
  const [pending, waiting, cookieTheme, today] = await Promise.all([
    user.role === "admin" ? countPendingRequests() : Promise.resolve(0),
    OPERATE.includes(user.role) ? countWaitingTooLong() : Promise.resolve(0),
    getThemeCookie(),
    // Selo da aba Hoje: o que pede ação no dia (falha na consulta não derruba a casca)
    canSee(user.role, "/hoje")
      ? Promise.all([getTodayData(), getNeedsYou(user.role)]).then(([d, n]) => pendingCount(d, n), () => 0)
      : Promise.resolve(0),
  ]);
  const badges = { "/clientes": pending, "/demandas": waiting, "/hoje": today };
  return (
    <div className="min-h-dvh">
      <Suspense>
        <NavProgress />
      </Suspense>
      <EnvBadge />
      <RecentOwner owner={user.id} />
      <div className="lg:flex">
        <Sidebar
          userName={user.fullName}
          userEmail={user.email}
          role={user.role}
          isMaster={user.isMaster}
          theme={cookieTheme}
          badges={badges}
          badgeTitles={{
            "/clientes": `${pending} solicitação(ões) de cadastro pendente(s)`,
            "/demandas": `${waiting} demanda(s) aguardando o cliente há mais de 48 horas`,
            "/hoje": `${today} item(ns) pedem ação hoje`,
          }}
        />
        <div className="min-w-0 flex-1">
          <MobileTopBar role={user.role} />
          <main className="mx-auto min-w-0 max-w-[1440px] px-4 pb-[calc(var(--tabbar-space)+1.5rem)] pt-4 sm:px-8 lg:py-8">
            <Suspense fallback={null}>
              <NoPermissionNotice />
            </Suspense>
            <ClearFlashParams />
            {children}
          </main>
        </div>
      </div>
      <TabBar userName={user.fullName} role={user.role} badges={badges} />
    </div>
  );
}
