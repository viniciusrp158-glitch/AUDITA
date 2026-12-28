"use client";

import { useActionState, useRef, useState, useEffect } from "react";
import { Alert, Field, SubmitButton, TextAreaField } from "@/components/form";
import { FormSteps, StepMore } from "@/components/form-steps";
import { CONTENT_STEPS } from "@/components/gestao-passos";
import { CONTENT_FIELDS, DOCUMENT_MODELS } from "@/lib/pricing/labels";
import type { QuoteActionState } from "../actions";

type Model = "ANX01" | "ANX02";
type ContentKey = (typeof CONTENT_FIELDS)[number]["key"];
export type QuoteContent = {
  document_model: Model;
  validity_days: number | null;
  notes: string | null;
  contract_start_on: string | null;
  contract_months: number | null;
} & Record<ContentKey, string | null>;

/**
 * Conteúdo da proposta (campos customizáveis do AUDDOC010 M01/M02) e condições, em 4 passos (V3 Gestão):
 * Modelo e validade → Escopo → Execução (só no M01) → Condições. Dá para salvar em qualquer passo.
 * Campos, nomes e validação (quoteHeaderSchema) são os mesmos de antes; os que não pertencem ao modelo escolhido
 * continuam no formulário, só ocultos, para não perder o que foi digitado ao trocar de modelo.
 */
export function QuoteContentForm({
  action,
  initial,
  hasMonthly,
}: {
  action: (s: QuoteActionState, f: FormData) => Promise<QuoteActionState>;
  initial: QuoteContent;
  /** Há item mensal: o contrato (início previsto e meses) passa a ser exigido. */
  hasMonthly: boolean;
}) {
  const [state, formAction] = useActionState<QuoteActionState, FormData>(action, {});
  // O formulário é recriado depois de salvar (valores do servidor): o passo em que a pessoa estava é mantido
  const step = useRef(0);
  return <ContentFields key={state.seq ?? 0} state={state} formAction={formAction} initial={initial} hasMonthly={hasMonthly} step={step} />;
}

