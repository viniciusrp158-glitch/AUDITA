/**
 * Painel de metas da prospecção (docs/ESPEC_V3_FUNIL_GESTAO.md, seção 4) — lógica de apresentação, pura (sem banco),
 * testada em tests/unit/v3-painel.test.ts. Os números vêm de audita.painel_prospeccao (migração 20261227130000).
 *
 * O que conta em cada etapa (empresas distintas — leads ativos — com o acontecimento no período; detalhes na migração):
 *   Contatos     WhatsApp, ligação ou e-mail registrado por uma pessoa (os e-mails automáticos D2/D7/D14 não contam;
 *                o registro de uma resposta a uma mensagem anterior não conta de novo como contato).
 *   Respostas    a empresa respondeu: tem interesse, reunião marcada, pediu contato depois, reunião realizada, pediu para
 *                não ser contatado ou sem interesse; "Respondeu"/"Quer diagnóstico" no Hoje; entrou em Conversando ou
 *                Diagnóstico; encerrado por falta de interesse.
 *   Diagnósticos entrou na fase Diagnóstico (etapa "reuniao") ou teve reunião marcada/realizada registrada.
 *   Propostas    entrou na fase Proposta (orçamento emitido).
 *   Clientes     entrou na fase Cliente (orçamento aceito).
 *
 * Regra 6 do CLAUDE.md: nenhuma taxa de mercado. Sem dados reais suficientes, o painel diz "ainda sem dados".
 */
import { DAILY_GOAL } from "@/lib/prospect/labels";

/** Meta do negócio: pelo menos 1 cliente por mês (decisão do Diretor de 26/12/2026; ESPEC V3, seção 2). */
export const META_CLIENTES_MES = 1;
/** Meta de contatos por dia útil (decisão do Diretor de 19/11/2026; AUDDOC020 Rev.01; fila do R1). */
export const META_CONTATOS_DIA = DAILY_GOAL;
/**
 * Semáforo da semana (escolha de apresentação, não é dado institucional): verde no ritmo (100% do esperado até ontem),
 * amarelo a partir de 75%, vermelho abaixo disso.
 */
export const SEMAFORO_AMARELO = 0.75;

export type Etapa = "contatos" | "respostas" | "diagnosticos" | "propostas" | "clientes";
export type Etapas = Record<Etapa, number>;

export type PainelDados = {
  hoje: string;
  inclui_teste: boolean;
  mes: Etapas & { inicio: string; fim: string; dia: number; dias: number; dias_uteis: number; dias_uteis_ate_hoje: number };
  semana: { inicio: string; fim: string; dias_uteis: number; dias_uteis_antes_de_hoje: number; hoje_util: boolean; contatos: number; contatos_hoje: number };
  ultimos_90: Etapas & { inicio: string; fim: string };
};

/** Ordem do funil e rótulos (alinhados às fases da seção 3.3: Conversando → Diagnóstico → Proposta → Cliente). */
export const ETAPAS: { chave: Etapa; rotulo: string; singular: string; plural: string; dos: string }[] = [
  { chave: "contatos", rotulo: "Contatos", singular: "contato", plural: "contatos", dos: "dos contatos" },
  { chave: "respostas", rotulo: "Respostas", singular: "resposta", plural: "respostas", dos: "das respostas" },
  { chave: "diagnosticos", rotulo: "Diagnósticos", singular: "diagnóstico", plural: "diagnósticos", dos: "dos diagnósticos" },
  { chave: "propostas", rotulo: "Propostas", singular: "proposta", plural: "propostas", dos: "das propostas" },
  { chave: "clientes", rotulo: "Clientes", singular: "cliente", plural: "clientes", dos: "dos clientes" },
];

const num = (n: number) => n.toLocaleString("pt-BR");
/** "1 contato", "3 contatos" (com o número em algarismos). */
export const contar = (n: number, singular: string, plural: string) => `${num(n)} ${n === 1 ? singular : plural}`;
/** Percentual inteiro: 0,1234 → "12%". */
export const pct = (t: number) => `${Math.round(t * 100).toLocaleString("pt-BR")}%`;

/**
 * Taxa de uma etapa sobre a anterior. Sem base (anterior = 0) → null ("sem dados"). Limitada a 100%: os números são do
 * que aconteceu no período, e uma proposta deste mês pode vir de um diagnóstico do mês passado.
 */
export function taxa(parte: number, base: number): number | null {
  if (!base || base <= 0) return null;
  return Math.min(1, Math.max(0, parte / base));
}

