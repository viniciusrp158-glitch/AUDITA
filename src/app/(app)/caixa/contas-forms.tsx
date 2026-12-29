"use client";
/**
 * V4 (29/12/2026) — formulários das contas do Caixa: nova conta (a pagar / a receber, avulsa ou todo mês), "Pago" em
 * um toque (com outra data ou valor, se precisar), cancelar, alterar e encerrar recorrente.
 */
import { useActionState, useId, useState } from "react";
import { useFormStatus } from "react-dom";
import { Check } from "lucide-react";
import { Alert, Field, SelectField, SubmitButton } from "@/components/form";
import { CASH_CATEGORIES, PAYMENT_CATEGORIES } from "@/lib/execucao/labels";
import type { CashState } from "./actions";

type Action = (s: CashState, f: FormData) => Promise<CashState>;

export function NewBillForm({ action, tipo, today }: { action: Action; tipo: "pagar" | "receber"; today: string }) {
  const [state, formAction] = useActionState<CashState, FormData>(action, {});
  const v = state.values ?? {};
  const e = state.fieldErrors ?? {};
  const [mensal, setMensal] = useState(v.mensal === "on");
  const pagar = tipo === "pagar";
  return (
    <form action={formAction} noValidate className="space-y-4" data-testid={`form-conta-${tipo}`} key={state.seq}>
      {state.error && <Alert kind="error">{state.error}</Alert>}
      {state.ok && <Alert kind="info">{state.ok}</Alert>}
      <input type="hidden" name="tipo" value={tipo} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="O que é"
          name="description"
          defaultValue={v.description}
          error={e.description}
          maxLength={300}
          placeholder={pagar ? "Ex.: Assinatura do Claude" : "Ex.: Consultoria mensal"}
          className="sm:col-span-2"
        />
        <Field label="Valor (R$)" name="amount" inputMode="decimal" defaultValue={v.amount} error={e.amount} placeholder="0,00" />
        <Field label={mensal ? "Primeiro vencimento" : "Vencimento"} name="due_on" type="date" defaultValue={v.due_on ?? today} error={e.due_on} />
        {pagar ? (
          <SelectField
            label="Tipo"
            name="category"
            required
            defaultValue={v.category ?? "fixo"}
            error={e.category}
            options={PAYMENT_CATEGORIES.map((c) => ({ value: c, label: CASH_CATEGORIES[c].label }))}
          />
        ) : (
          <input type="hidden" name="category" value="recebimento" />
        )}
        <Field label={pagar ? "Para quem (opcional)" : "De quem (opcional)"} name="counterparty" required={false} defaultValue={v.counterparty} maxLength={200} />
      </div>
      <label className="flex min-h-12 items-center gap-3 rounded-2xl bg-tint px-4 text-[15px] font-semibold text-ink">
        <input type="checkbox" name="mensal" checked={mensal} onChange={(x) => setMensal(x.target.checked)} className="size-5 accent-navy" data-testid="conta-mensal" />
        <span className="flex-1">Repete todo mês</span>
        <span className="text-xs font-medium text-muted">cadastra uma vez só</span>
      </label>
      {mensal && (
        <div className="sm:max-w-xs">
          <Field label="Até quando (opcional)" name="ate" type="date" required={false} defaultValue={v.ate} error={e.ate} hint="Em branco: repete até você encerrar." />
        </div>
      )}
      <div className="sm:max-w-xs">
        <SubmitButton pendingText="Salvando…">{pagar ? "Salvar conta a pagar" : "Salvar conta a receber"}</SubmitButton>
      </div>
    </form>
  );
}

/** "Pago" / "Recebido" em um toque; "Outra data ou valor" abre os campos. */
export function PayBill({ action, receber, testid }: { action: Action; receber: boolean; testid?: string }) {
  const [state, formAction] = useActionState<CashState, FormData>(action, {});
  const [aberto, setAberto] = useState(false);
  const uid = useId();
  return (
    <form action={formAction} className="flex flex-col items-end gap-1" data-testid={testid}>
      {state.error && <p className="text-xs font-semibold text-danger">{state.error}</p>}
      {aberto && (
        <div className="grid w-full grid-cols-2 gap-2">
          <label className="text-xs font-semibold text-muted" htmlFor={`d-${uid}`}>
            Data
            <input id={`d-${uid}`} type="date" name="data" className="mt-1 min-h-11 w-full rounded-xl border border-line bg-white px-2 text-sm text-ink" />
          </label>
          <label className="text-xs font-semibold text-muted" htmlFor={`v-${uid}`}>
            Valor (R$)
            <input id={`v-${uid}`} name="valor" inputMode="decimal" placeholder="o da conta" className="mt-1 min-h-11 w-full rounded-xl border border-line bg-white px-2 text-sm text-ink" />
          </label>
          <label className="col-span-2 text-xs font-semibold text-muted" htmlFor={`r-${uid}`}>
            Comprovante / referência (opcional)
            <input id={`r-${uid}`} name="referencia" maxLength={200} className="mt-1 min-h-11 w-full rounded-xl border border-line bg-white px-2 text-sm text-ink" />
          </label>
        </div>
      )}
      <div className="flex items-center gap-2">
        {!aberto && (
          <button type="button" onClick={() => setAberto(true)} className="min-h-11 px-2 text-xs font-semibold text-muted underline-offset-2 hover:underline">
            Outra data ou valor
          </button>
        )}
        <PayButton receber={receber} />
      </div>
    </form>
  );
}

