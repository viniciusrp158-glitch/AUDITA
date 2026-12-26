/** Textos para o Diretor aprovar (tela Hoje e selo). Puro, sem banco: testado em tests/unit/v3-funil-textos.test.ts. */
export type LinhaTexto = { id: string; code: string; version: number; status: string };
/**
 * Versões que pedem a decisão do Diretor: por texto, só a aguardando mais nova, e só se for mais nova que a aprovada.
 * (V3: a v2 com panfleto entra enquanto a v1 ainda aguarda; o gatilho do banco não deixa "arquivar" a v1.)
 */
export function textosPendentes(linhas: LinhaTexto[]): Set<string> {
  const aprovada = new Map<string, number>();
  const nova = new Map<string, LinhaTexto>();
  for (const t of linhas) {
    if (t.status === "aprovado") aprovada.set(t.code, Math.max(aprovada.get(t.code) ?? 0, t.version));
    else if (t.status === "aguardando_aprovacao" && t.version > (nova.get(t.code)?.version ?? 0)) nova.set(t.code, t);
  }
  return new Set([...nova.values()].filter((t) => t.version > (aprovada.get(t.code) ?? 0)).map((t) => t.id));
}
