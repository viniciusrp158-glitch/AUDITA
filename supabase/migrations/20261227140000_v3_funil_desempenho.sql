-- V3 — desempenho do funil sem manutenção (correções do Auditor, 26/12/2026). Só aditiva; não muda nenhuma regra.
--
-- Antes, "aguardando resposta" e "respondeu no ciclo" eram calculados lendo as atividades de cada lead a cada consulta
-- (funil_aguardando_desde / funil_respondeu por linha): com 30 mil leads, a busca sem termo levava 15 s, os retornos
-- 11 s, o resumo das 8h 8 s e a saída automática 46 s. Agora a situação do ciclo fica guardada no próprio lead, mantida
-- por gatilho, e as consultas filtram por índice:
--   leads.ciclo_contato_em  primeiro contato de saída (WhatsApp, ligação ou e-mail enviado/sem resposta/não atendeu) do
--                           ciclo atual = audita.funil_aguardando_desde(id, greatest(cycle_started_at, no_reply_closed_at))
--   leads.ciclo_respondeu   houve resposta no ciclo atual            = audita.funil_respondeu(id, mesmo "desde")
-- Mantidas por: (1) lead_activities_after (as atividades são imutáveis, só INSERT), no mesmo UPDATE que já atualiza o
-- lead — sem gravação a mais; (2) gatilho novo na fila do dia (respondeu / quer diagnóstico / não contatar); (3) gatilho
-- novo no lead, que recalcula quando o ciclo muda (reabertura pelo robô ou encerramento) e impede edição direta.
-- Funções reescritas com as mesmas assinaturas: funil_so_aguardando, funil_retornos, funil_ciclo, funil_buscar,
-- robo_encerrar_sem_retorno, robo_resumo_do_dia. Novas: funil_retornos_contar (selo e totais, sem o limite da lista) e robo_modelo_versao (panfleto só da v2 em diante).

-- =====================================================================================================================
-- 1. Colunas e índices
-- =====================================================================================================================
alter table audita.leads
  add column if not exists ciclo_contato_em timestamptz,
  add column if not exists ciclo_respondeu boolean not null default false;
comment on column audita.leads.ciclo_contato_em is 'V3: primeiro contato de saída sem resposta do ciclo atual (relógio dos 21 dias). Mantida por gatilho.';
comment on column audita.leads.ciclo_respondeu is 'V3: houve resposta no ciclo atual (não sai sozinho). Mantida por gatilho.';

-- Quem só aguarda resposta (busca sem termo e saída automática)
create index if not exists leads_ciclo_aguardando on audita.leads (ciclo_contato_em desc)
  where status = 'ativo' and ciclo_contato_em is not null and not ciclo_respondeu;
-- Retornos (selo, Hoje, Meu dia, resumo das 8h) de todos os responsáveis
create index if not exists leads_next_action on audita.leads (next_action_at) where status = 'ativo' and next_action_at is not null;

-- =====================================================================================================================
-- 2. Manutenção
-- =====================================================================================================================
-- 2.1 Atividade nova: o mesmo UPDATE de sempre (data da última atividade e etapa) passa a atualizar o ciclo
create or replace function audita.lead_activities_after()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_saida boolean := coalesce(new.kind in ('whatsapp', 'ligacao', 'email') and new.outcome in ('enviado', 'sem_resposta', 'nao_atendeu'), false);
  v_resposta boolean := coalesce(new.outcome in ('interesse', 'reuniao_marcada', 'retornar_depois', 'realizada', 'sem_interesse', 'nao_contatar', 'numero_errado'), false);
begin
  perform set_config('audita.funil_ciclo', 'sim', true);
  update audita.leads l
     set last_activity_at = greatest(coalesce(l.last_activity_at, new.occurred_at), new.occurred_at),
         stage = case
           when new.kind in ('whatsapp', 'ligacao', 'email') and l.stage in ('identificada', 'importado', 'qualificado') then 'primeiro_contato'
           when new.outcome = 'reuniao_marcada' and l.stage in ('primeiro_contato', 'aguardando_retorno', 'negociacao') then 'reuniao'
           else l.stage end,
         ciclo_contato_em = case
           when v_saida and new.occurred_at >= coalesce(greatest(l.cycle_started_at, l.no_reply_closed_at), '-infinity'::timestamptz)
             then least(coalesce(l.ciclo_contato_em, new.occurred_at), new.occurred_at)
           else l.ciclo_contato_em end,
         ciclo_respondeu = l.ciclo_respondeu
           or (v_resposta and new.occurred_at >= coalesce(greatest(l.cycle_started_at, l.no_reply_closed_at), '-infinity'::timestamptz))
   where l.id = new.lead_id;
  perform set_config('audita.funil_ciclo', '', true);
  if new.outcome = 'nao_contatar' then
    insert into audita.contact_suppressions (cnpj, reason, is_test)
    select l.cnpj, 'Pediu para não ser contatado (registro de contato em ' || to_char(new.occurred_at at time zone 'America/Sao_Paulo', 'DD/MM/YYYY') || ')', l.is_test
      from audita.leads l where l.id = new.lead_id and l.cnpj is not null and not audita.is_suppressed(l.cnpj);
  end if;
  return null;
