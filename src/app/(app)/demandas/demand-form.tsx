"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { ClientPicker } from "@/components/client-picker";
import { FormDraft } from "@/components/form-draft";
import { FormSteps, ReviewGroup, StepMore } from "@/components/form-steps";
import { Alert, CheckboxField, Field, SelectField, SubmitButton, TextAreaField } from "@/components/form";
import { DEMAND_STEPS } from "@/components/gestao-passos";
import { ORIGINS } from "@/lib/demands/labels";
import type { FormOptions } from "@/lib/demands/queries";
import { todaySaoPaulo } from "@/lib/format";
import { COMMERCIAL_STATUS } from "@/lib/services/labels";
import { loadClientLinksAction, type ClientLinks, type DemandActionState } from "./actions";

export type DemandFormValues = Partial<
  Record<
    | "client_id" | "unit_id" | "contact_id" | "service_id" | "origin" | "summary" | "description" | "location"
    | "received_on" | "due_on" | "viability_notes" | "notes",
    string | null
  > & { is_recurring: boolean; viability_checked: boolean }
>;

const selectCls =
  "w-full min-h-11 rounded-md border bg-white px-3 py-2 text-sm text-ink outline-none focus:border-navy focus:ring-2 focus:ring-navy/15";

/**
 * Nova demanda / editar demanda em 4 passos (V3 Gestão): Quem pediu → O que precisa → Prazo e análise → Revisar.
 * Os campos, os nomes enviados e as validações do servidor (demandSchema) são os mesmos de antes; o que não é
 * obrigatório fica em "Mais detalhes".
 */
