/**
 * Brevo: a mesma conta e as mesmas chamadas do módulo de e-mail (src/lib/prospect/email-send.ts).
 */
const BREVO = "https://api.brevo.com/v3";

export type Remetente = { nome: string; email: string; responderPara: string; chave: string };

export async function enviarEmail(
  r: Remetente,
  m: { para: string; assunto: string; html: string; texto: string; cabecalhos: Record<string, string> },
): Promise<{ ok: true; id: string } | { ok: false; erro: string }> {
  try {
    const resp = await fetch(`${BREVO}/smtp/email`, {
      method: "POST",
      headers: { "api-key": r.chave, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        sender: { name: r.nome, email: r.email },
        to: [{ email: m.para }],
        replyTo: { email: r.responderPara },
        subject: m.assunto,
        htmlContent: m.html,
        textContent: m.texto,
        headers: m.cabecalhos,
        tags: ["prospeccao", "cadencia"],
      }),
      signal: AbortSignal.timeout(20_000),
    });
    const j = (await resp.json().catch(() => ({}))) as { messageId?: string; message?: string };
    if (resp.ok && j.messageId) return { ok: true, id: j.messageId };
    return { ok: false, erro: (j.message ?? `HTTP ${resp.status}`).slice(0, 300) };
  } catch (e) {
    return { ok: false, erro: String(e).slice(0, 300) };
  }
}

/** Devoluções dos últimos 7 dias (alimentam a pausa automática acima de 3%). */
export async function devolucoesRecentes(chave: string): Promise<string[]> {
  const ids = new Set<string>();
  for (const evento of ["hardBounces", "softBounces", "blocked", "invalid"]) {
    try {
      const r = await fetch(`${BREVO}/smtp/statistics/events?limit=500&days=7&event=${evento}`, {
        headers: { "api-key": chave, accept: "application/json" },
        signal: AbortSignal.timeout(20_000),
      });
      if (!r.ok) continue;
      const j = (await r.json()) as { events?: { messageId?: string }[] };
      for (const e of j.events ?? []) if (e.messageId) ids.add(e.messageId);
    } catch {
      /* sem rede ou Brevo fora do ar: segue sem sincronizar */
    }
  }
  return [...ids];
}
