-- =====================================================================================================================
-- V4 — Caixa: contas recorrentes, contas a pagar e a receber (pedido do Diretor, 29/12/2026)
-- =====================================================================================================================
-- Decisões do Diretor:
--   * conta recorrente (ex.: mensalidade do Claude) é cadastrada UMA vez; todo mês aparece em "A pagar" com o
--     vencimento e ele toca em "Pago". O caixa (cash_entries) continua só com o dinheiro que entrou ou saiu de fato
--     (AUDDOC011 §7): a conta é um PREVISTO e vira lançamento efetivo só quando é paga ou recebida;
--   * contas a receber de clientes (avulsas ou mensais), com aviso de atraso;
--   * aviso no resumo das 8h (contas que vencem hoje ou estão atrasadas);
--   * previsão de 3 meses (calculada na aplicação a partir das contas abertas e das recorrentes).
-- Migração aditiva. Escrita só por funções (SECURITY DEFINER, search_path vazio) e só pelo administrador. Sem exclusão
-- física: conta é cancelada, recorrente é encerrada. Estorno do lançamento reabre a conta.

-- ---------------------------------------------------------------------------------------------------------------------
-- 1. Tabelas
-- ---------------------------------------------------------------------------------------------------------------------
create table audita.cash_recurrences (
  id           uuid primary key default gen_random_uuid(),
  kind         text not null check (kind in ('recebimento', 'pagamento')),
  category     text not null check (category in ('recebimento', 'custo_direto', 'fixo', 'pro_labore', 'tributo', 'outro')),
  description  text not null check (length(btrim(description)) between 3 and 300),
  counterparty text check (counterparty is null or length(counterparty) <= 200),
  amount       numeric(14, 2) not null check (amount > 0),
  due_day      smallint not null check (due_day between 1 and 31),
  starts_on    date not null,
  ends_on      date,
  client_id    uuid references audita.clients (id) on delete restrict,
  status       text not null default 'ativa' check (status in ('ativa', 'encerrada')),
  ended_at     timestamptz,
  is_test      boolean not null default false,
  created_at   timestamptz not null default now(),
  created_by   uuid default auth.uid(),
  updated_at   timestamptz not null default now(),
  constraint cash_recurrences_category_kind check ((kind = 'recebimento') = (category = 'recebimento')),
  constraint cash_recurrences_period check (ends_on is null or ends_on >= starts_on),
  constraint cash_recurrences_ended check ((status = 'encerrada') = (ended_at is not null))
);
comment on table audita.cash_recurrences is 'V4: contas que se repetem todo mês (a pagar ou a receber). Geram contas em cash_bills; não são caixa efetivo.';

create table audita.cash_bills (
  id             uuid primary key default gen_random_uuid(),
  recurrence_id  uuid references audita.cash_recurrences (id) on delete restrict,
  kind           text not null check (kind in ('recebimento', 'pagamento')),
  category       text not null check (category in ('recebimento', 'custo_direto', 'fixo', 'pro_labore', 'tributo', 'outro')),
  description    text not null check (length(btrim(description)) between 3 and 300),
  counterparty   text check (counterparty is null or length(counterparty) <= 200),
  amount         numeric(14, 2) not null check (amount > 0),
  due_on         date not null,
  client_id      uuid references audita.clients (id) on delete restrict,
  status         text not null default 'aberta' check (status in ('aberta', 'paga', 'cancelada')),
  paid_entry_id  uuid references audita.cash_entries (id) on delete restrict,
  paid_at        timestamptz,
  cancel_reason  text check (cancel_reason is null or length(cancel_reason) <= 500),
  canceled_at    timestamptz,
  is_test        boolean not null default false,
  created_at     timestamptz not null default now(),
  created_by     uuid default auth.uid(),
  constraint cash_bills_category_kind check ((kind = 'recebimento') = (category = 'recebimento')),
  constraint cash_bills_paid check ((status = 'paga') = (paid_entry_id is not null and paid_at is not null)),
  constraint cash_bills_canceled check ((status = 'cancelada') = (canceled_at is not null)),
  constraint cash_bills_recurrence_due unique (recurrence_id, due_on)
);
comment on table audita.cash_bills is 'V4: contas a pagar e a receber (previstos). Viram lançamento em cash_entries só quando pagas/recebidas.';
create index cash_bills_open_idx on audita.cash_bills (due_on) where status = 'aberta';
create unique index cash_bills_entry_idx on audita.cash_bills (paid_entry_id) where paid_entry_id is not null;

create trigger cash_recurrences_audit after insert or update on audita.cash_recurrences
  for each row execute function audita.log_row_change('id');
create trigger cash_bills_audit after insert or update on audita.cash_bills
  for each row execute function audita.log_row_change('id');

