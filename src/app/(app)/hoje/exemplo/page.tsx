import { notFound } from "next/navigation";
import { greeting, shortDate } from "@/components/greeting";
import { hojeExemplo } from "@/components/hoje/exemplo";
import { TelaHoje } from "@/components/hoje/tela-hoje";
import { firstName } from "@/components/nav-items";
import { requireAppUser } from "@/lib/auth";
import { isProduction } from "@/lib/env";
import { todaySaoPaulo } from "@/lib/format";

export const metadata = { title: "Hoje (exemplo)" };

/**
 * Exemplo da tela Hoje com dados FICTÍCIOS "[TESTE]" (fila contato a contato e aprovação de textos), para ver e testar
 * a tela enquanto o ambiente não tem a fila do robô. Só fora da produção e só para administradores; nada é gravado.
 */
export default async function HojeExemploPage() {
  if (isProduction) notFound();
  const user = await requireAppUser(["admin"]);
  const now = new Date();
  return (
    <>
      <p className="mb-4 rounded-2xl bg-warn/15 px-4 py-3 text-sm font-semibold text-ink" data-testid="aviso-exemplo">
        🧪 Exemplo com dados fictícios [TESTE]. Nada aqui é gravado.
      </p>
      <TelaHoje hoje={hojeExemplo(todaySaoPaulo(), user.fullName, now)} subtitulo={`${shortDate(now)} · ${greeting(now)}, ${firstName(user.fullName)}`} podeAprovar simular />
    </>
  );
}