function ContentFields({
  state,
  formAction,
  initial,
  hasMonthly,
  step,
}: {
  state: QuoteActionState;
  formAction: (f: FormData) => void;
  initial: QuoteContent;
  hasMonthly: boolean;
  step: React.RefObject<number>;
}) {
  const e = state.fieldErrors ?? {};
  const v: Record<string, string> =
    state.values ??
    Object.fromEntries(
      Object.entries(initial).map(([k, val]) => [k, val === null || val === undefined ? "" : String(val)]),
    );
  const [model, setModel] = useState<Model>((v.document_model as Model) || "ANX01");
  // Rádio não controlado: depois de uma recusa do servidor o React limpa o formulário e ele volta ao modelo enviado
  useEffect(() => setModel((v.document_model as Model) || "ANX01"), [state, v.document_model]);
  const isVisible = (f: (typeof CONTENT_FIELDS)[number]) =>
    (f.models as readonly string[]).includes(model) || ("optionalIn" in f && (f.optionalIn as readonly string[]).includes(model));
  const required = (f: (typeof CONTENT_FIELDS)[number]) => (f.models as readonly string[]).includes(model);
  const fieldsOf = (keys: readonly string[]) => CONTENT_FIELDS.filter((f) => keys.includes(f.key));
  const textFields = (keys: readonly string[]) =>
    fieldsOf(keys).map((f) => (
      <div key={f.key} className={isVisible(f) ? "" : "hidden"}>
        <TextAreaField label={f.label} name={f.key} required={required(f)} rows={f.rows} maxLength={f.max} defaultValue={v[f.key]} error={e[f.key]} />
      </div>
    ));
  const save = (
    <SubmitButton pendingText="Salvando…" variant="secondary">
      Salvar conteúdo
    </SubmitButton>
  );

  return (
    <form action={formAction} noValidate>
      <div className="mb-4 space-y-3 empty:hidden">
        {state.error && <Alert kind="error">{state.error}</Alert>}
        {state.ok && <Alert kind="info">{state.ok}</Alert>}
      </div>
      <FormSteps
        errors={e}
        errorKey={state.fieldErrors ? state : undefined}
        initialStep={step.current}
        onStepChange={(i) => {
          step.current = i;
        }}
        submit={
          <SubmitButton pendingText="Salvando…" variant="primary">
            Salvar conteúdo
          </SubmitButton>
        }
        secondarySubmit={save}
        steps={[
          {
            id: "modelo",
            title: "Modelo e validade",
            description: "Qual documento sai e por quantos dias a proposta vale.",
            fields: CONTENT_STEPS.modelo,
            content: (
              <>
                <fieldset>
                  <legend className="mb-2 text-sm font-medium text-ink">Modelo do documento</legend>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {(Object.keys(DOCUMENT_MODELS) as Model[]).map((m) => (
                      <label
                        key={m}
                        className={`flex min-h-14 cursor-pointer items-start gap-2 rounded-2xl border p-3 text-sm ${model === m ? "border-navy bg-navy/5 ring-2 ring-navy/15" : "border-line"}`}
                      >
                        <input
                          type="radio"
                          name="document_model"
                          value={m}
                          defaultChecked={((v.document_model as Model) || "ANX01") === m}
                          onChange={() => setModel(m)}
                          className="mt-0.5 size-4 accent-navy"
                        />
                        <span>
                          <span className="block font-semibold text-ink">{DOCUMENT_MODELS[m].short}</span>
                          <span className="block text-xs text-muted">
                            {DOCUMENT_MODELS[m].code} — {m === "ANX01" ? "escopo, preço e aceite no mesmo documento" : "cotação breve ou demanda simples"}
                          </span>
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>
                <div className="grid gap-4 sm:grid-cols-[10rem_minmax(0,1fr)]">
                  <Field
                    label="Validade (dias)"
                    name="validity_days"
                    inputMode="numeric"
                    defaultValue={v.validity_days}
                    error={e.validity_days}
                    hint="Contada a partir da emissão."
                  />
                  <p className="self-end pb-2 text-xs text-muted">
                    Campos marcados com <span className="text-danger">*</span> são exigidos pelo modelo para concluir a revisão. Quando não se aplicar,
                    escreva “Não se aplica”.
                  </p>
                </div>
              </>
            ),
          },
          {
            id: "escopo",
            title: "Escopo",
            description: "O que o cliente precisa, o que está incluído e o que fica de fora.",
            fields: CONTENT_STEPS.escopo,
            content: <>{textFields(CONTENT_STEPS.escopo)}</>,
          },
          {
            id: "execucao",
            title: "Execução",
            description: "Como o serviço é feito, o que é entregue e quando termina.",
            fields: CONTENT_STEPS.execucao,
            // No modelo simplificado (M02) estes campos não se aplicam: o passo é pulado (os textos ficam guardados)
            skip: !fieldsOf(CONTENT_STEPS.execucao).some(isVisible),
            content: <>{textFields(CONTENT_STEPS.execucao)}</>,
          },
          {
            id: "condicoes",
            title: "Condições",
            description: "Pagamento, despesas, cancelamento e, se houver serviço mensal, o contrato.",
            fields: CONTENT_STEPS.condicoes,
            content: (
              <>
                {textFields(["payment_terms", "additional_expenses", "cancellation_terms", "next_step"])}
                {/* Contrato dos serviços mensais (fica oculto, mas preservado, quando não há item mensal) */}
                <fieldset className={hasMonthly ? "rounded-2xl border border-line p-3" : "hidden"} data-testid="contract-fields">
                  <legend className="px-1 text-sm font-semibold text-navy">Contrato (serviços mensais)</legend>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field
                      label="Início previsto do contrato"
                      name="contract_start_on"
                      type="date"
                      required={hasMonthly}
                      defaultValue={v.contract_start_on}
                      error={e.contract_start_on}
                    />
                    <Field
                      label="Tempo de contrato (meses)"
                      name="contract_months"
                      inputMode="numeric"
                      required={hasMonthly}
                      defaultValue={v.contract_months}
                      error={e.contract_months}
                      hint="A proposta mostra a data final e o valor total do contrato (mensal × meses)."
                    />
                  </div>
                </fieldset>
                <StepMore hint="observações internas" defaultOpen={Boolean(e.notes || v.notes)}>
                  <TextAreaField label="Observações internas (não saem no documento)" name="notes" rows={2} maxLength={4000} defaultValue={v.notes} error={e.notes} />
                </StepMore>
              </>
            ),
          },
        ]}
      />
    </form>
  );
}
