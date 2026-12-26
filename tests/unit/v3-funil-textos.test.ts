import { describe, expect, it } from "vitest";
import { textosPendentes } from "@/lib/hoje/textos";

const t = (id: string, code: string, version: number, status: string) => ({ id, code, version, status });

describe("V3 — textos aguardando aprovação (um aviso por texto)", () => {
  it("v1 e v2 aguardando: só a v2 aparece", () => {
    expect([...textosPendentes([t("a", "email_d2", 1, "aguardando_aprovacao"), t("b", "email_d2", 2, "aguardando_aprovacao")])]).toEqual(["b"]);
  });
  it("v2 aprovada: a v1 esquecida não volta", () => {
    expect(textosPendentes([t("a", "email_d2", 1, "aguardando_aprovacao"), t("b", "email_d2", 2, "aprovado")]).size).toBe(0);
  });
  it("v1 aprovada e v2 aguardando: a v2 aparece", () => {
    expect([...textosPendentes([t("a", "email_d7", 1, "aprovado"), t("b", "email_d7", 2, "aguardando_aprovacao")])]).toEqual(["b"]);
  });
  it("textos diferentes contam separado; ajuste pedido não conta", () => {
    const s = textosPendentes([
      t("a", "email_d2", 2, "aguardando_aprovacao"),
      t("b", "email_d7", 2, "aguardando_aprovacao"),
      t("c", "email_d14", 2, "ajuste_pedido"),
    ]);
    expect([...s].sort()).toEqual(["a", "b"]);
  });
});