export type LinhaFunil = {
  chave: Etapa;
  rotulo: string;
  valor: number;
  taxa: number | null;
  largura: number;
  /** Texto do leitor de tela: "Respostas: dez; vinte por cento dos contatos." */
  fala: string;
};

/** Barras do funil: largura proporcional ao maior valor (os contatos), com um mínimo visível quando há valor. */
export function funil(e: Etapas): LinhaFunil[] {
  const max = Math.max(0, ...ETAPAS.map((x) => e[x.chave] ?? 0));
  return ETAPAS.map((x, i) => {
    const valor = e[x.chave] ?? 0;
    const anterior = i === 0 ? null : (e[ETAPAS[i - 1].chave] ?? 0);
    const t = anterior === null ? null : taxa(valor, anterior);
    const fala =
      `${x.rotulo}: ${porExtenso(valor)}` +
      (i === 0 ? "." : t === null ? `; sem ${ETAPAS[i - 1].plural} para calcular a taxa.` : `; ${pctExtenso(t)} ${ETAPAS[i - 1].dos}.`);
    return { chave: x.chave, rotulo: x.rotulo, valor, taxa: t, largura: max > 0 && valor > 0 ? Math.max(0.03, valor / max) : 0, fala };
  });
}

export type CorSemaforo = "verde" | "amarelo" | "vermelho" | "neutro";
export type Semaforo = {
  cor: CorSemaforo;
  rotulo: string;
  feitos: number;
  /** Meta da semana inteira: dias úteis × 20. */
  metaSemana: number;
  /** Esperado até ontem: dias úteis já encerrados × 20 (o dia de hoje ainda está em andamento). */
  esperado: number;
  faltam: number;
};

/** Semana: contatos feitos × meta (dias úteis × 20). O semáforo compara com o esperado até ontem. */
export function semaforo(s: PainelDados["semana"], metaDia = META_CONTATOS_DIA): Semaforo {
  const metaSemana = s.dias_uteis * metaDia;
  const esperado = s.dias_uteis_antes_de_hoje * metaDia;
  const feitos = s.contatos;
  const faltam = Math.max(0, esperado - feitos);
  const base = { feitos, metaSemana, esperado, faltam };
  if (metaSemana === 0) return { ...base, cor: "neutro", rotulo: "Semana sem dias úteis" };
  if (esperado === 0) return feitos > 0 ? { ...base, cor: "verde", rotulo: "No ritmo" } : { ...base, cor: "neutro", rotulo: "Semana começando" };
  const r = feitos / esperado;
  if (r >= 1) return { ...base, cor: "verde", rotulo: "No ritmo" };
  if (r >= SEMAFORO_AMARELO) return { ...base, cor: "amarelo", rotulo: "Um pouco atrás" };
  return { ...base, cor: "vermelho", rotulo: "Atrasado" };
}

export type ParaChegar =
  | { ok: false; motivo: string }
  | {
      ok: true;
      /** Contatos por mês necessários para 1 cliente/mês, com a taxa real dos últimos 90 dias (arredondado para cima). */
      necessarioMes: number;
      /** Média real de contatos por cliente nos últimos 90 dias. */
      contatosPorCliente: number;
      /** Ritmo atual: contatos dos últimos 90 dias ÷ 3 (meses de 30 dias). */
      ritmoMes: number;
      /** Contatos possíveis no mês com a meta diária: dias úteis do mês × 20. */
      capacidadeMes: number;
      base: { contatos: number; clientes: number };
    };

/**
 * "Para chegar a 1 cliente/mês": contatos/mês = meta de clientes × (contatos ÷ clientes dos últimos 90 dias).
 * Sem contato ou sem cliente nos 90 dias não há taxa real → "ainda sem dados para calcular" (nunca taxa de mercado).
 */
export function paraChegar(d: Pick<PainelDados, "mes" | "ultimos_90">, metaClientes = META_CLIENTES_MES, metaDia = META_CONTATOS_DIA): ParaChegar {
  const { contatos, clientes } = d.ultimos_90;
  if (contatos <= 0) return { ok: false, motivo: "Sem contatos nos últimos 90 dias." };
  if (clientes <= 0) return { ok: false, motivo: "Sem cliente nos últimos 90 dias." };
  const contatosPorCliente = contatos / clientes;
  return {
    ok: true,
    necessarioMes: Math.ceil(metaClientes * contatosPorCliente),
    contatosPorCliente: Math.round(contatosPorCliente),
    ritmoMes: Math.round(contatos / 3),
    capacidadeMes: d.mes.dias_uteis * metaDia,
    base: { contatos, clientes },
  };
}

