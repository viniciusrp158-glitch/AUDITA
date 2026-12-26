-- V3 — fila do dia com reposição (decisão do Diretor, 26/12/2026). Só aditiva.
--
-- "Sem WhatsApp / número errado" NÃO conta para a meta diária de 20 contatos, e cada número sem WhatsApp abre uma vaga:
-- entra outra empresa na fila do dia (mesmas regras da robo_montar_fila), sem limite fixo, até completar os 20 envios
-- reais ou acabarem os candidatos. Tudo fica gravado para os indicadores ("Qualidade da fila" em Resultados).
--   1. daily_queue: posição até 200; replaces_id (qual item a reposição substitui; uma reposição por item);
--      histórico de cada marcação no audit_log (pulado → enviado não se perde).
--   2. audita.fila_incluir (interna): o laço de inclusão da robo_montar_fila, agora usado também pela reposição.
--      robo_montar_fila: a meta do dia são 20 itens que não sejam "sem WhatsApp"; o limite de 5 por nicho também.
--   3. audita.fila_repor(item): reposição de um item marcado "sem WhatsApp" hoje; idempotente; sem candidato, nada.
--   4. hoje_marcar: chama a reposição; "feitos" = envios reais (enviado, respondeu, quer diagnóstico, não contatar).
--   5. Contagens sem o "sem WhatsApp / número errado": painel (contatos), resumo da semana e resumo das 8h.
--   6. audita.painel_fila: indicadores da qualidade da fila (mês e 90 dias), só contagens, para quem opera.

-- =====================================================================================================================
-- 1. Tabela
-- =====================================================================================================================
alter table audita.daily_queue drop constraint daily_queue_position_check;
alter table audita.daily_queue add constraint daily_queue_position_check check (position between 1 and 200);
alter table audita.daily_queue
  add column if not exists replaces_id uuid references audita.daily_queue (id) on delete restrict;
alter table audita.daily_queue
  add constraint daily_queue_replaces_self check (replaces_id is null or replaces_id <> id);
create unique index if not exists daily_queue_replaces on audita.daily_queue (replaces_id) where replaces_id is not null;
create index if not exists daily_queue_day_status on audita.daily_queue (day, status);
comment on column audita.daily_queue.replaces_id is 'V3: item marcado "sem WhatsApp" que esta reposição substitui (uma reposição por item).';
comment on table audita.daily_queue is 'Fila do dia (robô, dias úteis às 7h30): 20 empresas com WhatsApp publicado no próprio site, mais uma reposição por número sem WhatsApp; o usuário marca o resultado.';

-- Cada marcação fica no histórico (audit_log), inclusive a sequência pulado → enviado
drop trigger if exists daily_queue_audit on audita.daily_queue;
create trigger daily_queue_audit after update on audita.daily_queue
  for each row execute function audita.log_row_change('id');

