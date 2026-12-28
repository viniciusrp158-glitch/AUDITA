-- AUDITA — V3 Painel de metas da prospecção (docs/ESPEC_V3_FUNIL_GESTAO.md, seção 4; decisão do Diretor de 26/12/2026:
-- o painel acompanha a meta de 1 cliente por mês). Somente aditiva: duas funções novas; nenhuma tabela, dado ou função
-- existente é alterado.
--
-- audita.painel_fase(etapa)
--   Fase visível de cada etapa guardada: replica a tabela da seção 3.3 da especificação (o app usa o mesmo mapeamento
--   em src/lib/prospect/fases.ts). Etapa desconhecida → null.
--
-- audita.painel_prospeccao(p_hoje, p_include_test)
--   Números agregados do painel: mês corrente, semana e últimos 90 dias. SECURITY DEFINER para somar sem passar pela RLS
--   linha a linha, com a MESMA permissão da RLS da prospecção (audita.can_operate: administrador e operador ativos)
--   conferida logo no início — quem não pode operar recebe erro 42501. Saída: só contagens e datas; nenhum nome, CNPJ,
--   telefone, e-mail ou identificador. Dados de teste só entram com p_include_test (o app liga apenas fora da produção,
--   como em audita.dashboard_indicators). p_hoje existe para os testes (padrão: hoje em São Paulo).
--
-- Definições (cada número conta EMPRESAS distintas — leads ativos — com o acontecimento dentro do período):
--   contato      registro de WhatsApp, ligação ou e-mail feito por uma PESSOA (created_by preenchido: os e-mails
--                automáticos da cadência D2/D7/D14 são gravados pelo robô, sem usuário, e não contam). O registro de uma
--                resposta (interesse, reunião marcada etc.) só conta como contato quando é o primeiro contato de saída da
--                empresa (ex.: ligação fria atendida com interesse): a resposta a uma mensagem anterior não conta de novo.
--   resposta     a empresa respondeu: registro com resultado de resposta (tem interesse, reunião marcada, pediu contato
--                depois, reunião realizada, pediu para não ser contatado ou sem interesse), "Respondeu"/"Quer diagnóstico"
--                na fila do Hoje, entrada nas fases Conversando ou Diagnóstico, ou encerramento por falta de interesse.
--   diagnóstico  entrada na fase Diagnóstico (etapa "reuniao") ou reunião marcada/realizada registrada.
--   proposta     entrada na fase Proposta (etapa "proposta"; muda sozinha quando o orçamento do cliente é emitido — P4).
--   cliente      entrada na fase Cliente (etapa "cliente"; muda sozinha quando o orçamento é aceito — P4).
-- Os números são do que ACONTECEU no período (não acompanham uma turma de contatos): uma resposta de dezembro pode ser de
-- um contato de novembro. Por isso o painel usa os últimos 90 dias para as taxas e limita cada taxa a 100%.
-- Períodos no fuso America/Sao_Paulo, sempre até o fim de p_hoje: mês corrente; semana de segunda a domingo; últimos
-- 90 dias contando hoje. Dias úteis pela audita.dia_util (R1: segunda a sexta, fora dos feriados nacionais).

-- =====================================================================================================================
-- 1. Fases visíveis (seção 3.3 da especificação do V3)
-- =====================================================================================================================
create or replace function audita.painel_fase(p_etapa text)
returns text
language sql
immutable
set search_path = ''
as $$
  -- docs/ESPEC_V3_FUNIL_GESTAO.md, seção 3.3 — "Fases visíveis (sem mexer nas etapas guardadas)"
  select case
    when p_etapa in ('identificada', 'importado', 'qualificado', 'primeiro_contato', 'aguardando_retorno') then 'aguardando'
    when p_etapa = 'negociacao' then 'conversando'
    when p_etapa = 'reuniao' then 'diagnostico'
    when p_etapa = 'proposta' then 'proposta'
    when p_etapa = 'cliente' then 'cliente'
    when p_etapa = 'perdido' then 'encerrados'
  end;
$$;
comment on function audita.painel_fase(text) is
  'Fase visível da etapa do lead (ESPEC V3, seção 3.3): aguardando, conversando, diagnostico, proposta, cliente, encerrados.';

-- =====================================================================================================================
-- 2. Números do painel
-- =====================================================================================================================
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
    ),
    ev as (
      select 'contatos'::text as etapa, s.lead_id, s.occurred_at as em
        from saida s
       where s.occurred_at >= t_desde and s.occurred_at < t_fim
         and (coalesce(s.outcome, '') not in ('interesse', 'reuniao_marcada', 'retornar_depois', 'realizada', 'nao_contatar', 'sem_interesse')
              or not exists (select 1 from saida p where p.lead_id = s.lead_id and p.occurred_at < s.occurred_at))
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

-- =====================================================================================================================
-- 3. Permissões: nada para anon; EXECUTE do painel só para authenticated (a função confere can_operate)
-- =====================================================================================================================
revoke all on function audita.painel_fase(text) from public, anon, authenticated;
revoke all on function audita.painel_prospeccao(date, boolean) from public, anon, authenticated;
grant execute on function audita.painel_prospeccao(date, boolean) to authenticated;

-- A API passa a enxergar a função nova
notify pgrst, 'reload schema';
