import Image from "next/image";
import { withBase } from "@/lib/base-path";

/**
 * Logotipo oficial (AUDDOC003 Rev.01): versão em cor (azul-marinho, fundo transparente) no tema claro e versão negativa
 * (branca, fundo transparente) no tema escuro, sem placa branca (pedido do Diretor em 26/12/2026). Arquivos enviados
 * pelo Diretor, já recortados (1523×531), em /public/brand. Nenhuma alteração de cor, proporção ou desenho.
 */
const W = 1523;
const H = 531;

/** `negative`: fundo sempre escuro (ex.: cartão azul-marinho) — usa só a versão negativa, nos dois temas. */
export function Logo({ width = 132, negative = false }: { width?: number; negative?: boolean }) {
  const height = Math.round((H * width) / W);
  const common = { width: W, height: H, priority: true, style: { width, height } } as const;
  return (
    <span className="inline-flex shrink-0 leading-none" style={{ width, height }}>
      {!negative && <Image {...common} alt="AUDITA" src={withBase("/brand/audita-logo-cor.png")} className="logo-cor" />}
      <Image {...common} alt="AUDITA" src={withBase("/brand/audita-logo-negativa.png")} className={negative ? "block" : "logo-negativa"} />
    </span>
  );
}

export function Signature() {
  return <span className="text-xs tracking-wide text-muted">AUDITA | SSMA &amp; SGI</span>;
}

export function EnvBadge() {
  if (process.env.NEXT_PUBLIC_APP_ENV === "producao") return null;
  return (
    <div
      role="status"
      className="bg-warn px-4 py-1 text-center text-xs font-semibold tracking-wide text-white"
    >
      AMBIENTE DE DESENVOLVIMENTO — SOMENTE DADOS FICTÍCIOS
    </div>
  );
}
