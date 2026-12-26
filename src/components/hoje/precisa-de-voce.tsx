"use client";
/**
 * Itens de "✋ Precisa de você" com ação na própria tela Hoje (V2, onda 2):
 * - texto da prospecção: exemplo preenchido + "Aprovar" ou "Pedir ajuste" (observação obrigatória). Só a diretoria (usuário mestre) decide;
 *   o texto não é editado aqui (aprovado fica como está; o ajuste gera uma nova versão proposta pelo robô);
 * - lembrete: "Feito"; aviso do robô: "Visto".
 * Na página de exemplo (`simular`), nada é gravado.
 */
import Link from "next/link";
import { useState, useTransition } from "react";
import { Check, ChevronRight, PencilLine } from "lucide-react";
import { aprovarTexto, concluirLembrete, dispensarAviso, pedirAjusteTexto } from "@/lib/hoje/actions";
import type { AcaoHoje, TextoParaAprovar } from "@/lib/hoje/types";
import { ajusteValido } from "./regras";

const ok = (mensagem: string): AcaoHoje => ({ ok: true, mensagem });

export function AprovarTexto({ titulo, detalhe, texto, podeAprovar, simular = false }: { titulo: string; detalhe: string; texto: TextoParaAprovar; podeAprovar: boolean; simular?: boolean }) {
  const [estado, setEstado] = useState<"aguardando" | "ajustando" | "aprovado" | "ajuste_pedido">("aguardando");
  const [nota, setNota] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [pendente, iniciar] = useTransition();

  function executar(acao: () => Promise<AcaoHoje>, proximo: typeof estado) {
    iniciar(async () => {
      const r = await acao();
      setMsg(r.ok ? { ok: true, texto: r.mensagem } : { ok: false, texto: r.erro });
      if (r.ok) setEstado(proximo);
    });
  }

  return (
    <li className="px-4 py-3" data-testid="texto-aprovar" data-estado={estado}>
      <p className="text-[15px] font-bold text-ink">{titulo}</p>
      <p className="text-xs text-muted">{detalhe}</p>
      {texto.observacao && <p className="mt-1 text-xs italic text-muted">Nota do robô: {texto.observacao}</p>}

      <p className="mt-3 text-xs font-bold uppercase tracking-wider text-muted">Como o cliente vai ver</p>
      <div
        className={`mt-1.5 max-h-64 overflow-y-auto whitespace-pre-line rounded-2xl p-3 text-sm leading-relaxed text-ink ${
          texto.canal === "whatsapp" ? "rounded-tl-sm bg-green/15" : "border border-line/70 bg-surface"
        }`}
        data-testid="texto-exemplo"
      >
        {texto.exemplo}
      </div>

      <p role="status" aria-live="polite" className="empty:hidden">
        {msg && <span className={`mt-2 block text-sm font-semibold ${msg.ok ? "text-ok" : "text-danger"}`}>{msg.texto}</span>}
      </p>

      {estado === "aprovado" || estado === "ajuste_pedido" ? (
        <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-tint px-3 py-1.5 text-sm font-bold text-ink">
          {estado === "aprovado" ? "✅ Aprovado" : "✍️ Ajuste pedido"}
        </p>
      ) : !podeAprovar ? (
        <p className="mt-2 text-sm text-muted">Só a diretoria aprova este texto.</p>
      ) : estado === "ajustando" ? (
        <form
          className="mt-3 space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!ajusteValido(nota)) return;
            executar(() => (simular ? Promise.resolve(ok("✍️ Ajuste pedido. A nova versão aparece aqui para seu OK.")) : pedirAjusteTexto(texto.id, nota)), "ajuste_pedido");
          }}
        >
          <label htmlFor={`ajuste-${texto.id}`} className="block text-sm font-bold text-ink">
            O que mudar?
          </label>
          <textarea
            id={`ajuste-${texto.id}`}
            required
            minLength={3}
            maxLength={500}
            rows={3}
            value={nota}
            onChange={(e) => setNota(e.target.value)}
            placeholder="Ex.: mais curto, sem emoji"
            className="w-full rounded-2xl border border-line bg-white p-3 text-base text-ink"
          />
          <div className="flex gap-2">
            <button type="submit" disabled={pendente || !ajusteValido(nota)} className="min-h-12 flex-1 rounded-full bg-marinho px-4 text-[15px] font-bold text-branco disabled:opacity-50">
              Enviar pedido
            </button>
            <button type="button" onClick={() => setEstado("aguardando")} className="min-h-12 rounded-full px-4 text-[15px] font-bold text-muted">
              Cancelar
            </button>
          </div>
        </form>
      ) : (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={pendente}
            onClick={() => executar(() => (simular ? Promise.resolve(ok(texto.canal === "email" ? "✅ Aprovado. O robô usa este e-mail a partir de agora." : "✅ Aprovado. A fila usa esta mensagem a partir de agora.")) : aprovarTexto(texto.id)), "aprovado")}
            className="flex min-h-12 items-center justify-center gap-1.5 rounded-full bg-green text-[15px] font-extrabold text-on-green transition active:scale-95 disabled:opacity-60"
          >
            <Check size={18} aria-hidden /> Aprovar
          </button>
          <button
            type="button"
            disabled={pendente}
            onClick={() => setEstado("ajustando")}
            className="flex min-h-12 items-center justify-center gap-1.5 rounded-full border border-line bg-white text-[15px] font-bold text-ink transition active:scale-95"
          >
            <PencilLine size={17} aria-hidden /> Pedir ajuste
          </button>
        </div>
      )}
    </li>
  );
}