-- =====================================================================================================================
-- 2. Inclusão na fila (o laço da robo_montar_fila, igual à V3, agora compartilhado com a reposição)
-- =====================================================================================================================
create or replace function audita.fila_incluir(p_dia date, p_qtd integer, p_teste boolean, p_substitui uuid default null)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_qtd integer := least(greatest(coalesce(p_qtd, 1), 1), 20);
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
  -- Uma inclusão por vez em cada dia (robô e reposições não disputam a mesma posição)
  perform pg_advisory_xact_lock(hashtext('audita.fila_incluir'), hashtext(p_dia::text));
  select coalesce(max(q.position), 0) into v_pos from audita.daily_queue q where q.day = p_dia;
  if v_pos >= 200 then
    return 0;
  end if;
  -- Responsável pelos leads do robô: o Diretor (usuário mestre)
  select u.user_id into v_dono from audita.app_users u
   where u.status = 'active' and u.role = 'admin' and (u.is_master or (coalesce(p_teste, false) and u.is_test and u.is_test_master))
   order by u.is_master desc limit 1;

  perform set_config('audita.robo', 'sim', true);
  for r in
    with ja_hoje as (
      select l.niche_id, count(*) as n from audita.daily_queue q join audita.leads l on l.id = q.lead_id
       where q.day = p_dia and q.status <> 'sem_whatsapp' group by 1
    ),
    c as (
      select f.*, row_number() over (partition by f.niche_id order by case f.group_code when 'quente' then 0 else 1 end, f.score desc, f.cnpj) as rn
        from audita.robo_fila_candidatos() f
    )
    select c.* from c left join ja_hoje j on j.niche_id = c.niche_id
     where c.rn + coalesce(j.n, 0) <= 5
     order by case c.group_code when 'quente' then 0 else 1 end, c.score desc, c.cnpj
     limit v_qtd + 10 -- alguns a mais: um candidato pode ter virado lead ou "não contatar" desde a consulta
  loop
    exit when v_novos >= v_qtd or v_pos >= 200;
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
        values (v_lead, 'anotacao', format('Robô — site da empresa: WhatsApp (%s) %s publicado em %s (pesquisa de %s).%s',
                substr(r.whatsapp, 3, 2),
                case when length(r.whatsapp) = 13 then substr(r.whatsapp, 5, 5) || '-' || substr(r.whatsapp, 10)
                     else substr(r.whatsapp, 5, 4) || '-' || substr(r.whatsapp, 9) end,
                r.evidence_url, to_char(r.researched_at at time zone 'America/Sao_Paulo', 'DD/MM/YYYY'),
                case when p_substitui is not null then ' Entrou na fila de hoje no lugar de um número sem WhatsApp.' else '' end));
      end if;
      -- O CNPJ da fila é o do lead (o "não contatar" marcado na fila alcança exatamente esse lead)
      insert into audita.daily_queue (day, position, lead_id, cnpj, legal_name, trade_name, niche_code, segment, city, reason,
                                      reasons, group_code, score, whatsapp, whatsapp_mobile, evidence_url, is_test, replaces_id)
      values (p_dia, v_pos + 1, v_lead, coalesce(v_cnpj, r.cnpj), r.legal_name, r.trade_name, r.niche_code, r.segment, r.city,
              left(r.segment || ' · ' || r.city, 120), coalesce(r.reasons, '{}'), r.group_code, r.score, r.whatsapp,
              coalesce(r.whatsapp_mobile, false), r.evidence_url, coalesce(p_teste, false),
              case when v_novos = 0 then p_substitui end);
      v_pos := v_pos + 1;
      v_novos := v_novos + 1;
    exception when unique_violation or check_violation then
      -- outra execução incluiu a empresa, ou ela entrou em "não contatar" agora: segue para a próxima
      null;
    end;
  end loop;
  perform set_config('audita.robo', '', true);
  return v_novos;
end;
$$;
comment on function audita.fila_incluir(date, integer, boolean, uuid) is 'V3 (interna): inclui até p_qtd empresas na fila do dia pelas regras da fila (robô e reposição).';
revoke all on function audita.fila_incluir(date, integer, boolean, uuid) from public, anon, authenticated, audita_robo;

-- Fila do dia (robô): 20 itens que não sejam "sem WhatsApp" (as reposições já contam)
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
begin
  if p_dia is null or not audita.dia_util(p_dia) then
    return 0;
  end if;
  select count(*) into v_ja from audita.daily_queue q where q.day = p_dia and q.status <> 'sem_whatsapp';
  if v_ja >= v_qtd then
    return v_ja;
  end if;
  return v_ja + audita.fila_incluir(p_dia, v_qtd - v_ja, p_teste, null);
end;
$$;

-- =====================================================================================================================
-- 3. Reposição de um número sem WhatsApp (tela Hoje)
-- =====================================================================================================================
-- Só quem opera; só item de HOJE marcado "sem WhatsApp"; uma reposição por item (replaces_id único): chamar de novo
-- devolve a mesma. Sem candidato (ou fila no limite de 200), devolve nulo sem erro.
create or replace function audita.fila_repor(p_item uuid)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  q audita.daily_queue;
  v_id uuid;
