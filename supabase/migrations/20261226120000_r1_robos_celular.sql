-- AUDITA — R1: app no celular (V2) e robôs da prospecção (pedido do Diretor em 25/12/2026; especificação em
-- docs/ESPEC_APP_CELULAR_E_ROBOS.md, seções 3 a 6). Somente aditiva: tabelas, funções e papel novos. Duas mudanças em
-- objetos existentes, sem perda de dado nem mudança de comportamento:
--   * audita.leads.source passa a aceitar também 'robo_site' (lead criado pelo robô a partir do site da empresa);
--   * audita.prospect_email_quota() passa a ler o cálculo de audita.prospect_email_quota_core(), com o MESMO corpo, para
--     que o robô use exatamente a mesma cota (aquecimento e pausa por devolução) sem duplicar a regra.
--
-- Tabelas novas (todas com RLS):
--   prospect_research   resultado do pesquisador por empresa da carteira (site, WhatsApp publicado, evidência)
--   daily_queue         fila do dia (até 20 contatos por dia útil)
--   message_templates   textos que chegam ao cliente (WhatsApp, e-mails D2/D7/D14) com aprovação do Diretor
--   email_cadence       e-mails programados da cadência (D2, D7, D14)
--   push_subscriptions  inscrições de notificação por usuário e aparelho
--   notifications       central de avisos (o robô cria; o usuário lê)
--   reminders           lembretes do que precisa do usuário
--   robot_runs          execução de cada tarefa do robô
--
-- Papel audita_robo: criado NOLOGIN, só com USAGE no schema e EXECUTE nas funções robo_*. O LOGIN e a senha são ligados
-- à mão no servidor (deploy/servidor/robos/README.md), sem senha no Git:
--   alter role audita_robo with login password '<senha>';   -- enviado pela entrada padrão do psql (nunca na linha de comando)
--
-- Feriados: não havia cálculo de feriados no projeto; aqui entram os nacionais fixos e os móveis (Carnaval, Sexta-feira
-- Santa e Corpus Christi, a partir da Páscoa). Carnaval e Corpus Christi são ponto facultativo nacional, mas para a
-- prospecção contam como dia não útil (pouca gente nas empresas).

-- =====================================================================================================================
-- 0. Papel do robô
-- =====================================================================================================================
do $$
begin
  if not exists (select 1 from pg_catalog.pg_roles where rolname = 'audita_robo') then
    create role audita_robo nologin noinherit connection limit 5;
  end if;
end
$$;
grant usage on schema audita to audita_robo;

-- =====================================================================================================================
-- 1. Datas: feriados nacionais, dias úteis e horário de São Paulo
-- =====================================================================================================================
create or replace function audita.pascoa(p_ano integer)
returns date
language plpgsql
immutable
set search_path = ''
as $$
declare
  a integer := p_ano % 19;
  b integer := p_ano / 100;
  c integer := p_ano % 100;
  d integer; e integer; f integer; g integer; h integer; i integer; k integer; l integer; m integer;
begin
  -- Algoritmo de Meeus/Jones/Butcher (calendário gregoriano)
  d := b / 4; e := b % 4; f := (b + 8) / 25; g := (b - f + 1) / 3;
  h := (19 * a + b - d - g + 15) % 30;
  i := c / 4; k := c % 4;
  l := (32 + 2 * e + 2 * i - h - k) % 7;
  m := (a + 11 * h + 22 * l) / 451;
  return make_date(p_ano, (h + l - 7 * m + 114) / 31, ((h + l - 7 * m + 114) % 31) + 1);
end;
$$;
comment on function audita.pascoa(integer) is 'Domingo de Páscoa do ano (Meeus/Jones/Butcher).';

create or replace function audita.feriados_nacionais(p_ano integer)
returns table (dia date, nome text)
language sql
immutable
set search_path = ''
as $$
  select make_date(p_ano, x.m, x.d), x.nome
    from (values (1, 1, 'Confraternização Universal'), (4, 21, 'Tiradentes'), (5, 1, 'Dia do Trabalho'),
                 (9, 7, 'Independência do Brasil'), (10, 12, 'Nossa Senhora Aparecida'), (11, 2, 'Finados'),
                 (11, 15, 'Proclamação da República'), (11, 20, 'Dia Nacional de Zumbi e da Consciência Negra'),
                 (12, 25, 'Natal')) as x(m, d, nome)
  union all
  select audita.pascoa(p_ano) + y.desloc, y.nome
    from (values (-48, 'Carnaval (segunda-feira)'), (-47, 'Carnaval (terça-feira)'), (-2, 'Sexta-feira Santa'),
                 (60, 'Corpus Christi')) as y(desloc, nome);
$$;
comment on function audita.feriados_nacionais(integer) is 'Feriados nacionais fixos e móveis (Carnaval e Corpus Christi entram como dia não útil da prospecção).';

create or replace function audita.dia_util(p_dia date)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_dia is not null
     and extract(isodow from p_dia) < 6
     and not exists (select 1 from audita.feriados_nacionais(extract(year from p_dia)::integer) f where f.dia = p_dia);
$$;
comment on function audita.dia_util(date) is 'Segunda a sexta, fora dos feriados nacionais (fixos e móveis).';

create or replace function audita.proximo_dia_util(p_dia date)
returns date
language plpgsql
immutable
set search_path = ''
as $$
declare
  d date := p_dia;
begin
  for i in 1..30 loop
    exit when audita.dia_util(d);
    d := d + 1;
  end loop;
  return d;
end;
$$;
comment on function audita.proximo_dia_util(date) is 'O próprio dia, se for útil; senão, o próximo dia útil.';

create or replace function audita.somar_dias_uteis(p_dia date, p_n integer)
returns date
language plpgsql
immutable
set search_path = ''
as $$
declare
  d date := p_dia;
  falta integer := greatest(coalesce(p_n, 0), 0);
begin
  while falta > 0 loop
    d := d + 1;
    if audita.dia_util(d) then
      falta := falta - 1;
    end if;
  end loop;
  return d;
end;
$$;

-- Instante de uma hora cheia de um dia no fuso de São Paulo (ex.: 9h do dia útil seguinte)
create or replace function audita.sp_hora(p_dia date, p_hora integer)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select (p_dia + make_interval(hours => p_hora)) at time zone 'America/Sao_Paulo';
$$;

