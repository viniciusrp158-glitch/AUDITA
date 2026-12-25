import { BellRing } from "lucide-react";

/**
 * Espaço das notificações no Perfil (V2, onda 1). Na onda 2 este cartão liga o "Ativar notificações" e o "Enviar
 * notificação de teste" às rotas de push do agente Robôs (src/app/api/push). Até lá, só explica o que vem.
 */
export function NotificationsCard() {
  return (
    <section
      aria-labelledby="notif-titulo"
      data-testid="notificacoes"
      className="flex items-start gap-3 rounded-3xl border border-line/70 bg-white p-4 shadow-card"
    >
      <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-green text-on-green" aria-hidden>
        <BellRing size={22} />
      </span>
      <div className="min-w-0 flex-1">
        <h3 id="notif-titulo" className="flex flex-wrap items-center gap-2 text-[15px] font-bold text-ink">
          Notificações
          <span className="rounded-full bg-tint px-2 py-0.5 text-[11px] font-semibold text-muted">em breve</span>
        </h3>
        <p className="mt-0.5 text-sm text-muted">O resumo das 8h no seu iPhone: curto, com o que fazer primeiro.</p>
        <button
          type="button"
          disabled
          className="mt-3 min-h-11 rounded-full bg-tint px-5 text-sm font-bold text-muted"
          title="Disponível na próxima etapa"
        >
          Ativar notificações
        </button>
      </div>
    </section>
  );
}