begin
  if not audita.can_operate() then
    raise exception 'Acesso não autorizado' using errcode = '42501';
  end if;
  select * into q from audita.daily_queue x where x.id = p_item for update;
  if q.id is null or q.status <> 'sem_whatsapp' or q.day <> (now() at time zone 'America/Sao_Paulo')::date then
    return null;
  end if;
  select x.id into v_id from audita.daily_queue x where x.replaces_id = q.id;
  if v_id is not null then
    return v_id;
  end if;
  if audita.fila_incluir(q.day, 1, q.is_test, q.id) > 0 then
    select x.id into v_id from audita.daily_queue x where x.replaces_id = q.id;
  end if;
  return v_id;
end;
$$;
comment on function audita.fila_repor(uuid) is 'V3: repõe na fila de hoje o item marcado "sem WhatsApp" (uma vez por item; sem candidato, nada).';
revoke all on function audita.fila_repor(uuid) from public, anon;
grant execute on function audita.fila_repor(uuid) to authenticated;

-- =====================================================================================================================
-- 4. Tela Hoje: marcação com reposição; "feitos" = envios reais
-- =====================================================================================================================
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
    -- Anotação (não é contato de saída: não conta na meta nem no painel)
    if q.status <> 'sem_whatsapp' then
      insert into audita.lead_activities (lead_id, kind, note)
      values (q.lead_id, 'anotacao', 'O número publicado no site não tem WhatsApp (marcado na tela Hoje).');
      update audita.leads set whatsapp_confirmed = null where id = q.lead_id;
    end if;
    -- Abre a vaga: outra empresa entra na fila de hoje (uma vez por item; sem candidato, nada)
    perform audita.fila_repor(q.id);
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

  -- feitos: só os envios reais; total: a fila sem os números sem WhatsApp (as reposições ocupam as vagas)
  return query
  select p_situacao,
         (select x.id from audita.daily_queue x where x.day = q.day and x.status = 'pendente' order by x.position limit 1),
         (select count(*)::integer from audita.daily_queue x where x.day = q.day and x.status in ('enviado', 'respondeu', 'quer_diagnostico', 'nao_contatar')),
         (select count(*)::integer from audita.daily_queue x where x.day = q.day and x.status <> 'sem_whatsapp');
end;
$$;
revoke all on function audita.hoje_marcar(uuid, text) from public, anon;
grant execute on function audita.hoje_marcar(uuid, text) to authenticated;

-- =====================================================================================================================
-- 6. Qualidade da fila (Resultados): só contagens da daily_queue, mês e últimos 90 dias; nichos com mais "sem WhatsApp"
-- =====================================================================================================================
create or replace function audita.painel_fila(p_hoje date default null, p_include_test boolean default false)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_hoje  date := coalesce(p_hoje, (now() at time zone 'America/Sao_Paulo')::date);
  v_teste boolean := coalesce(p_include_test, false);
  v_mes   date;
  v_d90   date;
