"use client";

import Link from "next/link";
import { ArrowRight, ChevronDown, ChevronLeft, Pencil } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { formatDay } from "@/lib/format";
import { clampStep, firstStepWithError } from "./gestao-core";

/**
 * Formulário em etapas (V3, docs/ESPEC_V3_FUNIL_GESTAO.md §5): o MESMO formulário de antes, dividido em 3–4 passos
 * curtos com o botão "Continuar" fixo ao alcance do polegar. Todos os campos continuam dentro do <form> (os passos
 * fora da tela só ficam ocultos), então o envio, as validações do servidor e as regras são exatamente as de antes.
 * Quando o servidor devolve erro, a tela volta sozinha ao passo do primeiro campo com problema e põe o cursor nele.
 * No computador (tela larga, lg+) há espaço: os mesmos passos aparecem empilhados, com título, "Mais detalhes" aberto e
 * o botão de salvar sempre à mão — um passo por vez fica para o celular e o tablet.
 *
 * Uso: dentro de um <form>, <FormSteps steps={[...]} submit={<SubmitButton …/>} errors={state.fieldErrors} errorKey={state} />.
 */

export type FormStep = {
  id: string;
  title: string;
  description?: string;
  /** Nomes dos campos deste passo (para voltar ao passo certo quando o servidor apontar erro). */
  fields?: readonly string[];
  /** Passo sem nada a preencher nesta situação (ex.: modelo simplificado): continua no formulário, oculto e fora da contagem. */
  skip?: boolean;
  content: React.ReactNode;
};

/** Leitura dos valores do formulário no momento da revisão. */
export type StepSnapshot = {
  value: (name: string) => string;
  /** Texto como a pessoa vê: opção escolhida, data dd/mm/aaaa, "Sim"/"Não". */
  text: (name: string) => string;
  checked: (name: string) => boolean;
};

type Review = { title?: string; description?: string; render: (snap: StepSnapshot, goTo: (stepId: string) => void) => React.ReactNode };

/** Tela larga (computador): os passos ficam todos visíveis. */
const WIDE = "(min-width: 1024px)";
function isWide(): boolean {
  return typeof window !== "undefined" && window.matchMedia(WIDE).matches;
}

function snapshotOf(form: HTMLFormElement | null): StepSnapshot {
  const item = (n: string) => form?.elements.namedItem(n) ?? null;
  const value = (n: string): string => {
    const el = item(n);
    if (!el) return "";
    if (el instanceof RadioNodeList) return el.value;
    if (el instanceof HTMLInputElement && el.type === "checkbox") return el.checked ? "on" : "";
    return "value" in el ? String((el as HTMLInputElement).value ?? "") : "";
  };
  const checked = (n: string) => {
    const el = item(n);
    return el instanceof HTMLInputElement && el.checked;
  };
  const text = (n: string): string => {
    const el = item(n);
    if (!el) return "";
    if (el instanceof HTMLSelectElement) return el.value ? (el.selectedOptions[0]?.text ?? "").trim() : "";
    if (el instanceof HTMLInputElement && el.type === "checkbox") return el.checked ? "Sim" : "Não";
    if (el instanceof HTMLInputElement && el.type === "date") return formatDay(el.value);
    return value(n).trim();
  };
  return { value, text, checked };
}

