/**
 * Divisão dos formulários de Demandas e Orçamentos em passos (V3 Gestão). Só apresentação: os nomes são exatamente os
 * campos que as validações do servidor já recebiam (demandSchema, quoteItemSchema, quoteHeaderSchema). O teste
 * tests/unit/v3-gestao.test.ts confere que todo campo da validação está em um, e só um, passo.
 */
import { COST_FIELDS, HOUR_FIELDS, OVERRIDE_FIELDS } from "@/lib/pricing/labels";

/** Nova demanda / editar demanda: Cliente → O que precisa → Prazo e análise → Revisar. */
export const DEMAND_STEPS = {
  cliente: ["client_id", "unit_id", "contact_id", "origin", "received_on"],
  necessidade: ["service_id", "summary", "description", "location", "is_recurring"],
  prazo: ["due_on", "viability_checked", "viability_notes", "notes"],
} as const;

/** Item do orçamento: Serviço → Horas técnicas → Custos diretos → Ajustes e preço (este só para o administrador). */
export const ITEM_STEPS = {
  servico: ["service_id", "description", "periodicity", "quantity_ref", "scope_notes"],
  horas: HOUR_FIELDS.map((f) => f.key),
  custos: COST_FIELDS.map((f) => f.key),
  ajustes: [...OVERRIDE_FIELDS.map((f) => f.key), "discount_reason", "discount_authorized"],
} as const;

/** Conteúdo da proposta: Modelo e validade → Escopo → Execução → Condições. */
export const CONTENT_STEPS = {
  modelo: ["document_model", "validity_days"],
  escopo: ["objective", "scope_included", "scope_excluded", "location_modality", "schedule"],
  execucao: ["methodology", "deliverables", "completion_criteria"],
  condicoes: ["payment_terms", "additional_expenses", "cancellation_terms", "next_step", "contract_start_on", "contract_months", "notes"],
} as const;