-- E-mail de domínio próprio (não é de provedor gratuito). A mesma lista está em robos/src/site.ts.
create or replace function audita.email_dominio_proprio(p_email text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_email is not null
     and lower(p_email) ~ '^[^\s@]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$'
     and split_part(lower(p_email), '@', 2) not in (
       'gmail.com', 'googlemail.com', 'hotmail.com', 'hotmail.com.br', 'outlook.com', 'outlook.com.br', 'live.com',
       'live.com.br', 'msn.com', 'yahoo.com', 'yahoo.com.br', 'ymail.com', 'uol.com.br', 'bol.com.br', 'terra.com.br',
       'ig.com.br', 'icloud.com', 'me.com', 'mac.com', 'globo.com', 'globomail.com', 'r7.com', 'zipmail.com.br',
       'oi.com.br', 'aol.com', 'protonmail.com', 'proton.me', 'gmx.com', 'yandex.com', 'mail.com');
$$;

-- Tamanho de um texto de notificação como aparece no iPhone: emoji conta 2; seletor de variação e junção não contam.
-- A mesma regra está em robos/src/textos.ts (tamanhoAviso), conferida nos testes.
create or replace function audita.aviso_tamanho(p_texto text)
returns integer
language sql
immutable
set search_path = ''
as $$
  select coalesce(length(regexp_replace(p_texto, '[\uFE0F\u200D]', '', 'g'))
       + length(regexp_replace(p_texto, '[^\u2190-\u21FF\u2300-\u23FF\u2460-\u24FF\u25A0-\u27BF\u2900-\u297F\u2B00-\u2BFF\U0001F000-\U0001FAFF]', '', 'g')), 0);
$$;

revoke all on function audita.pascoa(integer), audita.feriados_nacionais(integer), audita.dia_util(date),
  audita.proximo_dia_util(date), audita.somar_dias_uteis(date, integer), audita.sp_hora(date, integer),
  audita.email_dominio_proprio(text), audita.aviso_tamanho(text) from public, anon;
grant execute on function audita.pascoa(integer), audita.feriados_nacionais(integer), audita.dia_util(date),
  audita.proximo_dia_util(date), audita.somar_dias_uteis(date, integer), audita.sp_hora(date, integer),
  audita.email_dominio_proprio(text), audita.aviso_tamanho(text) to authenticated, audita_robo;

-- =====================================================================================================================
-- 2. Ajustes em objetos existentes (sem perda de dado)
-- =====================================================================================================================
-- Origem do lead: 'robo_site' = criado pelo robô com o WhatsApp publicado no site da empresa (evidência no lead)
alter table audita.leads drop constraint leads_source_check;
alter table audita.leads add constraint leads_source_check check (source in ('receita', 'manual', 'robo_site'));

-- Cota do e-mail: o cálculo vai para uma função interna (mesmo corpo), usada pela tela e pelo robô
create or replace function audita.prospect_email_quota_core()
returns table (configured boolean, batch_allowed boolean, daily_limit integer, sent_today integer, bounce_rate numeric, paused boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c audita.prospect_email_config;
  first_day date;
  bdays integer := 0;
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  recent integer;
  bounced integer;
begin
  select * into c from audita.prospect_email_config where id = 1;
  select min((s.sent_at at time zone 'America/Sao_Paulo')::date) into first_day
    from audita.prospect_email_sends s where s.status in ('enviado', 'devolvido');
  if first_day is not null then
    select count(*) into bdays from generate_series(first_day, today - 1, interval '1 day') d where extract(isodow from d) < 6;
  end if;
  select count(*), count(*) filter (where s.status = 'devolvido') into recent, bounced
    from (select x.status from audita.prospect_email_sends x where x.status in ('enviado', 'devolvido') order by x.sent_at desc limit 100) s;
  return query select
    (c.api_key_cipher is not null and c.sender_name is not null),
    (c.legal_validated_on is not null),
    least(c.daily_max, c.daily_start + 5 * bdays),
    (select count(*)::int from audita.prospect_email_sends s
      where s.status in ('enviado', 'devolvido', 'simulado') and (s.sent_at at time zone 'America/Sao_Paulo')::date = today),
    case when recent = 0 then 0 else round(bounced::numeric / recent, 4) end,
    (recent >= 20 and bounced::numeric / recent > 0.03);
end;
$$;
revoke all on function audita.prospect_email_quota_core() from public, anon, authenticated;

create or replace function audita.prospect_email_quota()
returns table (configured boolean, batch_allowed boolean, daily_limit integer, sent_today integer, bounce_rate numeric, paused boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not audita.can_operate() then
    raise exception 'Acesso não autorizado' using errcode = '42501';
  end if;
  return query select * from audita.prospect_email_quota_core();
end;
$$;
revoke all on function audita.prospect_email_quota() from public, anon;
grant execute on function audita.prospect_email_quota() to authenticated;

-- =====================================================================================================================
-- 3. Tabelas
-- =====================================================================================================================
-- Sinal "escrita do robô" válido só dentro da transação da função robo_* (como audita.marca_devolucao, da P6)
create or replace function audita.robo_escrevendo()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(current_setting('audita.robo', true), '') = 'sim';
$$;
revoke all on function audita.robo_escrevendo() from public, anon;
grant execute on function audita.robo_escrevendo() to authenticated, audita_robo;

-- Tabelas que só o robô escreve: qualquer outra escrita é recusada (além de não haver permissão)
create or replace function audita.robo_somente()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Registro do robô não é excluído (%)', tg_table_name using errcode = '42501';
  end if;
  if not audita.robo_escrevendo() then
    raise exception 'Somente o robô grava em % ', tg_table_name using errcode = '42501';
  end if;
  return new;
end;
$$;

-- 3.1 Pesquisa do site --------------------------------------------------------------------------------------------
create table audita.prospect_research (
  cnpj            text primary key check (cnpj ~ '^[0-9A-Z]{12}\d{2}$'),
  status          text not null check (status in ('encontrado', 'sem_whatsapp', 'sem_site', 'bloqueado', 'erro')),
  site            text check (site is null or (site ~ '^https?://' and length(site) <= 300)),
  whatsapp        text check (whatsapp is null or whatsapp ~ '^55\d{10,11}$'),
  whatsapp_mobile boolean,
  evidence_url    text check (evidence_url is null or (evidence_url ~ '^https?://' and length(evidence_url) <= 500)),
  email_found     text check (email_found is null or (email_found = lower(email_found) and length(email_found) <= 254 and email_found ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$')),
  error           text check (error is null or length(error) <= 300),
  attempts        integer not null default 1 check (attempts >= 0),
  researched_at   timestamptz not null default now(),
  is_test         boolean not null default false,
  constraint prospect_research_found check ((status = 'encontrado') = (whatsapp is not null and evidence_url is not null))
);
comment on table audita.prospect_research is 'Pesquisador (robô): WhatsApp publicado no site da própria empresa, com a URL da página como evidência. Só o robô grava.';
create index prospect_research_found on audita.prospect_research (whatsapp) where status = 'encontrado';
create trigger prospect_research_robo before insert or update or delete on audita.prospect_research
  for each row execute function audita.robo_somente();

-- 3.2 Fila do dia -------------------------------------------------------------------------------------------------
create table audita.daily_queue (
  id              uuid primary key default gen_random_uuid(),
  day             date not null,
  position        smallint not null check (position between 1 and 20),
  lead_id         uuid not null references audita.leads (id) on delete restrict,
  cnpj            text not null check (cnpj ~ '^[0-9A-Z]{12}\d{2}$'),
  legal_name      text not null,
  trade_name      text,
  niche_code      text,
  segment         text not null check (length(segment) <= 60),
  city            text not null check (length(city) <= 80),
  reason          text not null check (length(reason) <= 120),
  reasons         text[] not null default '{}',
  group_code      text not null check (group_code in ('quente', 'morno')),
  score           smallint,
  whatsapp        text not null check (whatsapp ~ '^55\d{10,11}$'),
  whatsapp_mobile boolean not null default false,
  evidence_url    text not null check (evidence_url ~ '^https?://' and length(evidence_url) <= 500),
  status          text not null default 'pendente' check (status in ('pendente', 'enviado', 'sem_whatsapp', 'pulado', 'nao_contatar', 'respondeu', 'quer_diagnostico')),
  template_code   text check (template_code is null or length(template_code) <= 60),
  marked_at       timestamptz,
  marked_by       uuid,
  is_test         boolean not null default false,
  created_at      timestamptz not null default now(),
  unique (day, position),
  unique (day, lead_id)
);
comment on table audita.daily_queue is 'Fila do dia (robô, dias úteis às 7h30): até 20 empresas com WhatsApp publicado no próprio site; o usuário marca o resultado.';
create index daily_queue_lead on audita.daily_queue (lead_id);
create index daily_queue_status on audita.daily_queue (status, marked_at);

create or replace function audita.daily_queue_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Itens da fila não são excluídos' using errcode = '42501';
  end if;
  if audita.robo_escrevendo() then
    if tg_op = 'INSERT' then
      new.created_at := now();
    end if;
    return new;
  end if;
  if tg_op = 'INSERT' then
    raise exception 'Somente o robô monta a fila do dia' using errcode = '42501';
  end if;
  if (to_jsonb(new) - 'status' - 'template_code' - 'marked_at' - 'marked_by') <> (to_jsonb(old) - 'status' - 'template_code' - 'marked_at' - 'marked_by') then
    raise exception 'Na fila só se marca o resultado' using errcode = '42501';
  end if;
  if new.status is distinct from old.status then
    if not (
      (old.status in ('pendente', 'pulado') and new.status in ('enviado', 'sem_whatsapp', 'pulado', 'nao_contatar'))
      or (old.status = 'enviado' and new.status in ('respondeu', 'quer_diagnostico', 'nao_contatar'))
      or (old.status = 'respondeu' and new.status in ('quer_diagnostico', 'nao_contatar'))
    ) then
      raise exception 'Resultado inválido para este contato (% → %)', old.status, new.status using errcode = '22023';
    end if;
    new.marked_at := now();
    new.marked_by := (select auth.uid());
  else
    new.marked_at := old.marked_at;
    new.marked_by := old.marked_by;
  end if;
  return new;
end;
$$;
create trigger daily_queue_guard before insert or update or delete on audita.daily_queue
  for each row execute function audita.daily_queue_guard();

-- 3.3 Textos que chegam ao cliente --------------------------------------------------------------------------------
create table audita.message_templates (
  id            uuid primary key default gen_random_uuid(),
  code          text not null check (code in ('whatsapp_diagnostico', 'email_d2', 'email_d7', 'email_d14')),
  channel       text not null check (channel in ('whatsapp', 'email')),
  step          text check (step is null or step in ('D2', 'D7', 'D14')),
  version       integer not null default 1 check (version >= 1),
  subject       text check (subject is null or length(btrim(subject)) between 5 and 150),
  body          text not null check (length(btrim(body)) between 20 and 3000),
  notes         text check (notes is null or length(notes) <= 500),
  status        text not null default 'aguardando_aprovacao' check (status in ('aguardando_aprovacao', 'aprovado', 'ajuste_pedido', 'substituido')),
  review_note   text check (review_note is null or length(btrim(review_note)) between 3 and 500),
  reviewed_at   timestamptz,
  reviewed_by   uuid,
  approved_at   timestamptz,
  approved_by   uuid,
  is_test       boolean not null default false,
  created_at    timestamptz not null default now(),
  created_by    uuid,
  unique (code, version),
  constraint message_templates_channel check (
    (channel = 'whatsapp' and code = 'whatsapp_diagnostico' and step is null and subject is null)
    or (channel = 'email' and step is not null and code = 'email_' || lower(step) and subject is not null)),
  constraint message_templates_approved check (status <> 'aprovado' or approved_at is not null)
);
comment on table audita.message_templates is 'Textos que chegam ao cliente (WhatsApp do diagnóstico e e-mails D2/D7/D14). Só entram em uso depois da aprovação do Diretor. Texto da versão é imutável.';
create unique index message_templates_one_approved on audita.message_templates (code) where status = 'aprovado';

create or replace function audita.message_templates_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Textos não são excluídos' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' then
    -- Toda versão nova nasce aguardando a aprovação do Diretor
    new.version := coalesce((select max(t.version) from audita.message_templates t where t.code = new.code), 0) + 1;
    new.status := 'aguardando_aprovacao';
    new.review_note := null; new.reviewed_at := null; new.reviewed_by := null;
    new.approved_at := null; new.approved_by := null;
    new.created_at := now();
    new.created_by := (select auth.uid());
    return new;
  end if;
  if (to_jsonb(new) - 'status' - 'review_note' - 'reviewed_at' - 'reviewed_by' - 'approved_at' - 'approved_by')
     <> (to_jsonb(old) - 'status' - 'review_note' - 'reviewed_at' - 'reviewed_by' - 'approved_at' - 'approved_by') then
    raise exception 'O texto de uma versão não muda: crie uma versão nova' using errcode = '42501';
  end if;
  if new.status is not distinct from old.status then
    new.review_note := old.review_note; new.reviewed_at := old.reviewed_at; new.reviewed_by := old.reviewed_by;
    new.approved_at := old.approved_at; new.approved_by := old.approved_by;
    return new;
  end if;
  -- Troca interna: a aprovada anterior passa a substituída quando outra versão é aprovada
  if old.status = 'aprovado' and new.status = 'substituido' and current_setting('audita.troca_texto', true) = 'sim' then
    new.approved_at := old.approved_at; new.approved_by := old.approved_by;
    return new;
  end if;
  if old.status <> 'aguardando_aprovacao' or new.status not in ('aprovado', 'ajuste_pedido') then
    raise exception 'Mudança de situação não permitida (% → %)', old.status, new.status using errcode = '22023';
  end if;
  if not audita.is_master() then
    raise exception 'Somente o Diretor aprova os textos' using errcode = '42501';
  end if;
  new.reviewed_at := now();
  new.reviewed_by := (select auth.uid());
  if new.status = 'aprovado' then
    new.approved_at := now();
    new.approved_by := (select auth.uid());
    new.review_note := null;
  else
    if new.review_note is null or length(btrim(new.review_note)) < 3 then
      raise exception 'Diga em poucas palavras o que ajustar' using errcode = '23514';
    end if;
    new.approved_at := null;
    new.approved_by := null;
  end if;
  return new;
end;
$$;
create trigger message_templates_guard before insert or update or delete on audita.message_templates
  for each row execute function audita.message_templates_guard();

-- Ao aprovar uma versão, a aprovada anterior do mesmo texto passa a substituída ANTES de gravar a nova (o índice único
-- parcial só admite uma aprovada por texto). Se o guarda recusar a aprovação, tudo volta atrás.
create or replace function audita.message_templates_troca()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform set_config('audita.troca_texto', 'sim', true);
  update audita.message_templates set status = 'substituido' where code = new.code and status = 'aprovado' and id <> new.id;
  perform set_config('audita.troca_texto', '', true);
  return new;
end;
$$;
create trigger message_templates_troca before update of status on audita.message_templates
  for each row when (new.status = 'aprovado' and old.status is distinct from 'aprovado')
  execute function audita.message_templates_troca();
create trigger message_templates_audit after insert or update on audita.message_templates
  for each row execute function audita.log_row_change('id');

-- 3.4 Cadência de e-mails -----------------------------------------------------------------------------------------
create table audita.email_cadence (
  id            uuid primary key default gen_random_uuid(),
  lead_id       uuid not null references audita.leads (id) on delete restrict,
  queue_id      uuid references audita.daily_queue (id) on delete restrict,
  step          text not null check (step in ('D2', 'D7', 'D14')),
  email         text not null check (email = lower(email) and length(email) <= 254),
  planned_on    date not null,
  status        text not null default 'programado' check (status in ('programado', 'enviado', 'simulado', 'falhou', 'cancelado', 'expirado')),
  template_id   uuid references audita.message_templates (id) on delete restrict,
  send_id       uuid references audita.prospect_email_sends (id) on delete restrict,
  provider_id   text check (provider_id is null or length(provider_id) <= 200),
  sent_at       timestamptz,
  error         text check (error is null or length(error) <= 300),
  cancel_reason text check (cancel_reason is null or length(cancel_reason) <= 200),
  is_test       boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (lead_id, step)
);
comment on table audita.email_cadence is 'E-mails da cadência (D2, D7, D14 depois do WhatsApp), só com textos aprovados, pelo mesmo Brevo, cota e descadastro do módulo de e-mail.';
create index email_cadence_due on audita.email_cadence (planned_on) where status = 'programado';
create trigger email_cadence_robo before insert or update or delete on audita.email_cadence
  for each row execute function audita.robo_somente();

-- 3.5 Inscrições de notificação -----------------------------------------------------------------------------------
create table audita.push_subscriptions (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references audita.app_users (user_id) on delete restrict,
  -- Só serviços de push dos navegadores (Apple, Google, Mozilla, Microsoft): o robô nunca chama outro endereço
  endpoint         text not null check (length(endpoint) <= 1000
                     and endpoint ~ '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)+push\.apple\.com|(updates\.)?push\.services\.mozilla\.com|([a-z0-9-]+\.)+notify\.windows\.com)/'),
  p256dh           text not null check (p256dh ~ '^[A-Za-z0-9_-]{40,200}={0,2}$'),
  auth             text not null check (auth ~ '^[A-Za-z0-9_-]{10,100}={0,2}$'),
  device           text check (device is null or length(device) <= 60),
  active           boolean not null default true,
  disabled_reason  text check (disabled_reason is null or disabled_reason in ('cancelada_pelo_usuario', 'recusada_pelo_servico', 'reinscrita')),
  last_success_at  timestamptz,
  last_error_at    timestamptz,
  last_error       text check (last_error is null or length(last_error) <= 300),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
comment on table audita.push_subscriptions is 'Inscrições de notificação (Web Push) por usuário e aparelho. O usuário cria e desativa as próprias; o robô registra o resultado do envio.';
create unique index push_subscriptions_endpoint_active on audita.push_subscriptions (endpoint) where active;
create index push_subscriptions_user on audita.push_subscriptions (user_id) where active;

create or replace function audita.push_subscriptions_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_prev text;
begin
  if tg_op = 'DELETE' then
    raise exception 'Inscrições não são excluídas: desative' using errcode = '42501';
  end if;
  if audita.robo_escrevendo() then
    new.updated_at := now();
    return new;
  end if;
  if tg_op = 'INSERT' then
    if v_uid is null then
      raise exception 'Sessão inválida' using errcode = '42501';
    end if;
    new.user_id := v_uid;
    new.active := true;
    new.disabled_reason := null;
    new.last_success_at := null; new.last_error_at := null; new.last_error := null;
    new.created_at := now();
    new.updated_at := now();
    -- O mesmo aparelho inscrito de novo (ou por outro usuário): a inscrição anterior fica desativada
    v_prev := current_setting('audita.robo', true);
    perform set_config('audita.robo', 'sim', true);
    update audita.push_subscriptions set active = false, disabled_reason = 'reinscrita'
     where endpoint = new.endpoint and active;
    perform set_config('audita.robo', coalesce(v_prev, ''), true);
    return new;
  end if;
  -- Pelo app, só desativar a própria inscrição
  if (to_jsonb(new) - 'active' - 'disabled_reason' - 'updated_at') <> (to_jsonb(old) - 'active' - 'disabled_reason' - 'updated_at')
     or not (old.active and not new.active) then
    raise exception 'Pelo app só é possível desativar a inscrição' using errcode = '42501';
  end if;
  new.disabled_reason := 'cancelada_pelo_usuario';
  new.updated_at := now();
  return new;
end;
$$;
create trigger push_subscriptions_guard before insert or update or delete on audita.push_subscriptions
  for each row execute function audita.push_subscriptions_guard();

-- 3.6 Central de avisos -------------------------------------------------------------------------------------------
create table audita.notifications (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references audita.app_users (user_id) on delete restrict,
  kind         text not null check (kind in ('resumo_dia', 'resumo_fim_semana', 'aprovacao', 'guardiao', 'guardiao_acao', 'semana', 'teste', 'lembrete')),
  -- Cabe inteiro na notificação do iPhone (emoji conta 2)
  title        text not null check (length(btrim(title)) >= 3 and audita.aviso_tamanho(title) <= 32),
  body         text not null check (length(btrim(body)) >= 3 and audita.aviso_tamanho(body) <= 90),
  url          text not null default '/empresa/hoje' check (url ~ '^/empresa(/[A-Za-z0-9/_.#?=&%-]*)?$' and length(url) <= 200),
  badge        integer check (badge is null or badge between 0 and 999),
  dedup_key    text check (dedup_key is null or length(dedup_key) <= 120),
  send_after   timestamptz not null default now(),
  push_status  text not null default 'pendente' check (push_status in ('pendente', 'enviado', 'falhou', 'sem_inscricao', 'silenciado', 'expirado')),
  attempts     integer not null default 0 check (attempts >= 0),
  sent_at      timestamptz,
  read_at      timestamptz,
  opened_at    timestamptz,
  is_test      boolean not null default false,
  created_at   timestamptz not null default now(),
  unique (user_id, dedup_key)
);
comment on table audita.notifications is 'Central de avisos: o robô cria (resumo, semana, guardião) e envia por push; o usuário lê. Pelo app, só a notificação de teste.';
create index notifications_user on audita.notifications (user_id, created_at desc);
create index notifications_pending on audita.notifications (send_after) where push_status = 'pendente';

create or replace function audita.notifications_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_n integer;
begin
  if tg_op = 'DELETE' then
    raise exception 'Avisos não são excluídos' using errcode = '42501';
  end if;
  if audita.robo_escrevendo() then
    if tg_op = 'INSERT' then
      new.created_at := now();
    end if;
    return new;
  end if;
  if tg_op = 'INSERT' then
    if v_uid is null or new.kind is distinct from 'teste' then
      raise exception 'Somente o robô cria avisos; pelo app, só a notificação de teste' using errcode = '42501';
    end if;
    select count(*) into v_n from audita.notifications n
     where n.user_id = v_uid and n.kind = 'teste' and n.created_at > now() - interval '10 minutes';
    if v_n >= 3 then
      raise exception 'Aguarde alguns minutos para pedir outra notificação de teste' using errcode = '23514';
    end if;
    new.user_id := v_uid;
    new.title := '🔔 Notificação de teste';
    new.body := 'Tudo certo! Os avisos da AUDITA chegam neste aparelho.';
    new.url := '/empresa/hoje';
    new.badge := null; new.dedup_key := null;
    new.send_after := now(); new.push_status := 'pendente'; new.attempts := 0;
    new.sent_at := null; new.read_at := null; new.opened_at := null;
    new.created_at := now();
    new.is_test := coalesce((select u.is_test from audita.app_users u where u.user_id = v_uid), false);
    return new;
  end if;
  -- Pelo app, só marcar como lido/aberto
  if (to_jsonb(new) - 'read_at' - 'opened_at') <> (to_jsonb(old) - 'read_at' - 'opened_at') then
    raise exception 'Só é possível marcar o aviso como lido' using errcode = '42501';
  end if;
  if new.opened_at is distinct from old.opened_at then
    new.opened_at := coalesce(old.opened_at, now());
  end if;
  if new.read_at is distinct from old.read_at then
    new.read_at := case when new.read_at is null then null else coalesce(old.read_at, now()) end;
  end if;
  if new.opened_at is not null then
    new.read_at := coalesce(new.read_at, new.opened_at);
  end if;
  return new;
end;
$$;
create trigger notifications_guard before insert or update or delete on audita.notifications
  for each row execute function audita.notifications_guard();

-- 3.7 Lembretes ---------------------------------------------------------------------------------------------------
create table audita.reminders (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references audita.app_users (user_id) on delete restrict,
  due_on      date not null,
  title       text not null check (length(btrim(title)) between 3 and 80),
  detail      text check (detail is null or length(detail) <= 300),
  url         text check (url is null or (url ~ '^/[A-Za-z0-9/_.#?=&%-]*$' and length(url) <= 200)),
  done_at     timestamptz,
  status      text not null default 'ativo' check (status in ('ativo', 'inativo')),
  is_test     boolean not null default false,
  created_at  timestamptz not null default now(),
  created_by  uuid
);
comment on table audita.reminders is 'Lembretes do que precisa do usuário (tela Hoje, "Precisa de você"). Inativação lógica.';
create index reminders_user_due on audita.reminders (user_id, due_on) where done_at is null and status = 'ativo';

create or replace function audita.reminders_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if tg_op = 'DELETE' then
    raise exception 'Lembretes não são excluídos: inative' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' then
    if v_uid is not null then
      new.user_id := v_uid;
    end if;
    new.created_by := v_uid;
    new.created_at := now();
    new.done_at := null;
    new.status := 'ativo';
    new.is_test := coalesce((select u.is_test from audita.app_users u where u.user_id = new.user_id), false) or new.is_test;
    return new;
  end if;
  if (to_jsonb(new) - 'done_at' - 'status') <> (to_jsonb(old) - 'done_at' - 'status') then
    raise exception 'No lembrete só se marca a conclusão ou a inativação' using errcode = '42501';
  end if;
  if new.done_at is distinct from old.done_at then
    new.done_at := case when new.done_at is null then null else coalesce(old.done_at, now()) end;
  end if;
  return new;
end;
$$;
create trigger reminders_guard before insert or update or delete on audita.reminders
  for each row execute function audita.reminders_guard();

-- 3.8 Execuções do robô -------------------------------------------------------------------------------------------
create table audita.robot_runs (
  id             uuid primary key default gen_random_uuid(),
  task           text not null check (task in ('pesquisador', 'fila', 'resumo', 'cadencia', 'semana', 'guardiao', 'despachante')),
  scheduled_for  timestamptz,
  attempt        smallint not null default 1 check (attempt between 1 and 9),
  started_at     timestamptz not null default now(),
  finished_at    timestamptz,
  status         text not null default 'rodando' check (status in ('rodando', 'ok', 'falhou', 'pulado')),
  items          integer check (items is null or items >= 0),
  message        text check (message is null or length(message) <= 300)
);
comment on table audita.robot_runs is 'Cada execução de tarefa do robô (agenda interna no fuso de São Paulo). Só o robô grava; o administrador lê.';
create index robot_runs_task on audita.robot_runs (task, started_at desc);
create index robot_runs_slot on audita.robot_runs (task, scheduled_for);
create trigger robot_runs_robo before insert or update or delete on audita.robot_runs
  for each row execute function audita.robo_somente();

-- =====================================================================================================================
-- 4. RLS e permissões do app (sessão do usuário). Nada para anon.
-- =====================================================================================================================
alter table audita.prospect_research enable row level security;
alter table audita.daily_queue enable row level security;
alter table audita.message_templates enable row level security;
alter table audita.email_cadence enable row level security;
alter table audita.push_subscriptions enable row level security;
alter table audita.notifications enable row level security;
alter table audita.reminders enable row level security;
alter table audita.robot_runs enable row level security;

create policy prospect_research_select on audita.prospect_research for select to authenticated using ((select audita.can_operate()));

create policy daily_queue_select on audita.daily_queue for select to authenticated using ((select audita.can_operate()));
create policy daily_queue_update on audita.daily_queue for update to authenticated
  using ((select audita.can_operate())) with check ((select audita.can_operate()));

create policy message_templates_select on audita.message_templates for select to authenticated using ((select audita.can_operate()));
create policy message_templates_update on audita.message_templates for update to authenticated
  using ((select audita.is_master())) with check ((select audita.is_master()));

create policy email_cadence_select on audita.email_cadence for select to authenticated using ((select audita.can_operate()));

create policy push_subscriptions_select on audita.push_subscriptions for select to authenticated
  using (user_id = (select auth.uid()) and (select audita.can_operate()));
create policy push_subscriptions_insert on audita.push_subscriptions for insert to authenticated
  with check (user_id = (select auth.uid()) and (select audita.can_operate()));
create policy push_subscriptions_update on audita.push_subscriptions for update to authenticated
  using (user_id = (select auth.uid()) and (select audita.can_operate()))
  with check (user_id = (select auth.uid()) and (select audita.can_operate()));

create policy notifications_select on audita.notifications for select to authenticated
  using (user_id = (select auth.uid()) and (select audita.current_app_role()) is not null);
create policy notifications_insert on audita.notifications for insert to authenticated
  with check (user_id = (select auth.uid()) and kind = 'teste' and (select audita.can_operate()));
create policy notifications_update on audita.notifications for update to authenticated
  using (user_id = (select auth.uid()) and (select audita.current_app_role()) is not null)
  with check (user_id = (select auth.uid()));

create policy reminders_select on audita.reminders for select to authenticated
  using (user_id = (select auth.uid()) and (select audita.current_app_role()) is not null);
create policy reminders_insert on audita.reminders for insert to authenticated
  with check (user_id = (select auth.uid()) and (select audita.current_app_role()) is not null);
create policy reminders_update on audita.reminders for update to authenticated
  using (user_id = (select auth.uid()) and (select audita.current_app_role()) is not null)
  with check (user_id = (select auth.uid()));

create policy robot_runs_select on audita.robot_runs for select to authenticated using ((select audita.is_admin()));

revoke all on audita.prospect_research, audita.daily_queue, audita.message_templates, audita.email_cadence,
  audita.push_subscriptions, audita.notifications, audita.reminders, audita.robot_runs from public, anon, authenticated;
grant select on audita.prospect_research, audita.email_cadence, audita.robot_runs to authenticated;
grant select, update (status) on audita.daily_queue to authenticated;
grant select, update (status, review_note) on audita.message_templates to authenticated;
grant select, insert (endpoint, p256dh, auth, device), update (active) on audita.push_subscriptions to authenticated;
grant select, insert (kind), update (read_at, opened_at) on audita.notifications to authenticated;
grant select, insert (due_on, title, detail, url), update (done_at, status) on audita.reminders to authenticated;
grant all on audita.prospect_research, audita.daily_queue, audita.message_templates, audita.email_cadence,
  audita.push_subscriptions, audita.notifications, audita.reminders, audita.robot_runs to service_role;

revoke all on function audita.robo_somente(), audita.daily_queue_guard(), audita.message_templates_guard(),
  audita.message_templates_troca(), audita.push_subscriptions_guard(), audita.notifications_guard(),
  audita.reminders_guard() from public, anon, authenticated;

-- =====================================================================================================================
-- 5. Funções do robô (SECURITY DEFINER, search_path vazio, EXECUTE só para audita_robo)
-- =====================================================================================================================

-- 5.1 Execuções -----------------------------------------------------------------------------------------------------
create or replace function audita.robo_iniciar(p_tarefa text, p_previsto timestamptz default null, p_tentativa integer default 1)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform set_config('audita.robo', 'sim', true);
  insert into audita.robot_runs (task, scheduled_for, attempt)
  values (p_tarefa, p_previsto, least(greatest(coalesce(p_tentativa, 1), 1), 9))
  returning id into v_id;
  perform set_config('audita.robo', '', true);
  return v_id;
end;
$$;

create or replace function audita.robo_concluir(p_execucao uuid, p_situacao text, p_itens integer default null, p_mensagem text default null)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if p_situacao not in ('ok', 'falhou', 'pulado') then
    raise exception 'Situação inválida' using errcode = '22023';
  end if;
  perform set_config('audita.robo', 'sim', true);
  update audita.robot_runs
     set status = p_situacao, finished_at = now(), items = greatest(p_itens, 0), message = left(p_mensagem, 300)
   where id = p_execucao and status = 'rodando';
  perform set_config('audita.robo', '', true);
end;
$$;

-- Ao iniciar o robô: execuções que ficaram "rodando" (o processo caiu) passam a "falhou"
create or replace function audita.robo_encerrar_orfas()
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  perform set_config('audita.robo', 'sim', true);
  update audita.robot_runs set status = 'falhou', finished_at = now(), message = 'Interrompida: o robô reiniciou'
   where status = 'rodando';
  get diagnostics n = row_count;
  perform set_config('audita.robo', '', true);
  return n;
end;
$$;

create or replace function audita.robo_ja_executou(p_tarefa text, p_previsto timestamptz)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from audita.robot_runs r where r.task = p_tarefa and r.scheduled_for = p_previsto);
$$;

-- 5.2 Pesquisador -----------------------------------------------------------------------------------------------------
-- Empresas da carteira (quentes, depois mornas) com e-mail de domínio próprio, sem lead, cliente ou "não contatar",
-- que ainda não foram pesquisadas (ou cuja pesquisa venceu). Domínio usado por 3 ou mais empresas = compartilhado
-- (contabilidade, grupo de sites): fica de fora.
create or replace function audita.robo_candidatos_pesquisa(p_qtd integer default 20)
returns table (cnpj text, email text, dominio text, empresa text, tentativas integer)
language sql
stable
security definer
set search_path = ''
as $$
  with dom as (
    select split_part(lower(p.email), '@', 2) as d, count(distinct left(p.cnpj, 8)) as n
      from audita.prospect_portfolio p
     where p.email is not null
     group by 1
  ),
  base as (
    select p.cnpj, lower(p.email) as email, split_part(lower(p.email), '@', 2) as dominio,
           coalesce(nullif(btrim(p.trade_name), ''), p.legal_name) as empresa, coalesce(r.attempts, 0) as tentativas,
           (r.cnpj is not null) as pesquisada, case p.group_code when 'quente' then 0 else 1 end as grupo, p.score
      from audita.prospect_portfolio p
      join dom on dom.d = split_part(lower(p.email), '@', 2) and dom.n < 3
      left join audita.prospect_research r on r.cnpj = p.cnpj
     where p.group_code in ('quente', 'morno')
       and p.own_email
       and audita.email_dominio_proprio(p.email)
       -- Mesma empresa = mesma raiz do CNPJ (matriz e filiais): lead, cliente ou "não contatar" em qualquer estabelecimento
       and not exists (select 1 from audita.leads l where left(l.cnpj, 8) = left(p.cnpj, 8))
       and not exists (select 1 from audita.clients c where length(c.tax_id) = 14 and left(c.tax_id, 8) = left(p.cnpj, 8))
       and not exists (select 1 from audita.contact_suppressions s
                        where (s.cnpj is not null and left(s.cnpj, 8) = left(p.cnpj, 8)) or s.email = lower(p.email))
       and not exists (select 1 from audita.prospect_contact_marks m where m.kind = 'email' and m.value = lower(p.email))
       -- Só um estabelecimento por raiz ou por domínio: se outro já foi pesquisado, este fica de fora
       and not exists (select 1 from audita.prospect_research r2
                         left join audita.prospect_portfolio p2 on p2.cnpj = r2.cnpj
                        where r2.cnpj <> p.cnpj
                          and (left(r2.cnpj, 8) = left(p.cnpj, 8) or split_part(lower(p2.email), '@', 2) = split_part(lower(p.email), '@', 2)))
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

create or replace function audita.robo_registrar_pesquisa(
  p_cnpj text, p_situacao text, p_site text default null, p_whatsapp text default null, p_celular boolean default null,
  p_evidencia text default null, p_email text default null, p_erro text default null, p_teste boolean default false)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform set_config('audita.robo', 'sim', true);
  insert into audita.prospect_research as r (cnpj, status, site, whatsapp, whatsapp_mobile, evidence_url, email_found, error, attempts, researched_at, is_test)
  values (p_cnpj, p_situacao, left(p_site, 300),
          case when p_situacao = 'encontrado' then p_whatsapp end,
          case when p_situacao = 'encontrado' then coalesce(p_celular, p_whatsapp ~ '^55\d{2}9\d{8}$') end,
          case when p_situacao = 'encontrado' then p_evidencia end,
          case when audita.email_dominio_proprio(p_email) then lower(p_email) end,
          left(p_erro, 300), 1, now(), coalesce(p_teste, false))
  on conflict (cnpj) do update
    set status = excluded.status, site = excluded.site, whatsapp = excluded.whatsapp, whatsapp_mobile = excluded.whatsapp_mobile,
        evidence_url = excluded.evidence_url, email_found = coalesce(excluded.email_found, r.email_found), error = excluded.error,
        attempts = r.attempts + 1, researched_at = now(), is_test = excluded.is_test;
  perform set_config('audita.robo', '', true);
end;
$$;

-- 5.3 Fila do dia -------------------------------------------------------------------------------------------------------
-- Candidatos prontos para a fila: WhatsApp publicado no site (pesquisa "encontrado"), empresa ainda na carteira
-- (quente ou morna), sem lead, cliente ou "não contatar" na mesma raiz do CNPJ (matriz e filiais), sem lead que já
-- tenha o mesmo número, e número que não é compartilhado: achado no site de 2 ou mais empresas (raízes diferentes),
-- marcado como da contabilidade ou repetido em 5+ CNPJs da base. Um candidato por raiz e um por número.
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
       and not exists (select 1 from audita.leads l where left(l.cnpj, 8) = left(r.cnpj, 8))
       and not exists (select 1 from audita.leads l
                        where regexp_replace(coalesce(l.whatsapp_confirmed, ''), '\D', '', 'g') in (r.whatsapp, substr(r.whatsapp, 3))
                           or regexp_replace(coalesce(l.phone_confirmed, ''), '\D', '', 'g') in (r.whatsapp, substr(r.whatsapp, 3)))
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

create or replace function audita.robo_contatos_prontos()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer from audita.robo_fila_candidatos();
$$;

-- Monta a fila do dia (idempotente: completa até p_qtd). Cria o lead (origem "robô — site da empresa") com a evidência
-- numa anotação. No máximo 5 empresas do mesmo segmento por dia. Só em dia útil.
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
      -- Mesma empresa (raiz do CNPJ) ou mesmo número já virou lead (nesta ou em outra execução): pula
      if exists (select 1 from audita.leads l
                  where left(l.cnpj, 8) = left(r.cnpj, 8)
                     or regexp_replace(coalesce(l.whatsapp_confirmed, ''), '\D', '', 'g') = substr(r.whatsapp, 3)) then
        continue;
      end if;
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
      returning id into v_lead;
      if v_lead is null then
        continue; -- a empresa saiu da base pública desde a pesquisa
      end if;
      insert into audita.lead_activities (lead_id, kind, note)
      values (v_lead, 'anotacao', format('Robô — site da empresa: WhatsApp (%s) %s publicado em %s (pesquisa de %s).',
              substr(r.whatsapp, 3, 2),
              case when length(r.whatsapp) = 13 then substr(r.whatsapp, 5, 5) || '-' || substr(r.whatsapp, 10)
                   else substr(r.whatsapp, 5, 4) || '-' || substr(r.whatsapp, 9) end,
              r.evidence_url, to_char(r.researched_at at time zone 'America/Sao_Paulo', 'DD/MM/YYYY')));
      v_pos := v_pos + 1;
      insert into audita.daily_queue (day, position, lead_id, cnpj, legal_name, trade_name, niche_code, segment, city, reason,
                                      reasons, group_code, score, whatsapp, whatsapp_mobile, evidence_url, is_test)
      values (p_dia, v_pos, v_lead, r.cnpj, r.legal_name, r.trade_name, r.niche_code, r.segment, r.city,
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

-- 5.4 Destinatários, resumos e avisos ---------------------------------------------------------------------------------
-- Quem recebe os avisos do robô. "mestre" (mestre ou comestre) recebe os alertas do guardião; "diretor" (só o usuário
-- mestre, sem o comestre; no desenvolvimento, o mestre de teste) recebe os resumos das 8h e da semana (decisão do
-- Diretor em 12/2026: os resumos vão só para ele).
create or replace function audita.robo_destinatarios(p_teste boolean default false)
returns table (usuario uuid, primeiro_nome text, mestre boolean, inscricoes integer, aparelho text, diretor boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select u.user_id,
         split_part(regexp_replace(btrim(u.full_name), '^\[TESTE\]\s*', ''), ' ', 1),
         (u.role = 'admin' and (u.is_master or u.is_comaster or (u.is_test and u.is_test_master))),
         (select count(*)::integer from audita.push_subscriptions s where s.user_id = u.user_id and s.active),
         (select s.device from audita.push_subscriptions s where s.user_id = u.user_id order by s.active desc, s.created_at desc limit 1),
         (u.role = 'admin' and (u.is_master or (coalesce(p_teste, false) and u.is_test and u.is_test_master)))
    from audita.app_users u
   where u.status = 'active' and u.role in ('admin', 'operador')
     and (coalesce(p_teste, false) or not u.is_test);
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
    'retornos', (select count(*) from audita.leads l where l.status = 'ativo' and l.next_action_at < v_fim and (v_teste or not l.is_test)),
    'retornos_atrasados', (select count(*) from audita.leads l where l.status = 'ativo' and l.next_action_at < v_ini and (v_teste or not l.is_test)),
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

-- Semana de segunda (p_segunda) até agora: contatos feitos pelo usuário, respostas e pedidos de diagnóstico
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

-- Cria um aviso (central + push). Regras:
-- - mesmo assunto não repete (chave);
-- - resumo do dia / do fim de semana: sempre sai por push, a partir das 8h, e não conta no limite;
-- - demais avisos: no máximo 3 por dia por pessoa (o excedente fica só na central, "silenciado");
-- - silêncio das 20h às 7h: o que nasce nesse horário fica para as 7h; alertas do guardião, para depois do resumo (8h05);
-- - p_push = false: só na central (ex.: "e-mails parados" fora da segunda-feira).
create or replace function audita.robo_criar_aviso(
  p_usuario uuid, p_tipo text, p_titulo text, p_texto text, p_url text default '/empresa/hoje', p_selo integer default null,
  p_chave text default null, p_agora timestamptz default now(), p_teste boolean default false, p_push boolean default true)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_local timestamp := p_agora at time zone 'America/Sao_Paulo';
  v_hora numeric := extract(hour from v_local) + extract(minute from v_local) / 60.0;
  v_resumo boolean := p_tipo in ('resumo_dia', 'resumo_fim_semana');
  v_guardiao boolean := p_tipo in ('guardiao', 'guardiao_acao');
  v_inicio numeric;
  v_envio timestamptz;
  v_dia date;
  v_n integer;
begin
  if p_tipo = 'teste' then
    raise exception 'A notificação de teste é pedida pelo usuário' using errcode = '22023';
  end if;
  if p_chave is not null then
    select n.id into v_id from audita.notifications n where n.user_id = p_usuario and n.dedup_key = p_chave;
    if v_id is not null then
      return v_id;
    end if;
  end if;
  -- Primeiro horário permitido do dia: 8h para o resumo; 7h para os demais (8h05 para o guardião que nasce no silêncio)
  v_inicio := case when v_resumo then 8 when v_guardiao and (v_hora < 8 or v_hora >= 20) then 8 + 5 / 60.0 else 7 end;
  if v_hora >= 20 then
    v_envio := audita.sp_hora(v_local::date + 1, 0) + make_interval(mins => (v_inicio * 60)::integer);
  elsif v_hora < v_inicio then
    v_envio := audita.sp_hora(v_local::date, 0) + make_interval(mins => (v_inicio * 60)::integer);
  else
    v_envio := p_agora;
  end if;
  v_dia := (v_envio at time zone 'America/Sao_Paulo')::date;
  select count(*) into v_n from audita.notifications n
   where n.user_id = p_usuario and n.kind not in ('teste', 'resumo_dia', 'resumo_fim_semana')
     and n.push_status in ('pendente', 'enviado', 'falhou')
     and (n.send_after at time zone 'America/Sao_Paulo')::date = v_dia;
  perform set_config('audita.robo', 'sim', true);
  insert into audita.notifications (user_id, kind, title, body, url, badge, dedup_key, send_after, push_status, is_test)
  values (p_usuario, p_tipo, p_titulo, p_texto, coalesce(p_url, '/empresa/hoje'), p_selo, p_chave, v_envio,
          case when not coalesce(p_push, true) then 'silenciado'
               when v_resumo then 'pendente'
               when v_n >= 3 then 'silenciado'
               else 'pendente' end,
          coalesce(p_teste, false))
  returning id into v_id;
  perform set_config('audita.robo', '', true);
  return v_id;
end;
$$;

-- 5.5 Despachante de push -----------------------------------------------------------------------------------------------
-- Avisos prontos para enviar, um por inscrição ativa. Antes: avisos parados há mais de 6 horas expiram (não manda o
-- resumo da manhã à noite) e quem não tem inscrição ativa fica só na central.
create or replace function audita.robo_avisos_pendentes(p_agora timestamptz default now(), p_limite integer default 50)
returns table (aviso uuid, inscricao uuid, endpoint text, p256dh text, auth text, titulo text, texto text, url text, tag text, selo integer, tentativas integer)
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform set_config('audita.robo', 'sim', true);
  update audita.notifications set push_status = 'expirado'
   where push_status = 'pendente' and send_after < p_agora - interval '6 hours';
  update audita.notifications n set push_status = 'sem_inscricao'
   where n.push_status = 'pendente' and n.send_after <= p_agora
     and (n.kind = 'teste' or extract(hour from (p_agora at time zone 'America/Sao_Paulo')) between 7 and 19)
     and not exists (select 1 from audita.push_subscriptions s where s.user_id = n.user_id and s.active);
  perform set_config('audita.robo', '', true);
  return query
  select n.id, s.id, s.endpoint, s.p256dh, s.auth, n.title, n.body, n.url, 'audita-' || n.kind, n.badge, n.attempts
    from (select x.* from audita.notifications x
           where x.push_status = 'pendente' and x.send_after <= p_agora
             -- Silêncio das 20h às 7h também no envio (a notificação de teste, pedida pelo usuário, sai sempre)
             and (x.kind = 'teste'
                  or extract(hour from (p_agora at time zone 'America/Sao_Paulo')) between 7 and 19)
           order by x.send_after, x.created_at
           limit least(greatest(coalesce(p_limite, 50), 1), 200)) n
    join audita.push_subscriptions s on s.user_id = n.user_id and s.active
   order by n.send_after, n.id;
end;
$$;

-- Resultado do envio para uma inscrição: 2xx = sucesso; 404/410 = o serviço (Apple/Google) recusou a inscrição para
-- sempre → desativada (o guardião avisa para reativar)
create or replace function audita.robo_registrar_push(p_aviso uuid, p_inscricao uuid, p_codigo integer, p_erro text default null)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform set_config('audita.robo', 'sim', true);
  if p_codigo between 200 and 299 then
    update audita.push_subscriptions set last_success_at = now(), last_error = null where id = p_inscricao;
  elsif p_codigo in (404, 410) then
    update audita.push_subscriptions
       set active = false, disabled_reason = 'recusada_pelo_servico', last_error_at = now(),
           last_error = left(coalesce(p_erro, 'HTTP ' || p_codigo), 300)
     where id = p_inscricao and active;
  else
    update audita.push_subscriptions set last_error_at = now(), last_error = left(coalesce(p_erro, 'HTTP ' || coalesce(p_codigo, 0)), 300)
     where id = p_inscricao;
  end if;
  perform set_config('audita.robo', '', true);
end;
$$;

create or replace function audita.robo_concluir_aviso(p_aviso uuid, p_entregues integer)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform set_config('audita.robo', 'sim', true);
  if coalesce(p_entregues, 0) > 0 then
    update audita.notifications set push_status = 'enviado', sent_at = now(), attempts = attempts + 1 where id = p_aviso;
  else
    update audita.notifications
       set attempts = attempts + 1,
           push_status = case when attempts + 1 >= 3 then 'falhou' else 'pendente' end,
           send_after = now() + make_interval(mins => 2 * (attempts + 1))
     where id = p_aviso and push_status = 'pendente';
  end if;
  perform set_config('audita.robo', '', true);
end;
$$;

-- 5.6 E-mails da cadência ---------------------------------------------------------------------------------------------
-- Remetente, chave cifrada (só o servidor abre, com AUDITA_SECRETS_KEY) e a mesma cota do módulo de e-mail
create or replace function audita.robo_email_config()
returns table (sender_name text, sender_email text, reply_to text, api_key_cipher text, configured boolean,
               batch_allowed boolean, daily_limit integer, sent_today integer, paused boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select c.sender_name, c.sender_email, c.reply_to, c.api_key_cipher, q.configured, q.batch_allowed, q.daily_limit, q.sent_today, q.paused
    from audita.prospect_email_config c cross join audita.prospect_email_quota_core() q
   where c.id = 1;
$$;

-- Devoluções informadas pelo Brevo (mesma marcação de prospect_email_mark_bounced, que exige usuário do sistema)
create or replace function audita.robo_marcar_devolucoes(p_ids text[])
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  perform set_config('audita.marca_devolucao', 'sim', true);
  update audita.prospect_email_sends set status = 'devolvido' where provider_id = any (p_ids) and status = 'enviado';
  get diagnostics n = row_count;
  perform set_config('audita.marca_devolucao', '', true);
  return n;
end;
$$;

-- Programa, limpa e devolve os e-mails devidos agora.
--  * programa D2, D7 e D14 (dias corridos depois do WhatsApp marcado "enviado", no próximo dia útil) para quem tem
--    e-mail de domínio próprio;
--  * cancela quem saiu da sequência: "não contatar"/descadastro, respondeu, mudou de etapa ou ficou inativo;
--  * expira o que passou 3 dias da data (ex.: textos aprovados depois);
--  * devolve os devidos só em dia útil, das 9h às 11h, com texto APROVADO do passo, e-mail configurado, sem pausa por
--    devolução, com a validação jurídica registrada (mesma trava do envio em lote) e dentro do limite do dia.
create or replace function audita.robo_cadencia_devida(p_agora timestamptz default now())
returns table (cadencia uuid, lead_id uuid, cnpj text, email text, passo text, razao_social text, nome_fantasia text,
               nicho text, modelo uuid, assunto text, corpo text)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_local timestamp := p_agora at time zone 'America/Sao_Paulo';
  v_hoje date := (p_agora at time zone 'America/Sao_Paulo')::date;
  q record;
  v_lim integer;
begin
  perform set_config('audita.robo', 'sim', true);
  insert into audita.email_cadence (lead_id, queue_id, step, email, planned_on, is_test)
  select dq.lead_id, dq.id, s.step, lower(l.email_confirmed),
         audita.proximo_dia_util((dq.marked_at at time zone 'America/Sao_Paulo')::date + s.dias), dq.is_test
    from audita.daily_queue dq
    join audita.leads l on l.id = dq.lead_id
    cross join (values ('D2', 2), ('D7', 7), ('D14', 14)) as s(step, dias)
   where dq.status = 'enviado' and dq.marked_at is not null
     and audita.email_dominio_proprio(l.email_confirmed)
     and not exists (select 1 from audita.email_cadence c where c.lead_id = dq.lead_id)
  on conflict on constraint email_cadence_lead_id_step_key do nothing;

  update audita.email_cadence c
     set status = 'cancelado', updated_at = now(),
         cancel_reason = case
           when audita.is_suppressed(l.cnpj, null, c.email) then 'Não contatar ou descadastro'
           when l.status <> 'ativo' then 'Lead inativo'
           when exists (select 1 from audita.daily_queue dq where dq.lead_id = l.id and dq.status in ('respondeu', 'quer_diagnostico'))
             or exists (select 1 from audita.lead_activities a where a.lead_id = l.id and a.outcome in ('interesse', 'reuniao_marcada', 'retornar_depois', 'realizada'))
             then 'Respondeu'
           else 'Mudou de etapa no funil' end
    from audita.leads l
   where c.lead_id = l.id and c.status = 'programado'
     and (audita.is_suppressed(l.cnpj, null, c.email)
          or l.status <> 'ativo'
          or l.stage not in ('importado', 'qualificado', 'primeiro_contato', 'aguardando_retorno')
          or exists (select 1 from audita.daily_queue dq where dq.lead_id = l.id and dq.status in ('respondeu', 'quer_diagnostico', 'nao_contatar'))
          or exists (select 1 from audita.lead_activities a where a.lead_id = l.id
                      and a.outcome in ('interesse', 'reuniao_marcada', 'retornar_depois', 'realizada', 'nao_contatar', 'numero_errado')));

  update audita.email_cadence set status = 'expirado', updated_at = now()
   where status = 'programado' and planned_on < v_hoje - 3;
  perform set_config('audita.robo', '', true);

  if not audita.dia_util(v_hoje) or extract(hour from v_local) < 9 or extract(hour from v_local) >= 11 then
    return;
  end if;
  select * into q from audita.prospect_email_quota_core();
  if not q.configured or q.paused or not q.batch_allowed then
    return;
  end if;
  v_lim := q.daily_limit - q.sent_today;
  if v_lim <= 0 then
    return;
  end if;
  return query
  select c.id, c.lead_id, l.cnpj, c.email, c.step, l.legal_name, l.trade_name, n.code, t.id, t.subject, t.body
    from audita.email_cadence c
    join audita.leads l on l.id = c.lead_id
    join audita.message_templates t on t.code = 'email_' || lower(c.step) and t.status = 'aprovado'
    left join audita.prospect_niches n on n.id = l.niche_id
   where c.status = 'programado' and c.planned_on <= v_hoje
     and audita.email_dominio_proprio(c.email)
     and not audita.is_suppressed(l.cnpj, null, c.email)
   order by c.planned_on, c.step, c.created_at
   limit least(v_lim, 50);
end;
$$;

-- Registra o envio (ou simulação, fora da produção) no mesmo registro do módulo de e-mail (cota, devolução e o código
-- do descadastro valem igual), atualiza a cadência e anota o contato no lead.
create or replace function audita.robo_registrar_envio(
  p_cadencia uuid, p_situacao text, p_token text, p_assunto text, p_provider_id text default null, p_erro text default null,
  p_modelo uuid default null, p_teste boolean default false)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  c audita.email_cadence;
  l audita.leads;
  v_send uuid;
begin
  if p_situacao not in ('enviado', 'simulado', 'falhou') then
    raise exception 'Situação inválida' using errcode = '22023';
  end if;
  select * into c from audita.email_cadence x where x.id = p_cadencia for update;
  if c.id is null or c.status <> 'programado' then
    raise exception 'E-mail da cadência inexistente ou já resolvido' using errcode = '22023';
  end if;
  select * into l from audita.leads x where x.id = c.lead_id;
  insert into audita.prospect_email_sends (lead_id, cnpj, email, subject, status, provider_id, error, token, batch, is_test)
  values (c.lead_id, l.cnpj, c.email, left(p_assunto, 300), p_situacao, left(p_provider_id, 200), left(p_erro, 500), p_token, true, coalesce(p_teste, false))
  returning id into v_send;
  perform set_config('audita.robo', 'sim', true);
  update audita.email_cadence
     set status = p_situacao, sent_at = now(), send_id = v_send, provider_id = left(p_provider_id, 200),
         error = left(p_erro, 300), template_id = p_modelo, updated_at = now()
   where id = c.id;
  perform set_config('audita.robo', '', true);
  -- Contato anotado no lead (se a empresa entrou em "não contatar" no meio do envio, fica só o registro do envio)
  if p_situacao in ('enviado', 'simulado') and l.status = 'ativo'
     and not audita.is_suppressed(l.cnpj, coalesce(l.whatsapp_confirmed, l.phone_confirmed), l.email_confirmed) then
    insert into audita.lead_activities (lead_id, kind, outcome, note, template_code)
    values (c.lead_id, 'email', 'enviado', 'E-mail automático da cadência (' || c.step || ').', 'email_' || lower(c.step));
  end if;
end;
$$;

-- 5.7 Saúde (guardião) --------------------------------------------------------------------------------------------------
create or replace function audita.robo_saude(p_desde timestamptz default now() - interval '36 hours')
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'execucoes', (select coalesce(jsonb_agg(jsonb_build_object(
                     'tarefa', r.task, 'previsto', r.scheduled_for, 'situacao', r.status, 'tentativa', r.attempt,
                     'inicio', r.started_at, 'fim', r.finished_at, 'mensagem', r.message) order by r.started_at), '[]'::jsonb)
                    from audita.robot_runs r where r.started_at >= p_desde),
    'inscricoes_recusadas', (select coalesce(jsonb_agg(jsonb_build_object('usuario', s.user_id, 'aparelho', s.device, 'quando', s.updated_at)), '[]'::jsonb)
                    from audita.push_subscriptions s
                   where not s.active and s.disabled_reason = 'recusada_pelo_servico' and s.updated_at >= p_desde
                     and not exists (select 1 from audita.push_subscriptions s2 where s2.user_id = s.user_id and s2.active and s2.created_at > s.updated_at)),
    'aprovacoes', (select jsonb_build_object('ids', coalesce(jsonb_agg(t.id order by t.id), '[]'::jsonb),
                                             'canais', coalesce(jsonb_agg(distinct t.channel), '[]'::jsonb))
                    from audita.message_templates t where t.status = 'aguardando_aprovacao'),
    'cadencia', (select jsonb_build_object(
                    'devidos', (select count(*) from audita.email_cadence c
                                 join audita.message_templates t on t.code = 'email_' || lower(c.step) and t.status = 'aprovado'
                                where c.status = 'programado' and c.planned_on <= (now() at time zone 'America/Sao_Paulo')::date),
                    'configurado', q.configured, 'pausado', q.paused, 'lote_liberado', q.batch_allowed)
                   from audita.prospect_email_quota_core() q),
    'contatos_prontos', audita.robo_contatos_prontos()
  );
$$;

-- Permissões: só o robô executa as funções robo_*
revoke all on function
  audita.robo_iniciar(text, timestamptz, integer), audita.robo_concluir(uuid, text, integer, text),
  audita.robo_encerrar_orfas(), audita.robo_ja_executou(text, timestamptz),
  audita.robo_candidatos_pesquisa(integer),
  audita.robo_registrar_pesquisa(text, text, text, text, boolean, text, text, text, boolean),
  audita.robo_fila_candidatos(), audita.robo_contatos_prontos(), audita.robo_montar_fila(date, integer, boolean),
  audita.robo_destinatarios(boolean), audita.robo_resumo_do_dia(uuid, date, boolean), audita.robo_resumo_semana(uuid, date, boolean),
  audita.robo_criar_aviso(uuid, text, text, text, text, integer, text, timestamptz, boolean, boolean),
  audita.robo_avisos_pendentes(timestamptz, integer), audita.robo_registrar_push(uuid, uuid, integer, text),
  audita.robo_concluir_aviso(uuid, integer), audita.robo_email_config(), audita.robo_marcar_devolucoes(text[]),
  audita.robo_cadencia_devida(timestamptz),
  audita.robo_registrar_envio(uuid, text, text, text, text, text, uuid, boolean),
  audita.robo_saude(timestamptz)
from public, anon, authenticated;
grant execute on function
  audita.robo_iniciar(text, timestamptz, integer), audita.robo_concluir(uuid, text, integer, text),
  audita.robo_encerrar_orfas(), audita.robo_ja_executou(text, timestamptz),
  audita.robo_candidatos_pesquisa(integer),
  audita.robo_registrar_pesquisa(text, text, text, text, boolean, text, text, text, boolean),
  audita.robo_contatos_prontos(), audita.robo_montar_fila(date, integer, boolean),
  audita.robo_destinatarios(boolean), audita.robo_resumo_do_dia(uuid, date, boolean), audita.robo_resumo_semana(uuid, date, boolean),
  audita.robo_criar_aviso(uuid, text, text, text, text, integer, text, timestamptz, boolean, boolean),
  audita.robo_avisos_pendentes(timestamptz, integer), audita.robo_registrar_push(uuid, uuid, integer, text),
  audita.robo_concluir_aviso(uuid, integer), audita.robo_email_config(), audita.robo_marcar_devolucoes(text[]),
  audita.robo_cadencia_devida(timestamptz),
  audita.robo_registrar_envio(uuid, text, text, text, text, text, uuid, boolean),
  audita.robo_saude(timestamptz)
to audita_robo;

-- =====================================================================================================================
-- 6. Funções do app (sessão do usuário, pela RLS)
-- =====================================================================================================================
-- Resultado de um contato da fila, em um toque. SECURITY INVOKER: valem a RLS e as permissões de quem marca.
--   enviado          → contato de WhatsApp registrado, retorno em 2 dias úteis às 9h, "aguardando retorno"
--   sem_whatsapp     → anotação e o número sai do lead
--   pulado           → nada além da marca (volta a ser possível marcar depois)
--   nao_contatar     → empresa e número em "não contatar" (o lead sai do funil como perdido)
--   respondeu        → anotação e retorno no próximo dia útil
--   quer_diagnostico → contato com interesse e retorno no próximo dia útil para agendar o diagnóstico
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

  if p_situacao = 'enviado' then
    select 'whatsapp_diagnostico_v' || t.version into v_modelo
      from audita.message_templates t where t.code = 'whatsapp_diagnostico' and t.status = 'aprovado';
    v_modelo := coalesce(v_modelo, 'whatsapp_padrao_diretor');
  end if;

  -- O texto usado (aprovado ou o padrão do Diretor) fica registrado no contato do lead
  update audita.daily_queue set status = p_situacao where id = q.id;

  if p_situacao = 'enviado' then
    insert into audita.lead_activities (lead_id, kind, outcome, template_code)
    values (q.lead_id, 'whatsapp', 'enviado', v_modelo);
    update audita.leads set next_action_at = audita.sp_hora(audita.somar_dias_uteis(v_hoje, 2), 9),
                            next_action_note = 'Cobrar resposta da mensagem'
     where id = q.lead_id;
    update audita.leads set stage = 'aguardando_retorno' where id = q.lead_id and stage = 'primeiro_contato';
  elsif p_situacao = 'sem_whatsapp' then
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
                            next_action_note = 'Responder e entender a necessidade'
     where id = q.lead_id;
  elsif p_situacao = 'quer_diagnostico' then
    insert into audita.lead_activities (lead_id, kind, outcome, note)
    values (q.lead_id, 'whatsapp', 'interesse', 'Quer o diagnóstico gratuito de 30 minutos (marcado na tela Hoje).');
    update audita.leads set next_action_at = audita.sp_hora(audita.somar_dias_uteis(v_hoje, 1), 9),
                            next_action_note = 'Agendar o diagnóstico gratuito'
     where id = q.lead_id;
  end if;

  return query
  select p_situacao,
         (select x.id from audita.daily_queue x where x.day = q.day and x.status = 'pendente' order by x.position limit 1),
         (select count(*)::integer from audita.daily_queue x where x.day = q.day and x.status not in ('pendente', 'pulado')),
         (select count(*)::integer from audita.daily_queue x where x.day = q.day);
end;
$$;
comment on function audita.hoje_marcar(uuid, text) is 'Tela Hoje: marca o resultado do contato da fila em um toque e registra no funil (RLS de quem marca).';
revoke all on function audita.hoje_marcar(uuid, text) from public, anon;
grant execute on function audita.hoje_marcar(uuid, text) to authenticated;

-- Rodapé da tela Hoje: última execução de cada tarefa (só o administrador vê, pela RLS de robot_runs)
create or replace function audita.robos_resumo()
returns table (tarefa text, situacao text, inicio timestamptz, fim timestamptz, mensagem text, ultimo_ok timestamptz)
language sql
stable
security invoker
set search_path = ''
as $$
  select distinct on (r.task) r.task, r.status, r.started_at, r.finished_at, r.message,
         (select max(x.finished_at) from audita.robot_runs x where x.task = r.task and x.status = 'ok')
    from audita.robot_runs r
   where r.started_at > now() - interval '8 days'
   order by r.task, r.started_at desc;
$$;
revoke all on function audita.robos_resumo() from public, anon;
grant execute on function audita.robos_resumo() to authenticated;

notify pgrst, 'reload schema';
