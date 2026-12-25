import Link from "next/link";
import { ChevronDown, Crown, KeyRound, Lock, Palette, ShieldCheck, UserPlus, UserRound, UsersRound } from "lucide-react";
import { MfaDisable, MfaEnroll } from "@/components/mfa-forms";
import { createClient } from "@/lib/supabase/server";
import { Alert } from "@/components/form";
import { requireAppUser } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import { LEVEL_HINT, ROLE_LABEL, type AccessLevel } from "@/lib/permissions";
import { getThemeCookie } from "@/lib/theme";
import { createUserAction, listManagedUsers, resetPasswordAction, updateAccessAction, updateProfileAction } from "./actions";
import { ThemeToggle } from "@/components/theme-toggle";
import { AccessForm, CreateUserForm, ProfileForm, ResetPasswordForm } from "./conta-forms";

export const metadata = { title: "Minha conta" };

/** Bloco recolhível: fechado ao abrir a página; mostra só o título até ser clicado (pedido do Diretor). */
function Section({
  icon: Icon,
  title,
  description,
  children,
  testid,
}: {
  icon: typeof UserRound;
  title: string;
  description: string;
  children: React.ReactNode;
  testid?: string;
}) {
  return (
    <details className="group rounded-3xl border border-line/70 bg-white shadow-card" data-testid={testid}>
      <summary className="flex cursor-pointer list-none items-center gap-3 rounded-xl px-4 py-4 hover:bg-surface/60 sm:px-6 [&::-webkit-details-marker]:hidden">
        <Icon size={22} className="shrink-0 text-navy" aria-hidden />
        <span className="flex-1 text-base font-semibold text-ink">{title}</span>
        <ChevronDown size={20} className="shrink-0 text-muted transition group-open:rotate-180" aria-hidden />
      </summary>
      <div className="border-t border-line px-4 pb-5 pt-4 sm:px-6">
        <p className="mb-4 text-sm text-muted">{description}</p>
        {children}
      </div>
    </details>
  );
}

function SubDetails({ title, children, testid }: { title: React.ReactNode; children: React.ReactNode; testid?: string }) {
  return (
    <details className="group/sub rounded-lg border border-line" data-testid={testid}>
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 text-sm font-semibold text-navy hover:bg-surface/60 [&::-webkit-details-marker]:hidden">
        <ChevronDown size={16} className="shrink-0 text-muted transition group-open/sub:rotate-180" aria-hidden />
        {title}
      </summary>
      <div className="border-t border-line p-3">{children}</div>
    </details>
  );
}

function MasterBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-blue/10 px-2.5 py-0.5 text-xs font-semibold text-navy" data-testid="master-badge">
      <Crown size={13} className="text-green-dark" aria-hidden /> Usuário mestre
    </span>
  );
}

