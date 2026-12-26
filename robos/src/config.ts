/**
 * Configuração do robô, lida do ambiente do container (robos.env no servidor, permissão 600; nunca no Git).
 *   DATABASE_URL        postgres://audita_robo:<senha>@audita-db:5432/postgres
 *   VAPID_PUBLIC_KEY    chave pública do Web Push (a mesma do web.env)
 *   VAPID_PRIVATE_KEY   chave privada do Web Push (só aqui)
 *   VAPID_SUBJECT       contato do remetente das notificações (mailto: ou https:)
 *   AUDITA_SECRETS_KEY  a mesma do web.env (abre a chave do Brevo guardada cifrada no banco)
 *   ROBO_AMBIENTE       OBRIGATÓRIO: producao | desenvolvimento (fora da produção os e-mails são só simulados)
 *   ROBO_TAREFAS        opcional: lista de tarefas ligadas (padrão: todas)
 *   ROBO_AGORA          opcional, SÓ em desenvolvimento: relógio de teste (ex.: 2027-01-04T10:00:00-03:00) que anda a
 *                       partir do início do processo — para testar fila e cadência num dia útil
 */
import { TAREFAS, type Tarefa } from "./agenda";
import { chaveValida } from "./cifra";

export type Config = {
  databaseUrl: string;
  vapid: { publica: string; privada: string; assunto: string } | null;
  segredos: string | null;
  producao: boolean;
  tarefas: Set<Tarefa>;
  arquivoVivo: string;
  /** Diferença do relógio de teste (ROBO_AGORA) em ms; 0 na produção. */
  deslocamentoMs: number;
};

export function lerConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const databaseUrl = env.DATABASE_URL ?? "";
  if (!/^postgres(ql)?:\/\//.test(databaseUrl)) throw new Error("DATABASE_URL ausente ou inválida");
  const publica = (env.VAPID_PUBLIC_KEY ?? "").trim();
  const privada = (env.VAPID_PRIVATE_KEY ?? "").trim();
  const assunto = (env.VAPID_SUBJECT ?? "https://audita.seg.br").trim();
  const vapidOk = /^[A-Za-z0-9_-]{80,100}$/.test(publica) && /^[A-Za-z0-9_-]{40,50}$/.test(privada) && /^(mailto:|https:\/\/)/.test(assunto);
  // Obrigatório e sem valor padrão: o robô não parte sem saber se está na produção ou no desenvolvimento
  const ambiente = (env.ROBO_AMBIENTE ?? "").trim().toLowerCase();
  if (ambiente !== "producao" && ambiente !== "desenvolvimento") throw new Error("ROBO_AMBIENTE obrigatório: producao ou desenvolvimento");
  const pedidas = (env.ROBO_TAREFAS ?? "").split(/[,\s]+/).filter(Boolean);
  const invalidas = pedidas.filter((t) => !TAREFAS.includes(t as Tarefa));
  if (invalidas.length) throw new Error(`ROBO_TAREFAS com tarefa desconhecida: ${invalidas.join(", ")}`);
  let deslocamentoMs = 0;
  if (env.ROBO_AGORA) {
    if (ambiente === "producao") throw new Error("ROBO_AGORA não pode ser usado na produção");
    const t = Date.parse(env.ROBO_AGORA);
    if (Number.isNaN(t)) throw new Error("ROBO_AGORA inválido");
    deslocamentoMs = t - Date.now();
  }
  return {
    databaseUrl,
    vapid: vapidOk ? { publica, privada, assunto } : null,
    segredos: chaveValida(env.AUDITA_SECRETS_KEY) ? env.AUDITA_SECRETS_KEY!.trim() : null,
    producao: ambiente === "producao",
    tarefas: new Set((pedidas.length ? pedidas : TAREFAS) as Tarefa[]),
    arquivoVivo: env.ROBO_ARQUIVO_VIVO ?? "/tmp/audita-robos.vivo",
    deslocamentoMs,
  };
}
