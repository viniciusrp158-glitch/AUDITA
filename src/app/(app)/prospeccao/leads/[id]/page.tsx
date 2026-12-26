import Link from "next/link";
import { notFound } from "next/navigation";
import { MapPin, MessageCircle, Phone } from "lucide-react";
import { AlguemRespondeu } from "@/components/hoje/alguem-respondeu";
import { Alert } from "@/components/form";
import { TrackVisit } from "@/components/recent";
import { ButtonLink, Card, TestBadge } from "@/components/ui";
import { requireAppUser } from "@/lib/auth";
import { formatCep, formatCnae, formatPhone, formatTaxId } from "@/lib/br";
import { formatDateTime, formatDay, todaySaoPaulo } from "@/lib/format";
import { findClientByCnpj } from "@/lib/prospect/conversion";
import { FASES, faseDaEtapa, motivoDoEncerramento, MOTIVO_LABEL, proximoPasso, type Fase } from "@/lib/prospect/fases";
import { isMobile, KIND_LABEL, renderTemplate, STAGE_LABEL, templateForNiche, whatsappLink, type ActivityKind, type Stage } from "@/lib/prospect/labels";
import { companyDisplayName } from "@/lib/prospect/messages";
import { getLead, getReleasedServices } from "@/lib/prospect/queries";
import { rotuloResultado } from "@/lib/prospect/resposta";
import { BAND_LABEL, SIZE_LABEL, type ScoreBand } from "@/lib/prospect/score";
import { createClient } from "@/lib/supabase/server";
import { ConfirmedContactForm, ContactPanel, LinkClientForm, StageForm, SuppressForm } from "./lead-forms";
import { Recolhivel } from "./recolhivel";

export const metadata = { title: "Lead" };

const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const COR_FASE: Record<Fase, string> = {
  aguardando: "bg-tint text-ink",
  conversando: "bg-green/25 text-ink",
  diagnostico: "bg-navy text-white",
  proposta: "bg-warn/15 text-ink",
  cliente: "bg-ok/15 text-ok",
  encerrados: "bg-tint text-muted",
};
const BOTAO = "flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-2xl text-[13px] font-bold transition active:scale-95";
/** Histórico resumido: os últimos 3; o resto em "Ver tudo". */
const HISTORICO_RESUMO = 3;

/**
 * Ficha do lead (V3, docs/ESPEC_V3_FUNIL_GESTAO.md 3.4): cartão principal (nome, segmento, cidade, fase e WhatsApp ·
 * Ligar · Mapa), "Próximo passo", os botões de resposta, o histórico resumido e "Dados da empresa" recolhido no celular
 * (registro manual de contato, contato confirmado, etapa, nota, cadastro e "não contatar"). Cabe em ~2 telas do iPhone.
 */
