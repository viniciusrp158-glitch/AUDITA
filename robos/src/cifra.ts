/**
 * Abre a chave do Brevo guardada cifrada no banco — o mesmo formato de src/lib/secret-box.ts (AES-256-GCM,
 * "v1.<iv>.<tag>.<cifrado>" em base64url, chave AUDITA_SECRETS_KEY de 64 caracteres hexadecimais). A chave de
 * criptografia existe só no ambiente do servidor (robos.env e web.env), nunca no Git.
 */
import { createDecipheriv } from "node:crypto";

export const chaveValida = (hex: string | undefined | null) => /^[0-9a-f]{64}$/i.test(hex ?? "");

export function abrirSegredo(selado: string, chaveHex: string): string {
  if (!chaveValida(chaveHex)) throw new Error("AUDITA_SECRETS_KEY ausente ou inválida");
  const [v, iv, tag, enc] = (selado ?? "").split(".");
  if (v !== "v1" || !iv || !tag || !enc) throw new Error("Segredo em formato desconhecido");
  const d = createDecipheriv("aes-256-gcm", Buffer.from(chaveHex, "hex"), Buffer.from(iv, "base64url"));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(enc, "base64url")), d.final()]).toString("utf8");
}