-- Nada de exclusão física (também para quem tiver privilégio de tabela)
create or replace function audita.cash_bills_no_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  raise exception 'Contas não são excluídas; cancele ou encerre' using errcode = '42501';
end;
$$;
create trigger cash_recurrences_no_delete before delete on audita.cash_recurrences
  for each row execute function audita.cash_bills_no_delete();
create trigger cash_bills_no_delete before delete on audita.cash_bills
  for each row execute function audita.cash_bills_no_delete();

-- ---------------------------------------------------------------------------------------------------------------------
-- 2. Datas: vencimento no dia escolhido (ou no último dia do mês, se o mês for mais curto)
-- ---------------------------------------------------------------------------------------------------------------------
create or replace function audita.caixa_vencimento(p_mes date, p_dia smallint)
returns date
language sql
immutable
set search_path = ''
as $$
  select make_date(extract(year from p_mes)::integer, extract(month from p_mes)::integer,
                   least(p_dia::integer, extract(day from (date_trunc('month', p_mes) + interval '1 month - 1 day'))::integer));
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- 3. Geração das contas das recorrentes (interna) — até p_ate, uma por mês, sem repetir (unique recurrence/due)
-- ---------------------------------------------------------------------------------------------------------------------
create or replace function audita.caixa_gerar_interno(p_ate date)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  r audita.cash_recurrences;
  v_mes date;
  v_venc date;
  v_n integer := 0;
  v_c integer;
begin
  for r in select * from audita.cash_recurrences x where x.status = 'ativa' and x.starts_on <= p_ate loop
    v_mes := date_trunc('month', r.starts_on)::date;
    while v_mes <= p_ate loop
      v_venc := audita.caixa_vencimento(v_mes, r.due_day);
      exit when v_venc > p_ate or (r.ends_on is not null and v_venc > r.ends_on);
      if v_venc >= r.starts_on then
        insert into audita.cash_bills (recurrence_id, kind, category, description, counterparty, amount, due_on, client_id, is_test, created_by)
        values (r.id, r.kind, r.category, r.description, r.counterparty, r.amount, v_venc, r.client_id, r.is_test, r.created_by)
        on conflict (recurrence_id, due_on) do nothing;
        get diagnostics v_c = row_count;
        v_n := v_n + v_c;
      end if;
      v_mes := (v_mes + interval '1 month')::date;
    end loop;
  end loop;
  return v_n;
end;
$$;
comment on function audita.caixa_gerar_interno(date) is 'V4 (interna): cria as contas das recorrentes ativas com vencimento até p_ate.';
revoke all on function audita.caixa_gerar_interno(date) from public, anon, authenticated, audita_robo;

-- Horizonte: 40 dias à frente (o mês que vem já aparece em "Próximas")
create or replace function audita.caixa_gerar_contas()
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not audita.is_admin() then
    raise exception 'Acesso não autorizado' using errcode = '42501';
  end if;
  return audita.caixa_gerar_interno((now() at time zone 'America/Sao_Paulo')::date + 40);
end;
$$;
revoke all on function audita.caixa_gerar_contas() from public, anon;
grant execute on function audita.caixa_gerar_contas() to authenticated;

create or replace function audita.robo_caixa_gerar(p_dia date)
returns integer
language sql
volatile
security definer
set search_path = ''
as $$
  select audita.caixa_gerar_interno(coalesce(p_dia, (now() at time zone 'America/Sao_Paulo')::date) + 40);
$$;
revoke all on function audita.robo_caixa_gerar(date) from public, anon, authenticated;
grant execute on function audita.robo_caixa_gerar(date) to audita_robo;