begin
  if not audita.can_operate() then
    raise exception 'Acesso não autorizado' using errcode = '42501';
  end if;
  v_mes := make_date(extract(year from v_hoje)::integer, extract(month from v_hoje)::integer, 1);
  v_d90 := v_hoje - 89;
  return (
    with q as (
      select x.day, x.status, x.replaces_id, x.niche_code, x.segment
        from audita.daily_queue x
       where x.day >= least(v_mes, v_d90) and x.day <= v_hoje and (v_teste or not x.is_test)
    ),
    periodo as (
      select p.nome, p.inicio,
             count(q.*) filter (where q.day >= p.inicio)::integer as oferecidas,
             count(q.*) filter (where q.day >= p.inicio and q.status in ('enviado', 'respondeu', 'quer_diagnostico', 'nao_contatar'))::integer as envios,
             count(q.*) filter (where q.day >= p.inicio and q.status = 'sem_whatsapp')::integer as sem_whatsapp,
             count(q.*) filter (where q.day >= p.inicio and q.status = 'pulado')::integer as pulados,
             count(q.*) filter (where q.day >= p.inicio and q.status = 'nao_contatar')::integer as nao_contatar,
             count(q.*) filter (where q.day >= p.inicio and q.status = 'pendente')::integer as pendentes,
             count(q.*) filter (where q.day >= p.inicio and q.replaces_id is not null)::integer as reposicoes
        from (values ('mes', v_mes), ('ultimos_90', v_d90)) as p(nome, inicio)
        left join q on true
       group by p.nome, p.inicio
    ),
    nicho as (
      select coalesce(q.niche_code, 'sem_nicho') as nicho, max(q.segment) as segmento,
             count(*)::integer as oferecidas, count(*) filter (where q.status = 'sem_whatsapp')::integer as sem_whatsapp
        from q where q.day >= v_d90
       group by 1
    )
    select jsonb_build_object(
      'hoje', v_hoje,
      'inclui_teste', v_teste,
      'mes', (select to_jsonb(p) - 'nome' || jsonb_build_object('fim', v_hoje) from periodo p where p.nome = 'mes'),
      'ultimos_90', (select to_jsonb(p) - 'nome' || jsonb_build_object('fim', v_hoje) from periodo p where p.nome = 'ultimos_90'),
      'nichos_sem_whatsapp', coalesce((
        select jsonb_agg(to_jsonb(n) order by n.sem_whatsapp::numeric / n.oferecidas desc, n.sem_whatsapp desc, n.nicho)
          from (select * from nicho where sem_whatsapp > 0
                 order by sem_whatsapp::numeric / oferecidas desc, sem_whatsapp desc, nicho limit 3) n), '[]'::jsonb)
    )
  );
end;
$$;
comment on function audita.painel_fila(date, boolean) is 'V3: qualidade da fila do dia (oferecidas, envios reais, sem WhatsApp, pulados, não contatar, reposições) no mês e em 90 dias, e os 3 nichos com mais "sem WhatsApp". Só contagens; só quem opera.';
revoke all on function audita.painel_fila(date, boolean) from public, anon;
grant execute on function audita.painel_fila(date, boolean) to authenticated;

-- =====================================================================================================================
-- 5. Contagens sem o "sem WhatsApp / número errado" (create or replace, mesmas assinaturas e permissões)
-- =====================================================================================================================
-- 5.1 Painel (20261227150000): o contato registrado como "Número sem WhatsApp / errado" (resultado numero_errado) não
--     conta como contato. A marcação "sem WhatsApp" da tela Hoje já não gera atividade de saída (só anotação).
create or replace function audita.painel_prospeccao(p_hoje date default null, p_include_test boolean default false)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_hoje    date := coalesce(p_hoje, (now() at time zone 'America/Sao_Paulo')::date);
  v_teste   boolean := coalesce(p_include_test, false);
  v_mes     date;
  v_mes_fim date;
  v_seg     date;
  v_d90     date;
  t_mes     timestamptz;
  t_seg     timestamptz;
  t_d90     timestamptz;
  t_hoje    timestamptz;
  t_desde   timestamptz;
  t_fim     timestamptz;
