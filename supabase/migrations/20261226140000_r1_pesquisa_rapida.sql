-- R1 — consulta do pesquisador mais rápida (26/12/2026). Somente aditiva: substitui o corpo de
-- audita.robo_candidatos_pesquisa(integer), mesma assinatura, mesmas regras e mesmo resultado.
--
-- Motivo: na produção (carteira com ~262 mil estabelecimentos), cada chamada levava mais de 2 minutos com um núcleo
-- inteiro do banco ocupado. A regra "só um estabelecimento por raiz ou por domínio" era um NOT EXISTS com OR
-- (raiz OU domínio), conferido linha a linha contra todas as pesquisas já feitas. Agora as raízes e os domínios já
-- pesquisados são calculados uma vez (CTEs), e a conferência vira junção por igualdade (hash).
-- Regra mantida: o candidato sai se OUTRO estabelecimento (CNPJ diferente) da mesma raiz ou do mesmo domínio já foi
-- pesquisado; a pesquisa do próprio CNPJ não o exclui (ele pode ser repesquisado: erro após 20 h, ou após 120 dias).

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
  -- Raízes e domínios já pesquisados: quantos CNPJs e um deles (para saber se foi outro estabelecimento)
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
  -- Candidatos da carteira com domínio próprio pouco compartilhado (calculado uma vez; junção por hash com dom)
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
     where true
       -- Mesma empresa = mesma raiz do CNPJ (matriz e filiais): lead, cliente ou "não contatar" em qualquer estabelecimento
       and not exists (select 1 from audita.leads l where left(l.cnpj, 8) = left(p.cnpj, 8))
       and not exists (select 1 from audita.clients c where length(c.tax_id) = 14 and left(c.tax_id, 8) = left(p.cnpj, 8))
       and not exists (select 1 from audita.contact_suppressions s
                        where (s.cnpj is not null and left(s.cnpj, 8) = left(p.cnpj, 8)) or s.email = p.email)
       and not exists (select 1 from audita.prospect_contact_marks m where m.kind = 'email' and m.value = p.email)
       -- Só um estabelecimento por raiz ou por domínio: se OUTRO já foi pesquisado, este fica de fora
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

-- Permissões: create or replace mantém as existentes; reafirmadas por segurança (só o robô executa)
revoke all on function audita.robo_candidatos_pesquisa(integer) from public, anon, authenticated;
grant execute on function audita.robo_candidatos_pesquisa(integer) to audita_robo;
