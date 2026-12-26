"use client";
/**
 * "Notificações neste aparelho" (Perfil, V2 onda 2). Fica no topo do Perfil: o aviso "🛠️ Preciso de você" do robô
 * abre /empresa/perfil quando as notificações deste aparelho precisam de atenção. Estados de pushStatus():
 * instalar (iPhone fora da Tela de Início) · bloqueado · desligado · ligado · sem suporte. A permissão só é pedida no
 * toque em "Ativar notificações" (exigência do iPhone).
 */
import { useCallback, useEffect, useState, useTransition } from "react";
import { BellOff, BellRing, Send, Share, Smartphone, SquarePlus } from "lucide-react";
import { ROTULO_PUSH, nomeAparelho } from "@/components/hoje/regras";
import { disablePush, enablePush, isIos, pushStatus, requestTestNotification, type PushStatus } from "@/lib/push/client";

const TOM = { ok: "bg-green/20 text-ink", neutro: "bg-tint text-muted", alerta: "bg-warn/15 text-warn", erro: "bg-danger/10 text-danger" } as const;

export function NotificationsCard() {
  const [status, setStatus] = useState<PushStatus | null>(null);
  const [ios, setIos] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [pendente, iniciar] = useTransition();

  const atualizar = useCallback(async () => setStatus(await pushStatus().catch(() => "sem_suporte" as const)), []);
  useEffect(() => {
    setIos(isIos());
    void atualizar();
  }, [atualizar]);

  const executar = (acao: () => Promise<{ ok: boolean; mensagem: string }>) =>
    iniciar(async () => {
      const r = await acao();
      setMsg({ ok: r.ok, texto: r.mensagem });
      await atualizar();
    });

  const rotulo = status ? ROTULO_PUSH[status] : null;

  return (
    <section aria-labelledby="notif-titulo" data-testid="notificacoes" data-estado={status ?? "carregando"} className="rounded-3xl border border-line/70 bg-white p-4 shadow-card">
      <div className="flex items-start gap-3">
        <span className={`grid size-12 shrink-0 place-items-center rounded-2xl ${status === "ligado" ? "bg-green text-on-green" : "bg-marinho text-branco"}`} aria-hidden>
          {status === "bloqueado" ? <BellOff size={22} /> : <BellRing size={22} />}
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="notif-titulo" className="flex flex-wrap items-center gap-2 text-[16px] font-extrabold text-ink">
            Notificações neste aparelho
            {rotulo && <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${TOM[rotulo.tom]}`}>{rotulo.texto}</span>}
          </h2>
          <p className="mt-0.5 text-sm text-muted">Às 8h, o que fazer hoje. E um aviso quando algo precisar de você.</p>
        </div>
      </div>

      <div className="mt-3">
        {status === null && <div className="h-12 animate-pulse rounded-full bg-tint" />}

        {status === "instalar" && (
          <ol className="space-y-2" data-testid="passos-instalar">
            <Passo n={1} icone={<Share size={18} />}>
              Toque em <b>Compartilhar</b> no Safari
            </Passo>
            <Passo n={2} icone={<SquarePlus size={18} />}>
              Escolha <b>Adicionar à Tela de Início</b>
            </Passo>
            <Passo n={3} icone={<Smartphone size={18} />}>
              Abra a AUDITA pelo ícone e ative aqui
            </Passo>
          </ol>
        )}

        {status === "bloqueado" && (
          <p className="rounded-2xl bg-tint px-3 py-2.5 text-sm text-ink">
            {ios ? (
              <>
                Libere em <b>Ajustes → Notificações → AUDITA</b> e ligue <b>Permitir Notificações</b>.
              </>
            ) : (
              <>Libere no cadeado ao lado do endereço do site e recarregue a página.</>
            )}
          </p>
        )}

        {status === "desligado" && (
          <button
            type="button"
            disabled={pendente}
            onClick={() => executar(() => enablePush(nomeAparelho(navigator.userAgent, navigator.maxTouchPoints)))}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-green text-[15px] font-extrabold text-on-green transition active:scale-[0.98] disabled:opacity-60 sm:w-auto sm:px-6"
          >
            <BellRing size={18} aria-hidden /> {pendente ? "Ativando…" : "Ativar notificações"}
          </button>
        )}

        {status === "ligado" && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={pendente}
              onClick={() => executar(requestTestNotification)}
              className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-full bg-marinho px-5 text-[15px] font-bold text-branco transition active:scale-[0.98] disabled:opacity-60 sm:flex-none"
            >
              <Send size={17} aria-hidden /> Enviar notificação de teste
            </button>
            <button type="button" disabled={pendente} onClick={() => executar(disablePush)} className="min-h-12 rounded-full px-4 text-sm font-bold text-muted">
              Desligar
            </button>
          </div>
        )}

        {status === "sem_suporte" && <p className="text-sm text-muted">Este navegador não recebe notificações. No iPhone, use o Safari.</p>}

        <p role="status" aria-live="polite" className="empty:hidden" data-testid="notificacoes-msg">
          {msg && <span className={`mt-2 block text-sm font-semibold ${msg.ok ? "text-ok" : "text-danger"}`}>{msg.texto}</span>}
        </p>
      </div>
    </section>
  );
}

function Passo({ n, icone, children }: { n: number; icone: React.ReactNode; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-3 rounded-2xl bg-tint/70 px-3 py-2">
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-marinho text-xs font-bold text-branco">{n}</span>
      <span className="min-w-0 flex-1 text-sm text-ink">{children}</span>
      <span className="text-navy" aria-hidden>
        {icone}
      </span>
    </li>
  );
}