export default async function LeadPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string }> }) {
  const user = await requireAppUser();
  const { id } = await params;
  const sp = await searchParams;
  if (!uuidRe.test(id)) notFound();
  const [data, released] = await Promise.all([getLead(id), getReleasedServices()]);
  if (!data) notFound();
  const { lead, activities, history, company, suppressed, niche, ciclo } = data;
  const name = companyDisplayName(lead.trade_name, lead.legal_name);
  const fase = faseDaEtapa(lead.stage);
  const faseInfo = FASES.find((f) => f.value === fase)!;
  const agora = new Date();
  const passo = proximoPasso({ ...lead, ...ciclo }, agora);
  const motivo = fase === "encerrados" ? motivoDoEncerramento(lead) : null;
  const remetente = user.fullName.split(" ")[0];

  // WhatsApp: confirmado > telefone confirmado (celular) > cadastro da Receita (celular), sempre dizendo a origem
  const rfbMobile = [company?.phone1, company?.phone2].find((p) => isMobile(p)) ?? null;
  const wa = lead.whatsapp_confirmed ?? (isMobile(lead.phone_confirmed) ? lead.phone_confirmed : null) ?? rfbMobile;
  const waSource = lead.whatsapp_confirmed
    ? "WhatsApp confirmado por você."
    : wa && wa === rfbMobile
      ? "Celular do cadastro da Receita: pode ser do contador. Confirme com a empresa e salve em \"Contato confirmado\"."
      : null;
  const phone = lead.phone_confirmed ?? company?.phone1 ?? company?.phone2 ?? null;
  const email = lead.email_confirmed ?? company?.email ?? null;
  const mapsQuery = encodeURIComponent([lead.legal_name, company?.street, company?.number, lead.municipality, "SP"].filter(Boolean).join(", "));
  const blocked = suppressed || lead.stage === "cliente" || lead.stage === "perdido";
  // Primeiro contato: a mensagem do modelo; depois de já ter falado, só o cumprimento (a conversa continua no WhatsApp)
  const primeiroContato = fase === "aguardando" && !ciclo.aguardando_desde;
  const textoWhats = primeiroContato ? renderTemplate(templateForNiche(niche?.code), { empresa: name, remetente }) : `Olá! Aqui é ${remetente}, da AUDITA | SSMA & SGI.`;
  const waLink = suppressed ? null : whatsappLink(wa, textoWhats);
  const waFixo = suppressed || waLink ? null : whatsappLink(phone, textoWhats);

  const items = lead.score_detail?.items ?? [];
  // RP-12: cliente vinculado ou, se ainda não, cliente que já existe com o mesmo CNPJ
  const supabase = await createClient();
  const linked = lead.client_id
    ? ((await supabase.from("clients").select("id, client_code, legal_name").eq("id", lead.client_id).maybeSingle()).data as { id: string; client_code: string; legal_name: string } | null)
    : null;
  const sameCnpj = lead.client_id ? null : await findClientByCnpj(lead.cnpj);

  const eventos = [
    ...activities.map((a) => ({
      at: a.occurred_at,
      title: `${KIND_LABEL[a.kind as ActivityKind] ?? a.kind}${a.outcome ? ` — ${rotuloResultado(a.outcome)}` : ""}`,
      detail: a.note,
    })),
    ...history.map((h) => ({ at: h.changed_at, title: `Etapa: ${STAGE_LABEL[h.to_stage as Stage] ?? h.to_stage}`, detail: h.reason })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  const evento = (e: (typeof eventos)[number], i: number) => (
    <li key={i} className="grid grid-cols-[5.75rem_minmax(0,1fr)] gap-2 text-sm">
      <span className="text-xs tabular-nums text-muted">{formatDateTime(e.at)}</span>
      <span className="min-w-0">
        <span className="font-medium text-ink">{e.title}</span>
        {e.detail && <span className="block break-words text-xs text-muted">{e.detail}</span>}
      </span>
    </li>
  );

  const field = (label: string, value: string | null | undefined, tag?: string) => (
    <div>
      <dt className="text-xs font-semibold text-muted">{label}</dt>
      <dd className="mt-0.5 break-words text-sm text-ink">{value || <span className="text-muted">Não disponível</span>}</dd>
      {value && tag && <span className="text-[11px] font-semibold text-ok">{tag}</span>}
    </div>
  );
  const rfb = company ? `Receita ${company.publication.slice(5)}/${company.publication.slice(0, 4)}` : undefined;
  const podeResponder = !suppressed && lead.stage !== "cliente";

  return (
    <>
      <TrackVisit kind="lead" title={name} detail={[faseInfo.label, lead.municipality].filter(Boolean).join(" · ")} />
      <Link href="/prospeccao/funil" className="hidden text-sm font-semibold text-muted hover:text-navy lg:inline">
        ← Funil
      </Link>

      <div className="mt-1 grid grid-cols-[minmax(0,1fr)] gap-4 lg:mt-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start">
        <div className="min-w-0 space-y-4">
          {/* Cartão principal */}
          <article aria-label="Lead" className="rounded-3xl border border-line/70 bg-white p-4 shadow-card" data-testid="lead-principal">
            <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold">
              <span className={`rounded-full px-2.5 py-1 ${COR_FASE[fase]}`} data-testid="lead-fase">
                <span aria-hidden className="mr-1">
                  {faseInfo.emoji}
                </span>
                {faseInfo.label}
                {motivo ? ` · ${MOTIVO_LABEL[motivo]}` : ""}
              </span>
              {niche && <span className="rounded-full bg-tint px-2.5 py-1 text-muted">{niche.name}</span>}
              {lead.municipality && <span className="text-muted">{lead.municipality}</span>}
            </div>
            <h1 className="mt-2 text-[22px] font-extrabold leading-tight tracking-tight text-ink sm:text-2xl">
              {name} {lead.is_test && <TestBadge />}
            </h1>
            <p className="mt-0.5 truncate text-xs text-muted">
              {lead.trade_name && lead.trade_name !== lead.legal_name ? `${lead.legal_name} · ` : ""}Nota {lead.score ?? "—"}
              {lead.score_band ? ` (${BAND_LABEL[lead.score_band as ScoreBand]})` : ""}
            </p>

            <div role="group" aria-label="Ações rápidas" className="mt-3 grid grid-cols-3 gap-2">
              {waLink || waFixo ? (
                <a
                  href={waLink ?? waFixo ?? undefined}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={waLink ? "Abrir no WhatsApp" : "Tentar no WhatsApp pelo fixo do cadastro"}
                  className={`${BOTAO} ${waLink ? "bg-ok text-white dark:text-marinho" : "border border-ok text-ok"}`}
                >
                  <MessageCircle size={20} aria-hidden /> WhatsApp
                  {!waLink && <span className="text-[10px] font-medium leading-none">pelo fixo</span>}
                </a>
              ) : (
                <span className={`${BOTAO} border border-dashed border-line font-medium text-muted`}>
                  <MessageCircle size={20} aria-hidden /> {suppressed ? "Bloqueado" : "Sem celular"}
                </span>
              )}
              {phone && !suppressed ? (
                <a href={`tel:+55${phone}`} aria-label="Ligar" className={`${BOTAO} bg-tint text-ink`}>
                  <Phone size={20} aria-hidden /> Ligar
                </a>
              ) : (
                <span className={`${BOTAO} border border-dashed border-line font-medium text-muted`}>
                  <Phone size={20} aria-hidden /> {suppressed ? "Bloqueado" : "Sem telefone"}
                </span>
              )}
              <a href={`https://www.google.com/maps/search/?api=1&query=${mapsQuery}`} target="_blank" rel="noopener noreferrer" aria-label="Ver no mapa" className={`${BOTAO} bg-tint text-ink`}>
                <MapPin size={20} aria-hidden /> Mapa
              </a>
            </div>
            {waSource && !suppressed && <p className="mt-2 text-xs text-muted">{waSource}</p>}
            {waFixo && (
              <p className="mt-2 text-xs text-muted">
                A base pública não traz celular para esta empresa. Muitas usam o WhatsApp Business no telefone fixo: se o número não tiver WhatsApp, o aplicativo avisa.
              </p>
            )}
          </article>

          {/* Próximo passo */}
          <section aria-label="Próximo passo" className="rounded-3xl border border-line/70 bg-white p-4 shadow-card" data-testid="lead-proximo-passo">
            <p className="text-xs font-bold uppercase tracking-wider text-muted">Próximo passo</p>
            <p className={`mt-1 text-[17px] font-extrabold leading-snug ${passo.atrasado ? "text-danger" : "text-ink"}`}>{passo.texto}</p>
            {passo.automatico && <p className="mt-0.5 text-xs text-muted">Automático: você não precisa fazer nada.</p>}
            {sp.ok === "nao-contatar" && (
              <div className="mt-3">
                <Alert kind="info">Registrado em &quot;não contatar&quot;. A empresa saiu do funil.</Alert>
              </div>
            )}
            {suppressed ? (
              <div className="mt-3">
                <Alert kind="warning">Empresa na lista &quot;não contatar&quot;: o contato pelo sistema está bloqueado. Só anotações internas.</Alert>
              </div>
            ) : (
              lead.stage === "perdido" && lead.lost_reason && <p className="mt-2 text-sm text-muted">Motivo: {lead.lost_reason}</p>
            )}

            <div className="mt-3 border-t border-line/70 pt-3 text-sm">
              {linked ? (
                <div className="space-y-2">
                  <p>
                    Vinculado ao cliente{" "}
                    <Link href={`/clientes/${linked.id}`} className="font-semibold text-navy hover:underline">
                      {linked.client_code} — {linked.legal_name}
                    </Link>
                    .
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <ButtonLink href={`/demandas/nova?cliente=${linked.id}`}>Abrir demanda</ButtonLink>
                    <ButtonLink href={`/clientes/${linked.id}?aba=relacionamento`} variant="secondary">
                      Demandas e propostas
                    </ButtonLink>
                  </div>
                  <p className="text-xs text-muted">Proposta emitida → fase Proposta; proposta aceita → Cliente (muda sozinho).</p>
                </div>
              ) : sameCnpj ? (
                <div className="space-y-2">
                  <p>
                    Esta empresa já é cliente:{" "}
                    <Link href={`/clientes/${sameCnpj.id}`} className="font-semibold text-navy hover:underline">
                      {sameCnpj.client_code} — {sameCnpj.legal_name}
                    </Link>{" "}
                    (mesmo CNPJ).
                  </p>
                  <LinkClientForm leadId={lead.id} clientId={sameCnpj.id} label="Vincular a este cliente" />
                </div>
              ) : suppressed ? (
                <p className="text-xs text-muted">Empresa na lista &quot;não contatar&quot;.</p>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <ButtonLink href={`/clientes/novo?lead=${lead.id}`} variant={fase === "diagnostico" || fase === "proposta" ? "primary" : "secondary"}>
                    Converter em cliente
                  </ButtonLink>
                  <span className="text-xs text-muted">Quando quiser a proposta: o cadastro vem preenchido.</span>
                </div>
              )}
            </div>
          </section>

          {podeResponder && (
            <AlguemRespondeu
              hoje={todaySaoPaulo()}
              titulo="A empresa respondeu?"
              fixo={{ id: lead.id, empresa: name, detalhe: "", fase, encerrado: fase === "encerrados", teste: lead.is_test, href: `/prospeccao/leads/${lead.id}` }}
            />
          )}
        </div>

        <div className="min-w-0 space-y-4">
          {/* Histórico resumido */}
          <section aria-label="Histórico" className="rounded-3xl border border-line/70 bg-white p-4 shadow-card" data-testid="lead-historico">
            <h2 className="mb-3 text-[16px] font-bold text-ink">Histórico</h2>
            {eventos.length === 0 ? (
              <p className="text-sm text-muted">Nada registrado ainda.</p>
            ) : (
              <>
                <ol className="space-y-3">{eventos.slice(0, HISTORICO_RESUMO).map(evento)}</ol>
                {eventos.length > HISTORICO_RESUMO && (
                  <details className="group mt-2">
                    <summary className="flex min-h-11 cursor-pointer list-none items-center text-sm font-bold text-navy [&::-webkit-details-marker]:hidden">Ver tudo ({eventos.length})</summary>
                    <ol className="mt-1 space-y-3">{eventos.slice(HISTORICO_RESUMO).map((e, i) => evento(e, i + HISTORICO_RESUMO))}</ol>
                  </details>
                )}
              </>
            )}
          </section>

          <Recolhivel titulo="Dados da empresa" detalhe="Registrar contato, contato confirmado, etapa, nota e cadastro">
            <div className="space-y-6">
              {!blocked && (
                <Card title="Contatar">
                  <ContactPanel
                    leadId={lead.id}
                    company={name}
                    sender={remetente}
                    defaultTemplate={templateForNiche(niche?.code)}
                    whatsapp={wa}
                    whatsappSource={null}
                    phone={phone}
                    email={email}
                    blocked={blocked}
                  />
                </Card>
              )}
              <Card title="Contato confirmado">
                <ConfirmedContactForm
                  leadId={lead.id}
                  values={{
                    contact_person: lead.contact_person ?? "",
                    phone_confirmed: lead.phone_confirmed ?? "",
                    whatsapp_confirmed: lead.whatsapp_confirmed ?? "",
                    email_confirmed: lead.email_confirmed ?? "",
                  }}
                />
              </Card>
              {lead.stage !== "cliente" && lead.stage !== "perdido" && (
                <Card title="Etapa">
                  <p className="-mt-1 mb-3 text-xs text-muted">
                    Etapa guardada: <strong className="text-ink">{STAGE_LABEL[lead.stage as Stage] ?? lead.stage}</strong>. Normalmente muda sozinha pelos botões de resposta.
                  </p>
                  <StageForm leadId={lead.id} stage={lead.stage} />
                </Card>
              )}
              <Card title={`Por que esta nota${lead.score !== null ? ` (${lead.score} de 100)` : ""}`}>
                {items.length ? (
                  <ul className="space-y-2.5">
                    {items.map((i) => (
                      <li key={i.key} className="grid grid-cols-[minmax(0,1fr)_5rem_3rem] items-center gap-3 text-sm">
                        <span>
                          <span className="font-medium text-ink">{i.label}</span>
                          <span className="block text-xs text-muted">{i.text}</span>
                        </span>
                        <span className="h-2 rounded-full bg-tint">
                          <span className="block h-2 rounded-full bg-navy" style={{ width: `${Math.round((i.points / i.max) * 100)}%` }} />
                        </span>
                        <span className="text-right font-semibold tabular-nums">
                          {i.points}/{i.max}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted">Sem qualificação registrada.</p>
                )}
                {lead.suggested_services.length > 0 && (
                  <div className="mt-4 border-t border-line pt-3">
                    <p className="text-sm font-semibold text-ink">Serviços sugeridos</p>
                    <p className="mb-2 text-xs text-muted">Hipóteses pelo segmento, não necessidades confirmadas. Só serviços liberados no catálogo.</p>
                    <ul className="flex flex-wrap gap-2">
                      {lead.suggested_services.map((c) => (
                        <li key={c} className="rounded-full border border-line px-2.5 py-1 text-xs">
                          <strong className="font-mono">{c}</strong> {released.names.get(c) ?? ""}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </Card>
              <Card title="Dados cadastrais">
                <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
                  {field("Razão social", lead.legal_name, rfb)}
                  {field("CNPJ", lead.cnpj ? formatTaxId(lead.cnpj) : null, rfb)}
                  {field("CNAE principal", lead.cnae_main ? formatCnae(lead.cnae_main) : null, rfb)}
                  {field("Porte", lead.size_code ? SIZE_LABEL[lead.size_code] : null, rfb)}
                  {field("Início de atividade", company?.started_on ? formatDay(company.started_on) : null, rfb)}
                  {field("Endereço", company ? [company.street, company.number, company.complement, company.district, `${lead.municipality ?? ""}/SP`, formatCep(company.zip)].filter(Boolean).join(", ") : null, rfb)}
                  {field("Telefone (cadastro)", [company?.phone1, company?.phone2].filter(Boolean).map((p) => formatPhone(p)).join(" · ") || null, rfb)}
                  {field("E-mail (cadastro)", company?.email, rfb)}
                </dl>
                <p className="mt-3 text-xs text-muted">Telefone e e-mail do cadastro da Receita costumam ser do contador que abriu a empresa. Confirme antes da abordagem.</p>
              </Card>
              {!suppressed && lead.cnpj && <SuppressForm leadId={lead.id} />}
            </div>
          </Recolhivel>
        </div>
      </div>
    </>
  );
}
