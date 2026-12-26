import Link from "next/link";
import { ArrowLeft, ArrowRight, FilePlus2, Pencil } from "lucide-react";
import { DemandStatusPill, isOverdue, OverdueBadge, RecurringBadge, WaitingBadge } from "@/components/demand-status";
import { Alert } from "@/components/form";
import { TileSubmit } from "@/components/gestao-buttons";
import { DEMAND_TONE, TONES, demandUrgency } from "@/components/gestao-core";
import { ACTION_GRID, DetailSection, UrgencyText, actionTileCls } from "@/components/gestao-ui";
import { QuoteStatusPill } from "@/components/pricing-status";
import { getQuoteByDemand } from "@/lib/pricing/queries";
import { createQuoteAction } from "@/app/(app)/orcamentos/actions";
import { StatusPill } from "@/components/service-status";
import { ContactActions, ContactActionsSpacer } from "@/components/contact-actions";
import { CodeBadge, DefinitionList, TestBadge } from "@/components/ui";
import { requireAppUser } from "@/lib/auth";
import { OPERATE } from "@/lib/permissions";
import { formatPhone } from "@/lib/br";
import { DEMAND_STATUS, EVENT_TYPES, ORIGINS, WAITING_LIMIT_HOURS, waitingHours } from "@/lib/demands/labels";
import { getDemandEvents, getDemandOr404, type DemandEvent } from "@/lib/demands/queries";
import { formatDateTime, formatDay, todaySaoPaulo } from "@/lib/format";
import { DemandEventAction, DemandStatusAction } from "../demand-status-sheet";
import { TrackVisit } from "@/components/recent";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const d = await getDemandOr404(id);
  return { title: `${d.demand_code} · ${d.summary}` };
}

/** Registros da linha do tempo sempre à vista (os demais em "Ver todos"). */
const TIMELINE_SHOWN = 5;

function TimelineItem({ ev }: { ev: DemandEvent }) {
  return (
    <li className="border-l-2 border-line pl-3">
      <p className="flex flex-wrap items-center gap-1.5 text-xs">
        {ev.event_type === "situacao" && ev.to_status ? (
          <>
            {ev.from_status && (
              <>
                <DemandStatusPill status={ev.from_status} /> <span aria-hidden className="text-muted">→</span>
              </>
            )}
            <DemandStatusPill status={ev.to_status} />
          </>
        ) : (
          <span className="font-semibold text-ink">{EVENT_TYPES[ev.event_type]}</span>
        )}
        <span className="tabular-nums text-muted">· {formatDay(ev.occurred_on)}</span>
      </p>
      <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink">{ev.description}</p>
      <p className="mt-0.5 text-xs text-muted">Registrado em {formatDateTime(ev.created_at)}</p>
    </li>
  );
}

/**
 * Demanda (V3 Gestão): cartão principal com situação, cliente, local, contato e prazo; ações grandes (mudar situação,
 * acompanhamento, editar, orçamento); o restante em seções recolhidas e a linha do tempo com os últimos registros.
 */