export default async function ContaPage() {
  const user = await requireAppUser();
  // O cookie acompanha a conta (gravado no login e a cada troca) e é o que a tela está mostrando
  const theme = await getThemeCookie();
  const managed = user.isMaster ? await listManagedUsers() : null;
  const { data: factors } = await (await createClient()).auth.mfa.listFactors();
  const mfaActive = (factors?.totp ?? []).some((f) => f.status === "verified");

  return (
    <>
      <div className="mb-6">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight text-ink">Minha conta</h1>
          {user.isMaster && <MasterBadge />}
        </div>
        <p className="mt-1 text-sm text-muted">Suas informações, aparência, segurança{user.isMaster ? " e os usuários do sistema AUDITA" : ""}.</p>
      </div>

      <div className="space-y-3">
        <section className="mb-3 flex flex-wrap items-center gap-4 rounded-3xl border border-line/70 bg-white shadow-card p-4 sm:p-6" aria-label="Resumo da conta">
          <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-surface text-navy" aria-hidden>
            <UserRound size={30} />
          </span>
          <div className="min-w-0">
            <p className="break-words text-lg font-semibold text-ink" data-testid="account-name">
              {user.fullName}
            </p>
            <p className="break-all text-sm text-muted">{user.email}</p>
            <p className="mt-1 text-sm text-muted">
              {user.jobTitle ? `${user.jobTitle} · ` : ""}
              {user.isMaster ? "Usuário mestre" : ROLE_LABEL[user.role]}
            </p>
          </div>
        </section>

        <Section icon={UserRound} title="Informações da conta" description="Mantenha seus dados atualizados.">
          <ProfileForm action={updateProfileAction} initial={{ full_name: user.fullName, job_title: user.jobTitle }} />
          <div className="mt-4 rounded-md bg-surface px-3 py-2 text-sm">
            <span className="text-muted">E-mail de acesso: </span>
            <strong className="break-all text-ink">{user.email}</strong>
            <p className="mt-1 text-xs text-muted">
              A troca de e-mail exige confirmação por mensagem e depende do envio de e-mails com domínio próprio (pendência D8 do caderno).
              Até lá, o usuário mestre recria o acesso se for preciso.
            </p>
          </div>
        </Section>

        <Section icon={Palette} title="Aparência" description="Automático segue o modo claro/escuro do aparelho. Também pode ser trocado no Perfil.">
          <div className="max-w-md">
            <ThemeToggle initial={theme} />
          </div>
          <p className="mt-2 text-xs text-muted">Propostas e documentos emitidos (PDF/Word) não mudam com o tema.</p>
        </Section>

        <Section icon={Lock} title="Segurança" description="Gerencie sua senha de acesso ao sistema.">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line p-3">
            <div className="flex items-start gap-3">
              <KeyRound size={18} className="mt-0.5 text-muted" aria-hidden />
              <div>
                <p className="text-sm font-semibold text-ink">Alterar senha</p>
                <p className="text-xs text-muted">Mínimo de 12 caracteres, com letras e números.</p>
              </div>
            </div>
            <Link
              href="/atualizar-senha"
              className="min-h-11 rounded-full border border-line bg-white px-4 py-2 text-sm font-semibold text-navy hover:border-navy/40"
            >
              Alterar
            </Link>
          </div>
          <div className="mt-3 rounded-lg border border-line p-3" data-testid="mfa-section">
            <div className="mb-3 flex items-start gap-3">
              <ShieldCheck size={18} className="mt-0.5 text-muted" aria-hidden />
              <div>
                <p className="text-sm font-semibold text-ink">
                  Verificação em duas etapas {mfaActive ? <span className="ml-1 rounded-full bg-ok/10 px-2 py-0.5 text-xs text-ok">ativa</span> : null}
                </p>
                <p className="text-xs text-muted">
                  Além da senha, um código do aplicativo autenticador no celular. Recomendado para o usuário mestre (caderno I3.01).
                </p>
              </div>
            </div>
            {mfaActive ? <MfaDisable /> : <MfaEnroll />}
          </div>
        </Section>

        {user.isMaster && managed && (
          <Section
            icon={UsersRound}
            title="Gerenciamento de usuários"
            description="Crie e gerencie quem acessa o sistema. Disponível apenas para o usuário mestre."
            testid="users-section"
          >
            {managed.error && <Alert kind="error">{managed.error}</Alert>}
            <div className="space-y-3">
              <SubDetails
                testid="new-user"
                title={
                  <span className="inline-flex items-center gap-2">
                    <UserPlus size={16} aria-hidden /> Novo usuário
                  </span>
                }
              >
                <p className="mb-4 text-xs text-muted">
                  “Usuário mestre” tem as mesmas permissões e acessos do mestre, inclusive gerenciar usuários, com login próprio. Os demais
                  níveis seguem o AUDDOC017 §10 no modo mais restritivo (decisão de 10/10/2026): o que ainda está em aberto na matriz D7 do
                  caderno de pendências fica sem acesso até a sua resposta.
                </p>
                <CreateUserForm action={createUserAction} />
              </SubDetails>

              {(() => {
                const active = managed.users.filter((u) => u.status === "active");
                const inactive = managed.users.filter((u) => u.status !== "active");
                const render = (list: typeof managed.users) => (
                  <ul className="space-y-2" data-testid="users-list">
                    {list.map((u) => {
                  const titular = u.is_master || u.is_test_master;
                  const level: AccessLevel = u.is_comaster ? "mestre" : u.role;
                  const isSelf = u.user_id === user.id;
                  return (
                    <li key={u.user_id} className="rounded-lg border border-line p-3" data-testid="user-row">
                      <p className="break-words text-sm font-semibold text-ink">
                        {u.full_name}
                        {u.status === "inactive" && <span className="ml-2 rounded-full bg-surface px-2 py-0.5 text-xs text-muted">Inativo</span>}
                        {u.is_test && <span className="ml-2 rounded-full bg-warn/10 px-2 py-0.5 text-xs font-semibold text-warn">TESTE</span>}
                      </p>
                      <p className="break-all text-xs text-muted">{u.email ?? "—"}</p>
                      <p className="mt-0.5 text-xs text-muted">
                        {u.job_title ? `${u.job_title} · ` : ""}
                        {titular ? "Usuário mestre (titular)" : u.is_comaster ? "Usuário mestre" : ROLE_LABEL[u.role]}
                        {isSelf ? " · você" : ""}
                        {u.must_change_password ? " · troca de senha pendente" : ""}
                        {u.last_sign_in_at ? ` · último acesso ${formatDateTime(u.last_sign_in_at)}` : " · ainda não acessou"}
                      </p>
                      {!titular && !isSelf && (
                        <div className="mt-2">
                          <SubDetails title="Gerenciar acesso e senha" testid="manage-user">
                            <div className="grid gap-3 lg:grid-cols-2">
                              <AccessForm action={updateAccessAction.bind(null, u.user_id)} role={level} status={u.status} />
                              <ResetPasswordForm action={resetPasswordAction.bind(null, u.user_id)} />
                              <p className="text-xs text-muted lg:col-span-2">{LEVEL_HINT[level]}</p>
                            </div>
                          </SubDetails>
                        </div>
                      )}
                    </li>
                  );
                })}
                  </ul>
                );
                return (
                  <>
                    <h3 className="pt-2 text-sm font-semibold text-ink">Usuários ativos ({active.length})</h3>
                    {render(active)}
                    {inactive.length > 0 && (
                      <SubDetails title={`Usuários inativos (${inactive.length})`} testid="inactive-users">
                        {render(inactive)}
                      </SubDetails>
                    )}
                  </>
                );
              })()}
            </div>
            <p className="mt-3 text-xs text-muted">
              Usuários não são excluídos: inative quem não deve mais acessar (o histórico de ações continua preservado).
            </p>
          </Section>
        )}
      </div>
    </>
  );
}
