-- AUDITA — V3: funil sem manutenção (pedido do Diretor em 26/12/2026; docs/ESPEC_V3_FUNIL_GESTAO.md, seções 2, 3 e 7).
-- "Só se registra quem RESPONDE": quem recebeu o WhatsApp fica "Aguardando" sem nenhuma ação; 21 dias depois, sem
-- resposta, o robô encerra como "Sem retorno"; a empresa volta à fila 6 meses depois (no máximo 2 ciclos nesse ritmo;
-- depois, 18 meses), reabrindo o MESMO lead (leads.cnpj é único), com o histórico preservado.
--
-- Somente aditiva:
--   * colunas novas em audita.leads (ciclo, encerramentos sem retorno e o tipo do encerramento), com valor padrão;
--   * checks ampliados no padrão do leads_source_check da R1 (drop + add com TODOS os valores antigos e o novo):
--       lead_activities.outcome  + 'sem_interesse' ("Não tem interesse", do botão de resposta);
--       robot_runs.task          + 'funil' (tarefa diária do robô que encerra os "sem retorno");
--   * funções novas (funil_*, robo_encerrar_sem_retorno) e um gatilho novo em audita.leads;
--   * funções existentes com corpo novo, mesma assinatura (create or replace), sem perda de dado:
--       robo_candidatos_pesquisa, robo_fila_candidatos, robo_montar_fila  — aceitam a empresa cujos leads saíram todos
--                                                                           "sem retorno" e já cumpriram o prazo;
--       hoje_marcar        — "Respondeu"/"Quer diagnóstico" levam o lead à fase Conversando (e funcionam direto do
--                            contato pendente: registram o WhatsApp antes);
--       robo_resumo_do_dia — "retornos" sem os que só aguardam resposta (o selo e o resumo das 8h param de contar os
--                            "aguardando", que agora são automáticos).
-- Nenhum dado existente é alterado por esta migração (nem as etapas, nem os motivos de perda já gravados).
--
-- Fases visíveis (seção 3.3, mesmo mapeamento de src/lib/prospect/fases.ts):
--   Aguardando  = identificada, importado, qualificado, primeiro_contato, aguardando_retorno
--   Conversando = negociacao        Diagnóstico = reuniao        Proposta = proposta        Cliente = cliente
--   Encerrados  = perdido (motivo em leads.lost_kind: sem_retorno, sem_interesse, nao_contatar, contato_errado, outro)

-- =====================================================================================================================
-- 1. Colunas novas do lead e checks ampliados
-- =====================================================================================================================
alter table audita.leads
  add column cycle smallint not null default 1 check (cycle between 1 and 99),
  add column cycle_started_at timestamptz,
  add column no_reply_closures smallint not null default 0 check (no_reply_closures between 0 and 99),
  add column no_reply_closed_at timestamptz,
  add column lost_kind text check (lost_kind is null or lost_kind in ('sem_retorno', 'sem_interesse', 'nao_contatar', 'contato_errado', 'outro'));
alter table audita.leads add constraint leads_lost_kind_stage check (lost_kind is null or stage = 'perdido');
alter table audita.leads add constraint leads_sem_retorno_data check (lost_kind is distinct from 'sem_retorno' or no_reply_closed_at is not null);
comment on column audita.leads.cycle is 'Ciclo de prospecção (1 = primeiro contato; +1 cada vez que o robô reabre o lead depois de um "sem retorno").';
comment on column audita.leads.cycle_started_at is 'Início do ciclo atual (null no primeiro): contatos e respostas anteriores ficam no histórico, mas não contam para o ciclo.';
comment on column audita.leads.no_reply_closures is 'Quantas vezes o robô encerrou o lead como "sem retorno" (1 → volta em 6 meses; 2 ou mais → 18 meses).';
comment on column audita.leads.no_reply_closed_at is 'Quando o robô encerrou o lead como "sem retorno" pela última vez.';
comment on column audita.leads.lost_kind is 'Motivo do encerramento (fase Encerrados): sem_retorno (só o robô), sem_interesse, nao_contatar, contato_errado ou outro.';
create index leads_sem_retorno on audita.leads (no_reply_closed_at) where lost_kind = 'sem_retorno';

-- "Não tem interesse" (botão de resposta). Mesmo padrão do leads_source_check da R1: todos os valores antigos + o novo.
alter table audita.lead_activities drop constraint lead_activities_outcome_check;
alter table audita.lead_activities add constraint lead_activities_outcome_check check (outcome is null or outcome in (
  'enviado', 'interesse', 'sem_resposta', 'reuniao_marcada', 'retornar_depois', 'numero_errado', 'nao_contatar', 'realizada',
  'nao_atendeu', 'sem_interesse'));

-- Tarefa diária nova do robô: "funil" (encerra os "sem retorno"), fora do silêncio
alter table audita.robot_runs drop constraint robot_runs_task_check;
alter table audita.robot_runs add constraint robot_runs_task_check check (task in (
  'pesquisador', 'fila', 'resumo', 'cadencia', 'semana', 'guardiao', 'despachante', 'funil'));