/** Passos do funil para "o que melhorar": da etapa anterior para a seguinte, com a frase de cada queda. */
const PASSOS: { de: Etapa; para: Etapa; frase: (p: string, base: string) => string }[] = [
  { de: "contatos", para: "respostas", frase: (p, b) => `Poucas empresas respondem (${p} de ${b}): teste outro texto ou outro segmento.` },
  { de: "respostas", para: "diagnosticos", frase: (p, b) => `Respostas viram pouco diagnóstico (${p} de ${b}): ofereça o diagnóstico já na conversa.` },
  { de: "diagnosticos", para: "propostas", frase: (p, b) => `Diagnósticos viram pouca proposta (${p} de ${b}): envie a proposta logo depois.` },
  { de: "propostas", para: "clientes", frase: (p, b) => `Propostas fecham pouco (${p} de ${b}): acompanhe cada proposta enviada.` },
];

/**
 * "O que melhorar" — uma frase só (ESPEC V3, seção 4.5), nesta ordem:
 *  1. sem nenhum contato (90 dias e semana) → começar pelos contatos;
 *  2. contatos da semana abaixo do esperado → quantos faltam;
 *  3. senão, a etapa com a maior queda nos últimos 90 dias (menor taxa; empate → a mais cedo no funil).
 */
export function oQueMelhorar(d: PainelDados, metaDia = META_CONTATOS_DIA): string {
  const s = semaforo(d.semana, metaDia);
  if (d.ultimos_90.contatos === 0 && d.semana.contatos === 0) return `Comece pelos contatos: a meta é ${num(metaDia)} por dia útil.`;
  if (s.cor === "vermelho" || s.cor === "amarelo")
    return `${s.faltam === 1 ? "Falta" : "Faltam"} ${contar(s.faltam, "contato", "contatos")} para o ritmo da semana (${num(metaDia)} por dia útil).`;
  let achado: { t: number; i: number } | null = null;
  for (let i = 0; i < PASSOS.length; i++) {
    const t = taxa(d.ultimos_90[PASSOS[i].para], d.ultimos_90[PASSOS[i].de]);
    if (t !== null && (achado === null || t < achado.t)) achado = { t, i };
  }
  if (!achado || achado.t >= 1) return `Sem queda entre as etapas: mantenha os ${num(metaDia)} contatos por dia útil.`;
  const p = PASSOS[achado.i];
  const de = ETAPAS.find((e) => e.chave === p.de)!;
  return p.frase(pct(achado.t), contar(d.ultimos_90[p.de], de.singular, de.plural));
}

export type Anel = { valor: number; meta: number; fracao: number; batida: boolean; dia: number; dias: number; faltamDias: number; ritmo90: number | null };

