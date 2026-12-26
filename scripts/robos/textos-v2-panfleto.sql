-- E-mails da sequência, versão 2 (V3, 26/12/2026: "texto curto + panfleto", decisão do Diretor). Entram como versão
-- NOVA "aguardando aprovação" e aparecem na tela Hoje para o Diretor aprovar ou pedir ajuste. Fonte legível:
-- robos/textos-v2-panfleto.md (o teste tests/unit/v3-funil-email.test.ts confere que os dois arquivos têm o mesmo
-- texto). O panfleto vai abaixo do texto, colocado pelo robô (robos/src/modelos-email.ts).
--
-- Rodar depois de scripts/robos/textos-propostos.sql (a versão 1 precisa existir), primeiro no desenvolvimento:
--   docker exec -i <container-do-banco> psql -U postgres -d postgres -v ON_ERROR_STOP=1 < scripts/robos/textos-v2-panfleto.sql
-- É idempotente: um texto igual (mesmo código e mesmo corpo) nunca é inserido de novo, em qualquer situação. Nada é
-- aprovado aqui: a versão e a situação são fixadas pelo banco (gatilho message_templates_guard); a versão 1 continua
-- valendo até a 2 ser aprovada pelo Diretor.
-- Não são dados de teste: são textos reais propostos ao Diretor; nada é enviado antes da aprovação.

begin;

insert into audita.message_templates (code, channel, step, subject, body, notes)
select v.code, v.channel, v.step, v.subject, v.body, v.notes
  from (values
    ('email_d2', 'email', 'D2', '{empresa}: diagnóstico gratuito de SST',
$txt$Olá! Aqui é {nome}, da AUDITA | SSMA & SGI, de Sorocaba. Mandei uma mensagem no WhatsApp da {empresa} e reforço por aqui.

Ofereço um diagnóstico gratuito de 30 minutos, sem compromisso, sobre NR-1, PGR e treinamentos. Abaixo, o que fazemos.

Se fizer sentido, é só responder com o melhor dia e horário.$txt$,
     'Versão 2 (V3): texto curto + panfleto de serviços abaixo. 2 dias depois do WhatsApp (próximo dia útil), 9h–11h.'),
    ('email_d7', 'email', 'D7', '{empresa}: NR-1, PGR e treinamentos em dia?',
$txt$Olá! Aqui é {nome}, da AUDITA.

Volto ao diagnóstico gratuito de 30 minutos que ofereci à {empresa}: conferimos com você NR-1, PGR e treinamentos obrigatórios, sem custo e sem compromisso.

Quer marcar? Responda com um dia e horário.$txt$,
     'Versão 2 (V3): texto curto + panfleto de serviços abaixo. 7 dias depois do WhatsApp (próximo dia útil), 9h–11h.'),
    ('email_d14', 'email', 'D14', 'Último contato sobre o diagnóstico da {empresa}',
$txt$Olá! Aqui é {nome}, da AUDITA. Este é meu último e-mail sobre o diagnóstico gratuito para a {empresa}.

Se um dia precisar de apoio em Segurança do Trabalho, é só responder este e-mail ou chamar no WhatsApp (15) 99689-1049.

Obrigado pela atenção!$txt$,
     'Versão 2 (V3): texto curto + panfleto de serviços abaixo. Último e-mail: 14 dias depois do WhatsApp, 9h–11h.')
  ) as v (code, channel, step, subject, body, notes)
 where exists (select 1 from audita.message_templates t where t.code = v.code)
   and not exists (select 1 from audita.message_templates t where t.code = v.code and t.body = v.body);

select code, version, status, left(body, 60) as inicio from audita.message_templates where channel = 'email' order by code, version;

commit;