export function DemandForm({
  action,
  options,
  initial,
  initialLinks,
  submitLabel,
  cancelHref,
  isDev,
  draftKey,
  editing = false,
}: {
  action: (s: DemandActionState, f: FormData) => Promise<DemandActionState>;
  options: FormOptions;
  initial?: DemandFormValues;
  initialLinks?: ClientLinks;
  submitLabel: string;
  cancelHref: string;
  isDev: boolean;
  /** Rascunho automático neste aparelho (só no cadastro novo). */
  draftKey?: string;
  /** Edição: dá para salvar em qualquer passo. */
  editing?: boolean;
}) {
  const [state, formAction] = useActionState<DemandActionState, FormData>(action, {});
  const sv = state.values ?? {};
  const e = state.fieldErrors ?? {};
  const val = (k: keyof DemandFormValues) => (state.values ? (sv[k] ?? "") : String(initial?.[k] ?? ""));
  const checked = (k: "is_recurring" | "viability_checked") => (state.values ? sv[k] === "on" : Boolean(initial?.[k]));

  const [clientId, setClientId] = useState<string>(val("client_id"));
  const [serviceId, setServiceId] = useState<string>(val("service_id"));
  const [links, setLinks] = useState<ClientLinks>(initialLinks ?? { units: [], contacts: [] });
  const [loading, startLoading] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);
  // Último escopo colocado automaticamente: só é trocado sozinho se a pessoa não o editou
  const autoScope = useRef<string | null>(null);
  const [scopeOffer, setScopeOffer] = useState<string | null>(null);

  const field = (n: string) => formRef.current?.elements.namedItem(n) as HTMLInputElement | HTMLTextAreaElement | null;
  const onServiceChange = (id: string) => {
    setServiceId(id);
    setScopeOffer(null);
    const svc = options.services.find((s) => s.id === id);
    if (!svc) return;
    const summary = field("summary");
    if (summary && !summary.value.trim()) summary.value = svc.name.slice(0, 200);
    const desc = field("description");
    if (!desc || !svc.scope) return;
    if (!desc.value.trim() || desc.value === autoScope.current) {
      desc.value = svc.scope;
      autoScope.current = svc.scope;
    } else if (desc.value !== svc.scope) {
      setScopeOffer(svc.scope);
    }
  };

  useEffect(() => {
    if (!clientId) {
      setLinks({ units: [], contacts: [] });
      return;
    }
    if (initialLinks && clientId === initial?.client_id) {
      setLinks(initialLinks);
      return;
    }
    startLoading(async () => setLinks(await loadClientLinksAction(clientId)));
  }, [clientId, initial?.client_id, initialLinks]);

  const service = options.services.find((s) => s.id === serviceId);
  const families = [...new Set(options.services.map((s) => s.family))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const released = service && service.commercial_status === "apto_comercialmente" && service.catalog_status === "ativo";
  const clientLabel = (id: string) => options.clients.find((c) => c.id === id)?.label ?? "";

  const submit = (
    <SubmitButton pendingText="Salvando…" key="submit">
      {submitLabel}
    </SubmitButton>
  );

  return (
    <form ref={formRef} action={formAction} noValidate>
      {draftKey && <FormDraft formRef={formRef} storageKey={draftKey} exclude={["unit_id", "contact_id", "client_search"]} />}
      <div className="mb-4 space-y-3 empty:hidden">
        {state.error && <Alert kind="error">{state.error}</Alert>}
        {isDev && (
          <Alert kind="warning">
            Ambiente de desenvolvimento: a demanda será marcada como <strong>TESTE</strong>. Use apenas dados fictícios.
          </Alert>
        )}
      </div>

      <FormSteps
        errors={e}
        errorKey={state.fieldErrors ? state : undefined}
        cancelHref={cancelHref}
        submit={submit}
        secondarySubmit={
          editing ? (
            <SubmitButton pendingText="Salvando…" variant="secondary">
              {submitLabel}
            </SubmitButton>
          ) : undefined
        }
        steps={[
          {
            id: "cliente",
            title: "Quem pediu",
            description: "Cliente, por onde chegou o pedido e quando.",
            fields: DEMAND_STEPS.cliente,
            content: (
              <>
                <label className="block">
                  <span className="mb-1 block text-sm font-medium text-ink">
                    Cliente<span className="text-danger" aria-hidden> *</span>
                  </span>
                  <ClientPicker name="client_id" options={options.clients} value={clientId} onChange={setClientId} error={e.client_id} required />
                  {e.client_id ? (
                    <span className="mt-1 block text-xs text-danger" data-field-error>
                      {e.client_id}
                    </span>
                  ) : (
                    <span className="mt-1 block text-xs text-muted">
                      Cliente ainda não cadastrado?{" "}
                      <Link href="/clientes/novo" className="text-navy underline">
                        Cadastre primeiro
                      </Link>{" "}
                      ou envie um link de cadastro.
                    </span>
                  )}
                </label>
                <div className="grid gap-4 sm:grid-cols-2">
                  <SelectField
                    label="Origem"
                    name="origin"
                    required
                    options={Object.entries(ORIGINS).map(([value, label]) => ({ value, label }))}
                    defaultValue={val("origin") || "whatsapp"}
                    error={e.origin}
                  />
                  <Field label="Recebida em" name="received_on" type="date" defaultValue={val("received_on") || todaySaoPaulo()} error={e.received_on} />
                </div>
                <StepMore hint="unidade e contato" defaultOpen={Boolean(e.unit_id || e.contact_id)}>
                  <SelectField
                    key={`u-${clientId}-${links.units.length}`}
                    label={loading ? "Unidade (carregando…)" : "Unidade / local"}
                    name="unit_id"
                    options={[
                      { value: "", label: clientId ? "Sede / não se aplica" : "Selecione o cliente primeiro" },
                      ...links.units.map((u) => ({ value: u.id, label: u.name })),
                    ]}
                    defaultValue={val("unit_id")}
                    error={e.unit_id}
                  />
                  <SelectField
                    key={`c-${clientId}-${links.contacts.length}`}
                    label={loading ? "Contato (carregando…)" : "Pessoa de contato"}
                    name="contact_id"
                    options={[
                      { value: "", label: clientId ? "Não informado" : "Selecione o cliente primeiro" },
                      ...links.contacts.map((c) => ({ value: c.id, label: c.label })),
                    ]}
                    defaultValue={val("contact_id")}
                    error={e.contact_id}
                  />
                </StepMore>
              </>
            ),
          },
          {
            id: "necessidade",
            title: "O que precisa",
            description: "Escolha o serviço do catálogo (se já souber) e resuma o pedido.",
            fields: DEMAND_STEPS.necessidade,
            content: (
              <>
                <label className="block">
                  <span className="mb-1 block text-sm font-medium text-ink">Serviço do catálogo</span>
                  <select name="service_id" value={serviceId} onChange={(ev) => onServiceChange(ev.target.value)} className={`${selectCls} border-line`}>
                    <option value="">A definir na análise</option>
                    {families.map((f) => (
                      <optgroup key={f} label={f}>
                        {options.services
                          .filter((s) => s.family === f)
                          .map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.label} · {COMMERCIAL_STATUS[s.commercial_status].label}
                              {s.catalog_status === "inativo" ? " · inativo" : ""}
                            </option>
                          ))}
                      </optgroup>
                    ))}
                  </select>
                </label>
                {service && !released && (
                  <Alert kind="warning">
                    Serviço <strong>{COMMERCIAL_STATUS[service.commercial_status].label.toLowerCase()}</strong>
                    {service.catalog_status === "inativo" ? " e inativo no catálogo" : ""}: a demanda pode ser registrada e analisada, mas
                    não gera proposta comercial final (AUDDOC004 / AUDDOC017 RF-17).
                  </Alert>
                )}
                <Field
                  label="Resumo da solicitação"
                  name="summary"
                  defaultValue={val("summary")}
                  error={e.summary}
                  maxLength={200}
                  placeholder="Ex.: Treinamento NR-35 para 12 colaboradores"
                />
                <TextAreaField
                  label="Descrição / escopo pretendido"
                  name="description"
                  defaultValue={val("description")}
                  error={e.description}
                  rows={5}
                  maxLength={4000}
                  hint="Ao escolher o serviço ou treinamento do catálogo, o escopo dele é preenchido aqui; ajuste o que precisar."
                />
                {scopeOffer && (
                  <div className="flex flex-wrap items-center gap-3 rounded-md border border-blue/30 bg-blue/5 px-3 py-2 text-xs text-ink" data-testid="scope-offer">
                    <span>A descrição já tem texto. Quer trocar pelo escopo do serviço escolhido?</span>
                    <button
                      type="button"
                      className="min-h-9 rounded-md border border-line bg-white px-3 py-1 font-semibold text-navy hover:border-navy/40"
                      onClick={() => {
                        const desc = field("description");
                        if (desc) desc.value = scopeOffer;
                        autoScope.current = scopeOffer;
                        setScopeOffer(null);
                      }}
                    >
                      Usar o escopo do catálogo
                    </button>
                    <button type="button" className="min-h-9 text-muted hover:text-navy" onClick={() => setScopeOffer(null)}>
                      Manter o meu texto
                    </button>
                  </div>
                )}
                <StepMore hint="local e recorrência" defaultOpen={Boolean(e.location)}>
                  <Field label="Local de execução" name="location" required={false} defaultValue={val("location")} error={e.location} placeholder="Município, unidade ou remoto" />
                  <CheckboxField
                    name="is_recurring"
                    label="Contrato recorrente"
                    defaultChecked={checked("is_recurring")}
                    hint="Visitas e contatos serão registrados nesta mesma demanda, sem novo cadastro (AUDDOC009)."
                  />
                </StepMore>
              </>
            ),
          },
          {
            id: "prazo",
            title: "Prazo e análise",
            description: "Quando o cliente precisa e a análise de viabilidade (AUDDOC004).",
            fields: DEMAND_STEPS.prazo,
            content: (
              <>
                <Field label="Prazo pretendido" name="due_on" type="date" required={false} defaultValue={val("due_on")} error={e.due_on} />
                <CheckboxField
                  name="viability_checked"
                  label="AUDDOC004 consultada (viabilidade, competência e recursos)"
                  defaultChecked={checked("viability_checked")}
                />
                <StepMore hint="viabilidade e observações" defaultOpen={Boolean(e.viability_notes || e.notes)}>
                  <TextAreaField
                    label="Decisão de viabilidade / condicionantes"
                    name="viability_notes"
                    defaultValue={val("viability_notes")}
                    error={e.viability_notes}
                    rows={2}
                    maxLength={2000}
                  />
                  <TextAreaField label="Observações" name="notes" defaultValue={val("notes")} error={e.notes} rows={3} maxLength={4000} />
                </StepMore>
              </>
            ),
          },
        ]}
        review={{
          title: "Revisar e salvar",
          description: "Confira antes de salvar. Toque em “Alterar” para corrigir.",
          render: (snap, goTo) => (
            <>
              <ReviewGroup
                title="Quem pediu"
                onEdit={() => goTo("cliente")}
                rows={[
                  { label: "Cliente", value: clientLabel(snap.value("client_id")) || "Não escolhido" },
                  { label: "Origem", value: snap.text("origin") },
                  { label: "Recebida em", value: snap.text("received_on") },
                  { label: "Unidade / local", value: snap.value("unit_id") ? snap.text("unit_id") : "" },
                  { label: "Pessoa de contato", value: snap.value("contact_id") ? snap.text("contact_id") : "" },
                ]}
              />
              <ReviewGroup
                title="O que precisa"
                onEdit={() => goTo("necessidade")}
                rows={[
                  { label: "Resumo", value: snap.text("summary") || "Falta o resumo" },
                  { label: "Serviço", value: snap.value("service_id") ? snap.text("service_id") : "A definir na análise" },
                  { label: "Descrição", value: snap.text("description") },
                  { label: "Local", value: snap.text("location") },
                  { label: "Recorrente", value: snap.checked("is_recurring") ? "Sim" : "" },
                ]}
              />
              <ReviewGroup
                title="Prazo e análise"
                onEdit={() => goTo("prazo")}
                rows={[
                  { label: "Prazo", value: snap.text("due_on") || "Sem prazo" },
                  { label: "AUDDOC004", value: snap.checked("viability_checked") ? "Consultada" : "Ainda não consultada" },
                  { label: "Viabilidade", value: snap.text("viability_notes") },
                  { label: "Observações", value: snap.text("notes") },
                ]}
              />
            </>
          ),
        }}
      />
    </form>
  );
}