end;
$$;

-- 2.2 Fila do dia marcada como respondeu / quer diagnóstico / não contatar: conta como resposta no ciclo
create or replace function audita.daily_queue_funil()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.lead_id is null or new.status not in ('respondeu', 'quer_diagnostico', 'nao_contatar') then
    return null;
  end if;
  perform set_config('audita.funil_ciclo', 'sim', true);
  update audita.leads l
     set ciclo_respondeu = true
   where l.id = new.lead_id and not l.ciclo_respondeu
     and coalesce(new.marked_at, new.created_at) >= coalesce(greatest(l.cycle_started_at, l.no_reply_closed_at), '-infinity'::timestamptz);
  perform set_config('audita.funil_ciclo', '', true);
  return null;
end;
$$;
drop trigger if exists daily_queue_funil on audita.daily_queue;
create trigger daily_queue_funil after insert or update of status, marked_at on audita.daily_queue
  for each row execute function audita.daily_queue_funil();

-- 2.3 Lead: recalcula quando o ciclo muda; fora da manutenção, ninguém altera as duas colunas.
-- Nome escolhido para rodar depois de leads_before_write e leads_funil_guard (gatilhos BEFORE em ordem alfabética).
create or replace function audita.leads_funil_situacao()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_desde timestamptz;
begin
  if tg_op = 'INSERT' then
    if coalesce(current_setting('audita.funil_ciclo', true), '') <> 'sim' then
      new.ciclo_contato_em := null;
      new.ciclo_respondeu := false;
    end if;
    return new;
  end if;
  if new.cycle_started_at is distinct from old.cycle_started_at or new.no_reply_closed_at is distinct from old.no_reply_closed_at then
    v_desde := greatest(new.cycle_started_at, new.no_reply_closed_at);
    new.ciclo_contato_em := audita.funil_aguardando_desde(new.id, v_desde);
    new.ciclo_respondeu := coalesce(audita.funil_respondeu(new.id, v_desde), false);
  elsif coalesce(current_setting('audita.funil_ciclo', true), '') <> 'sim' then
    new.ciclo_contato_em := old.ciclo_contato_em;
    new.ciclo_respondeu := old.ciclo_respondeu;
  end if;
  return new;
end;
$$;
drop trigger if exists leads_funil_situacao on audita.leads;
create trigger leads_funil_situacao before insert or update on audita.leads
  for each row execute function audita.leads_funil_situacao();

revoke all on function audita.lead_activities_after(), audita.daily_queue_funil(), audita.leads_funil_situacao() from public, anon, authenticated;

-- 2.4 Carga inicial (sem disparar auditoria, data de alteração nem histórico de etapa: só as duas colunas novas)
alter table audita.leads disable trigger user;
update audita.leads l
   set ciclo_contato_em = audita.funil_aguardando_desde(l.id, greatest(l.cycle_started_at, l.no_reply_closed_at)),
       ciclo_respondeu = audita.funil_respondeu(l.id, greatest(l.cycle_started_at, l.no_reply_closed_at))
 where exists (select 1 from audita.lead_activities a where a.lead_id = l.id)
    or exists (select 1 from audita.daily_queue q where q.lead_id = l.id);
alter table audita.leads enable trigger user;

-- =====================================================================================================================
-- 3. Consultas com as colunas (mesmas assinaturas e mesmos resultados)
-- =====================================================================================================================
create or replace function audita.funil_so_aguardando(p_lead uuid, p_stage text, p_desde timestamptz)
returns boolean
language sql
stable
set search_path = ''
as $$
  select audita.funil_etapa_aguardando(p_stage)
     and exists (select 1 from audita.leads l where l.id = p_lead and l.ciclo_contato_em is not null and not l.ciclo_respondeu);
$$;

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
     and not (audita.funil_etapa_aguardando(l.stage) and l.ciclo_contato_em is not null and not l.ciclo_respondeu)
   order by l.next_action_at, l.id
   limit 500;
$$;

-- Total de retornos até p_ate (selo da aba Hoje e contadores), sem o limite da lista
create or replace function audita.funil_retornos_contar(p_ate timestamptz, p_teste boolean default false)
returns integer
language sql
stable
security invoker
set search_path = ''
as $$
  select count(*)::integer
    from audita.leads l
   where l.status = 'ativo'
     and l.next_action_at is not null and l.next_action_at < p_ate
     and l.stage <> 'perdido'
     and (coalesce(p_teste, false) or not l.is_test)
     and not (audita.funil_etapa_aguardando(l.stage) and l.ciclo_contato_em is not null and not l.ciclo_respondeu);