-- ---------------------------------------------------------------------------------------------------------------------
-- 4. Nova conta (avulsa ou mensal)
-- ---------------------------------------------------------------------------------------------------------------------
create or replace function audita.caixa_nova_conta(
  p_categoria text, p_descricao text, p_contraparte text, p_valor numeric, p_vencimento date,
  p_mensal boolean default false, p_ate date default null, p_cliente uuid default null, p_teste boolean default false
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_tipo text;
  v_id uuid;
  v_rec uuid;
begin
  if not audita.is_admin() then
    raise exception 'Acesso não autorizado' using errcode = '42501';
  end if;
  if p_categoria is null or p_categoria not in ('recebimento', 'custo_direto', 'fixo', 'pro_labore', 'tributo', 'outro') then
    raise exception 'Tipo inválido' using errcode = '22023';
  end if;
  if p_valor is null or p_valor <= 0 or p_valor <> round(p_valor, 2) then
    raise exception 'Valor inválido' using errcode = '22023';
  end if;
  if p_vencimento is null then
    raise exception 'Informe o vencimento' using errcode = '22023';
  end if;
  if p_ate is not null and p_ate < p_vencimento then
    raise exception 'O fim da recorrência é antes do primeiro vencimento' using errcode = '22023';
  end if;
  v_tipo := case when p_categoria = 'recebimento' then 'recebimento' else 'pagamento' end;
  if coalesce(p_mensal, false) then
    insert into audita.cash_recurrences (kind, category, description, counterparty, amount, due_day, starts_on, ends_on, client_id, is_test)
    values (v_tipo, p_categoria, btrim(p_descricao), nullif(btrim(coalesce(p_contraparte, '')), ''), p_valor,
            extract(day from p_vencimento)::smallint, p_vencimento, p_ate, p_cliente, coalesce(p_teste, false))
    returning id into v_rec;
    perform audita.caixa_gerar_interno(greatest(p_vencimento, (now() at time zone 'America/Sao_Paulo')::date + 40));
    return v_rec;
  end if;
  insert into audita.cash_bills (kind, category, description, counterparty, amount, due_on, client_id, is_test)
  values (v_tipo, p_categoria, btrim(p_descricao), nullif(btrim(coalesce(p_contraparte, '')), ''), p_valor, p_vencimento, p_cliente, coalesce(p_teste, false))
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function audita.caixa_nova_conta(text, text, text, numeric, date, boolean, date, uuid, boolean) from public, anon;
grant execute on function audita.caixa_nova_conta(text, text, text, numeric, date, boolean, date, uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------------------------------------------------
-- 5. Pagar / receber: cria o lançamento efetivo (data não futura) e liga à conta
-- ---------------------------------------------------------------------------------------------------------------------
create or replace function audita.caixa_pagar_conta(p_conta uuid, p_data date, p_valor numeric default null, p_referencia text default null)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  b audita.cash_bills;
  v_entry uuid;
  v_valor numeric(14, 2);
begin
  if not audita.is_admin() then
    raise exception 'Acesso não autorizado' using errcode = '42501';
  end if;
  select * into b from audita.cash_bills x where x.id = p_conta for update;
  if b.id is null or b.status <> 'aberta' then
    raise exception 'Conta não encontrada ou já resolvida' using errcode = '22023';
  end if;
  v_valor := coalesce(p_valor, b.amount);
  if v_valor <= 0 or v_valor <> round(v_valor, 2) then
    raise exception 'Valor inválido' using errcode = '22023';
  end if;
  insert into audita.cash_entries (occurred_on, kind, category, amount, description, counterparty, reference, client_id, is_test)
  values (coalesce(p_data, (now() at time zone 'America/Sao_Paulo')::date), b.kind, b.category, v_valor, b.description, b.counterparty,
          left(coalesce(nullif(btrim(coalesce(p_referencia, '')), ''), 'Conta com vencimento em ' || to_char(b.due_on, 'DD/MM/YYYY')), 200),
          b.client_id, b.is_test)
  returning id into v_entry;
  update audita.cash_bills set status = 'paga', paid_entry_id = v_entry, paid_at = now() where id = b.id;
  return v_entry;
end;
$$;
revoke all on function audita.caixa_pagar_conta(uuid, date, numeric, text) from public, anon;
grant execute on function audita.caixa_pagar_conta(uuid, date, numeric, text) to authenticated;

create or replace function audita.caixa_cancelar_conta(p_conta uuid, p_motivo text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not audita.is_admin() then
    raise exception 'Acesso não autorizado' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_motivo, ''))) < 3 then
    raise exception 'Informe o motivo' using errcode = '23514';
  end if;
  update audita.cash_bills set status = 'cancelada', canceled_at = now(), cancel_reason = left(btrim(p_motivo), 500)
   where id = p_conta and status = 'aberta';
  if not found then
    raise exception 'Conta não encontrada ou já resolvida' using errcode = '22023';
  end if;
