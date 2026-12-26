import { ChevronLeft, MoveLeft, Search, Share, SunMoon, UserRoundCog, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { requireAppUser } from "@/lib/auth";

export const metadata = { title: "Ajuda" };

const TIPS: { icon: LucideIcon; title: string; text: string }[] = [
  {
    icon: Share,
    title: "Instale na tela de início",
    text: "No Safari do iPhone, toque em Compartilhar e depois em \"Adicionar à Tela de Início\". O AUDITA abre em tela cheia, como um app.",
  },
  {
    icon: MoveLeft,
    title: "Barra de baixo",
    text: "Início, Hoje, Prospectar e Perfil ficam sempre à mão. Os demais módulos estão no Início e em \"Todos os módulos\", no Perfil.",
  },
  { icon: ChevronLeft, title: "Voltar", text: "Nas telas internas, a seta no alto à esquerda volta para a tela anterior." },
  { icon: Search, title: "Buscar", text: "A lupa procura cliente, lead, demanda, orçamento ou documento pelo nome, CNPJ ou código. No computador: Ctrl K." },
  { icon: SunMoon, title: "Tema", text: "Em Perfil › Aparência: Automático acompanha o modo claro/escuro do iPhone." },
  { icon: UserRoundCog, title: "Acesso e senha", text: "Senha, verificação em duas etapas e usuários ficam em Minha conta. Dúvidas de acesso: fale com o usuário mestre." },
];

/** Ajuda rápida do app (V2): dicas curtas de uso no celular. */
export default async function AjudaPage() {
  await requireAppUser();
  return (
    <div className="anim-rise space-y-5">
      <header>
        <h1 className="text-[32px] font-extrabold leading-tight tracking-tight text-ink">Ajuda</h1>
        <p className="text-[15px] text-muted">O essencial para usar o AUDITA no celular.</p>
      </header>
      <ul className="grid gap-3 sm:grid-cols-2">
        {TIPS.map(({ icon: Icon, title, text }) => (
          <li key={title} className="flex items-start gap-3 rounded-3xl border border-line/70 bg-white p-4 shadow-card">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-tint text-navy" aria-hidden>
              <Icon size={20} />
            </span>
            <span className="min-w-0">
              <span className="block text-[15px] font-bold text-ink">{title}</span>
              <span className="mt-0.5 block text-sm text-muted">{text}</span>
            </span>
          </li>
        ))}
      </ul>
      <Link href="/perfil" className="inline-flex min-h-11 items-center gap-1 rounded-full px-2 text-sm font-bold text-navy">
        <ChevronLeft size={18} aria-hidden /> Voltar ao Perfil
      </Link>
    </div>
  );
}
