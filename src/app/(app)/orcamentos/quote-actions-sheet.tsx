"use client";

import Link from "next/link";
import { ArrowRight, ChevronDown, MoreHorizontal, Shuffle } from "lucide-react";
import { createContext, useContext, useState } from "react";
import { GestaoSheet } from "@/components/gestao-sheet";
import { TileButton } from "@/components/gestao-buttons";
import { QUOTE_STATUS, type QuoteStatus } from "@/lib/pricing/labels";
import { decideQuoteAction, reopenQuoteAction } from "./actions";
import { AcceptForm, ReasonForm } from "./[id]/flow-forms";

/**
 * Mudança de situação do orçamento por toque (V3 Gestão): uma folha que sobe de baixo com SÓ as transições que o fluxo
 * do I6 já permite para a situação atual (as mesmas ações e validações do servidor de antes — nada novo):
 *   rascunho → concluir revisão (na tela do orçamento) · cancelar
 *   revisada → emitir (na tela do orçamento) · reabrir para edição · cancelar
 *   emitida  → aceite · recusa · nova revisão · cancelar
 *   aceita   → nova revisão (alteração de escopo)      recusada → nova revisão (renegociar) · cancelar
 *   cancelada → nenhuma
 * Concluir a revisão e emitir dependem das pendências e da prévia do documento: abrem a tela do orçamento.
 */

export type QuoteTarget = {
  id: string;
  code: string;
  title: string;
  status: QuoteStatus;
  /** Dia da emissão (o aceite não pode ser anterior). */
  emittedOn: string | null;
};

type Option =
  | { key: string; label: string; kind: "link"; href: string; hint: string }
  | { key: string; label: string; kind: "form"; render: () => React.ReactNode };

function options(t: QuoteTarget, context: "lista" | "detalhe"): Option[] {
  const cancel: Option = {
    key: "cancelar",
    label: "Cancelar cotação",
    kind: "form",
    render: () => (
      <ReasonForm
        action={decideQuoteAction.bind(null, t.id, "cancelada")}
        field="decision_note"
        label="Motivo do cancelamento"
        button="Cancelar cotação"
        pending="Cancelando…"
        variant="danger"
      />
    ),
  };
  const reopen = (label: string, fieldLabel: string, button: string, hint?: string): Option => ({
    key: "reabrir",
    label,
    kind: "form",
    render: () => <ReasonForm action={reopenQuoteAction.bind(null, t.id)} field="reason" label={fieldLabel} button={button} pending="Reabrindo…" hint={hint} />,
  });
  const open = `/orcamentos/${t.id}#fluxo`;
  const inList = context === "lista";
  switch (t.status) {
    case "rascunho":
      return [
        ...(inList ? [{ key: "revisar", label: "Concluir a revisão", kind: "link" as const, href: open, hint: "Abre o orçamento com as pendências" }] : []),
        cancel,
      ];
    case "revisada":
      return [
        ...(inList ? [{ key: "emitir", label: "Emitir a proposta", kind: "link" as const, href: open, hint: "Abre o orçamento para gerar DOCX e PDF" }] : []),
        reopen("Reabrir para edição", "Motivo da reabertura", "Reabrir para edição", "A revisão atual fica preservada como “Substituída”."),
        cancel,
      ];
    case "emitida":
      return [
        ...(inList && t.emittedOn
          ? [
              {
                key: "aceite",
                label: "Registrar aceite do cliente",
                kind: "form" as const,
                render: () => <AcceptForm action={decideQuoteAction.bind(null, t.id, "aceita")} minDate={t.emittedOn!} />,
              },
            ]
          : []),
        {
          key: "recusa",
          label: "Registrar recusa",
          kind: "form",
          render: () => (
            <ReasonForm
              action={decideQuoteAction.bind(null, t.id, "recusada")}
              field="decision_note"
              withReference
              label="Motivo da recusa"
              button="Registrar recusa"
              pending="Registrando…"
            />
          ),
        },
        reopen("Nova revisão (alterar a proposta)", "Motivo da nova revisão", "Abrir nova revisão", "A proposta emitida fica preservada como “Substituída”, com seus documentos."),
        cancel,
      ];
    case "aceita":
      return [
        ...(inList ? [{ key: "contrato", label: "Serviço contratado", kind: "link" as const, href: open, hint: "Abre o orçamento para registrar ou ver" }] : []),
        reopen("Nova revisão (alteração de escopo aceito)", "Motivo da nova revisão", "Abrir nova revisão"),
      ];
    case "recusada":
      return [reopen("Nova revisão (renegociar)", "Motivo da nova revisão", "Abrir nova revisão"), cancel];
    default:
      return [];
  }
}