begin
  if not audita.can_operate() then
    raise exception 'Acesso não autorizado' using errcode = '42501';
  end if;

  v_mes := make_date(extract(year from v_hoje)::integer, extract(month from v_hoje)::integer, 1);
  v_mes_fim := (v_mes + interval '1 month' - interval '1 day')::date;
  v_seg := v_hoje - (extract(isodow from v_hoje)::integer - 1);
  v_d90 := v_hoje - 89;
  t_mes := audita.sp_hora(v_mes, 0);
  t_seg := audita.sp_hora(v_seg, 0);
  t_d90 := audita.sp_hora(v_d90, 0);
  t_hoje := audita.sp_hora(v_hoje, 0);
  t_desde := least(t_mes, t_seg, t_d90);
  t_fim := audita.sp_hora(v_hoje + 1, 0);

  return (
    with
    l as (
      select x.id from audita.leads x where x.status = 'ativo' and (v_teste or not x.is_test)
    ),
    -- contatos de saída feitos por uma pessoa (o robô grava sem usuário)
    saida as (
      select a.lead_id, a.occurred_at, a.outcome
        from audita.lead_activities a join l on l.id = a.lead_id
       where a.kind in ('whatsapp', 'ligacao', 'email') and a.created_by is not null
         and coalesce(a.outcome, '') <> 'numero_errado' -- "sem WhatsApp / número errado" não é contato (decisão de 26/12)
         and a.occurred_at >= t_desde and a.occurred_at < t_fim
    ),
    ev as (
      select 'contatos'::text as etapa, s.lead_id, s.occurred_at as em
        from saida s
       where (coalesce(s.outcome, '') not in ('interesse', 'reuniao_marcada', 'retornar_depois', 'realizada', 'nao_contatar', 'sem_interesse')
              -- primeira saída da empresa em todo o histórico (busca pelo índice lead_activities_lead)
              or not exists (select 1 from audita.lead_activities p
                              where p.lead_id = s.lead_id and p.occurred_at < s.occurred_at
                                and p.kind in ('whatsapp', 'ligacao', 'email') and p.created_by is not null
                                and coalesce(p.outcome, '') <> 'numero_errado'))
      union all
      select 'respostas', a.lead_id, a.occurred_at
        from audita.lead_activities a join l on l.id = a.lead_id
       where a.outcome in ('interesse', 'reuniao_marcada', 'retornar_depois', 'realizada', 'nao_contatar', 'sem_interesse')
         and a.occurred_at >= t_desde and a.occurred_at < t_fim
      union all
      select 'respostas', q.lead_id, q.marked_at
        from audita.daily_queue q join l on l.id = q.lead_id
       where q.status in ('respondeu', 'quer_diagnostico')
         and q.marked_at >= t_desde and q.marked_at < t_fim
      union all
      select 'respostas', h.lead_id, h.changed_at
        from audita.lead_stage_history h join l on l.id = h.lead_id
       where (audita.painel_fase(h.to_stage) in ('conversando', 'diagnostico')
              or (h.to_stage = 'perdido' and h.reason ilike '%interesse%'))
         and h.changed_at >= t_desde and h.changed_at < t_fim
      union all
      select 'diagnosticos', h.lead_id, h.changed_at
        from audita.lead_stage_history h join l on l.id = h.lead_id
       where audita.painel_fase(h.to_stage) = 'diagnostico'
         and h.changed_at >= t_desde and h.changed_at < t_fim
      union all
      select 'diagnosticos', a.lead_id, a.occurred_at
        from audita.lead_activities a join l on l.id = a.lead_id
       where a.outcome in ('reuniao_marcada', 'realizada')
         and a.occurred_at >= t_desde and a.occurred_at < t_fim
      union all
      select case audita.painel_fase(h.to_stage) when 'proposta' then 'propostas' else 'clientes' end, h.lead_id, h.changed_at
        from audita.lead_stage_history h join l on l.id = h.lead_id
       where audita.painel_fase(h.to_stage) in ('proposta', 'cliente')
         and h.changed_at >= t_desde and h.changed_at < t_fim
    ),
    c as (
      select e.etapa,
             count(distinct e.lead_id) filter (where e.em >= t_mes) as mes,
             count(distinct e.lead_id) filter (where e.em >= t_seg) as semana,
             count(distinct e.lead_id) filter (where e.em >= t_hoje) as hoje,
             count(distinct e.lead_id) filter (where e.em >= t_d90) as d90
        from ev e
       group by e.etapa
    ),
    z as (
      select z.etapa, coalesce(c.mes, 0) as mes, coalesce(c.semana, 0) as semana, coalesce(c.hoje, 0) as hoje, coalesce(c.d90, 0) as d90
        from (values ('contatos'), ('respostas'), ('diagnosticos'), ('propostas'), ('clientes')) as z(etapa)
        left join c on c.etapa = z.etapa
    )
    select jsonb_build_object(
      'hoje', v_hoje,
      'inclui_teste', v_teste,
      'mes', jsonb_build_object(
               'inicio', v_mes,
               'fim', v_mes_fim,
               'dia', extract(day from v_hoje)::integer,
               'dias', extract(day from v_mes_fim)::integer,
               'dias_uteis', (select count(*)::integer from generate_series(v_mes, v_mes_fim, interval '1 day') g where audita.dia_util(g::date)),
               'dias_uteis_ate_hoje', (select count(*)::integer from generate_series(v_mes, v_hoje, interval '1 day') g where audita.dia_util(g::date)))
             || (select jsonb_object_agg(z.etapa, z.mes) from z),
      'semana', jsonb_build_object(
               'inicio', v_seg,
               'fim', v_seg + 6,
               'dias_uteis', (select count(*)::integer from generate_series(v_seg, v_seg + 6, interval '1 day') g where audita.dia_util(g::date)),
               'dias_uteis_antes_de_hoje', (select count(*)::integer from generate_series(v_seg, v_hoje - 1, interval '1 day') g where audita.dia_util(g::date)),
               'hoje_util', audita.dia_util(v_hoje),
               'contatos', (select z.semana from z where z.etapa = 'contatos'),
               'contatos_hoje', (select z.hoje from z where z.etapa = 'contatos')),
      'ultimos_90', jsonb_build_object('inicio', v_d90, 'fim', v_hoje) || (select jsonb_object_agg(z.etapa, z.d90) from z)
    )
    from (select 1) as um
  );