/** Lembrete ("Feito") ou aviso do robô ("Visto"), com link opcional para onde resolver. */
export function ItemComAcao({
  tipo,
  id,
  titulo,
  detalhe,
  href,
  atrasado = false,
  simular = false,
}: {
  tipo: "lembrete" | "robo";
  id: string;
  titulo: string;
  detalhe: string;
  href: string | null;
  atrasado?: boolean;
  simular?: boolean;
}) {
  const [feito, setFeito] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  const rotulo = tipo === "lembrete" ? "Feito" : "Visto";
  return (
    <li className={`flex items-center gap-2 px-4 py-2.5 ${feito ? "opacity-60" : ""}`} data-testid={`item-${tipo}`}>
      {href ? (
        <Link href={href} className="flex min-h-11 min-w-0 flex-1 items-center gap-1">
          <Conteudo titulo={titulo} detalhe={erro ?? detalhe} atrasado={atrasado} feito={feito} erro={!!erro} />
          <ChevronRight size={16} className="shrink-0 text-muted" aria-hidden />
        </Link>
      ) : (
        <span className="min-w-0 flex-1">
          <Conteudo titulo={titulo} detalhe={erro ?? detalhe} atrasado={atrasado} feito={feito} erro={!!erro} />
        </span>
      )}
      {!feito && (
        <button
          type="button"
          disabled={pendente}
          onClick={() =>
            iniciar(async () => {
              const r = simular ? ok("ok") : tipo === "lembrete" ? await concluirLembrete(id) : await dispensarAviso(id);
              if (r.ok) setFeito(true);
              else setErro(r.erro);
            })
          }
          className="min-h-11 shrink-0 rounded-full bg-tint px-4 text-sm font-bold text-ink active:scale-95 disabled:opacity-60"
        >
          {rotulo}
        </button>
      )}
    </li>
  );
}

function Conteudo({ titulo, detalhe, atrasado, feito, erro }: { titulo: string; detalhe: string; atrasado: boolean; feito: boolean; erro: boolean }) {
  return (
    <span className="min-w-0 flex-1">
      <span className={`block truncate text-[15px] font-semibold text-ink ${feito ? "line-through" : ""}`}>{titulo}</span>
      <span className={`block truncate text-xs ${erro ? "text-danger" : atrasado ? "font-bold text-danger" : "text-muted"}`}>{detalhe}</span>
    </span>
  );
}