function PayButton({ receber }: { receber: boolean }) {
  return (
    <SubmitButtonInline pendingText="…">
      <Check size={18} aria-hidden /> {receber ? "Recebido" : "Pago"}
    </SubmitButtonInline>
  );
}

function SubmitButtonInline({ children, pendingText }: { children: React.ReactNode; pendingText: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="inline-flex min-h-11 items-center gap-1 rounded-full bg-green px-4 text-sm font-extrabold text-on-green transition active:scale-95 disabled:opacity-60"
    >
      {pending ? pendingText : children}
    </button>
  );
}

export function CancelBill({ action }: { action: Action }) {
  const [state, formAction] = useActionState<CashState, FormData>(action, {});
  const uid = useId();
  return (
    <details className="mt-2">
      <summary className="cursor-pointer text-xs font-semibold text-muted">Cancelar esta conta</summary>
      <form action={formAction} className="mt-2 flex flex-wrap items-end gap-2">
        {state.error && <p className="w-full text-xs text-danger">{state.error}</p>}
        <label className="min-w-0 flex-1 text-xs text-ink" htmlFor={`c-${uid}`}>
          Motivo
          <input id={`c-${uid}`} name="motivo" maxLength={500} className="mt-1 min-h-11 w-full rounded-xl border border-line bg-white px-2 text-sm" />
        </label>
        <SubmitButton pendingText="…" variant="secondary" full={false}>
          Cancelar conta
        </SubmitButton>
      </form>
    </details>
  );
}

export function EditRecurrence({
  action,
  r,
}: {
  action: Action;
  r: { description: string; counterparty: string | null; amount: string; due_day: number };
}) {
  const [state, formAction] = useActionState<CashState, FormData>(action, {});
  const v = state.values ?? { description: r.description, counterparty: r.counterparty ?? "", amount: r.amount.replace(".", ","), due_day: String(r.due_day) };
  const e = state.fieldErrors ?? {};
  return (
    <form action={formAction} noValidate className="mt-3 space-y-3 border-t border-line pt-3" key={state.seq}>
      {state.error && <Alert kind="error">{state.error}</Alert>}
      {state.ok && <Alert kind="info">{state.ok}</Alert>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="O que é" name="description" defaultValue={v.description} error={e.description} maxLength={300} className="sm:col-span-2" />
        <Field label="Valor (R$)" name="amount" inputMode="decimal" defaultValue={v.amount} error={e.amount} />
        <Field label="Dia do vencimento" name="due_day" inputMode="numeric" defaultValue={v.due_day} error={e.due_day} hint="1 a 31" />
        <Field label="Para quem / de quem (opcional)" name="counterparty" required={false} defaultValue={v.counterparty} maxLength={200} className="sm:col-span-2" />
      </div>
      <p className="text-xs text-muted">Vale para as contas de hoje em diante. As que já venceram ficam como estão.</p>
      <div className="sm:max-w-xs">
        <SubmitButton pendingText="Salvando…" variant="secondary">
          Salvar alteração
        </SubmitButton>
      </div>
    </form>
  );
}

export function EndRecurrence({ action }: { action: Action }) {
  const [state, formAction] = useActionState<CashState, FormData>(action, {});
  const [confirmar, setConfirmar] = useState(false);
  return (
    <form action={formAction} className="mt-2">
      {state.error && <p className="text-xs text-danger">{state.error}</p>}
      {confirmar ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-danger">Para de gerar contas. As futuras somem.</span>
          <SubmitButton pendingText="…" variant="danger" full={false}>
            Confirmar
          </SubmitButton>
          <button type="button" onClick={() => setConfirmar(false)} className="min-h-11 px-2 text-xs font-semibold text-muted">
            Voltar
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => setConfirmar(true)} className="min-h-11 text-xs font-semibold text-danger">
          Encerrar recorrência
        </button>
      )}
    </form>
  );
}
