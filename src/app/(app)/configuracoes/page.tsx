import { requireAppUser } from "@/lib/auth";
import { ADMIN_ONLY } from "@/lib/permissions";
import Link from "next/link";
import { Building2, ChevronRight, FileCog, History, Mail, ShieldCheck, SlidersHorizontal, Users, Wrench } from "lucide-react";
import { PageHeader } from "@/components/page";

export const metadata = { title: "Configurações" };

const ITENS = [
  { href: "/configuracoes/atividades", titulo: "Registro de atividades", desc: "Trilha de alterações e acessos ao sistema.", pronto: true, icon: History },
  { href: "/configuracoes/institucional", titulo: "Dados institucionais", desc: "Razão social, CNPJ, endereço e contatos da AUDITA (proponente das propostas).", pronto: true, icon: Building2 },
  { href: "/configuracoes/servicos", titulo: "Catálogo de serviços", desc: "Serviços AUDDOC004/005 e situação de liberação.", pronto: true, icon: Wrench },
  { href: "/configuracoes/parametros", titulo: "Parâmetros financeiros", desc: "Conjuntos versionados de parâmetros AUDDOC011.", pronto: true, icon: SlidersHorizontal },
  { href: "/configuracoes/modelos", titulo: "Modelos de documentos", desc: "Versões técnicas dos modelos AUDDOC010.", pronto: true, icon: FileCog },
  { href: "/configuracoes/email-prospeccao", titulo: "E-mail da prospecção", desc: "Remetente, chave do Brevo (guardada cifrada), limites de envio e validação jurídica que libera o envio em lote.", pronto: true, icon: Mail },
  { href: "/configuracoes/guarda", titulo: "Guarda e anonimização", desc: "Prazos de guarda aprovados (caderno J4) e anonimização de registros vencidos.", pronto: true, icon: ShieldCheck },
  { href: "/conta", titulo: "Usuários", desc: "Criação e níveis de acesso em “Minha conta” (somente usuário mestre).", pronto: true, icon: Users },
] as const;

export default async function ConfiguracoesPage() {
  await requireAppUser(ADMIN_ONLY);
  return (
    <>
      <PageHeader title="Configurações" description="Parâmetros, cadastros de apoio e registros administrativos." />
      <ul className="grid gap-3 sm:grid-cols-2">
        {ITENS.map((item) => {
          const Icon = item.icon;
          const body = (
            <>
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-tint text-navy" aria-hidden>
                <Icon size={20} strokeWidth={1.75} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-bold text-ink">{item.titulo}</p>
                <p className="mt-0.5 line-clamp-2 text-xs text-muted sm:line-clamp-none">{item.desc}</p>
              </div>
              {item.pronto ? (
                <ChevronRight size={18} className="text-muted" />
              ) : (
                <span className="rounded-full bg-surface px-2 py-0.5 text-[11px] font-medium text-muted">
                  {"inc" in item ? `Previsto: ${item.inc}` : ""}
                </span>
              )}
            </>
          );
          return (
            <li key={item.titulo}>
              {item.href ? (
                <Link
                  href={item.href}
                  className="flex min-h-[72px] items-center gap-3 rounded-3xl border border-line/70 bg-white px-4 py-3 shadow-card transition hover:border-navy/30 active:scale-[0.99]"
                >
                  {body}
                </Link>
              ) : (
                <div className="flex items-center gap-3 rounded-3xl border border-line/70 bg-white shadow-card px-4 py-3 opacity-80">{body}</div>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