-- =====================================================================================================================
-- 2. Regras do funil (funções puras e consultas pequenas, iguais às de src/lib/prospect/fases.ts)
-- =====================================================================================================================
-- Etapas guardadas que aparecem como "Aguardando"
create or replace function audita.funil_etapa_aguardando(p_stage text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(p_stage in ('identificada', 'importado', 'qualificado', 'primeiro_contato', 'aguardando_retorno'), false);
$$;
comment on function audita.funil_etapa_aguardando(text) is 'V3 (seção 3.3): etapas da fase "Aguardando".';

-- Quando o lead encerrado "sem retorno" pode voltar: 1º encerramento → 6 meses; 2º em diante → 18 meses (decisão do
-- Diretor em 26/12/2026: no máximo 2 ciclos no ritmo de 6 meses; depois, o triplo). Meses contados no fuso de SP.
create or replace function audita.funil_volta_em(p_encerramentos integer, p_encerrado_em timestamptz)
returns timestamptz
language sql
immutable
set search_path = ''
as $$
  select case when p_encerrado_em is null then null
              else ((p_encerrado_em at time zone 'America/Sao_Paulo')
                    + case when coalesce(p_encerramentos, 0) <= 1 then interval '6 months' else interval '18 months' end)
                   at time zone 'America/Sao_Paulo' end;
$$;
comment on function audita.funil_volta_em(integer, timestamptz) is 'V3: data em que o lead encerrado sem retorno pode voltar à fila (6 meses no 1º encerramento; 18 meses do 2º em diante).';

-- O lead pode ser reaberto agora? (ativo, encerrado pelo robô como "sem retorno" e com o prazo cumprido)
create or replace function audita.funil_reaproveitavel(p_status text, p_stage text, p_lost_kind text, p_encerramentos integer,
                                                       p_encerrado_em timestamptz, p_agora timestamptz)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(p_status = 'ativo' and p_stage = 'perdido' and p_lost_kind = 'sem_retorno' and p_encerrado_em is not null
                  and audita.funil_volta_em(p_encerramentos, p_encerrado_em) <= p_agora, false);
$$;

-- Primeiro contato de saída sem resposta (WhatsApp, ligação ou e-mail) no ciclo atual: o relógio dos 21 dias
create or replace function audita.funil_aguardando_desde(p_lead uuid, p_desde timestamptz)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select min(a.occurred_at)
    from audita.lead_activities a
   where a.lead_id = p_lead
     and a.kind in ('whatsapp', 'ligacao', 'email')
     and a.outcome in ('enviado', 'sem_resposta', 'nao_atendeu')
     and a.occurred_at >= coalesce(p_desde, '-infinity'::timestamptz);
$$;

-- Alguma resposta (ou registro que impede o encerramento automático) no ciclo atual: tem interesse, reunião, "falar
-- depois", reunião realizada, sem interesse, "não contatar", contato errado — no lead ou na fila do dia
create or replace function audita.funil_respondeu(p_lead uuid, p_desde timestamptz)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (select 1 from audita.lead_activities a
                  where a.lead_id = p_lead
                    and a.outcome in ('interesse', 'reuniao_marcada', 'retornar_depois', 'realizada', 'sem_interesse', 'nao_contatar', 'numero_errado')
                    and a.occurred_at >= coalesce(p_desde, '-infinity'::timestamptz))
      or exists (select 1 from audita.daily_queue q
                  where q.lead_id = p_lead
                    and q.status in ('respondeu', 'quer_diagnostico', 'nao_contatar')
                    and coalesce(q.marked_at, q.created_at) >= coalesce(p_desde, '-infinity'::timestamptz));
$$;

-- "Só aguardando resposta": fase Aguardando, já contatado no ciclo e sem resposta. É o que sai sozinho em 21 dias e,
-- por isso, não aparece como retorno pendente (Hoje, selo e resumo das 8h). Lead nunca contatado com retorno agendado
-- continua aparecendo.
create or replace function audita.funil_so_aguardando(p_lead uuid, p_stage text, p_desde timestamptz)
returns boolean
language sql
stable
set search_path = ''
as $$
  select audita.funil_etapa_aguardando(p_stage)
     and audita.funil_aguardando_desde(p_lead, p_desde) is not null
     and not audita.funil_respondeu(p_lead, p_desde);
$$;

revoke all on function audita.funil_etapa_aguardando(text), audita.funil_volta_em(integer, timestamptz),
  audita.funil_reaproveitavel(text, text, text, integer, timestamptz, timestamptz),
  audita.funil_aguardando_desde(uuid, timestamptz), audita.funil_respondeu(uuid, timestamptz),
  audita.funil_so_aguardando(uuid, text, timestamptz) from public, anon;
grant execute on function audita.funil_etapa_aguardando(text), audita.funil_volta_em(integer, timestamptz),
  audita.funil_reaproveitavel(text, text, text, integer, timestamptz, timestamptz),
  audita.funil_aguardando_desde(uuid, timestamptz), audita.funil_respondeu(uuid, timestamptz),
  audita.funil_so_aguardando(uuid, text, timestamptz) to authenticated;

-- =====================================================================================================================
-- 3. Gatilho do lead: ciclos só pelo robô; motivo do encerramento coerente com a etapa
-- =====================================================================================================================
-- Roda depois de leads_before_write (gatilhos BEFORE em ordem alfabética), que já limpa o lost_reason fora de "perdido".
create or replace function audita.leads_funil_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_robo boolean := audita.robo_escrevendo();
begin
  if tg_op = 'INSERT' then
    if not v_robo then
      new.cycle := 1; new.cycle_started_at := null; new.no_reply_closures := 0; new.no_reply_closed_at := null;
    end if;
  elsif not v_robo
        and (new.cycle, new.cycle_started_at, new.no_reply_closures, new.no_reply_closed_at)
            is distinct from (old.cycle, old.cycle_started_at, old.no_reply_closures, old.no_reply_closed_at) then
    raise exception 'Os ciclos do funil são mantidos pelo robô' using errcode = '42501';
  end if;

  if new.stage <> 'perdido' then
    new.lost_kind := null;
  elsif new.lost_kind = 'sem_retorno' and not v_robo and (tg_op = 'INSERT' or old.lost_kind is distinct from 'sem_retorno') then
    raise exception '"Sem retorno" é marcado só pelo robô (21 dias sem resposta)' using errcode = '42501';
  elsif new.lost_kind is null
        or (tg_op = 'UPDATE' and not v_robo and old.stage = 'perdido' and new.lost_reason is distinct from old.lost_reason
            and new.lost_kind is not distinct from old.lost_kind) then
    -- Perdido marcado pela tela antiga (motivo em texto) ou pelo "não contatar": classifica pelo texto
    new.lost_kind := case when new.lost_reason ilike 'Não contatar%' then 'nao_contatar' else 'outro' end;
  end if;
  return new;
end;
$$;
create trigger leads_funil_guard before insert or update on audita.leads
  for each row execute function audita.leads_funil_guard();
revoke all on function audita.leads_funil_guard() from public, anon, authenticated;

-- =====================================================================================================================
-- 4. Robô: saída automática "Sem retorno" (tarefa diária "funil", idempotente, fora do silêncio das 20h às 7h)
-- =====================================================================================================================
-- Encerra os leads ATIVOS na fase "Aguardando" cujo primeiro contato de saída do ciclo foi há 21 dias corridos ou mais
-- (datas de São Paulo), sem nenhuma resposta registrada no ciclo e sem retorno futuro agendado. Quem respondeu, pediu
-- "depois", marcou reunião, virou proposta/cliente ou "não contatar" nunca entra aqui (não está em "Aguardando" ou
-- tem resposta registrada). Para cada um: etapa "perdido" com motivo "sem_retorno", contador de encerramentos +1,
-- anotação automática e cadência de e-mails cancelada. Rodar de novo não muda nada (o lead já saiu de "Aguardando").
create or replace function audita.robo_encerrar_sem_retorno(p_agora timestamptz default now(), p_teste boolean default false)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_local timestamp := p_agora at time zone 'America/Sao_Paulo';
  v_hoje date := (p_agora at time zone 'America/Sao_Paulo')::date;
  v_n integer := 0;
  v_ok integer;
  v_volta timestamptz;
  r record;
begin
  if p_agora is null or extract(hour from v_local) < 7 or extract(hour from v_local) >= 20 then
    return 0;
  end if;
  perform set_config('audita.robo', 'sim', true);
  for r in
    select l.id, x.desde
      from audita.leads l
      cross join lateral (select audita.funil_aguardando_desde(l.id, greatest(l.cycle_started_at, l.no_reply_closed_at)) as desde) x
     where l.status = 'ativo'
       and audita.funil_etapa_aguardando(l.stage)
       and (coalesce(p_teste, false) or not l.is_test)
       and x.desde is not null
       and v_hoje - (x.desde at time zone 'America/Sao_Paulo')::date >= 21
       and (l.next_action_at is null or l.next_action_at <= p_agora)
       and not audita.funil_respondeu(l.id, greatest(l.cycle_started_at, l.no_reply_closed_at))
     order by x.desde
  loop
    update audita.leads
       set stage = 'perdido', lost_kind = 'sem_retorno',
           lost_reason = format('Sem retorno: 21 dias sem resposta depois do contato de %s',
                                to_char(r.desde at time zone 'America/Sao_Paulo', 'DD/MM/YYYY')),
           no_reply_closures = no_reply_closures + 1, no_reply_closed_at = p_agora,
           next_action_at = null, next_action_note = null
     where id = r.id and status = 'ativo' and audita.funil_etapa_aguardando(stage)
    returning audita.funil_volta_em(no_reply_closures, no_reply_closed_at) into v_volta;
    get diagnostics v_ok = row_count;
    continue when v_ok = 0;
    insert into audita.lead_activities (lead_id, kind, note)
    values (r.id, 'anotacao', format('Encerrado sem retorno após 21 dias (robô). Pode voltar à fila a partir de %s.',
                                     to_char(v_volta at time zone 'America/Sao_Paulo', 'DD/MM/YYYY')));
    update audita.email_cadence
       set status = 'cancelado', cancel_reason = 'Encerrado sem retorno', updated_at = now()
     where lead_id = r.id and status = 'programado';
    v_n := v_n + 1;
  end loop;
  perform set_config('audita.robo', '', true);
  return v_n;
end;
$$;
comment on function audita.robo_encerrar_sem_retorno(timestamptz, boolean) is 'V3: encerra como "Sem retorno" os leads aguardando há 21 dias corridos sem resposta (robô, tarefa diária "funil").';

-- =====================================================================================================================
-- 5. Robô: reaproveitamento (a empresa volta à fila depois do prazo, reabrindo o mesmo lead)
-- =====================================================================================================================
-- 5.1 Pesquisador: a raiz cujos leads estão todos encerrados "sem retorno" e com o prazo cumprido volta a ser
-- pesquisável (a pesquisa vencida, de mais de 120 dias, é refeita). Demais regras e desempenho iguais à R1.
create or replace function audita.robo_candidatos_pesquisa(p_qtd integer default 20)
returns table (cnpj text, email text, dominio text, empresa text, tentativas integer)
language sql
stable
security definer
set search_path = ''
as $$
  with dom as materialized (
    select split_part(lower(p.email), '@', 2) as d, count(distinct left(p.cnpj, 8)) as n
      from audita.prospect_portfolio p
     where p.email is not null
     group by 1
  ),
  pesq_raiz as materialized (
    select left(r2.cnpj, 8) as raiz, count(*) as n, min(r2.cnpj) as um
      from audita.prospect_research r2
     group by 1
  ),
  pesq_dom as materialized (
    select split_part(lower(p2.email), '@', 2) as d, count(*) as n, min(r2.cnpj) as um
      from audita.prospect_research r2
      join audita.prospect_portfolio p2 on p2.cnpj = r2.cnpj
     where p2.email is not null
     group by 1
  ),
  -- Raízes com lead que NÃO pode voltar agora (em andamento, cliente, perdido por outro motivo ou ainda no prazo)
  raiz_bloqueada as materialized (
    select distinct left(l.cnpj, 8) as raiz
      from audita.leads l
     where l.cnpj is not null
       and not audita.funil_reaproveitavel(l.status, l.stage, l.lost_kind, l.no_reply_closures, l.no_reply_closed_at, now())
  ),
  cand as materialized (
    select p.cnpj, lower(p.email) as email, split_part(lower(p.email), '@', 2) as dominio,
           coalesce(nullif(btrim(p.trade_name), ''), p.legal_name) as empresa, p.group_code, p.score
      from audita.prospect_portfolio p
      join dom on dom.d = split_part(lower(p.email), '@', 2) and dom.n < 3
     where p.group_code in ('quente', 'morno')
       and p.own_email
       and audita.email_dominio_proprio(p.email)
  ),
  base as (
    select p.cnpj, p.email, p.dominio, p.empresa, coalesce(r.attempts, 0) as tentativas,
           (r.cnpj is not null) as pesquisada, case p.group_code when 'quente' then 0 else 1 end as grupo, p.score
      from cand p
      left join audita.prospect_research r on r.cnpj = p.cnpj
      left join pesq_raiz pr on pr.raiz = left(p.cnpj, 8)
      left join pesq_dom pd on pd.d = p.dominio
      left join raiz_bloqueada rb on rb.raiz = left(p.cnpj, 8)
     where rb.raiz is null
       and not exists (select 1 from audita.clients c where length(c.tax_id) = 14 and left(c.tax_id, 8) = left(p.cnpj, 8))
       and not exists (select 1 from audita.contact_suppressions s
                        where (s.cnpj is not null and left(s.cnpj, 8) = left(p.cnpj, 8)) or s.email = p.email)
       and not exists (select 1 from audita.prospect_contact_marks m where m.kind = 'email' and m.value = p.email)
       and not (pr.raiz is not null and (pr.n > 1 or pr.um <> p.cnpj))
       and not (pd.d is not null and (pd.n > 1 or pd.um <> p.cnpj))
       and (r.cnpj is null
            or (r.status = 'erro' and r.attempts < 3 and r.researched_at < now() - interval '20 hours')
            or (r.status <> 'erro' and r.researched_at < now() - interval '120 days'))
  ),
  por_raiz as (
    select b.*, row_number() over (partition by left(b.cnpj, 8) order by b.pesquisada, b.grupo, b.score desc, b.cnpj) as rn from base b
  ),
  por_dominio as (
    select x.*, row_number() over (partition by x.dominio order by x.pesquisada, x.grupo, x.score desc, x.cnpj) as rd
      from por_raiz x where x.rn = 1
  )
  select d.cnpj, d.email, d.dominio, d.empresa, d.tentativas
    from por_dominio d
   where d.rd = 1
   order by d.pesquisada, d.grupo, d.score desc, d.cnpj
   limit least(greatest(coalesce(p_qtd, 20), 1), 200);
$$;

-- 5.2 Candidatos da fila: mesma regra da R1, mas a raiz cujos leads saíram todos "sem retorno" e já cumpriram o prazo
-- volta a ser candidata (e o número que está nesses leads não a exclui). "Não contatar", cliente e perdido por outro
-- motivo continuam fora para sempre.
create or replace function audita.robo_fila_candidatos()
returns table (
  cnpj text, niche_id uuid, niche_code text, segment text, group_code text, score smallint, reasons text[], city text,
  legal_name text, trade_name text, whatsapp text, whatsapp_mobile boolean, evidence_url text, researched_at timestamptz,
  email text, service_codes text[]
)
language sql
stable
security definer
set search_path = ''
as $$
  with num as (
    select r.whatsapp, count(distinct left(r.cnpj, 8)) as n
      from audita.prospect_research r where r.status = 'encontrado' group by 1
  ),
  compartilhado as (
    select p.phone from audita.prospect_portfolio p where p.phone is not null and p.phone_shared >= 5
    union
    select m.value from audita.prospect_contact_marks m where m.kind = 'phone'
  ),
  lead_ok as materialized (
    select l.id, l.cnpj, left(l.cnpj, 8) as raiz,
           regexp_replace(coalesce(l.whatsapp_confirmed, ''), '\D', '', 'g') as wa,
           regexp_replace(coalesce(l.phone_confirmed, ''), '\D', '', 'g') as tel,
           audita.funil_reaproveitavel(l.status, l.stage, l.lost_kind, l.no_reply_closures, l.no_reply_closed_at, now()) as volta
      from audita.leads l
  ),
  base as (
    select r.cnpj, p.niche_id, n.code as niche_code,
           case n.code when 'industria' then 'Indústria' when 'construcao' then 'Construção' when 'atacado_logistica' then 'Logística'
                       when 'oficinas' then 'Oficina' when 'combustiveis' then 'Posto' when 'residuos' then 'Resíduos'
                       else left(n.name, 60) end as segment,
           p.group_code, p.score, p.reasons, left(p.municipality, 80) as city, p.legal_name, p.trade_name, r.whatsapp,
           r.whatsapp_mobile, r.evidence_url, r.researched_at,
           case when r.email_found is not null and audita.email_dominio_proprio(r.email_found) then r.email_found
                when p.own_email and audita.email_dominio_proprio(p.email) and lower(p.email) ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then lower(p.email) end as email,
           n.service_codes
      from audita.prospect_research r
      join audita.prospect_portfolio p on p.cnpj = r.cnpj
      join audita.prospect_niches n on n.id = p.niche_id
     where r.status = 'encontrado'
       and p.group_code in ('quente', 'morno')
       -- Lead na mesma raiz que não pode voltar agora: fora
       and not exists (select 1 from lead_ok l where l.raiz = left(r.cnpj, 8) and not l.volta)
       -- Número já usado em outro lead (salvo o próprio lead que vai voltar)
       and not exists (select 1 from lead_ok l
                        where (l.wa in (r.whatsapp, substr(r.whatsapp, 3)) or l.tel in (r.whatsapp, substr(r.whatsapp, 3)))
                          and not (l.volta and l.raiz = left(r.cnpj, 8)))
       and not exists (select 1 from audita.clients c where length(c.tax_id) = 14 and left(c.tax_id, 8) = left(r.cnpj, 8))
       and not exists (select 1 from audita.contact_suppressions s
                        where (s.cnpj is not null and left(s.cnpj, 8) = left(r.cnpj, 8))
                           or s.phone in (r.whatsapp, substr(r.whatsapp, 3))
                           or (p.email is not null and s.email = lower(p.email))
                           or (r.email_found is not null and s.email = r.email_found))
       and not exists (select 1 from num where num.whatsapp = r.whatsapp and num.n >= 2)
       and not exists (select 1 from compartilhado c where c.phone = substr(r.whatsapp, 3))
  ),
  por_raiz as (
    select b.*, row_number() over (partition by left(b.cnpj, 8)
                                   order by case b.group_code when 'quente' then 0 else 1 end, b.score desc, b.cnpj) as rn
      from base b
  ),
  por_numero as (
    select x.*, row_number() over (partition by x.whatsapp
                                   order by case x.group_code when 'quente' then 0 else 1 end, x.score desc, x.cnpj) as rw
      from por_raiz x where x.rn = 1
  )
  select y.cnpj, y.niche_id, y.niche_code, y.segment, y.group_code, y.score, y.reasons, y.city, y.legal_name, y.trade_name,
         y.whatsapp, y.whatsapp_mobile, y.evidence_url, y.researched_at, y.email, y.service_codes
    from por_numero y where y.rw = 1;
$$;

-- 5.3 Fila do dia: igual à R1; quando a empresa já tem lead encerrado "sem retorno" com o prazo cumprido, o MESMO lead
-- é reaberto (ciclo +1, etapa volta ao início, histórico preservado, anotação "Voltou ao funil") em vez de criar outro.
create or replace function audita.robo_montar_fila(p_dia date, p_qtd integer default 20, p_teste boolean default false)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_qtd integer := least(greatest(coalesce(p_qtd, 20), 1), 20);
  v_ja integer;
  v_pos integer;
  v_novos integer := 0;
  v_dono uuid;
  v_lead uuid;
  v_reabrir uuid;
  v_ciclo integer;
  v_saiu timestamptz;
  v_cnpj text;
  r record;
begin
  if p_dia is null or not audita.dia_util(p_dia) then
    return 0;
  end if;
  select count(*), coalesce(max(q.position), 0) into v_ja, v_pos from audita.daily_queue q where q.day = p_dia;
  if v_ja >= v_qtd then
    return v_ja;
  end if;
  -- Responsável pelos leads do robô: o Diretor (usuário mestre)
  select u.user_id into v_dono from audita.app_users u
   where u.status = 'active' and u.role = 'admin' and (u.is_master or (coalesce(p_teste, false) and u.is_test and u.is_test_master))
   order by u.is_master desc limit 1;

  perform set_config('audita.robo', 'sim', true);
  for r in
    with ja_hoje as (
      select l.niche_id, count(*) as n from audita.daily_queue q join audita.leads l on l.id = q.lead_id where q.day = p_dia group by 1
    ),
    c as (
      select f.*, row_number() over (partition by f.niche_id order by case f.group_code when 'quente' then 0 else 1 end, f.score desc, f.cnpj) as rn
        from audita.robo_fila_candidatos() f
    )
    select c.* from c left join ja_hoje j on j.niche_id = c.niche_id
     where c.rn + coalesce(j.n, 0) <= 5
     order by case c.group_code when 'quente' then 0 else 1 end, c.score desc, c.cnpj
     limit v_qtd - v_ja
  loop
    begin
      v_lead := null;
      v_reabrir := null;
      -- Mesma empresa (raiz) com lead que não pode voltar, ou número já em outro lead: pula
      if exists (select 1 from audita.leads l
                  where left(l.cnpj, 8) = left(r.cnpj, 8)
                    and not audita.funil_reaproveitavel(l.status, l.stage, l.lost_kind, l.no_reply_closures, l.no_reply_closed_at, now()))
         or exists (select 1 from audita.leads l
                     where regexp_replace(coalesce(l.whatsapp_confirmed, ''), '\D', '', 'g') = substr(r.whatsapp, 3)
                       and not (left(l.cnpj, 8) = left(r.cnpj, 8)
                                and audita.funil_reaproveitavel(l.status, l.stage, l.lost_kind, l.no_reply_closures, l.no_reply_closed_at, now()))) then
        continue;
      end if;
      select l.id into v_reabrir from audita.leads l
       where left(l.cnpj, 8) = left(r.cnpj, 8)
       order by (l.cnpj = r.cnpj) desc, l.no_reply_closed_at desc nulls last
       limit 1;

      if v_reabrir is not null then
        -- Reabre o mesmo lead: novo ciclo, etapa do início, sem retorno pendente; contatos confirmados preservados
        select l.no_reply_closed_at into v_saiu from audita.leads l where l.id = v_reabrir;
        update audita.leads
           set stage = 'importado', lost_reason = null, lost_kind = null,
               cycle = cycle + 1, cycle_started_at = now(),
               next_action_at = null, next_action_note = null,
               whatsapp_confirmed = coalesce(whatsapp_confirmed, substr(r.whatsapp, 3)),
               email_confirmed = coalesce(email_confirmed, r.email)
         where id = v_reabrir
           and audita.funil_reaproveitavel(status, stage, lost_kind, no_reply_closures, no_reply_closed_at, now())
        returning id, cycle, cnpj into v_lead, v_ciclo, v_cnpj;
        if v_lead is null then
          continue;
        end if;
        insert into audita.lead_activities (lead_id, kind, note)
        values (v_lead, 'anotacao', format('Voltou ao funil pelo robô (ciclo %s): tinha saído sem retorno em %s. WhatsApp publicado em %s. Histórico preservado.',
                v_ciclo, to_char(v_saiu at time zone 'America/Sao_Paulo', 'DD/MM/YYYY'), r.evidence_url));
      else
        insert into audita.leads (cnpj, legal_name, trade_name, cnae_main, size_code, ibge_code, niche_id, stage, score_detail,
                                  owner_id, source, source_publication, whatsapp_confirmed, email_confirmed, is_test)
        select e.cnpj, e.legal_name, e.trade_name, e.cnae_main, e.size_code, e.ibge_code, r.niche_id, 'importado',
               jsonb_build_object(
                 'items', '[]'::jsonb,
                 'portfolio', jsonb_build_object('group', r.group_code, 'score', r.score, 'at', now()),
                 'origem', jsonb_build_object('tipo', 'robo_site', 'descricao', 'robô — site da empresa',
                                              'evidencia', r.evidence_url, 'pesquisado_em', r.researched_at)),
               v_dono, 'robo_site', e.publication, substr(r.whatsapp, 3), r.email, coalesce(p_teste, false)
          from audita.cnpj_establishments e where e.cnpj = r.cnpj
        returning id, cnpj into v_lead, v_cnpj;
        if v_lead is null then
          continue; -- a empresa saiu da base pública desde a pesquisa
        end if;
        insert into audita.lead_activities (lead_id, kind, note)
        values (v_lead, 'anotacao', format('Robô — site da empresa: WhatsApp (%s) %s publicado em %s (pesquisa de %s).',
                substr(r.whatsapp, 3, 2),
                case when length(r.whatsapp) = 13 then substr(r.whatsapp, 5, 5) || '-' || substr(r.whatsapp, 10)
                     else substr(r.whatsapp, 5, 4) || '-' || substr(r.whatsapp, 9) end,
                r.evidence_url, to_char(r.researched_at at time zone 'America/Sao_Paulo', 'DD/MM/YYYY')));
      end if;
      v_pos := v_pos + 1;
      -- O CNPJ da fila é o do lead (o "não contatar" marcado na fila alcança exatamente esse lead)
      insert into audita.daily_queue (day, position, lead_id, cnpj, legal_name, trade_name, niche_code, segment, city, reason,
                                      reasons, group_code, score, whatsapp, whatsapp_mobile, evidence_url, is_test)
      values (p_dia, v_pos, v_lead, coalesce(v_cnpj, r.cnpj), r.legal_name, r.trade_name, r.niche_code, r.segment, r.city,
              left(r.segment || ' · ' || r.city, 120), coalesce(r.reasons, '{}'), r.group_code, r.score, r.whatsapp,
              coalesce(r.whatsapp_mobile, false), r.evidence_url, coalesce(p_teste, false));
      v_novos := v_novos + 1;
    exception when unique_violation or check_violation then
      -- outra execução incluiu a empresa, ou ela entrou em "não contatar" agora: segue para a próxima
      null;
    end;
  end loop;
  perform set_config('audita.robo', '', true);
  return v_ja + v_novos;
end;
$$;

-- =====================================================================================================================
-- 6. Resumo das 8h: "retornos" só com o que precisa do Diretor (os que só aguardam resposta são automáticos)
-- =====================================================================================================================
create or replace function audita.robo_resumo_do_dia(p_usuario uuid, p_dia date, p_teste boolean default false)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  u audita.app_users;
  v_ini timestamptz := audita.sp_hora(p_dia, 0);
  v_fim timestamptz := audita.sp_hora(p_dia + 1, 0);
  v_mestre boolean;
  v_teste boolean := coalesce(p_teste, false);
begin
  select * into u from audita.app_users x where x.user_id = p_usuario and x.status = 'active';
  if u.user_id is null then
    return null;
  end if;
  v_mestre := u.role = 'admin' and (u.is_master or u.is_comaster or (u.is_test and u.is_test_master));
  return jsonb_build_object(
    'primeiro_nome', split_part(regexp_replace(btrim(u.full_name), '^\[TESTE\]\s*', ''), ' ', 1),
    'dia', p_dia,
    'dia_util', audita.dia_util(p_dia),
    'dia_semana', extract(isodow from p_dia)::integer,
    'feriado', (select f.nome from audita.feriados_nacionais(extract(year from p_dia)::integer) f where f.dia = p_dia limit 1),
    'proximo_dia_util', audita.proximo_dia_util(p_dia + 1),
    'fila_total', (select count(*) from audita.daily_queue q where q.day = p_dia and (v_teste or not q.is_test)),
    'contatos_prontos', (select count(*) from audita.daily_queue q where q.day = p_dia and q.status = 'pendente' and (v_teste or not q.is_test)),
    'retornos', (select count(*) from audita.leads l
                  where l.status = 'ativo' and l.next_action_at < v_fim and l.stage <> 'perdido' and (v_teste or not l.is_test)
                    and not audita.funil_so_aguardando(l.id, l.stage, greatest(l.cycle_started_at, l.no_reply_closed_at))),
    'retornos_atrasados', (select count(*) from audita.leads l
                  where l.status = 'ativo' and l.next_action_at < v_ini and l.stage <> 'perdido' and (v_teste or not l.is_test)
                    and not audita.funil_so_aguardando(l.id, l.stage, greatest(l.cycle_started_at, l.no_reply_closed_at))),
    'aprovacoes', case when v_mestre then (select count(*) from audita.message_templates t where t.status = 'aguardando_aprovacao' and (v_teste or not t.is_test)) else 0 end,
    'rascunhos', case when v_mestre then (select count(*) from audita.library_revisions r where r.status = 'rascunho') else 0 end,
    'lembretes', (select count(*) from audita.reminders m where m.user_id = p_usuario and m.status = 'ativo' and m.done_at is null and m.due_on <= p_dia),
    'alertas', (select count(*) from audita.notifications n where n.user_id = p_usuario and n.kind = 'guardiao_acao' and n.read_at is null and n.created_at > now() - interval '7 days'),
    'demandas', (select count(*) from audita.demands d where d.status not in ('encerrada', 'nao_viavel', 'cancelada') and d.due_on < p_dia and (v_teste or not d.is_test)),
    'propostas', (select count(*) from audita.quote_revisions r join audita.quotes q on q.id = r.quote_id
                   where r.status = 'emitida' and q.status = 'emitida' and r.valid_until <= p_dia + 7 and (v_teste or not r.is_test))
  );
end;
$$;

revoke all on function audita.robo_encerrar_sem_retorno(timestamptz, boolean), audita.robo_candidatos_pesquisa(integer),
  audita.robo_fila_candidatos(), audita.robo_montar_fila(date, integer, boolean), audita.robo_resumo_do_dia(uuid, date, boolean)
  from public, anon, authenticated;
grant execute on function audita.robo_encerrar_sem_retorno(timestamptz, boolean), audita.robo_candidatos_pesquisa(integer),
  audita.robo_montar_fila(date, integer, boolean), audita.robo_resumo_do_dia(uuid, date, boolean)
  to audita_robo;

-- =====================================================================================================================
-- 7. App (sessão do usuário, RLS de quem opera): "Alguém respondeu?", retornos e situação do ciclo
-- =====================================================================================================================
-- 7.1 Registrar a resposta em um toque. SECURITY INVOKER: valem a RLS e as permissões de quem registra.
--   interesse      → fase Conversando; retorno no próximo dia útil às 9h para combinar o diagnóstico
--   diagnostico    → fase Diagnóstico (reunião marcada) na data e hora escolhidas
--   depois         → fase Conversando; retorno na data escolhida (aparece em Retornos e no resumo das 8h nesse dia)
--   sem_interesse  → Encerrados (motivo sem_interesse); nunca volta sozinho
--   nao_contatar   → "não contatar" (empresa e número) e Encerrados; nunca volta
--   contato_errado → Encerrados (motivo contato_errado); nunca volta sozinho
-- Um lead encerrado "sem retorno" que responde depois volta para a fase certa pelo mesmo botão.
create or replace function audita.funil_resposta(p_lead uuid, p_tipo text, p_quando timestamptz default null, p_nota text default null)
returns table (etapa text, proximo_em timestamptz, motivo text)
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  l audita.leads;
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_nota text := nullif(btrim(left(coalesce(p_nota, ''), 500)), '');
  v_aberto boolean;
  v_fila text;
  v_de text[];
begin
  if not audita.can_operate() then
    raise exception 'Acesso não autorizado' using errcode = '42501';
  end if;
  if p_tipo is null or p_tipo not in ('interesse', 'diagnostico', 'depois', 'sem_interesse', 'nao_contatar', 'contato_errado') then
    raise exception 'Resposta inválida' using errcode = '22023';
  end if;
  select * into l from audita.leads x where x.id = p_lead for update;
  if l.id is null or l.status <> 'ativo' then
    raise exception 'Lead não encontrado' using errcode = 'P0002';
  end if;
  if l.stage = 'cliente' then
    raise exception 'Esta empresa já é cliente' using errcode = '22023';
  end if;
  if audita.is_suppressed(l.cnpj, coalesce(l.whatsapp_confirmed, l.phone_confirmed), l.email_confirmed) then
    raise exception 'Empresa na lista "não contatar": contato bloqueado' using errcode = '23514';
  end if;
  -- "Aguardando" ou encerrado: a resposta reabre a conversa
  v_aberto := audita.funil_etapa_aguardando(l.stage) or l.stage = 'perdido';

  if p_tipo = 'diagnostico' and (p_quando is null or p_quando < now() - interval '12 hours' or p_quando > now() + interval '1 year') then
    raise exception 'Escolha a data e a hora do diagnóstico' using errcode = '22023';
  end if;
  if p_tipo = 'depois' and (p_quando is null or (p_quando at time zone 'America/Sao_Paulo')::date <= v_hoje or p_quando > now() + interval '2 years') then
    raise exception 'Escolha uma data a partir de amanhã' using errcode = '22023';
  end if;

  if p_tipo = 'interesse' then
    insert into audita.lead_activities (lead_id, kind, outcome, note)
    values (l.id, 'anotacao', 'interesse', coalesce(v_nota, 'Respondeu: tem interesse (registrado em "Alguém respondeu?").'));
    update audita.leads
       set stage = case when v_aberto then 'negociacao' else stage end,
           next_action_at = audita.sp_hora(audita.somar_dias_uteis(v_hoje, 1), 9),
           next_action_note = 'Responder e combinar o diagnóstico gratuito'
     where id = l.id;
    v_fila := 'respondeu';
  elsif p_tipo = 'diagnostico' then
    insert into audita.lead_activities (lead_id, kind, outcome, note)
    values (l.id, 'anotacao', 'reuniao_marcada',
            coalesce(v_nota, format('Diagnóstico gratuito marcado para %s (registrado em "Alguém respondeu?").',
                                    to_char(p_quando at time zone 'America/Sao_Paulo', 'DD/MM/YYYY "às" HH24"h"MI'))));
    update audita.leads
       set stage = case when v_aberto or stage = 'negociacao' then 'reuniao' else stage end,
           next_action_at = p_quando, next_action_note = 'Diagnóstico gratuito'
     where id = l.id;
    v_fila := 'quer_diagnostico';
  elsif p_tipo = 'depois' then
    insert into audita.lead_activities (lead_id, kind, outcome, note)
    values (l.id, 'anotacao', 'retornar_depois',
            coalesce(v_nota, format('Pediu para falar depois: retorno em %s.', to_char(p_quando at time zone 'America/Sao_Paulo', 'DD/MM/YYYY'))));
    update audita.leads
       set stage = case when v_aberto then 'negociacao' else stage end,
           next_action_at = p_quando, next_action_note = 'Falar depois (a empresa pediu)'
     where id = l.id;
    v_fila := 'respondeu';
  elsif p_tipo = 'sem_interesse' then
    insert into audita.lead_activities (lead_id, kind, outcome, note)
    values (l.id, 'anotacao', 'sem_interesse', coalesce(v_nota, 'Respondeu que não tem interesse.'));
    update audita.leads
       set stage = 'perdido', lost_kind = 'sem_interesse', lost_reason = 'Sem interesse: respondeu que não tem interesse',
           next_action_at = null, next_action_note = null
     where id = l.id;
    v_fila := 'respondeu';
  elsif p_tipo = 'nao_contatar' then
    -- O gatilho do contato coloca o CNPJ em "não contatar" (e o lead sai do funil); aqui entram também o número e,
    -- sem CNPJ, o e-mail
    insert into audita.lead_activities (lead_id, kind, outcome, note)
    values (l.id, 'anotacao', 'nao_contatar', coalesce(v_nota, 'Pediu para não ser contatado (registrado em "Alguém respondeu?").'));
    if coalesce(l.whatsapp_confirmed, l.phone_confirmed) is not null or (l.cnpj is null and l.email_confirmed is not null) then
      insert into audita.contact_suppressions (phone, email, reason, is_test)
      values (coalesce(l.whatsapp_confirmed, l.phone_confirmed), case when l.cnpj is null then lower(l.email_confirmed) end,
              'Pediu para não ser contatado ("Alguém respondeu?" em ' || to_char(v_hoje, 'DD/MM/YYYY') || ')', l.is_test);
    end if;
    update audita.leads
       set stage = 'perdido', lost_kind = 'nao_contatar', lost_reason = 'Não contatar: pediu para não ser contatado',
           next_action_at = null, next_action_note = null
     where id = l.id and lost_kind is distinct from 'nao_contatar';
    v_fila := 'nao_contatar';
  else -- contato_errado
    insert into audita.lead_activities (lead_id, kind, outcome, note)
    values (l.id, 'anotacao', 'numero_errado', coalesce(v_nota, 'Contato errado: o número não é desta empresa.'));
    update audita.leads
       set stage = 'perdido', lost_kind = 'contato_errado', lost_reason = 'Contato errado: o número não é desta empresa',
           next_action_at = null, next_action_note = null
     where id = l.id;
    v_fila := null;
  end if;

  -- A fila do dia acompanha (o painel e o resumo da semana contam a resposta uma vez só, por lead)
  if v_fila is not null then
    v_de := case v_fila when 'respondeu' then array['enviado'] when 'quer_diagnostico' then array['enviado', 'respondeu']
                        else array['enviado', 'respondeu'] end;
    update audita.daily_queue q set status = v_fila
     where q.id = (select x.id from audita.daily_queue x where x.lead_id = l.id and x.status = any (v_de) order by x.day desc limit 1);
  end if;

  return query select x.stage, x.next_action_at, x.lost_kind from audita.leads x where x.id = l.id;
end;
$$;
comment on function audita.funil_resposta(uuid, text, timestamptz, text) is 'V3 "Alguém respondeu?": registra a resposta do lead em um toque (RLS de quem registra).';

-- 7.2 Retornos que precisam do usuário até p_ate: tudo com retorno vencido, MENOS quem só aguarda resposta (fase
-- Aguardando sem resposta no ciclo — sai sozinho em 21 dias). Mesma regra do resumo das 8h e do selo.
create or replace function audita.funil_retornos(p_ate timestamptz, p_teste boolean default false)
returns table (id uuid, legal_name text, trade_name text, stage text, next_action_at timestamptz, next_action_note text,
               phone_confirmed text, whatsapp_confirmed text, is_test boolean)
language sql
stable
security invoker
set search_path = ''
as $$
  select l.id, l.legal_name, l.trade_name, l.stage, l.next_action_at, l.next_action_note, l.phone_confirmed, l.whatsapp_confirmed, l.is_test
    from audita.leads l
   where l.status = 'ativo'
     and l.next_action_at is not null and l.next_action_at < p_ate
     and l.stage <> 'perdido'
     and (coalesce(p_teste, false) or not l.is_test)
     and not audita.funil_so_aguardando(l.id, l.stage, greatest(l.cycle_started_at, l.no_reply_closed_at))
   order by l.next_action_at, l.id
   limit 500;
$$;

-- 7.3 Situação do ciclo dos leads informados (cartões do funil e ficha): desde quando aguarda e se já respondeu
create or replace function audita.funil_ciclo(p_ids uuid[])
returns table (lead_id uuid, aguardando_desde timestamptz, respondeu boolean)
language sql
stable
security invoker
set search_path = ''
as $$
  select l.id, audita.funil_aguardando_desde(l.id, greatest(l.cycle_started_at, l.no_reply_closed_at)), audita.funil_respondeu(l.id, greatest(l.cycle_started_at, l.no_reply_closed_at))
    from audita.leads l
   where l.id = any (p_ids[1:1000]);
$$;

-- 7.4 "Alguém respondeu?": busca por nome, telefone (4 dígitos ou mais) ou cidade. Sem termo: os últimos contatados que
-- aguardam resposta (para registrar em 2 toques a partir do Hoje). Clientes ficam de fora.
create or replace function audita.funil_buscar(p_termo text default null, p_limite integer default 8, p_teste boolean default false)
returns table (id uuid, legal_name text, trade_name text, stage text, lost_kind text, cidade text, whatsapp_confirmed text,
               phone_confirmed text, aguardando_desde timestamptz, respondeu boolean, next_action_at timestamptz,
               next_action_note text, last_activity_at timestamptz, cycle smallint, no_reply_closures smallint,
               no_reply_closed_at timestamptz, is_test boolean)
language sql
stable
security invoker
set search_path = ''
as $$
  with t as (
    select audita.normalize_text(left(coalesce(p_termo, ''), 80)) as termo,
           regexp_replace(coalesce(p_termo, ''), '\D', '', 'g') as dig
  ),
  base as (
    select l.*, m.name as cidade,
           audita.funil_aguardando_desde(l.id, greatest(l.cycle_started_at, l.no_reply_closed_at)) as desde,
           audita.funil_respondeu(l.id, greatest(l.cycle_started_at, l.no_reply_closed_at)) as resp
      from audita.leads l
      left join audita.ibge_municipalities m on m.ibge_code = l.ibge_code
      cross join t
     where l.status = 'ativo' and l.stage <> 'cliente'
       and (coalesce(p_teste, false) or not l.is_test)
       and (case
              when t.termo is null then audita.funil_etapa_aguardando(l.stage)
              else l.search_text like '%' || t.termo || '%'
                   or audita.normalize_text(m.name) like '%' || t.termo || '%'
                   or (length(t.dig) >= 4 and (regexp_replace(coalesce(l.whatsapp_confirmed, ''), '\D', '', 'g') like '%' || t.dig || '%'
                                               or regexp_replace(coalesce(l.phone_confirmed, ''), '\D', '', 'g') like '%' || t.dig || '%'))
            end)
  )
  select b.id, b.legal_name, b.trade_name, b.stage, b.lost_kind, b.cidade, b.whatsapp_confirmed, b.phone_confirmed, b.desde, b.resp,
         b.next_action_at, b.next_action_note, b.last_activity_at, b.cycle, b.no_reply_closures, b.no_reply_closed_at, b.is_test
    from base b, t
   where t.termo is not null or b.desde is not null
   order by (b.stage = 'perdido'), (audita.funil_etapa_aguardando(b.stage) and b.desde is not null) desc,
            b.desde desc nulls last, b.last_activity_at desc nulls last, b.id
   limit least(greatest(coalesce(p_limite, 8), 1), 30);
$$;

revoke all on function audita.funil_resposta(uuid, text, timestamptz, text), audita.funil_retornos(timestamptz, boolean),
  audita.funil_ciclo(uuid[]), audita.funil_buscar(text, integer, boolean) from public, anon;
grant execute on function audita.funil_resposta(uuid, text, timestamptz, text), audita.funil_retornos(timestamptz, boolean),
  audita.funil_ciclo(uuid[]), audita.funil_buscar(text, integer, boolean) to authenticated;

-- =====================================================================================================================
-- 8. Tela Hoje: "Respondeu" e "Quer diagnóstico" levam à fase Conversando
-- =====================================================================================================================
-- Igual à R1, com duas mudanças: (1) "respondeu"/"quer_diagnostico" também valem direto do contato pendente ou pulado
-- (registram o WhatsApp enviado antes, como se o usuário tivesse tocado "Enviei"); (2) o lead que respondeu sai de
-- "Aguardando" para "Conversando" (etapa negociacao), para não ser encerrado nem sumir dos retornos.
create or replace function audita.hoje_marcar(p_item uuid, p_situacao text)
returns table (situacao text, proximo uuid, feitos integer, total integer)
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  q audita.daily_queue;
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_modelo text;
  v_enviar boolean;
begin
  if not audita.can_operate() then
    raise exception 'Acesso não autorizado' using errcode = '42501';
  end if;
  if p_situacao is null or p_situacao not in ('enviado', 'sem_whatsapp', 'pulado', 'nao_contatar', 'respondeu', 'quer_diagnostico') then
    raise exception 'Resultado inválido' using errcode = '22023';
  end if;
  select * into q from audita.daily_queue x where x.id = p_item for update;
  if q.id is null then
    raise exception 'Contato não encontrado' using errcode = 'P0002';
  end if;

  -- Respondeu na hora: primeiro o "Enviei" (o WhatsApp foi enviado), depois a resposta
  v_enviar := p_situacao = 'enviado' or (p_situacao in ('respondeu', 'quer_diagnostico') and q.status in ('pendente', 'pulado'));
  if v_enviar then
    select 'whatsapp_diagnostico_v' || t.version into v_modelo
      from audita.message_templates t where t.code = 'whatsapp_diagnostico' and t.status = 'aprovado';
    v_modelo := coalesce(v_modelo, 'whatsapp_padrao_diretor');
    -- O texto usado (aprovado ou o padrão do Diretor) fica registrado no contato do lead
    update audita.daily_queue set status = 'enviado' where id = q.id;
    insert into audita.lead_activities (lead_id, kind, outcome, template_code)
    values (q.lead_id, 'whatsapp', 'enviado', v_modelo);
    update audita.leads set next_action_at = audita.sp_hora(audita.somar_dias_uteis(v_hoje, 2), 9),
                            next_action_note = 'Cobrar resposta da mensagem'
     where id = q.lead_id;
    update audita.leads set stage = 'aguardando_retorno' where id = q.lead_id and stage = 'primeiro_contato';
  end if;
  if p_situacao <> 'enviado' then
    update audita.daily_queue set status = p_situacao where id = q.id;
  end if;

  if p_situacao = 'sem_whatsapp' then
    insert into audita.lead_activities (lead_id, kind, note)
    values (q.lead_id, 'anotacao', 'O número publicado no site não tem WhatsApp (marcado na tela Hoje).');
    update audita.leads set whatsapp_confirmed = null where id = q.lead_id;
  elsif p_situacao = 'nao_contatar' then
    insert into audita.contact_suppressions (cnpj, phone, reason, is_test)
    values (q.cnpj, substr(q.whatsapp, 3), 'Marcado "não contatar" na tela Hoje em ' || to_char(v_hoje, 'DD/MM/YYYY'), q.is_test);
  elsif p_situacao = 'respondeu' then
    insert into audita.lead_activities (lead_id, kind, note)
    values (q.lead_id, 'anotacao', 'Respondeu ao WhatsApp (marcado na tela Hoje).');
    update audita.leads set next_action_at = audita.sp_hora(audita.somar_dias_uteis(v_hoje, 1), 9),
                            next_action_note = 'Responder e entender a necessidade',
                            stage = case when audita.funil_etapa_aguardando(stage) then 'negociacao' else stage end
     where id = q.lead_id;
  elsif p_situacao = 'quer_diagnostico' then
    insert into audita.lead_activities (lead_id, kind, outcome, note)
    values (q.lead_id, 'whatsapp', 'interesse', 'Quer o diagnóstico gratuito de 30 minutos (marcado na tela Hoje).');
    update audita.leads set next_action_at = audita.sp_hora(audita.somar_dias_uteis(v_hoje, 1), 9),
                            next_action_note = 'Agendar o diagnóstico gratuito',
                            stage = case when audita.funil_etapa_aguardando(stage) then 'negociacao' else stage end
     where id = q.lead_id;
  end if;

  return query
  select p_situacao,
         (select x.id from audita.daily_queue x where x.day = q.day and x.status = 'pendente' order by x.position limit 1),
         (select count(*)::integer from audita.daily_queue x where x.day = q.day and x.status not in ('pendente', 'pulado')),
         (select count(*)::integer from audita.daily_queue x where x.day = q.day);
end;
$$;
revoke all on function audita.hoje_marcar(uuid, text) from public, anon;
grant execute on function audita.hoje_marcar(uuid, text) to authenticated;

notify pgrst, 'reload schema';
