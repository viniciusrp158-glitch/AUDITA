# E-mails da sequência — versão 2 (texto curto + panfleto), aguardando a aprovação do Diretor

Proposta do V3 (26/12/2026), a partir da decisão do Diretor: **"texto curto + panfleto"**. Os três e-mails ficam com
2 a 3 frases e, logo abaixo do texto, o robô coloca o panfleto de serviços da AUDITA (imagem de 600 px, com os
serviços também em texto para quem não vê imagens) com link para o WhatsApp (15) 99689-1049. O rodapé com a linha de
saída, o link de descadastro e a nota da LGPD continua automático.

**Nada aqui é enviado antes do OK do Diretor**: os textos entram como versão nova "aguardando aprovação"
(`scripts/robos/textos-v2-panfleto.sql`) e aparecem na tela **Hoje → ✋ Precisa de você**. Enquanto a versão 2 não for
aprovada, vale a versão 1 (se aprovada); se a 1 também não estiver aprovada, nenhum e-mail da sequência é enviado.

Regras usadas: curtos, honestos, sem preço e sem prometer resultado. Campos preenchidos pelo sistema: `{nome}`
(primeiro nome de quem envia) e `{empresa}` (nome da empresa como se fala, sem "LTDA").

## E-mail D2 — 2 dias depois do WhatsApp (`email_d2`, versão 2)

**Assunto:** `{empresa}: diagnóstico gratuito de SST`

```
Olá! Aqui é {nome}, da AUDITA | SSMA & SGI, de Sorocaba. Mandei uma mensagem no WhatsApp da {empresa} e reforço por aqui.

Ofereço um diagnóstico gratuito de 30 minutos, sem compromisso, sobre NR-1, PGR e treinamentos. Abaixo, o que fazemos.

Se fizer sentido, é só responder com o melhor dia e horário.
```

## E-mail D7 — 7 dias depois (`email_d7`, versão 2)

**Assunto:** `{empresa}: NR-1, PGR e treinamentos em dia?`

```
Olá! Aqui é {nome}, da AUDITA.

Volto ao diagnóstico gratuito de 30 minutos que ofereci à {empresa}: conferimos com você NR-1, PGR e treinamentos obrigatórios, sem custo e sem compromisso.

Quer marcar? Responda com um dia e horário.
```

## E-mail D14 — último, 14 dias depois (`email_d14`, versão 2)

**Assunto:** `Último contato sobre o diagnóstico da {empresa}`

```
Olá! Aqui é {nome}, da AUDITA. Este é meu último e-mail sobre o diagnóstico gratuito para a {empresa}.

Se um dia precisar de apoio em Segurança do Trabalho, é só responder este e-mail ou chamar no WhatsApp (15) 99689-1049.

Obrigado pela atenção!
```
