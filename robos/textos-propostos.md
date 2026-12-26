# Textos propostos para a prospecção (aguardando a aprovação do Diretor)

Proposta inicial da R1 (26/12/2026). **Nada aqui é enviado antes do OK do Diretor**: os textos entram no sistema como
"aguardando aprovação" (`scripts/robos/textos-propostos.sql`) e aparecem na tela **Hoje → ✋ Precisa de você**, onde o
Diretor aprova ou pede ajuste. Enquanto o WhatsApp não for aprovado, a fila usa a mensagem padrão definida por ele em
19/11/2026. Sem e-mail aprovado, o robô não envia nenhum e-mail da sequência.

Regras usadas: curtos, honestos, sem prometer resultado, sem preço, com a linha de saída. Campos preenchidos pelo
sistema: `{nome}` (primeiro nome de quem envia), `{empresa}` (nome da empresa como se fala, sem "LTDA") e `{segmento}`
("indústrias", "construtoras" etc.). Nos e-mails, o rodapé com a linha de saída, o link de descadastro e a nota da LGPD
é colocado automaticamente pelo robô (não precisa estar no texto).

## WhatsApp — diagnóstico gratuito (`whatsapp_diagnostico`)

Enviado pelo próprio Diretor, no WhatsApp dele (o sistema só abre a conversa com o texto pronto).

```
Olá! Tudo bem? Aqui é {nome}, da AUDITA | SSMA & SGI, de Sorocaba. 👋

Ajudamos {segmento} a manter a Segurança do Trabalho em dia. Estou oferecendo à {empresa} um diagnóstico gratuito de 30 minutos, sem compromisso, sobre três pontos: NR-1 (riscos psicossociais), PGR e treinamentos obrigatórios.

Você sai da conversa com uma lista curta do que priorizar. Faz sentido marcarmos?

Se não fizer sentido agora, é só me avisar que não entro mais em contato.
```

## E-mail D2 — 2 dias depois do WhatsApp (`email_d2`)

**Assunto:** `{empresa}: diagnóstico gratuito de 30 minutos`

```
Olá! Tudo bem?

Aqui é {nome}, da AUDITA | SSMA & SGI, de Sorocaba. Há poucos dias mandei uma mensagem no WhatsApp da {empresa} e reforço por aqui.

Ajudamos {segmento} a manter a Segurança do Trabalho em dia. A proposta é simples: uma conversa gratuita de 30 minutos, sem compromisso, olhando três pontos:

- NR-1: os riscos psicossociais no gerenciamento de riscos;
- PGR: se está atualizado e de acordo com a operação de hoje;
- Treinamentos obrigatórios (NRs): o que está vencido ou faltando.

No fim, você recebe uma lista curta do que priorizar. Se fizer sentido, é só responder este e-mail com o melhor dia e horário.

WhatsApp: (15) 99689-1049 · audita.seg.br
```

## E-mail D7 — 7 dias depois (`email_d7`)

**Assunto:** `{empresa}: NR-1, PGR e treinamentos em dia?`

```
Olá! Aqui é {nome}, da AUDITA.

Volto rapidamente ao diagnóstico gratuito que ofereci à {empresa}. Em 30 minutos, sem custo e sem compromisso, conferimos com você:

- se os riscos psicossociais já entraram no gerenciamento de riscos (NR-1);
- se o PGR acompanha a operação atual;
- quais treinamentos obrigatórios estão vencidos ou faltando.

Você termina a conversa sabendo o que fazer primeiro, com ou sem a AUDITA.

Quer marcar? Responda com um dia e horário que funcionem para você.

WhatsApp: (15) 99689-1049 · audita.seg.br
```

## E-mail D14 — último, 14 dias depois (`email_d14`)

**Assunto:** `Último contato sobre o diagnóstico da {empresa}`

```
Olá! Aqui é {nome}, da AUDITA.

Este é meu último e-mail sobre o diagnóstico gratuito de 30 minutos para a {empresa}. Não quero ocupar sua caixa de entrada.

Se em algum momento precisar de apoio com NR-1, PGR ou treinamentos obrigatórios, é só responder este e-mail ou chamar no WhatsApp (15) 99689-1049.

Obrigado pela atenção!
audita.seg.br
```

## Observações para o Diretor

- D2, D7 e D14 são 2, 7 e 14 dias corridos depois do dia em que o WhatsApp foi marcado como enviado; se cair em fim de
  semana ou feriado nacional, o e-mail sai no próximo dia útil, entre 9h e 11h. Quem responder, pedir para sair, for marcado "não contatar" ou mudar de etapa
  no funil sai da sequência na hora.
- O e-mail só vai para endereços do domínio da própria empresa (nunca Gmail, Hotmail etc.), pela mesma conta do Brevo,
  com o mesmo limite diário e a mesma pausa automática por devolução da prospecção.
- Para mudar um texto depois de aprovado, cria-se uma versão nova (a aprovada continua valendo até a nova ser aprovada).
