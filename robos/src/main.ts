/**
 * audita-robos — robôs da prospecção e das notificações (docs/ESPEC_APP_CELULAR_E_ROBOS.md, seções 3 a 6).
 *
 *   node main.cjs                  agenda interna (fica rodando; o container reinicia sozinho se cair)
 *   node main.cjs rodar <tarefa>   roda uma tarefa agora, uma vez (teste no servidor de desenvolvimento)
 *   node main.cjs gerar-vapid      imprime um par novo de chaves VAPID no formato do robos.env
 *
 * A cada ~30 s: confere o banco, grava o sinal de vida (healthcheck do Docker), envia os avisos pendentes e inicia as
 * tarefas cuja janela está aberta e que ainda não rodaram no horário. Toda tarefa fica registrada em audita.robot_runs.
 */
import { writeFileSync } from "node:fs";
import { INTERVALO_DESPACHANTE_MS, JANELAS, previstoFunil, previstoGuardiao, tarefasDevidas, type Tarefa, type TarefaAgendada } from "./agenda";
import { lerConfig, type Config } from "./config";
import * as db from "./db";
import { configurarVapid, gerarChavesVapid } from "./push";
import * as tarefas from "./tarefas";
import { diaSP, instanteSP, partesSP } from "./tempo";

const fmt = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "medium" });
const log = (msg: string) => console.log(`[${fmt.format(new Date())}] ${msg}`);

type Execucao = (ctx: tarefas.Contexto, previsto: Date | null) => Promise<tarefas.Resultado>;

/** Fim da janela da tarefa no dia (o pesquisador e a cadência param nesse horário). */
const fimHoje = (t: TarefaAgendada, agora: Date) => instanteSP(diaSP(agora), ...JANELAS[t].fim);

function execucoes(repetir: (t: TarefaAgendada, previsto: Date, tentativa: number) => void): Record<Exclude<Tarefa, "despachante">, Execucao> {
  return {
    pesquisador: (ctx) => {
      const agora = ctx.agora();
      const fim = fimHoje("pesquisador", agora);
      // Rodada manual fora da janela: até 30 minutos
      return tarefas.pesquisador(ctx, agora < fim ? fim : new Date(agora.getTime() + 30 * 60_000));
    },
    fila: (ctx) => tarefas.fila(ctx),
    resumo: (ctx) => tarefas.resumo(ctx),
    cadencia: (ctx) => tarefas.cadencia(ctx, fimHoje("cadencia", ctx.agora())),
    semana: (ctx) => tarefas.semana(ctx),
    guardiao: (ctx) => tarefas.guardiao(ctx, repetir),
    funil: (ctx) => tarefas.funil(ctx),
  };
}

class Robo {
  private readonly sql: db.Sql;
  private readonly ctx: tarefas.Contexto;
  private readonly emCurso = new Set<Tarefa>();
  private readonly mapa: Record<Exclude<Tarefa, "despachante">, Execucao>;
  private ultimoRegistroDespachante = 0;
  private ultimaFalhaDespachante = 0;
  private parando = false;
  /** Tarefas disparadas em segundo plano (pelo guardião ou pela agenda). */
  private readonly emSegundoPlano = new Set<Promise<unknown>>();

  constructor(private readonly cfg: Config) {
    this.sql = db.conectar(cfg.databaseUrl);
    this.ctx = { sql: this.sql, cfg, agora: () => new Date(Date.now() + cfg.deslocamentoMs), log };
    this.mapa = execucoes((t, previsto, tentativa) => this.segundoPlano(this.rodar(t, previsto, tentativa)));
  }

  private segundoPlano(p: Promise<unknown>) {
    this.emSegundoPlano.add(p);
    void p.finally(() => this.emSegundoPlano.delete(p));
  }

  /** Roda uma tarefa registrando início e fim em robot_runs. Nunca duas iguais ao mesmo tempo. */
  async rodar(tarefa: Exclude<Tarefa, "despachante">, previsto: Date | null, tentativa = 1): Promise<tarefas.Resultado | null> {
    if (!this.cfg.tarefas.has(tarefa) || this.emCurso.has(tarefa)) return null;
    this.emCurso.add(tarefa);
    let id: string | null = null;
    try {
      id = await db.iniciar(this.sql, tarefa, previsto, tentativa);
      log(`${tarefa}: início${tentativa > 1 ? ` (tentativa ${tentativa})` : ""}`);
      const r = await this.mapa[tarefa](this.ctx, previsto);
      await db.concluir(this.sql, id, r.situacao, r.itens, r.mensagem);
      log(`${tarefa}: ${r.situacao} — ${r.mensagem ?? ""}`);
      return r;
    } catch (e) {
      const msg = String((e as Error)?.message ?? e).slice(0, 300);
      log(`${tarefa}: falhou — ${msg}`);
      if (id) await db.concluir(this.sql, id, "falhou", null, msg).catch(() => undefined);
      return { situacao: "falhou", itens: null, mensagem: msg };
    } finally {
      this.emCurso.delete(tarefa);
    }
  }

