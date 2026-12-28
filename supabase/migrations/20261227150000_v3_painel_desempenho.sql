-- V3 — Painel de metas: ajustes do Auditor (26/12/2026). Só aditiva: create or replace com a mesma assinatura.
--
-- 1. Desempenho: o CTE "saida" passa a ler só as atividades da janela do painel (desde o início do mês, da semana ou
--    dos 90 dias, o que vier antes). A regra da "primeira saída" do lead (um registro de resposta só conta como contato
--    se for a primeira saída daquela empresa) continua olhando TODO o histórico, mas agora com um "not exists" direto em
--    audita.lead_activities, que usa o índice existente lead_activities_lead (lead_id, occurred_at desc): uma busca por
--    índice por linha candidata, sem varrer o histórico. O resultado é idêntico ao da versão 20261227130000.
--
-- 2. Dados de teste na produção: o banco não tem um indicador de ambiente (o projeto decide isso no app, por
--    NEXT_PUBLIC_APP_ENV, e audita.dashboard_indicators segue o mesmo padrão com p_include_test). Por isso p_include_test
--    continua como parâmetro. Na produção não há leads is_test (CLAUDE.md, regra 7: dados fictícios só no ambiente de
--    desenvolvimento), então o parâmetro não expõe nada lá; e a saída continua só com contagens, para quem opera.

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
         and a.occurred_at >= t_desde and a.occurred_at < t_fim
    ),
    ev as (
      select 'contatos'::text as etapa, s.lead_id, s.occurred_at as em
        from saida s
       where (coalesce(s.outcome, '') not in ('interesse', 'reuniao_marcada', 'retornar_depois', 'realizada', 'nao_contatar', 'sem_interesse')
              -- primeira saída da empresa em todo o histórico (busca pelo índice lead_activities_lead)
              or not exists (select 1 from audita.lead_activities p
                              where p.lead_id = s.lead_id and p.occurred_at < s.occurred_at
                                and p.kind in ('whatsapp', 'ligacao', 'email') and p.created_by is not null))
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
comment on function audita.painel_prospeccao(date, boolean) is
  'Painel de metas da prospecção (ESPEC V3, seção 4): contatos, respostas, diagnósticos, propostas e clientes do mês, da semana e dos últimos 90 dias (empresas distintas), com os dias úteis. Só contagens; só quem opera (can_operate).';

-- As permissões da versão anterior continuam (create or replace não as altera); reforço explícito:
revoke all on function audita.painel_prospeccao(date, boolean) from public, anon, authenticated;
grant execute on function audita.painel_prospeccao(date, boolean) to authenticated;

notify pgrst, 'reload schema';