$$;
revoke all on function audita.funil_retornos_contar(timestamptz, boolean) from public, anon;
grant execute on function audita.funil_retornos_contar(timestamptz, boolean) to authenticated;

create or replace function audita.funil_ciclo(p_ids uuid[])
returns table (lead_id uuid, aguardando_desde timestamptz, respondeu boolean)
language sql
stable
security invoker
set search_path = ''
as $$
  select l.id, l.ciclo_contato_em, l.ciclo_respondeu
    from audita.leads l
   where l.id = any (p_ids[1:1000]);
$$;

-- Sem termo: só os contatados nos últimos 30 dias que aguardam resposta (pelo índice), mais recentes primeiro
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
  lim as (select least(greatest(coalesce(p_limite, 8), 1), 30) as n),
  sem_termo as (
    select l.*
      from audita.leads l, t, lim
     where t.termo is null
       and l.status = 'ativo' and l.ciclo_contato_em is not null and not l.ciclo_respondeu
       and l.ciclo_contato_em > now() - interval '30 days'
       and audita.funil_etapa_aguardando(l.stage)
       and (coalesce(p_teste, false) or not l.is_test)
     order by l.ciclo_contato_em desc, l.id
     limit (select n from lim)
  ),
  com_termo as (
    select l.*
      from audita.leads l
      cross join t
      left join audita.ibge_municipalities m on m.ibge_code = l.ibge_code
     where t.termo is not null
       and l.status = 'ativo' and l.stage <> 'cliente'
       and (coalesce(p_teste, false) or not l.is_test)
       and (l.search_text like '%' || t.termo || '%'
            or audita.normalize_text(m.name) like '%' || t.termo || '%'
            or (length(t.dig) >= 4 and (regexp_replace(coalesce(l.whatsapp_confirmed, ''), '\D', '', 'g') like '%' || t.dig || '%'
                                        or regexp_replace(coalesce(l.phone_confirmed, ''), '\D', '', 'g') like '%' || t.dig || '%')))
  ),
  base as (select * from sem_termo union all select * from com_termo)
  select b.id, b.legal_name, b.trade_name, b.stage, b.lost_kind, m.name, b.whatsapp_confirmed, b.phone_confirmed,
         b.ciclo_contato_em, b.ciclo_respondeu, b.next_action_at, b.next_action_note, b.last_activity_at, b.cycle,
         b.no_reply_closures, b.no_reply_closed_at, b.is_test
    from base b
    left join audita.ibge_municipalities m on m.ibge_code = b.ibge_code
   order by (b.stage = 'perdido'), (audita.funil_etapa_aguardando(b.stage) and b.ciclo_contato_em is not null) desc,
            b.ciclo_contato_em desc nulls last, b.last_activity_at desc nulls last, b.id
   limit (select n from lim);
$$;

-- =====================================================================================================================
-- 4. Robô: saída automática e resumo das 8h pelas colunas
-- =====================================================================================================================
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
    select l.id, l.ciclo_contato_em as desde
      from audita.leads l
     where l.status = 'ativo' and l.ciclo_contato_em is not null and not l.ciclo_respondeu
       -- 21 dias corridos em São Paulo: contato até o fim do dia (hoje − 21)
       and l.ciclo_contato_em < audita.sp_hora(v_hoje - 20, 0)
       and audita.funil_etapa_aguardando(l.stage)
       and (coalesce(p_teste, false) or not l.is_test)
       and (l.next_action_at is null or l.next_action_at <= p_agora)
     order by l.ciclo_contato_em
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
                  where l.status = 'ativo' and l.next_action_at is not null and l.next_action_at < v_fim and l.stage <> 'perdido' and (v_teste or not l.is_test)
                    and not (audita.funil_etapa_aguardando(l.stage) and l.ciclo_contato_em is not null and not l.ciclo_respondeu)),
    'retornos_atrasados', (select count(*) from audita.leads l
                  where l.status = 'ativo' and l.next_action_at is not null and l.next_action_at < v_ini and l.stage <> 'perdido' and (v_teste or not l.is_test)
                    and not (audita.funil_etapa_aguardando(l.stage) and l.ciclo_contato_em is not null and not l.ciclo_respondeu)),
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


-- =====================================================================================================================
-- 5. Robô do e-mail: versão do texto aprovado (o panfleto só vai com a versão 2 em diante; a v1, texto longo, sai sem)
-- =====================================================================================================================
create or replace function audita.robo_modelo_versao(p_modelo uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select t.version::integer from audita.message_templates t where t.id = p_modelo;
$$;
comment on function audita.robo_modelo_versao(uuid) is 'V3: versão do texto (message_templates.version) usado pela cadência de e-mail; o robô só põe o panfleto da versão 2 em diante.';
revoke all on function audita.robo_modelo_versao(uuid) from public, anon, authenticated;
grant execute on function audita.robo_modelo_versao(uuid) to audita_robo;

notify pgrst, 'reload schema';