end;
$$;
revoke all on function audita.caixa_cancelar_conta(uuid, text) from public, anon;
grant execute on function audita.caixa_cancelar_conta(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------------------------------------------------
-- 6. Recorrente: alterar (vale para as contas abertas de hoje em diante) e encerrar
-- ---------------------------------------------------------------------------------------------------------------------
create or replace function audita.caixa_alterar_recorrente(p_id uuid, p_descricao text, p_contraparte text, p_valor numeric, p_dia smallint)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  r audita.cash_recurrences;
begin
  if not audita.is_admin() then
    raise exception 'Acesso não autorizado' using errcode = '42501';
  end if;
  if p_valor is null or p_valor <= 0 or p_valor <> round(p_valor, 2) or p_dia is null or p_dia not between 1 and 31
     or length(btrim(coalesce(p_descricao, ''))) < 3 then
    raise exception 'Dados inválidos' using errcode = '22023';
  end if;
  update audita.cash_recurrences
     set description = btrim(p_descricao), counterparty = nullif(btrim(coalesce(p_contraparte, '')), ''), amount = p_valor, due_day = p_dia,
         updated_at = now()
   where id = p_id and status = 'ativa'
  returning * into r;
  if r.id is null then
    raise exception 'Recorrente não encontrada ou encerrada' using errcode = '22023';
  end if;
  -- Contas ainda abertas de hoje em diante seguem o novo valor e o novo dia; as passadas ficam como estavam
  update audita.cash_bills b
     set description = r.description, counterparty = r.counterparty, amount = r.amount,
         due_on = audita.caixa_vencimento(b.due_on, r.due_day)
   where b.recurrence_id = r.id and b.status = 'aberta' and b.due_on >= v_hoje
     and audita.caixa_vencimento(b.due_on, r.due_day) >= v_hoje
     and not exists (select 1 from audita.cash_bills o where o.recurrence_id = r.id and o.id <> b.id
                       and o.due_on = audita.caixa_vencimento(b.due_on, r.due_day));
end;
$$;
revoke all on function audita.caixa_alterar_recorrente(uuid, text, text, numeric, smallint) from public, anon;
grant execute on function audita.caixa_alterar_recorrente(uuid, text, text, numeric, smallint) to authenticated;

create or replace function audita.caixa_encerrar_recorrente(p_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if not audita.is_admin() then
    raise exception 'Acesso não autorizado' using errcode = '42501';
  end if;
  update audita.cash_recurrences
     set status = 'encerrada', ended_at = now(), ends_on = greatest(starts_on, least(coalesce(ends_on, v_hoje), v_hoje)), updated_at = now()
   where id = p_id and status = 'ativa';
  if not found then
    raise exception 'Recorrente não encontrada ou já encerrada' using errcode = '22023';
  end if;
  -- Contas futuras ainda abertas deixam de valer (as vencidas continuam para você decidir)
  update audita.cash_bills set status = 'cancelada', canceled_at = now(), cancel_reason = 'Recorrência encerrada'
   where recurrence_id = p_id and status = 'aberta' and due_on > v_hoje;
end;
$$;
revoke all on function audita.caixa_encerrar_recorrente(uuid) from public, anon;
grant execute on function audita.caixa_encerrar_recorrente(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------------------------------
-- 7. Estorno do lançamento de uma conta: a conta volta a ficar aberta
-- ---------------------------------------------------------------------------------------------------------------------
create or replace function audita.cash_entries_reabrir_conta()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'estornado' and old.status = 'lancado' then
    update audita.cash_bills set status = 'aberta', paid_entry_id = null, paid_at = null where paid_entry_id = new.id and status = 'paga';
  end if;
  return null;
end;
$$;
create trigger cash_entries_reabrir_conta after update on audita.cash_entries
  for each row execute function audita.cash_entries_reabrir_conta();

-- ---------------------------------------------------------------------------------------------------------------------
-- 8. RLS e privilégios — só o administrador lê; escrita só pelas funções acima
-- ---------------------------------------------------------------------------------------------------------------------
alter table audita.cash_recurrences enable row level security;
alter table audita.cash_bills enable row level security;
create policy cash_recurrences_select on audita.cash_recurrences for select to authenticated using ((select audita.is_admin()));
create policy cash_bills_select on audita.cash_bills for select to authenticated using ((select audita.is_admin()));
revoke all on audita.cash_recurrences, audita.cash_bills from public, anon, authenticated;
grant select on audita.cash_recurrences, audita.cash_bills to authenticated;
grant select, insert, update on audita.cash_recurrences, audita.cash_bills to service_role;
revoke all on function audita.cash_bills_no_delete(), audita.cash_entries_reabrir_conta() from public, anon, authenticated;
revoke all on function audita.caixa_vencimento(date, smallint) from public, anon;
grant execute on function audita.caixa_vencimento(date, smallint) to authenticated;

-- ---------------------------------------------------------------------------------------------------------------------
-- 9. Resumo das 8h: contas que vencem hoje ou estão atrasadas (só para o administrador)
-- ---------------------------------------------------------------------------------------------------------------------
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
                   where r.status = 'emitida' and q.status = 'emitida' and r.valid_until <= p_dia + 7 and (v_teste or not r.is_test)),
    'contas', case when u.role = 'admin' then (select count(*) from audita.cash_bills b where b.status = 'aberta' and b.due_on <= p_dia and (v_teste or not b.is_test)) else 0 end,
    'contas_atrasadas', case when u.role = 'admin' then (select count(*) from audita.cash_bills b where b.status = 'aberta' and b.due_on < p_dia and (v_teste or not b.is_test)) else 0 end
  );
end;
$$;
