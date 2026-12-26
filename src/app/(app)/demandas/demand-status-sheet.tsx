"use client";

import { MoreHorizontal, NotebookPen, Shuffle } from "lucide-react";
import { createContext, useActionState, useContext, useEffect, useState } from "react";
import { Alert, SubmitButton, TextAreaField } from "@/components/form";
import { GestaoSheet } from "@/components/gestao-sheet";
import { TileButton } from "@/components/gestao-buttons";
import { DEMAND_TONE, TONES, demandStatusGroups } from "@/components/gestao-core";
import { DEMAND_STATUS, REASON_REQUIRED, type DemandStatus } from "@/lib/demands/labels";
import { addEventAction, changeStatusAction, type DemandActionState } from "./actions";
import { EventForm } from "./[id]/demand-forms";

/**
 * Mudança de situação da demanda por toque (V3 Gestão): folha que sobe de baixo. As opções são as mesmas de antes
 * (qualquer situação diferente da atual, conforme change_demand_status/AUDDOC009 — referências gerenciais que podem ser
 * puladas), só organizadas: próximas etapas, voltar e encerrar. Motivo continua obrigatório para "Não viável" e
 * "Cancelada" (validação do servidor, statusChangeSchema).
 */

export type DemandTarget = { id: string; code: string; summary: string; status: DemandStatus };

function StatusForm({ target, state, formAction }: { target: DemandTarget; state: DemandActionState; formAction: (f: FormData) => void }) {
  const v = state.ok ? {} : (state.values ?? {});
  const e = state.fieldErrors ?? {};
  // Rádios não controlados (defaultChecked = o que foi enviado): depois de uma recusa do servidor o React limpa o
  // formulário e eles voltam à última escolha enviada; "chosen" só acompanha o destaque visual e o rótulo do motivo.
  const [chosen, setChosen] = useState<string>(v.status ?? "");
  useEffect(() => setChosen(v.status ?? ""), [state, v.status]);
  const needsReason = (REASON_REQUIRED as string[]).includes(chosen);
  return (
    <form action={formAction} className="space-y-4" noValidate>
      {state.error && <Alert kind="error">{state.error}</Alert>}
      <fieldset>
        <legend className="mb-2 text-sm font-semibold text-ink">
          Nova situação<span className="text-danger" aria-hidden> *</span>
        </legend>
        <div className="space-y-3">
          {demandStatusGroups(target.status).map((g) => (
            <div key={g.title}>
              <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-muted">{g.title}</p>
              <div className="grid grid-cols-2 gap-2">
                {g.keys.map((k) => (
                  <label
                    key={k}
                    className={`flex min-h-12 min-w-0 cursor-pointer items-center gap-2 rounded-2xl border px-3 py-2 text-sm font-semibold transition ${
                      chosen === k ? "border-navy bg-navy/5 text-ink ring-2 ring-navy/20" : "border-line/70 bg-white text-ink"
                    }`}
                  >
                    <input type="radio" name="status" value={k} defaultChecked={v.status === k} onChange={() => setChosen(k)} className="size-4 shrink-0 accent-navy" />
                    <span aria-hidden className={`size-2.5 shrink-0 rounded-full ${TONES[DEMAND_TONE[k]].bar}`} />
                    <span className="min-w-0 leading-tight">{DEMAND_STATUS[k].label}</span>
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>
        {e.status && (
          <p className="mt-1 text-xs text-danger" data-field-error>
            {e.status}
          </p>
        )}
      </fieldset>
      <TextAreaField
        label={needsReason ? "Motivo" : "Observação"}
        name="note"
        required={needsReason}
        defaultValue={v.note}
        error={e.note}
        rows={2}
        maxLength={2000}
        hint={needsReason ? "Obrigatório para cancelar ou marcar como não viável." : "Opcional. Fica registrada na linha do tempo."}
      />
      <SubmitButton pendingText="Atualizando…">Atualizar situação</SubmitButton>
    </form>
  );
}

/** Folha com a ação de mudar a situação (estado próprio por demanda; fecha sozinha quando o servidor confirma). */
function StatusSheet({ target, onClose, onOk }: { target: DemandTarget; onClose: () => void; onOk: (msg: string) => void }) {
  const [action] = useState(() => changeStatusAction.bind(null, target.id));
  const [state, formAction] = useActionState<DemandActionState, FormData>(action, {});
  useEffect(() => {
    if (!state.ok) return;
    onOk(state.ok);
    onClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reage só à confirmação do servidor
  }, [state.seq]);
  return (
    <GestaoSheet
      open
      onClose={onClose}
      title="Mudar situação"
      subtitle={
        <>
          <span className="font-mono text-xs font-semibold">{target.code}</span> · agora: <strong className="text-ink">{DEMAND_STATUS[target.status].label}</strong>
        </>
      }
      testId="demand-status-sheet"
    >
      <p className="mb-3 line-clamp-2 text-sm text-ink">{target.summary}</p>
      <StatusForm target={target} state={state} formAction={formAction} />
    </GestaoSheet>
  );
}

/** Detalhe da demanda: botão grande "Mudar situação". */
export function DemandStatusAction({ target }: { target: DemandTarget }) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  return (
    <>
      <TileButton
        onClick={() => {
          setDone(null);
          setOpen(true);
        }}
        primary
      >
        <Shuffle size={20} aria-hidden /> Mudar situação
      </TileButton>
      {open && <StatusSheet target={target} onClose={() => setOpen(false)} onOk={setDone} />}
      {done && !open && (
        <div className="col-span-full">
          <Alert kind="info">{done}</Alert>
        </div>
      )}
    </>
  );
}

/** Detalhe da demanda: botão grande "Acompanhamento" (anotação, contato ou visita). */
export function DemandEventAction({ demandId }: { demandId: string }) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [action] = useState(() => addEventAction.bind(null, demandId));
  return (
    <>
      <TileButton
        onClick={() => {
          setDone(null);
          setOpen(true);
        }}
      >
        <NotebookPen size={20} aria-hidden /> Acompanhamento
      </TileButton>
      {open && (
        <GestaoSheet open onClose={() => setOpen(false)} title="Registrar acompanhamento" subtitle="Anotação, contato com o cliente ou visita" testId="demand-event-sheet">
          <EventForm
            action={action}
            onDone={(msg) => {
              setDone(msg);
              setOpen(false);
            }}
          />
        </GestaoSheet>
      )}
      {done && !open && (
        <div className="col-span-full">
          <Alert kind="info">{done}</Alert>
        </div>
      )}
    </>
  );
}

// Lista: uma folha para a página; cada cartão abre com a demanda dele
const Ctx = createContext<(t: DemandTarget) => void>(() => {});

export function DemandSheetProvider({ children }: { children: React.ReactNode }) {
  const [target, setTarget] = useState<DemandTarget | null>(null);
  const [done, setDone] = useState<string | null>(null);
  return (
    <Ctx.Provider
      value={(t) => {
        setDone(null);
        setTarget(t);
      }}
    >
      {done && !target && (
        <div className="mb-3">
          <Alert kind="info">{done}</Alert>
        </div>
      )}
      {children}
      {target && <StatusSheet key={target.id} target={target} onClose={() => setTarget(null)} onOk={(msg) => setDone(`${target.code}: ${msg}`)} />}
    </Ctx.Provider>
  );
}

export function DemandCardButton({ target }: { target: DemandTarget }) {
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
