-- Textos propostos da prospecção (R1, 26/12/2026) — entram como "aguardando aprovação" e aparecem na tela Hoje para o
-- Diretor aprovar ou pedir ajuste. Fonte legível: robos/textos-propostos.md (o teste tests/integration/r1-textos.test.ts
-- confere que os dois arquivos têm o mesmo texto).
--
-- Rodar UMA vez em cada ambiente, depois da migração 20261226120000_r1_robos_celular (primeiro no desenvolvimento):
--   docker exec -i <container-do-banco> psql -U postgres -d postgres -v ON_ERROR_STOP=1 < scripts/robos/textos-propostos.sql
-- É idempotente: se já existir qualquer versão de um código (aguardando, aprovada, com ajuste pedido ou substituída),
-- aquele texto não é inserido de novo. A versão e a situação são fixadas pelo banco (gatilho message_templates_guard).
-- Não são dados de teste: são textos reais propostos ao Diretor; nada é enviado antes da aprovação.

begin;

insert into audita.message_templates (code, channel, step, subject, body, notes)
select v.code, v.channel, v.step, v.subject, v.body, v.notes
  from (values
    ('whatsapp_diagnostico', 'whatsapp', null, null,
$txt$Olá! Tudo bem? Aqui é {nome}, da AUDITA | SSMA & SGI, de Sorocaba. 👋

Ajudamos {segmento} a manter a Segurança do Trabalho em dia. Estou oferecendo à {empresa} um diagnóstico gratuito de 30 minutos, sem compromisso, sobre três pontos: NR-1 (riscos psicossociais), PGR e treinamentos obrigatórios.

Você sai da conversa com uma lista curta do que priorizar. Faz sentido marcarmos?

Se não fizer sentido agora, é só me avisar que não entro mais em contato.$txt$,
     'Proposta inicial (R1). Enviado pelo Diretor no WhatsApp dele, a partir da fila do dia.'),
    ('email_d2', 'email', 'D2', '{empresa}: diagnóstico gratuito de 30 minutos',
$txt$Olá! Tudo bem?

Aqui é {nome}, da AUDITA | SSMA & SGI, de Sorocaba. Há poucos dias mandei uma mensagem no WhatsApp da {empresa} e reforço por aqui.

Ajudamos {segmento} a manter a Segurança do Trabalho em dia. A proposta é simples: uma conversa gratuita de 30 minutos, sem compromisso, olhando três pontos:

- NR-1: os riscos psicossociais no gerenciamento de riscos;
- PGR: se está atualizado e de acordo com a operação de hoje;
- Treinamentos obrigatórios (NRs): o que está vencido ou faltando.

No fim, você recebe uma lista curta do que priorizar. Se fizer sentido, é só responder este e-mail com o melhor dia e horário.

WhatsApp: (15) 99689-1049 · audita.seg.br$txt$,
     'Proposta inicial (R1). 2 dias depois do WhatsApp (próximo dia útil), 9h–11h. Rodapé com descadastro automático.'),
    ('email_d7', 'email', 'D7', '{empresa}: NR-1, PGR e treinamentos em dia?',
$txt$Olá! Aqui é {nome}, da AUDITA.

Volto rapidamente ao diagnóstico gratuito que ofereci à {empresa}. Em 30 minutos, sem custo e sem compromisso, conferimos com você:

- se os riscos psicossociais já entraram no gerenciamento de riscos (NR-1);
- se o PGR acompanha a operação atual;
- quais treinamentos obrigatórios estão vencidos ou faltando.

Você termina a conversa sabendo o que fazer primeiro, com ou sem a AUDITA.

Quer marcar? Responda com um dia e horário que funcionem para você.

WhatsApp: (15) 99689-1049 · audita.seg.br$txt$,
     'Proposta inicial (R1). 7 dias depois do WhatsApp (próximo dia útil), 9h–11h. Rodapé com descadastro automático.'),
    ('email_d14', 'email', 'D14', 'Último contato sobre o diagnóstico da {empresa}',
$txt$Olá! Aqui é {nome}, da AUDITA.

Este é meu último e-mail sobre o diagnóstico gratuito de 30 minutos para a {empresa}. Não quero ocupar sua caixa de entrada.

Se em algum momento precisar de apoio com NR-1, PGR ou treinamentos obrigatórios, é só responder este e-mail ou chamar no WhatsApp (15) 99689-1049.

Obrigado pela atenção!
audita.seg.br$txt$,
     'Proposta inicial (R1). Último e-mail: 14 dias depois do WhatsApp (próximo dia útil), 9h–11h.')
  ) as v (code, channel, step, subject, body, notes)
 where not exists (select 1 from audita.message_templates t where t.code = v.code);

select code, version, status, left(body, 60) as inicio from audita.message_templates order by code, version;

commit;
