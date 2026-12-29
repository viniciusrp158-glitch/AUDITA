"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAppUser } from "@/lib/auth";
import { fieldErrors, formToObject } from "@/lib/clients/schema";
import { isProduction } from "@/lib/env";
import { todaySaoPaulo } from "@/lib/format";
import { parseBR } from "@/lib/pricing/engine";
import { ADMIN_ONLY } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export type CashState = { ok?: string; seq?: number; error?: string; fieldErrors?: Record<string, string>; values?: Record<string, string> };

const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const opt = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : null));

const entrySchema = z
  .object({
    occurred_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data em que o dinheiro entrou ou saiu."),
    category: z.enum(["recebimento", "custo_direto", "fixo", "pro_labore", "tributo", "outro"], { message: "Escolha o tipo." }),
    amount: z.string().transform((v, ctx) => {
      const p = parseBR(v);
      if (p === "invalid" || p === null || Number(p) <= 0) {
        ctx.addIssue({ code: "custom", message: "Informe um valor maior que zero (ex.: 1.234,56)." });
        return z.NEVER;
      }
      return String(p);
    }),
    description: z.string().trim().min(3, "Descreva a movimentação.").max(300),
    counterparty: opt(200),
    reference: opt(200),
    contract_id: z
      .string()
      .optional()
      .transform((v) => (v ? v : null))
      .refine((v) => v === null || uuidRe.test(v), "Seleção inválida."),
  })
  .refine((v) => v.occurred_on <= todaySaoPaulo(), { path: ["occurred_on"], message: "Lance apenas o que já aconteceu (data futura não é permitida)." });

export async function createCashEntryAction(_prev: CashState, formData: FormData): Promise<CashState> {
  await requireAppUser(ADMIN_ONLY);
  const values = formToObject(formData);
  const parsed = entrySchema.safeParse(values);
  if (!parsed.success) return { values, fieldErrors: fieldErrors(parsed.error), error: "Revise os campos destacados." };
  const d = parsed.data;
  const supabase = await createClient();
  let client_id: string | null = null;
  if (d.contract_id) {
    const { data: c } = await supabase.from("service_contracts").select("client_id").eq("id", d.contract_id).maybeSingle();
    client_id = c?.client_id ?? null;
  }
  const { error } = await supabase.from("cash_entries").insert({
    ...d,
    client_id,
    kind: d.category === "recebimento" ? "recebimento" : "pagamento",
    is_test: !isProduction,
  });
  if (error) return { values, error: error.message?.includes("já ocorridas") ? error.message : "Não foi possível lançar." };
  revalidatePath("/caixa");
  revalidatePath("/");
  return { ok: "Lançamento registrado.", seq: Date.now(), values: { occurred_on: d.occurred_on, category: d.category } };
}