  /** Despachante: registra em robot_runs quando trabalha, quando falha (a cada 10 min) e, no mínimo, de hora em hora. */
  private async despachar() {
    if (!this.cfg.tarefas.has("despachante") || this.emCurso.has("despachante")) return;
    this.emCurso.add("despachante");
    const agora = Date.now();
    try {
      const r = await tarefas.despachante(this.ctx);
      if (r.avisos > 0 || agora - this.ultimoRegistroDespachante > 3_600_000) {
        const id = await db.iniciar(this.sql, "despachante", null, 1);
        await db.concluir(this.sql, id, "ok", r.entregas, r.avisos ? `${tarefas.qtd(r.avisos, "aviso", "avisos")} · ${tarefas.qtd(r.entregas, "entrega", "entregas")}${r.falhas ? ` · ${tarefas.qtd(r.falhas, "falha", "falhas")}` : ""}` : "Sem avisos pendentes");
        this.ultimoRegistroDespachante = agora;
        if (r.avisos) log(`despachante: ${r.avisos} avisos, ${r.entregas} entregas, ${r.falhas} falhas`);
      }
    } catch (e) {
      const msg = String((e as Error)?.message ?? e).slice(0, 300);
      if (agora - this.ultimaFalhaDespachante > 600_000) {
        log(`despachante: falhou — ${msg}`);
        const id = await db.iniciar(this.sql, "despachante", null, 1).catch(() => null);
        if (id) await db.concluir(this.sql, id, "falhou", null, msg).catch(() => undefined);
        this.ultimaFalhaDespachante = agora;
        this.ultimoRegistroDespachante = agora;
      }
    } finally {
      this.emCurso.delete("despachante");
    }
  }

  private async rodada() {
    const agora = this.ctx.agora();
    await db.ping(this.sql);
    writeFileSync(this.cfg.arquivoVivo, agora.toISOString());
    await this.despachar();
    for (const d of tarefasDevidas(agora)) {
      if (!this.cfg.tarefas.has(d.tarefa) || this.emCurso.has(d.tarefa)) continue;
      if (await db.jaExecutou(this.sql, d.tarefa, d.previsto)) continue;
      this.segundoPlano(this.rodar(d.tarefa, d.previsto, 1));
    }
    // V3: funil (uma vez por dia, a partir das 7h)
    const pf = previstoFunil(agora);
    if (pf && this.cfg.tarefas.has("funil") && !this.emCurso.has("funil") && !(await db.jaExecutou(this.sql, "funil", pf))) {
      this.segundoPlano(this.rodar("funil", pf, 1));
    }
    const pg = previstoGuardiao(agora);
    if (this.cfg.tarefas.has("guardiao") && !this.emCurso.has("guardiao") && !(await db.jaExecutou(this.sql, "guardiao", pg))) {
      this.segundoPlano(this.rodar("guardiao", pg, 1));
    }
  }

  async iniciar() {
    if (this.cfg.vapid) configurarVapid(this.cfg.vapid);
    else log("Atenção: chaves VAPID ausentes — as notificações ficam só na central do app");
    const orfas = await db.encerrarOrfas(this.sql);
    if (orfas) log(`${orfas} execuções interrompidas marcadas como "falhou"`);
    log(`Robô iniciado (${this.cfg.producao ? "produção" : "desenvolvimento: e-mails só simulados"}; tarefas: ${[...this.cfg.tarefas].join(", ")})`);
    const ciclo = async () => {
      if (this.parando) return;
      try {
        await this.rodada();
      } catch (e) {
        log(`Rodada com erro: ${String((e as Error)?.message ?? e).slice(0, 200)}`);
      }
      setTimeout(ciclo, INTERVALO_DESPACHANTE_MS);
    };
    await ciclo();
    const parar = async (sinal: string) => {
      this.parando = true;
      log(`Encerrando (${sinal})…`);
      await this.sql.end({ timeout: 10 }).catch(() => undefined);
      process.exit(0);
    };
    process.on("SIGTERM", () => void parar("SIGTERM"));
    process.on("SIGINT", () => void parar("SIGINT"));
  }

  async uma(tarefa: string) {
    if (this.cfg.vapid) configurarVapid(this.cfg.vapid);
    if (tarefa === "despachante") {
      try {
        const r = await tarefas.despachante(this.ctx);
        log(`despachante: ${r.avisos} avisos, ${r.entregas} entregas, ${r.falhas} falhas`);
      } catch (e) {
        log(`despachante: falhou — ${String((e as Error)?.message ?? e)}`);
        process.exitCode = 1;
      }
    } else if (tarefa in this.mapa) {
      const r = await this.rodar(tarefa as Exclude<Tarefa, "despachante">, null, 1);
      if (!r) log(`${tarefa}: desligada em ROBO_TAREFAS`);
      process.exitCode = r?.situacao === "falhou" ? 1 : 0;
    } else {
      log(`Tarefa desconhecida: ${tarefa}. Use: pesquisador, fila, resumo, cadencia, semana, guardiao, despachante, funil`);
      process.exitCode = 2;
    }
    while (this.emSegundoPlano.size) await Promise.allSettled([...this.emSegundoPlano]);
    await this.sql.end({ timeout: 10 });
  }
}

async function principal() {
  const [comando, arg] = process.argv.slice(2);
  if (comando === "gerar-vapid") {
    const k = gerarChavesVapid();
    process.stdout.write(`VAPID_PUBLIC_KEY=${k.publicKey}\nVAPID_PRIVATE_KEY=${k.privateKey}\n`);
    return;
  }
  const cfg = lerConfig();
  const robo = new Robo(cfg);
  if (comando === "rodar") return robo.uma(arg ?? "");
  if (comando) {
    log(`Comando desconhecido: ${comando}`);
    process.exitCode = 2;
    return;
  }
  if (cfg.deslocamentoMs) log(`Atenção: relógio de teste ligado (ROBO_AGORA)`);
  log(`Hoje: ${partesSP(new Date(Date.now() + cfg.deslocamentoMs)).dia} (America/Sao_Paulo)`);
  await robo.iniciar();
}

principal().catch((e) => {
  console.error(`[audita-robos] erro fatal: ${String((e as Error)?.message ?? e)}`);
  process.exit(1);
});
