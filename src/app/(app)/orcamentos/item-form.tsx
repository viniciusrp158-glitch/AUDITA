"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Alert, CheckboxField, Field, SelectField, SubmitButton, TextAreaField } from "@/components/form";
import { DiscountAuthorizedBadge, ItemStatusPill } from "@/components/pricing-status";
import { formatBRL, formatHours, formatPercent, fractionToPercentInput, numberToInput, parseBR, percentToFraction } from "@/lib/pricing/engine";
import { COST_FIELDS, HOUR_FIELDS, OVERRIDE_FIELDS, PERIODICITY } from "@/lib/pricing/labels";
import { calculateItem, type ItemValues, type ParameterValues } from "@/lib/pricing/quote";
import type { QuoteActionState } from "./actions";

export type ServiceOpt = {
  id: string;
  label: string;
  family: string;
  pricing_model: string;
  commercial_status: string;
  catalog_status: string;
  /** Nome e escopo do catálogo: pré-preenchem a descrição e as notas de escopo vazias ao escolher o serviço. */
  name?: string;
  scope?: string;
};

type Initial = Partial<Record<Exclude<keyof ItemValues, "discount_authorized"> | "quantity_ref" | "discount_reason" | "scope_notes", string | null>> & {
  discount_authorized?: boolean | null;
};

const NUM_KEYS = [...HOUR_FIELDS.map((f) => f.key), ...COST_FIELDS.map((f) => f.key)] as const;
const PCT_KEYS = OVERRIDE_FIELDS.map((f) => f.key);

function toFormValues(i: Initial): Record<string, string> {
  const out: Record<string, string> = {
    service_id: i.service_id ?? "",
    description: i.description ?? "",
    periodicity: i.periodicity ?? "unica",
    quantity_ref: i.quantity_ref ?? "",
    discount_reason: i.discount_reason ?? "",
    scope_notes: i.scope_notes ?? "",
    discount_authorized: i.discount_authorized ? "on" : "",
  };
  for (const k of NUM_KEYS) out[k] = numberToInput(i[k] ?? null);
  for (const k of PCT_KEYS) out[k] = fractionToPercentInput(i[k] ?? null);
  return out;
}

function toItemValues(f: Record<string, string>): ItemValues {
  const num = (k: string) => {
    const p = parseBR(f[k]);
    return p === "invalid" ? null : p;
  };
  const pct = (k: string) => {
    const p = percentToFraction(f[k]);
    return p === "invalid" ? null : p;
  };
  return {
    description: f.description ?? "",
    service_id: f.service_id || null,
    periodicity: f.periodicity === "mensal" ? "mensal" : "unica",
    hours_preparation: num("hours_preparation"),
    hours_execution: num("hours_execution"),
    hours_delivery: num("hours_delivery"),
    hours_followup: num("hours_followup"),
    hours_travel: num("hours_travel"),
    cost_travel: num("cost_travel"),
    cost_materials: num("cost_materials"),
    cost_external: num("cost_external"),
    cost_other: num("cost_other"),
    contingency: pct("contingency"),
    margin: pct("margin"),
    discount: pct("discount"),
    discount_authorized: f.discount_authorized === "on",
  };
}