export default async function DemandaPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ criada?: string; salva?: string; erro_cotacao?: string }>;
}) {
  const user = await requireAppUser(OPERATE);
  const { id } = await params;
  const sp = await searchParams;
  const d = await getDemandOr404(id);
  const [events, quote] = await Promise.all([getDemandEvents(id), getQuoteByDemand(id)]);
  const today = todaySaoPaulo();
  const svc = d.services;
  const released = svc && svc.commercial_status === "apto_comercialmente" && svc.catalog_status === "ativo";
  const contact = d.client_contacts;
  const waitingFor = waitingHours(d);
  const urgency = demandUrgency(d, today, Date.now());
  const tone = TONES[DEMAND_TONE[d.status]];
  const recent = events.slice(0, TIMELINE_SHOWN);
  const older = events.slice(TIMELINE_SHOWN);

  return (
    <>
      <TrackVisit kind="demanda" title={d.summary} detail={`${d.demand_code} · ${d.clients.trade_name || d.clients.legal_name}`} />
      <Link href="/demandas" className="mb-4 hidden items-center gap-1 text-sm text-muted hover:text-navy lg:inline-flex">
        <ArrowLeft size={14} /> Demandas
      </Link>

      {/* Cartão principal */}
      <header className="relative mb-4 overflow-hidden rounded-3xl border border-line/70 bg-white p-4 shadow-card sm:p-5">
        <span aria-hidden className={`absolute inset-y-0 left-0 w-1.5 ${tone.bar}`} />
        <div className="flex flex-wrap items-center gap-2">
          <CodeBadge code={d.demand_code} />
          <DemandStatusPill status={d.status} />
          {isOverdue(d, today) && <OverdueBadge />}
          {waitingFor !== null && <WaitingBadge hours={waitingFor} />}
          {d.is_recurring && <RecurringBadge />}
          {d.is_test && <TestBadge />}
        </div>
        <h1 className="mt-2 break-words text-xl font-extrabold leading-tight tracking-tight text-ink sm:text-2xl">{d.summary}</h1>
        <p className="mt-0.5 text-sm text-muted">
          <Link href={`/clientes/${d.clients.id}`} className="text-navy hover:underline">
            {d.clients.client_code} — {d.clients.legal_name}
          </Link>
          {d.clients.status === "inativo" ? " · cliente inativo" : ""}
        </p>
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-line/70 pt-3 text-sm">
          <div className="min-w-0">
            <dt className="text-xs text-muted">Prazo</dt>
            <dd className="font-semibold tabular-nums text-ink">{d.due_on ? formatDay(d.due_on) : "Sem prazo"}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs text-muted">Andamento</dt>
            <dd>
              <UrgencyText urgency={urgency} />
            </dd>
          </div>
          {d.client_units && (
            <div className="min-w-0">
              <dt className="text-xs text-muted">Unidade</dt>
              <dd className="break-words text-ink">{d.client_units.name}</dd>
            </div>
          )}
          {contact && (
            <div className="min-w-0">
              <dt className="text-xs text-muted">Contato</dt>
              <dd className="break-words text-ink">{[contact.full_name, contact.role_title].filter(Boolean).join(" · ")}</dd>
            </div>
          )}
        </dl>
      </header>

      {/* Contato do cliente: botões no computador; barra fixa ao alcance do polegar no celular */}
      {contact && (contact.phone || contact.email) && (
        <div className="lg:mb-4">
          <ContactActions
            name={contact.full_name}
            phone={contact.phone}
            email={contact.email}
            greeting={`Olá, ${contact.full_name.split(" ")[0]}! Aqui é ${user.fullName.split(" ")[0]}, da AUDITA | SSMA & SGI, sobre a demanda ${d.demand_code} (${d.summary}).`}
            subject={`AUDITA | SSMA & SGI — ${d.demand_code}: ${d.summary}`}
          />
        </div>
      )}

      <div className="mb-4 space-y-3 empty:hidden">
        {waitingFor !== null && (
          <Alert kind="warning">
            Esta demanda está em <strong>Aguardando cliente</strong> há mais de {WAITING_LIMIT_HOURS} horas (desde {formatDateTime(d.status_changed_at)}).
            Cobre o retorno do cliente, registre o contato ou atualize a situação.
          </Alert>
        )}
        {sp.criada && (
          <Alert kind="info">
            Demanda registrada com o código <strong>{d.demand_code}</strong>.
          </Alert>
        )}
        {sp.salva && !sp.criada && <Alert kind="info">Alterações salvas.</Alert>}
        {sp.erro_cotacao && (
          <Alert kind="error">
            {sp.erro_cotacao === "encerrada" ? "Demanda encerrada, não viável ou cancelada não recebe cotação." : "Não foi possível criar a cotação."}
          </Alert>
        )}
      </div>

      {/* Ações principais */}
      <div className={`mb-5 ${ACTION_GRID}`}>
        <DemandStatusAction target={{ id: d.id, code: d.demand_code, summary: d.summary, status: d.status }} />
        <DemandEventAction demandId={d.id} />
        <Link href={`/demandas/${d.id}/editar`} className={actionTileCls()}>
          <Pencil size={20} aria-hidden /> Editar
        </Link>
        {quote ? (
          <Link href={`/orcamentos/${quote.id}`} className={actionTileCls()}>
            <ArrowRight size={20} aria-hidden />
            <span>Abrir orçamento</span>
            <span className="flex flex-wrap items-center justify-center gap-1 text-[11px] font-semibold text-muted">
              <span className="font-mono">{quote.quote_code}</span>
              <QuoteStatusPill status={quote.status} />
            </span>
          </Link>
        ) : !d.closed_at ? (
          <form action={createQuoteAction.bind(null, d.id)} className="contents">
            <TileSubmit pendingText="Criando…">
              <FilePlus2 size={20} aria-hidden /> Criar cotação
            </TileSubmit>
          </form>
        ) : null}
      </div>
      {!quote && !d.closed_at && (
        <p className="-mt-3 mb-5 text-xs text-muted">
          A cotação (uma por demanda) calcula o preço pelo AUDDOC011; o serviço da demanda entra como primeiro item.
        </p>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-3">
          <DetailSection title="Necessidade" meta={`Recebida em ${formatDay(d.received_on)} · ${ORIGINS[d.origin]}`}>
            <DefinitionList
              items={[
                { label: "Recebida em", value: formatDay(d.received_on) },
                { label: "Prazo pretendido", value: formatDay(d.due_on) || "Não definido" },
                { label: "Origem", value: ORIGINS[d.origin] },
                { label: "Local de execução", value: d.location },
                {
                  label: "Contato (e-mail e telefone)",
                  value: contact ? [contact.email, formatPhone(contact.phone)].filter(Boolean).join(" · ") || null : null,
                },
              ]}
            />
            {d.description && (
              <div className="mt-4 border-t border-line pt-4">
                <p className="text-xs font-medium uppercase tracking-wide text-muted">Descrição / escopo pretendido</p>
                <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink">{d.description}</p>
              </div>
            )}
          </DetailSection>

          <DetailSection
            title="Serviço e viabilidade"
            meta={`${svc ? svc.service_code : "Serviço a definir"} · AUDDOC004 ${d.viability_checked ? "consultada" : "não consultada"}`}
          >
            {svc ? (
              <div className="space-y-3">
                <p className="flex flex-wrap items-center gap-2 text-sm">
                  <Link href={`/configuracoes/servicos/${svc.id}`} className="text-ink hover:text-navy hover:underline">
                    <span className="mr-1 font-mono text-xs font-semibold text-navy">{svc.service_code}</span>
                    {svc.name}
                  </Link>
                  <StatusPill status={svc.commercial_status} />
                </p>
                {!released && (
                  <Alert kind="warning">
                    Serviço sem liberação comercial: a demanda segue registrada e pode ser analisada, mas não gera proposta comercial final até a
                    liberação no catálogo (AUDDOC017 RF-17).
                  </Alert>
                )}
              </div>
            ) : (
              <p className="text-sm text-muted">Serviço a definir na análise.</p>
            )}
            <div className="mt-4 border-t border-line pt-4">
              <DefinitionList
                items={[
                  { label: "AUDDOC004 consultada?", value: d.viability_checked ? "Sim" : "Não" },
                  { label: "Decisão / condicionantes", value: d.viability_notes },
                ]}
              />
            </div>
          </DetailSection>

          {d.notes && (
            <DetailSection title="Observações">
              <p className="whitespace-pre-wrap break-words text-sm text-ink">{d.notes}</p>
            </DetailSection>
          )}
        </div>

        <section className="min-w-0 rounded-3xl border border-line/70 bg-white p-4 shadow-card sm:p-5" aria-label="Linha do tempo">
          <h2 className="mb-1 text-[15px] font-bold text-ink">Linha do tempo</h2>
          <p className="mb-4 text-xs text-muted">
            {DEMAND_STATUS[d.status].label} desde {formatDateTime(d.status_changed_at)}. As situações são referências do AUDDOC009 e podem ser
            puladas conforme o serviço.
          </p>
          <ol className="space-y-4">
            {recent.map((ev) => (
              <TimelineItem key={ev.id} ev={ev} />
            ))}
          </ol>
          {older.length > 0 && (
            <details className="group mt-4">
              <summary className="flex min-h-11 cursor-pointer items-center justify-center rounded-2xl border border-dashed border-line text-sm font-bold text-navy">
                Ver todos os registros ({events.length})
              </summary>
              <ol className="mt-4 space-y-4">
                {older.map((ev) => (
                  <TimelineItem key={ev.id} ev={ev} />
                ))}
              </ol>
            </details>
          )}
        </section>
      </div>

      {contact && (contact.phone || contact.email) && <ContactActionsSpacer />}
    </>
  );
}