end;
$$;

-- 5.2 Resumo da semana (sexta, 17h): contatos sem o "número errado"
create or replace function audita.robo_resumo_semana(p_usuario uuid, p_segunda date, p_teste boolean default false)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ini timestamptz := audita.sp_hora(p_segunda, 0);
  v_fim timestamptz := audita.sp_hora(p_segunda + 7, 0);
  v_teste boolean := coalesce(p_teste, false);
  v_uteis integer;
begin
  select count(*) into v_uteis from generate_series(p_segunda, p_segunda + 4, interval '1 day') d where audita.dia_util(d::date);
  return jsonb_build_object(
    'primeiro_nome', (select split_part(regexp_replace(btrim(u.full_name), '^\[TESTE\]\s*', ''), ' ', 1) from audita.app_users u where u.user_id = p_usuario),
    'contatos', (select count(*) from audita.lead_activities a
                  where a.created_by = p_usuario and a.kind in ('whatsapp', 'ligacao', 'email')
                    and coalesce(a.outcome, '') <> 'numero_errado'
                    and a.occurred_at >= v_ini and a.occurred_at < v_fim and (v_teste or not a.is_test)),
    'respostas', (select count(distinct x.lead_id) from (
                    select a.lead_id from audita.lead_activities a
                     where a.created_by = p_usuario and a.outcome in ('interesse', 'reuniao_marcada', 'retornar_depois')
                       and a.occurred_at >= v_ini and a.occurred_at < v_fim and (v_teste or not a.is_test)
                    union
                    select q.lead_id from audita.daily_queue q
                     where q.marked_by = p_usuario and q.status in ('respondeu', 'quer_diagnostico')
                       and q.marked_at >= v_ini and q.marked_at < v_fim and (v_teste or not q.is_test)) x),
    'diagnosticos', (select count(distinct q.lead_id) from audita.daily_queue q
                      where q.marked_by = p_usuario and q.status = 'quer_diagnostico'
                        and q.marked_at >= v_ini and q.marked_at < v_fim and (v_teste or not q.is_test)),
    'dias_uteis', v_uteis,
    'meta', 20 * v_uteis
  );
end;
$$;

-- 5.3 Resumo das 8h: a fila do dia sem os números sem WhatsApp (as reposições ocupam as vagas)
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
    'fila_total', (select count(*) from audita.daily_queue q where q.day = p_dia and q.status <> 'sem_whatsapp' and (v_teste or not q.is_test)),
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

notify pgrst, 'reload schema';