export async function reverseCashEntryAction(id: string, _prev: CashState, formData: FormData): Promise<CashState> {
  await requireAppUser(ADMIN_ONLY);
  if (!uuidRe.test(id)) return { error: "Lançamento inválido." };
  const reason = String(formData.get("motivo") ?? "").trim();
  if (reason.length < 5) return { fieldErrors: { motivo: "Informe o motivo (mín. 5 caracteres)." }, error: "Informe o motivo do estorno." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("reverse_cash_entry", { p_id: id, p_reason: reason });
  if (error) return { error: "Não foi possível estornar (já estornado?)." };
  revalidatePath("/caixa");
  revalidatePath("/");
  return { ok: "Lançamento estornado.", seq: Date.now() };
}

// ---------------------------------------------------------------------------------------------------------------------
// V4 (29/12/2026) — contas a pagar e a receber, recorrentes. As regras ficam no banco (funções audita.caixa_*).
// ---------------------------------------------------------------------------------------------------------------------
const money = (msg: string) =>
  z.string().transform((v, ctx) => {
    const p = parseBR(v);
    if (p === "invalid" || p === null || Number(p) <= 0) {
      ctx.addIssue({ code: "custom", message: msg });
      return z.NEVER;
    }
    return String(p);
  });
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data.");

const billSchema = z
  .object({
    tipo: z.enum(["pagar", "receber"]),
    category: z.enum(["recebimento", "custo_direto", "fixo", "pro_labore", "tributo", "outro"], { message: "Escolha o tipo." }),
    description: z.string().trim().min(3, "Descreva a conta (ex.: Assinatura do Claude).").max(300),
    counterparty: opt(200),
    amount: money("Informe um valor maior que zero (ex.: 110,00)."),
    due_on: day,
    mensal: z.string().optional().transform((v) => v === "on" || v === "1"),
    ate: z
      .string()
      .optional()
      .transform((v) => (v ? v : null))
      .refine((v) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(v), "Data inválida."),
  })
  .refine((v) => (v.tipo === "receber") === (v.category === "recebimento"), { path: ["category"], message: "Escolha o tipo." })
  .refine((v) => !v.ate || v.ate >= v.due_on, { path: ["ate"], message: "O fim precisa ser depois do primeiro vencimento." });

function erroCaixa(code: string | undefined, msg: string | undefined, padrao: string): string {
  if (code === "42501") return "Você não tem permissão para isso.";
  if (msg?.includes("data futura")) return "Data futura não é permitida: use a data em que o dinheiro entrou ou saiu.";
  if (code === "22023") return "Essa conta já foi resolvida. Atualize a tela.";
  return padrao;
}

const revalidarCaixa = () => {
  revalidatePath("/caixa");
  revalidatePath("/indicadores");
  revalidatePath("/");
};

export async function newBillAction(_prev: CashState, formData: FormData): Promise<CashState> {
  await requireAppUser(ADMIN_ONLY);
  const values = formToObject(formData);
  if (values.tipo === "receber") values.category = "recebimento";
  const parsed = billSchema.safeParse(values);
  if (!parsed.success) return { values, fieldErrors: fieldErrors(parsed.error), error: "Revise os campos destacados." };
  const d = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("caixa_nova_conta", {
    p_categoria: d.category,
    p_descricao: d.description,
    p_contraparte: d.counterparty,
    p_valor: d.amount,
    p_vencimento: d.due_on,
    p_mensal: d.mensal,
    p_ate: d.mensal ? d.ate : null,
    p_cliente: null,
    p_teste: !isProduction,
  });
  if (error) {
    console.error("caixa_nova_conta", error.code, error.message);
    return { values, error: erroCaixa(error.code, error.message, "Não foi possível salvar a conta.") };
  }
  revalidarCaixa();
  const o = d.tipo === "pagar" ? "a pagar" : "a receber";
  return { ok: d.mensal ? `Pronto! Ela vai aparecer em "Contas" todo mês (${o}).` : `Conta ${o} salva.`, seq: Date.now(), values: { tipo: d.tipo } };
}

/** "Pago" / "Recebido": vira lançamento efetivo no caixa (hoje e o valor da conta, ou os informados). */
export async function payBillAction(id: string, _prev: CashState, formData: FormData): Promise<CashState> {
  await requireAppUser(ADMIN_ONLY);
  if (!uuidRe.test(id)) return { error: "Conta inválida." };
  const today = todaySaoPaulo();
  const data = String(formData.get("data") ?? "").trim() || today;
  const valorTxt = String(formData.get("valor") ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return { error: "Data inválida." };
  if (data > today) return { error: "Data futura não é permitida: use a data em que o dinheiro entrou ou saiu." };
  let valor: string | null = null;
  if (valorTxt) {
    const p = parseBR(valorTxt);
    if (p === "invalid" || p === null || Number(p) <= 0) return { error: "Valor inválido (ex.: 110,00)." };
    valor = String(p);
  }
  const ref = String(formData.get("referencia") ?? "").trim().slice(0, 200) || null;
  const supabase = await createClient();
  const { error } = await supabase.rpc("caixa_pagar_conta", { p_conta: id, p_data: data, p_valor: valor, p_referencia: ref });
  if (error) {
    console.error("caixa_pagar_conta", error.code, error.message);
    return { error: erroCaixa(error.code, error.message, "Não foi possível registrar agora.") };
  }
  revalidarCaixa();
  return { ok: "Registrado no caixa.", seq: Date.now() };
}

export async function cancelBillAction(id: string, _prev: CashState, formData: FormData): Promise<CashState> {
  await requireAppUser(ADMIN_ONLY);
  if (!uuidRe.test(id)) return { error: "Conta inválida." };
  const motivo = String(formData.get("motivo") ?? "").trim();
  if (motivo.length < 3) return { fieldErrors: { motivo: "Diga o motivo." }, error: "Diga o motivo do cancelamento." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("caixa_cancelar_conta", { p_conta: id, p_motivo: motivo });
  if (error) return { error: erroCaixa(error.code, error.message, "Não foi possível cancelar.") };
  revalidarCaixa();
  return { ok: "Conta cancelada.", seq: Date.now() };
}

export async function updateRecurrenceAction(id: string, _prev: CashState, formData: FormData): Promise<CashState> {
  await requireAppUser(ADMIN_ONLY);
  if (!uuidRe.test(id)) return { error: "Recorrente inválida." };
  const values = formToObject(formData);
  const p = z
    .object({
      description: z.string().trim().min(3, "Descreva a conta.").max(300),
      counterparty: opt(200),
      amount: money("Valor inválido (ex.: 110,00)."),
      due_day: z.coerce.number().int().min(1, "Dia de 1 a 31.").max(31, "Dia de 1 a 31."),
    })
    .safeParse(values);
  if (!p.success) return { values, fieldErrors: fieldErrors(p.error), error: "Revise os campos destacados." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("caixa_alterar_recorrente", {
    p_id: id,
    p_descricao: p.data.description,
    p_contraparte: p.data.counterparty,
    p_valor: p.data.amount,
    p_dia: p.data.due_day,
  });
  if (error) return { values, error: erroCaixa(error.code, error.message, "Não foi possível alterar.") };
  revalidarCaixa();
  return { ok: "Alterada. Vale para as contas de hoje em diante.", seq: Date.now() };
}

export async function endRecurrenceAction(id: string, _prev: CashState, _formData: FormData): Promise<CashState> {
  await requireAppUser(ADMIN_ONLY);
  if (!uuidRe.test(id)) return { error: "Recorrente inválida." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("caixa_encerrar_recorrente", { p_id: id });
  if (error) return { error: erroCaixa(error.code, error.message, "Não foi possível encerrar.") };
  revalidarCaixa();
  return { ok: "Encerrada. Não gera mais contas.", seq: Date.now() };
}
