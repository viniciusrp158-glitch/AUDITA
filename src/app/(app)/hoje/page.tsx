import { greeting, shortDate } from "@/components/greeting";
import { LimparSelo } from "@/components/hoje/limpar-selo";
import { TelaHoje } from "@/components/hoje/tela-hoje";
import { firstName } from "@/components/nav-items";
import { requireAppUser } from "@/lib/auth";
import { countPendingRequests } from "@/lib/clients/queries";
import { getHoje } from "@/lib/hoje/queries";
import { OPERATE } from "@/lib/permissions";
import { getGoalProgress } from "@/lib/prospect/goal";

export const metadata = { title: "Hoje" };

/**
 * Hoje (V2, onda 2): abre pela notificação das 8h. Dados de getHoje() (src/lib/hoje, agente Robôs), pela sessão do
 * usuário (RLS). Ao abrir, zera o número no ícone do app.
 */
export default async function HojePage() {
  const user = await requireAppUser(OPERATE);
  const now = new Date();
  const [hoje, cadastros, goal] = await Promise.all([
    getHoje(),
    user.role === "admin" ? countPendingRequests().catch(() => 0) : Promise.resolve(0),
    getGoalProgress(user.id).catch(() => null),
  ]);
  return (
    <>
      <LimparSelo />
      <TelaHoje
        hoje={hoje}
        subtitulo={`${shortDate(now)} · ${greeting(now)}, ${firstName(user.fullName)}`}
        podeAprovar={user.isMaster}
        cadastros={cadastros}
        sequencia={goal?.streak ?? null}
      />
    </>
  );
}