/** Conteúdo da folha: uma opção aberta por vez (os campos de uma não se confundem com os da outra). */
function QuoteOptions({ target, context }: { target: QuoteTarget; context: "lista" | "detalhe" }) {
  const list = options(target, context);
  const [open, setOpen] = useState<string | null>(list.length === 1 && list[0].kind === "form" ? list[0].key : null);
  if (!list.length)
    return <p className="rounded-2xl bg-surface px-4 py-3 text-sm text-muted">Cotação cancelada: não há mudança de situação. O histórico e os documentos continuam disponíveis.</p>;
  return (
    <ul className="space-y-2" data-testid="quote-transitions">
      {list.map((o) =>
        o.kind === "link" ? (
          <li key={o.key}>
            <Link href={o.href} className="flex min-h-14 items-center justify-between gap-3 rounded-2xl border border-line/70 bg-white px-4 py-2 hover:border-navy/30">
              <span className="min-w-0">
                <span className="block text-[15px] font-bold text-ink">{o.label}</span>
                <span className="block text-xs text-muted">{o.hint}</span>
              </span>
              <ArrowRight size={18} className="shrink-0 text-navy" aria-hidden />
            </Link>
          </li>
        ) : (
          <li key={o.key}>
            <details
              className="group rounded-2xl border border-line/70 bg-white"
              open={open === o.key}
              onToggle={(e) => {
                const isOpen = (e.currentTarget as HTMLDetailsElement).open;
                setOpen((cur) => (isOpen ? o.key : cur === o.key ? null : cur));
              }}
            >
              <summary className={`flex min-h-14 cursor-pointer items-center justify-between gap-3 px-4 text-[15px] font-bold ${o.key === "cancelar" ? "text-danger" : "text-ink"}`}>
                {o.label}
                <ChevronDown size={18} aria-hidden className="shrink-0 text-muted transition group-open:rotate-180" />
              </summary>
              {open === o.key && <div className="border-t border-line/70 p-4">{o.render()}</div>}
            </details>
          </li>
        ),
      )}
    </ul>
  );
}

function SheetBody({ target, context, onClose }: { target: QuoteTarget; context: "lista" | "detalhe"; onClose: () => void }) {
  return (
    <GestaoSheet
      open
      onClose={onClose}
      title="Mudar situação"
      subtitle={
        <>
          <span className="font-mono text-xs font-semibold">{target.code}</span> · agora: <strong className="text-ink">{QUOTE_STATUS[target.status].label}</strong>
        </>
      }
      testId="quote-sheet"
    >
      <p className="mb-3 line-clamp-2 text-sm text-ink">{target.title}</p>
      <QuoteOptions target={target} context={context} />
    </GestaoSheet>
  );
}

/** Botão grande "Mudar situação" do detalhe do orçamento, com a folha. */
export function QuoteStatusAction({ target }: { target: QuoteTarget }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <TileButton onClick={() => setOpen(true)}>
        <Shuffle size={20} aria-hidden /> Mudar situação
      </TileButton>
      {open && <SheetBody target={target} context="detalhe" onClose={() => setOpen(false)} />}
    </>
  );
}

// Lista: uma folha só para a página; cada cartão tem um botão que a abre com o orçamento dele
const Ctx = createContext<(t: QuoteTarget) => void>(() => {});

export function QuoteSheetProvider({ children }: { children: React.ReactNode }) {
  const [target, setTarget] = useState<QuoteTarget | null>(null);
  return (
    <Ctx.Provider value={setTarget}>
      {children}
      {target && <SheetBody key={target.id} target={target} context="lista" onClose={() => setTarget(null)} />}
    </Ctx.Provider>
  );
}

/** Botão "⋯" no canto do cartão. */
export function QuoteCardButton({ target }: { target: QuoteTarget }) {
  const open = useContext(Ctx);
  return (
    <button
      type="button"
      onClick={() => open(target)}
      aria-label={`Mudar situação de ${target.code}`}
      className="grid w-12 shrink-0 place-items-center border-l border-line/70 text-muted transition hover:bg-tint hover:text-navy active:bg-tint"
    >
      <MoreHorizontal size={20} aria-hidden />
    </button>
  );
}
