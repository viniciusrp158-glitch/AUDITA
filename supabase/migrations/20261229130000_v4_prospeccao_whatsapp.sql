-- =====================================================================================================================
-- V4 — Prospecção só com WhatsApp achado no site (decisão do Diretor, 29/12/2026)
-- =====================================================================================================================
-- Causa raiz: a Fila de hoje usa o WhatsApp que o robô achou no site da empresa (prospect_research "encontrado",
-- celular, com a página de prova); as Oportunidades usavam o telefone do cadastro da Receita (quase sempre fixo,
-- antigo ou da contabilidade). Agora a Prospecção usa a MESMA fonte e as MESMAS regras da fila:
--   * prospeccao_prontos(): quantas empresas estão prontas (quentes e mornas) com WhatsApp confirmado;
--   * fila_mais(n): põe mais n empresas na fila de HOJE (mesmas regras de robo_fila_candidatos/fila_incluir).
-- Migração aditiva.

create or replace function audita.prospeccao_prontos()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v jsonb;
begin
  if not audita.can_operate() then
    raise exception 'Acesso não autorizado' using errcode = '42501';
  end if;
  select jsonb_build_object(
           'quente', count(*) filter (where c.group_code = 'quente'),
           'morno', count(*) filter (where c.group_code = 'morno'),
           'total', count(*))
    into v
    from audita.robo_fila_candidatos() c;
  return v;
end;
$$;
comment on function audita.prospeccao_prontos() is 'V4: empresas prontas para a fila (WhatsApp achado no site), por grupo.';
revoke all on function audita.prospeccao_prontos() from public, anon;
grant execute on function audita.prospeccao_prontos() to authenticated;

create or replace function audita.fila_mais(p_qtd integer default 10)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_teste boolean;
begin
  if not audita.can_operate() then
    raise exception 'Acesso não autorizado' using errcode = '42501';
  end if;
  -- Quem é usuário de teste (só no ambiente de testes) recebe empresas marcadas como teste, como o robô de lá
  select coalesce(u.is_test, false) into v_teste from audita.app_users u where u.user_id = (select auth.uid());
  return audita.fila_incluir((now() at time zone 'America/Sao_Paulo')::date, least(greatest(coalesce(p_qtd, 10), 1), 20), coalesce(v_teste, false), null);
end;
$$;
comment on function audita.fila_mais(integer) is 'V4: inclui mais empresas (até 20 por vez) na fila de hoje, pelas regras da fila.';
revoke all on function audita.fila_mais(integer) from public, anon;
grant execute on function audita.fila_mais(integer) to authenticated;