export function FormSteps({
  steps,
  submit,
  secondarySubmit,
  errors,
  errorKey,
  review,
  cancelHref,
  initialStep = 0,
  onStepChange,
  footerExtra,
}: {
  steps: FormStep[];
  /** Botão de envio do último passo. */
  submit: React.ReactNode;
  /** Formulário de edição: salvar sem precisar ir até o fim (aparece ao lado do "Continuar"). */
  secondarySubmit?: React.ReactNode;
  errors?: Record<string, string>;
  /** Muda a cada resposta do servidor (normalmente o próprio estado da ação). */
  errorKey?: unknown;
  /** Passo final "Revisar" com o resumo do que foi preenchido. */
  review?: Review;
  cancelHref?: string;
  initialStep?: number;
  onStepChange?: (index: number) => void;
  /** Linha extra na barra fixa (ex.: preço calculado ao vivo). */
  footerExtra?: React.ReactNode;
}) {
  const all: FormStep[] = review
    ? [...steps, { id: "revisar", title: review.title ?? "Revisar", description: review.description, fields: [], content: null }]
    : steps;
  // Índices (em `all`) dos passos que contam na navegação
  const order = all.map((s, i) => (s.skip ? -1 : i)).filter((i) => i >= 0);
  const total = order.length;
  const [pos, setPos] = useState(() => clampStep(initialStep, total));
  const [snap, setSnap] = useState<StepSnapshot | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const focusAt = useRef<number | null>(null);
  const current = order[clampStep(pos, total)] ?? 0;
  const isLast = clampStep(pos, total) === total - 1;
  const reviewIdx = review ? all.length - 1 : -1;

  const form = () => rootRef.current?.closest("form") ?? null;
  const go = (p: number) => {
    const next = clampStep(p, total);
    if (review && order[next] === all.length - 1) setSnap(snapshotOf(form()));
    setPos(next);
    onStepChange?.(next);
    // Começo do passo visível (no celular a página pode estar rolada para baixo)
    requestAnimationFrame(() => {
      const top = rootRef.current?.getBoundingClientRect().top ?? 0;
      if (top < 0) rootRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
    });
  };
  const goToId = (id: string) => {
    const p = order.indexOf(all.findIndex((s) => s.id === id));
    if (p >= 0) go(p);
  };

  // Erro do servidor: volta ao primeiro passo com campo destacado
  useEffect(() => {
    if (!errorKey) return;
    let target = firstStepWithError(
      all.map((s) => (s.skip ? [] : (s.fields ?? []))),
      errors,
    );
    if (target === null) {
      // Campo sem passo declarado: procura o destaque na própria tela
      const el = rootRef.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-field-error]');
      const idx = Number(el?.closest<HTMLElement>("[data-step]")?.dataset.step ?? NaN);
      target = Number.isFinite(idx) ? idx : null;
    }
    if (target === null) return;
    const p = order.indexOf(target);
    if (p < 0) return;
    focusAt.current = target;
    setPos(p);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só reage a uma nova resposta do servidor
  }, [errorKey]);

  // …e põe o cursor no campo (depois que o passo apareceu)
  useEffect(() => {
    if (focusAt.current === null || focusAt.current !== current) return;
    focusAt.current = null;
    const step = rootRef.current?.querySelector<HTMLElement>(`[data-step="${current}"]`);
    const el = step?.querySelector<HTMLElement>('[aria-invalid="true"], [data-field-error]');
    if (!el) return;
    const details = el.closest("details");
    if (details) details.open = true;
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    el.focus?.({ preventScroll: true });
  }, [current, errorKey]);

  const stepNo = clampStep(pos, total) + 1;

  return (
    <div
      ref={rootRef}
      className="scroll-mt-24"
      data-testid="form-steps"
      onKeyDown={(e) => {
        // Enter num campo leva ao passo seguinte (em vez de enviar o formulário pela metade); no computador envia normalmente
        if (e.key !== "Enter" || e.defaultPrevented || isLast || isWide()) return;
        const t = e.target as HTMLElement;
        if (t instanceof HTMLTextAreaElement || t instanceof HTMLButtonElement) return;
        if (t instanceof HTMLInputElement && ["checkbox", "radio", "submit", "button"].includes(t.type)) return;
        if (t instanceof HTMLInputElement || t instanceof HTMLSelectElement) {
          e.preventDefault();
          go(pos + 1);
        }
      }}
    >
      <div className="mb-3 lg:hidden">
        <div className="flex min-h-9 items-center justify-between gap-2 text-xs font-semibold text-muted">
          {stepNo > 1 ? (
            <button type="button" onClick={() => go(pos - 1)} className="-ml-2 inline-flex min-h-11 items-center gap-0.5 rounded-full px-2 text-sm font-bold text-navy">
              <ChevronLeft size={18} /> Voltar
            </button>
          ) : cancelHref ? (
            <Link href={cancelHref} className="-ml-2 inline-flex min-h-11 items-center rounded-full px-2 text-sm font-semibold text-muted hover:text-navy">
              Cancelar
            </Link>
          ) : (
            <span />
          )}
          <span aria-live="polite">
            Passo {stepNo} de {total}
          </span>
        </div>
        <ol className="mt-1 flex gap-1.5" aria-label="Passos do formulário">
          {order.map((idx, p) => (
            <li key={all[idx].id} className="min-w-0 flex-1">
              <button
                type="button"
                onClick={() => go(p)}
                aria-current={p === pos ? "step" : undefined}
                aria-label={`Passo ${p + 1}: ${all[idx].title}`}
                className="group block min-h-11 w-full py-2"
              >
                <span className={`block h-1.5 rounded-full transition-colors ${p <= pos ? "bg-green" : "bg-line group-hover:bg-navy/30"}`} />
              </button>
            </li>
          ))}
        </ol>
      </div>

      <div className="lg:space-y-8">
      {all.map((s, i) => {
        // Celular: só o passo atual. Computador: todos (menos os pulados e o "Revisar", que ali não é preciso).
        const cls = s.skip ? "hidden" : i === reviewIdx ? (i === current ? "lg:hidden" : "hidden") : i === current ? "" : "max-lg:hidden";
        return (
          <section key={s.id} data-step={i} className={cls}>
            <h2 className="text-xl font-extrabold leading-tight tracking-tight text-ink lg:text-lg">
              {s.title}
            </h2>
            {s.description && <p className="mt-1 text-sm text-muted">{s.description}</p>}
            <div className={`mt-4 space-y-4 ${i === current ? "anim-rise" : ""}`}>{s.id === "revisar" && review ? snap && review.render(snap, goToId) : s.content}</div>
          </section>
        );
      })}
      </div>

      <div className="sticky bottom-[calc(var(--tabbar-space)+0.5rem)] z-10 mt-6 lg:bottom-4">
        <div className="rounded-[28px] border border-line/70 bg-glass p-1.5 shadow-float backdrop-blur">
          {footerExtra && <div className="px-3 pb-1.5 pt-1">{footerExtra}</div>}
          <div className="flex items-center gap-1.5">
            {/* Um único botão de envio no formulário: no celular só aparece no último passo; no computador, sempre */}
            {!isLast && secondarySubmit && <div className="min-w-0 flex-1 lg:hidden">{secondarySubmit}</div>}
            {!isLast && (
              <button
                type="button"
                onClick={() => go(pos + 1)}
                className="inline-flex min-h-12 min-w-0 flex-1 items-center justify-center gap-2 rounded-full bg-navy px-5 text-[15px] font-bold text-white transition hover:bg-navy-700 active:scale-[0.98] lg:hidden"
              >
                Continuar <ArrowRight size={18} />
              </button>
            )}
            {cancelHref && (
              <Link href={cancelHref} className="hidden min-h-12 shrink-0 items-center rounded-full px-4 text-sm font-semibold text-muted hover:text-navy lg:inline-flex">
                Cancelar
              </Link>
            )}
            <div className={`min-w-0 flex-1 ${isLast ? "" : "max-lg:hidden"} lg:max-w-xs lg:ml-auto`}>{submit}</div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Campos opcionais recolhidos ("Mais detalhes"). No computador já abrem abertos (há espaço). */
export function StepMore({ children, label = "Mais detalhes", hint, defaultOpen = false }: { children: React.ReactNode; label?: string; hint?: string; defaultOpen?: boolean }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (ref.current && isWide()) ref.current.open = true;
  }, []);
  return (
    <details ref={ref} className="group rounded-2xl border border-line/70 bg-surface/50" open={defaultOpen || undefined}>
      <summary className="flex min-h-12 cursor-pointer items-center justify-between gap-2 px-4 text-sm font-bold text-navy">
        <span>
          {label}
          {hint && <span className="ml-1 font-medium text-muted">· {hint}</span>}
        </span>
        <ChevronDown size={18} className="shrink-0 transition group-open:rotate-180" aria-hidden />
      </summary>
      <div className="space-y-4 border-t border-line/70 p-4">{children}</div>
    </details>
  );
}

/** Bloco do passo "Revisar": rótulo e valor, com "Alterar" que volta ao passo. */
export function ReviewGroup({ title, onEdit, rows }: { title: string; onEdit?: () => void; rows: { label: string; value: string | null | undefined }[] }) {
  const shown = rows.filter((r) => r.value);
  return (
    <section className="rounded-2xl border border-line/70 bg-white p-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-ink">{title}</h3>
        {onEdit && (
          <button type="button" onClick={onEdit} className="inline-flex min-h-11 items-center gap-1 rounded-full px-3 text-xs font-bold text-navy hover:bg-tint">
            <Pencil size={13} /> Alterar
          </button>
        )}
      </div>
      {shown.length ? (
        <dl className="space-y-2">
          {shown.map((r) => (
            <div key={r.label} className="min-w-0">
              <dt className="text-xs font-semibold text-muted">{r.label}</dt>
              <dd className="line-clamp-3 whitespace-pre-wrap break-words text-sm text-ink">{r.value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="text-sm text-muted">Nada preenchido.</p>
      )}
    </section>
  );
}
