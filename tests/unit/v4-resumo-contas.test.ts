/** V4 (29/12/2026): o resumo das 8h avisa as contas do Caixa que vencem hoje ou estão atrasadas, sem estourar a notificação. */
import { describe, expect, it } from "vitest";
import { avisoResumo, cabeTexto, type ResumoDia } from "../../robos/src/textos";

const base: ResumoDia = {
  primeiro_nome: "Vinícius",
  dia: "2026-12-28",
  dia_util: true,
  dia_semana: 1,
  feriado: null,
  proximo_dia_util: "2026-12-29",
  fila_total: 20,
  contatos_prontos: 20,
  retornos: 3,
  retornos_atrasados: 0,
  aprovacoes: 1,
  rascunhos: 0,
  lembretes: 0,
  alertas: 0,
  demandas: 0,
  propostas: 0,
};

describe("V4 — resumo das 8h com as contas do Caixa", () => {
  it("dia útil: entra '💰 N contas' no fim", () => {
    expect(avisoResumo({ ...base, contas: 2 }).texto).toBe("📲 20 contatos prontos · 🔁 3 retornos · ✋ 1 decisão sua · 💰 2 contas. Comece por aqui.");
    expect(avisoResumo({ ...base, contatos_prontos: 0, retornos: 0, aprovacoes: 0, contas: 1 }).texto).toBe("💰 1 conta. Comece por aqui.");
  });
  it("sem contas: igual ao de antes", () => {
    expect(avisoResumo(base).texto).toBe("📲 20 contatos prontos · 🔁 3 retornos · ✋ 1 decisão sua. Comece por aqui.");
  });
  it("fim de semana: lembra as contas", () => {
    const sab = avisoResumo({ ...base, dia: "2026-12-26", dia_util: false, dia_semana: 6, aprovacoes: 0, retornos: 0, contas: 3 });
    expect(sab.texto).toBe("Nada urgente hoje. 💰 3 contas vencendo.");
  });
  it("números enormes: sempre cabe na notificação", () => {
    const a = avisoResumo({ ...base, contatos_prontos: 999, retornos: 999, aprovacoes: 999, contas: 999 });
    expect(cabeTexto(a.texto)).toBe(true);
    const b = avisoResumo({ ...base, dia_util: false, dia_semana: 7, aprovacoes: 999, retornos: 999, contas: 999 });
    expect(cabeTexto(b.texto)).toBe(true);
  });
});