export function ItemForm({
  action,
  params,
  services,
  initial,
  cancelHref,
  submitLabel,
  canPrice = true,
}: {
  action: (s: QuoteActionState, f: FormData) => Promise<QuoteActionState>;
  params: ParameterValues | null;
  services: ServiceOpt[];
  initial: Initial;
  cancelHref: string;
  submitLabel: string;
  /** Operador administrativo prepara horas e despesas sem ver preços nem definir margem/desconto (AUDDOC017 §10). */
  canPrice?: boolean;
}) {
  const [state, formAction] = useActionState<QuoteActionState, FormData>(action, {});
  const e = state.fieldErrors ?? {};
  const values = state.values ?? toFormValues(initial);
  const [snap, setSnap] = useState<Record<string, string>>(values);

  const svc = services.find((s) => s.id === snap.service_id) ?? null;
  const calc = calculateItem(params, toItemValues(snap), svc);
  const r = calc.result;
  const families = [...new Set(services.map((s) => s.family))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const period = PERIODICITY[snap.periodicity === "mensal" ? "mensal" : "unica"].short;

  return (
    <form
      action={formAction}
      noValidate
      className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]"
      onChange={(ev) => {
        const form = ev.currentTarget;
        const target = ev.target as unknown as HTMLSelectElement;
        if (target.name === "service_id") {
          const chosen = services.find((s) => s.id === target.value);
          const desc = form.elements.namedItem("description") as HTMLInputElement | null;
          const notes = form.elements.namedItem("scope_notes") as HTMLTextAreaElement | null;
          if (chosen?.name && desc && !desc.value.trim()) desc.value = chosen.name.slice(0, 300);
          if (chosen?.scope && notes && !notes.value.trim()) notes.value = chosen.scope.slice(0, 2000);
        }
        const fd = new FormData(form);
        setSnap(Object.fromEntries([...fd.entries()].map(([k, v]) => [k, String(v)])));
      }}
    >
      <div className="min-w-0 space-y-6">
        {state.error && <Alert kind="error">{state.error}</Alert>}

        <fieldset className="space-y-4">
          <legend className="mb-2 text-sm font-semibold text-navy">Escopo do item</legend>
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-ink">Serviço do catálogo</span>
            <select
              name="service_id"
              defaultValue={values.service_id}
              key={`svc-${values.service_id}`}
              className="w-full min-h-11 rounded-lg border border-line bg-white px-3 py-2 text-sm text-ink outline-none focus:border-navy focus:ring-2 focus:ring-navy/15"
            >
              <option value="">— Item sem serviço do catálogo —</option>
              {families.map((fam) => (
                <optgroup key={fam} label={fam}>
                  {services
                    .filter((s) => s.family === fam)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
            {e.service_id && <span className="mt-1 block text-xs text-danger">{e.service_id}</span>}
          </label>
          {calc.notReleased && (
            <Alert kind="warning">
              Serviço ainda não liberado comercialmente (AUDDOC004): a simulação interna é permitida, mas a proposta não poderá ser emitida
              enquanto a situação não for “Apto comercialmente”.
            </Alert>
          )}
          {calc.noModel && (
            <Alert kind="warning">
              Serviço sem modelo de precificação aprovado (SaaS): não é calculado por hora técnica e fica fora dos totais.
            </Alert>
          )}
          <Field label="Descrição do item" name="description" defaultValue={values.description} error={e.description} maxLength={300} />
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
              label="Periodicidade"
              name="periodicity"
              required
              defaultValue={values.periodicity}
              error={e.periodicity}
              options={[
                { value: "unica", label: PERIODICITY.unica.label },
                { value: "mensal", label: PERIODICITY.mensal.label },
              ]}
              hint="Valores mensais nunca são somados aos únicos."
            />
            <Field
              label="Quantidade / referência"
              name="quantity_ref"
              required={false}
              defaultValue={values.quantity_ref}
              error={e.quantity_ref}
              hint="Ex.: 12 colaboradores, 1 unidade."
              maxLength={120}
            />
          </div>
          <TextAreaField label="Notas de escopo" name="scope_notes" defaultValue={values.scope_notes} error={e.scope_notes} maxLength={2000} />
        </fieldset>

        <fieldset className="space-y-4">
          <legend className="mb-2 text-sm font-semibold text-navy">Horas técnicas (h)</legend>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            {HOUR_FIELDS.map((f) => (
              <Field key={f.key} label={f.label} name={f.key} required={false} inputMode="decimal" defaultValue={values[f.key]} error={e[f.key]} />
            ))}
          </div>
        </fieldset>

        <fieldset className="space-y-4">
          <legend className="mb-2 text-sm font-semibold text-navy">Custos diretos (R$)</legend>
          <div className="grid grid-cols-2 gap-4">
            {COST_FIELDS.map((f) => (
              <Field key={f.key} label={f.label} name={f.key} required={false} inputMode="decimal" defaultValue={values[f.key]} error={e[f.key]} />
            ))}
          </div>
          <p className="text-xs text-muted">Vazio ≠ zero: se não houver custo direto, informe 0.</p>
        </fieldset>

        {canPrice && (
        <fieldset className="space-y-4">
          <legend className="mb-2 text-sm font-semibold text-navy">Ajustes do item (%)</legend>
          <div className="grid gap-4 sm:grid-cols-3">
            {OVERRIDE_FIELDS.map((f) => (
              <Field
                key={f.key}
                label={f.label}
                name={f.key}
                required={false}
                inputMode="decimal"
                defaultValue={values[f.key]}
                error={e[f.key]}
                hint={f.hint}
              />
            ))}
          </div>
          <Field
            label="Justificativa do desconto"
            name="discount_reason"
            required={false}
            defaultValue={values.discount_reason}
            error={e.discount_reason}
            maxLength={500}
          />
          {calc.status === "REVER_MARGEM" && r.discount.gt(0) && (
            <div className="rounded-md border border-warn/40 bg-warn/5 p-3" data-testid="discount-authorization">
              <p className="mb-2 text-xs text-ink">
                Pela fórmula do AUDDOC011, todo desconto deixa a margem efetiva abaixo da meta ({formatPercent(r.effectiveMargin)} contra{" "}
                {formatPercent(r.targetMargin)}). O desconto está dentro do máximo e pode seguir com autorização expressa.
              </p>
              <CheckboxField
                name="discount_authorized"
                label="Autorizo este desconto com margem efetiva abaixo da margem-alvo (AUDDOC011 §§4.6 e 5)."
                hint="A autorização, a justificativa, o responsável e a data ficam registrados no item e na revisão."
                defaultChecked={values.discount_authorized === "on"}
              />
              {e.discount_authorized && <p className="mt-1 text-xs text-danger">{e.discount_authorized}</p>}
            </div>
          )}
        </fieldset>
        )}

        {/* Celular/tablet: resumo fixo do cálculo enquanto preenche (a prévia completa fica ao final) */}
        {canPrice && (
        <div className="sticky bottom-[var(--tabbar-space)] z-10 -mx-4 flex items-center justify-between gap-3 border-t border-line bg-white/95 px-4 py-2 sm:-mx-8 sm:px-8 backdrop-blur lg:hidden">
          <ItemStatusPill status={calc.status} />
          <span className="text-sm font-semibold tabular-nums text-navy">{formatBRL(r.finalPrice)}</span>
        </div>
        )}

        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center">
          <Link href={cancelHref} className="text-center text-sm text-muted hover:text-navy">
            Cancelar
          </Link>
          <div className="sm:ml-auto sm:w-56">
            <SubmitButton pendingText="Salvando…">{submitLabel}</SubmitButton>
          </div>
        </div>
      </div>

      {!canPrice ? (
        <aside className="min-w-0 lg:sticky lg:top-4 lg:self-start" aria-label="Cálculo do preço">
          <section className="rounded-3xl border border-line/70 bg-white shadow-card p-4 text-sm" data-testid="price-restricted">
            <p className="font-semibold text-ink">Preço calculado pelo administrador</p>
            <p className="mt-1 text-xs text-muted">
              Informe o escopo, as horas e os custos diretos. Preço, margem, contingência e desconto ficam com o administrador (AUDDOC017 §10).
            </p>
            <p className="mt-2 text-xs text-ink">Horas totais: <strong className="tabular-nums">{formatHours(r.hours)}</strong></p>
          </section>
        </aside>
      ) : (
      <aside className="min-w-0 lg:sticky lg:top-4 lg:self-start" aria-label="Prévia do cálculo">
        <section className="rounded-3xl border border-line/70 bg-white shadow-card">
          <div className="border-b border-line bg-navy px-4 py-2.5 text-sm font-semibold text-white">Prévia AUDDOC011</div>
          <div className="space-y-3 p-4 text-sm">
            <div data-testid="item-status" className="flex flex-wrap gap-1">
              <ItemStatusPill status={calc.status} />
              {calc.discountAuthorized && <DiscountAuthorizedBadge />}
            </div>
            <dl className="space-y-1.5">
              {[
                ["Horas totais", formatHours(r.hours)],
                ["Custo/hora", formatBRL(r.costPerHour)],
                ["Mão de obra", formatBRL(r.labor)],
                ["Custos diretos", formatBRL(r.directCosts)],
                ["Custo base", formatBRL(r.baseCost)],
                ["Contingência", formatPercent(r.contingency)],
                ["Custo com contingência", formatBRL(r.costWithContingency)],
                ["Soma de percentuais", formatPercent(r.percentSum)],
                ["Preço sugerido", formatBRL(r.suggestedPrice)],
                ["Desconto", formatPercent(r.discount)],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3">
                  <dt className="text-muted">{k}</dt>
                  <dd className="text-right tabular-nums text-ink">{v}</dd>
                </div>
              ))}
              <div className="flex justify-between gap-3 border-t border-line pt-2">
                <dt className="font-semibold text-ink">Preço final ({period})</dt>
                <dd className="text-right font-semibold tabular-nums text-navy" data-testid="item-final-price">
                  {formatBRL(r.finalPrice)}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Margem efetiva / alvo</dt>
                <dd className="text-right tabular-nums text-ink">
                  {formatPercent(r.effectiveMargin)} / {formatPercent(r.targetMargin)}
                </dd>
              </div>
            </dl>
            {r.reasons.length > 0 && (
              <ul className="list-disc space-y-1 pl-4 text-xs text-warn">
                {r.reasons.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            )}
            <p className="text-xs text-muted">Cálculo decimal exato; valores arredondados a centavos apenas na exibição.</p>
          </div>
        </section>
      </aside>
      )}
    </form>
  );
}