/** Anel "Clientes no mês: X de 1", com o dia do mês e o ritmo dos últimos 90 dias (clientes ÷ 3 meses). */
export function anel(d: Pick<PainelDados, "mes" | "ultimos_90">, meta = META_CLIENTES_MES): Anel {
  const valor = d.mes.clientes;
  return {
    valor,
    meta,
    fracao: meta > 0 ? Math.min(1, valor / meta) : 0,
    batida: valor >= meta,
    dia: d.mes.dia,
    dias: d.mes.dias,
    faltamDias: Math.max(0, d.mes.dias - d.mes.dia),
    ritmo90: d.ultimos_90.contatos > 0 || d.ultimos_90.clientes > 0 ? Math.round((d.ultimos_90.clientes / 3) * 10) / 10 : null,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Números por extenso para o leitor de tela (texto alternativo dos gráficos)
// ---------------------------------------------------------------------------------------------------------------------
const UNI = ["zero", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze", "treze", "catorze", "quinze", "dezesseis", "dezessete", "dezoito", "dezenove"];
const DEZ = ["", "", "vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta", "oitenta", "noventa"];
const CEN = ["", "cento", "duzentos", "trezentos", "quatrocentos", "quinhentos", "seiscentos", "setecentos", "oitocentos", "novecentos"];

function ate999(n: number): string {
  if (n < 20) return UNI[n];
  if (n < 100) return DEZ[Math.floor(n / 10)] + (n % 10 ? ` e ${UNI[n % 10]}` : "");
  if (n === 100) return "cem";
  return CEN[Math.floor(n / 100)] + (n % 100 ? ` e ${ate999(n % 100)}` : "");
}

/** Inteiro por extenso em português (0 a 999.999.999): 1 → "um", 21 → "vinte e um", 1.250 → "mil duzentos e cinquenta". */
export function porExtenso(valor: number): string {
  const n = Math.round(Math.abs(valor));
  if (n > 999_999_999) return num(n);
  if (n < 1000) return (valor < 0 ? "menos " : "") + ate999(n);
  const partes: string[] = [];
  const mi = Math.floor(n / 1_000_000);
  const mil = Math.floor((n % 1_000_000) / 1000);
  const resto = n % 1000;
  if (mi) partes.push(mi === 1 ? "um milhão" : `${ate999(mi)} milhões`);
  if (mil) partes.push(mil === 1 ? "mil" : `${ate999(mil)} mil`);
  if (resto) partes.push(resto < 100 || resto % 100 === 0 ? `e ${ate999(resto)}` : ate999(resto));
  return (valor < 0 ? "menos " : "") + partes.join(" ").replace(/ e e /g, " e ");
}

/** Percentual por extenso: 0,12 → "doze por cento". */
export const pctExtenso = (t: number) => `${porExtenso(Math.round(t * 100))} por cento`;

// ---------------------------------------------------------------------------------------------------------------------
// Qualidade da fila do dia (decisão do Diretor, 26/12/2026: "tudo deve virar indicadores úteis no futuro").
// Números de audita.painel_fila (migração 20261227160000): só contagens da daily_queue, sem dado pessoal.
// ---------------------------------------------------------------------------------------------------------------------
export type FilaPeriodo = {
  inicio: string;
  fim: string;
  /** Empresas oferecidas na fila (inclui as reposições). */
  oferecidas: number;
  /** Envios reais: enviado, respondeu, quer diagnóstico e não contatar (os que contam na meta de 20). */
  envios: number;
  sem_whatsapp: number;
  pulados: number;
  nao_contatar: number;
  pendentes: number;
  /** Empresas que entraram no lugar de um número sem WhatsApp. */
  reposicoes: number;
};
export type FilaNicho = { nicho: string; segmento: string | null; oferecidas: number; sem_whatsapp: number };
export type FilaDados = { hoje: string; inclui_teste: boolean; mes: FilaPeriodo; ultimos_90: FilaPeriodo; nichos_sem_whatsapp: FilaNicho[] };

/** "12%" de `parte` sobre `base`; sem base → null (nada inventado). */
export const pctSobre = (parte: number, base: number): string | null => (base > 0 ? pct(parte / base) : null);

export type LinhaFila = { chave: keyof Omit<FilaPeriodo, "inicio" | "fim" | "pendentes">; rotulo: string; mes: string; d90: string };

/** Linhas do bloco "Qualidade da fila": número do mês e dos 90 dias; o sem WhatsApp com o % sobre o oferecido. */
export function qualidadeFila(d: FilaDados): LinhaFila[] {
  const linhas: [LinhaFila["chave"], string][] = [
    ["oferecidas", "Oferecidas na fila"],
    ["envios", "Envios reais"],
    ["sem_whatsapp", "Sem WhatsApp"],
    ["pulados", "Pulados"],
    ["nao_contatar", "Não contatar"],
    ["reposicoes", "Reposições"],
  ];
  const valor = (p: FilaPeriodo, k: LinhaFila["chave"]) => {
    const n = num(p[k]);
    if (k !== "sem_whatsapp") return n;
    const t = pctSobre(p.sem_whatsapp, p.oferecidas);
    return t ? `${n} · ${t}` : n;
  };
  return linhas.map(([chave, rotulo]) => ({ chave, rotulo, mes: valor(d.mes, chave), d90: valor(d.ultimos_90, chave) }));
}

/** Até 3 nichos com a maior parcela de números sem WhatsApp (90 dias): "Indústria — 3 de 10 (30%)". */
export function pioresNichos(d: FilaDados): string[] {
  return d.nichos_sem_whatsapp
    .filter((n) => n.oferecidas > 0 && n.sem_whatsapp > 0)
    .slice(0, 3)
    .map((n) => `${n.segmento || n.nicho} — ${num(n.sem_whatsapp)} de ${num(n.oferecidas)} (${pctSobre(n.sem_whatsapp, n.oferecidas)})`);
}
