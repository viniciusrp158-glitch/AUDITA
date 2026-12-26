"use client";

import { useActionState, useEffect } from "react";
import { Alert, Field, SelectField, SubmitButton, TextAreaField } from "@/components/form";
import { EVENT_TYPES } from "@/lib/demands/labels";
import { todaySaoPaulo } from "@/lib/format";
import type { DemandActionState } from "../actions";

type Action = (s: DemandActionState, f: FormData) => Promise<DemandActionState>;

/**
 * Registro de acompanhamento (anotação, contato ou visita) — mesmos campos e validação de antes (eventSchema).
 * No V3 fica numa folha: `onDone` fecha a folha quando o servidor confirma.
 * (A mudança de situação passou para a folha de demand-status-sheet.tsx.)
 */
export function EventForm({ action, onDone }: { action: Action; onDone?: (msg: string) => void }) {
  const [state, formAction] = useActionState<DemandActionState, FormData>(action, {});
  useEffect(() => {
    if (state.ok) onDone?.(state.ok);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reage só à confirmação do servidor
  }, [state.seq]);
  return <EventFields key={state.seq ?? 0} state={state} formAction={formAction} showOk={!onDone} />;
}

function EventFields({ state, formAction, showOk }: { state: DemandActionState; formAction: (f: FormData) => void; showOk: boolean }) {
  const v = state.ok ? {} : (state.values ?? {});
  const e = state.fieldErrors ?? {};
  return (
    <form action={formAction} className="space-y-3" noValidate>
      {state.error && <Alert kind="error">{state.error}</Alert>}
      {showOk && state.ok && <Alert kind="info">{state.ok}</Alert>}
      <div className="grid grid-cols-2 gap-3">
        <SelectField
          label="Tipo"
          name="event_type"
          required
          options={(["nota", "contato", "visita"] as const).map((k) => ({ value: k, label: EVENT_TYPES[k] }))}
          defaultValue={v.event_type ?? "nota"}
          error={e.event_type}
        />
        <Field label="Data" name="occurred_on" type="date" defaultValue={v.occurred_on ?? todaySaoPaulo()} error={e.occurred_on} />
      </div>
      <TextAreaField label="Descrição" name="description" required defaultValue={v.description} error={e.description} rows={3} maxLength={4000} />
      <SubmitButton pendingText="Registrando…">Registrar acompanhamento</SubmitButton>
    </form>
  );
}
