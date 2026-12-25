-- Lembrete de 01/02/2027 para o Diretor: começar o robô do tráfego pago (pedido do Diretor em 12/2026: o tráfego pago
-- só começa em fevereiro, com limite de R$ 80 por mês, e a estratégia é revista com os números daquele momento).
-- Aparece na tela Hoje (✋ Precisa de você) e conta no resumo das 8h a partir de 01/02/2027.
--
-- Rodar uma vez em cada ambiente, depois da migração 20261226120000_r1_robos_celular:
--   docker exec -i <container-do-banco> psql -U postgres -d postgres -v ON_ERROR_STOP=1 < scripts/robos/lembrete-trafego-pago.sql
-- Idempotente: não cria de novo se o mesmo lembrete já existir para o usuário. Vai para quem tem o nível de Diretor
-- (mestre/comestre; no desenvolvimento, o mestre de teste — marcado como teste automaticamente).

insert into audita.reminders (user_id, due_on, title, detail, url)
select u.user_id, date '2027-02-01',
       'Começar o robô do tráfego pago',
       'Combinado em dez/2026: revisar a estratégia com os números da AUDITA de agora, ligar o robô de gestão do tráfego pago (limite de R$ 80 por mês) e montar o plano de longo prazo.',
       '/prospeccao'
  from audita.app_users u
 where u.status = 'active'
   and (u.is_master or u.is_comaster or (u.is_test and u.is_test_master))
   and not exists (select 1 from audita.reminders r
                    where r.user_id = u.user_id and r.title = 'Começar o robô do tráfego pago' and r.due_on = date '2027-02-01');

select r.due_on, r.title, r.is_test, u.full_name
  from audita.reminders r join audita.app_users u on u.user_id = r.user_id
 where r.title = 'Começar o robô do tráfego pago';
