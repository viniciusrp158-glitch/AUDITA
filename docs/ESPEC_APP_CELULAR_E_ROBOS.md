# Especificação — App no celular (V2) e robôs da prospecção

Pedido do Diretor em 25/12/2026, depois do diagnóstico comercial. Este documento é a referência dos agentes que
implementam e do agente auditor. Em divergência com os documentos aprovados (AUDDOC), vale a regra 1 do `CLAUDE.md`:
os documentos prevalecem e o conflito vai para o Diretor. As mudanças de processo daqui entram na revisão do AUDDOC020,
que o Diretor aprova na Biblioteca.

## 1. Objetivo, nas palavras do Diretor

- Usa o sistema **quase só pelo iPhone** (app instalado na tela inicial). Quer a imersão, as funções e a facilidade de
  um app como o Skyscanner: botões grandes em círculo, cartões, barra inferior flutuante, tudo à mão. **Não copiar o
  Skyscanner** (marca, ícones, ilustrações, cores): só a ideia de navegação, adaptada à identidade da AUDITA (AUDDOC003).
- **Nada de números jogados, textos longos ou páginas de rolagem extensa.** Direto, fácil, prático e que dê vontade
  de usar. Continua funcionando no computador.
- **Notificação no iPhone todos os dias às 8h**, bonita, com ícones (emoji), **texto curto que cabe inteiro** na
  notificação. Ao tocar, abre a lista do dia: o que fazer, por onde começar e o que precisa dele.
- **Robôs**: 20 contatos por dia útil com WhatsApp confirmado (publicado pela própria empresa), prontos para ele enviar
  em cerca de 20 minutos; e-mails automáticos pelo Brevo; um **guardião** que mantém tudo funcionando sempre.
- Tempo dele para vendas: **1 hora por dia**. Tráfego pago (R$ 80/mês) **só a partir de fevereiro/2027**: fora deste
  escopo (há lembrete agendado para 01/02/2027).

## 2. Regras que não mudam (CLAUDE.md e decisões anteriores)

- Schema `audita`; nunca tocar no Audita PRO/HUB. Migrações **aditivas**, com RLS, GRANT mínimo, nada para `anon`,
  SECURITY DEFINER com `search_path = ''`. Sem exclusão física. pt-BR, BRL, dd/mm/aaaa, America/Sao_Paulo.
- Nenhuma chave privilegiada no navegador ou no Git (VAPID privada, senha do robô, chave do Brevo, `AUDITA_SECRETS_KEY`
  ficam só nos `.env` do servidor).
- **Nada de disparo automático de WhatsApp** e nada de "verificador de números" (violam os termos do WhatsApp e arriscam
  bloquear o número da AUDITA). O WhatsApp só é aceito quando a empresa o publica no próprio site.
- **Textos que chegam ao cliente** (WhatsApp novo com o diagnóstico gratuito, e-mails da cadência) só entram em uso
  **depois da aprovação do Diretor no app**. Até lá, vale o texto já aprovado (`whatsapp_padrao_diretor`) e a cadência
  fica desligada.
- Parcerias: só estudo. Nada de contato com parceiros sem aprovação.
- Testes de integração e e2e **nunca** contra a produção. Agentes não publicam em produção: quem publica é a sessão
  principal, com backup antes.

## 3. Arquitetura

```
                 ┌──────────── servidor (VPS, Docker) ────────────┐
 iPhone (PWA) ⇄  │ audita-web (Next.js)   ⇄   audita-db (Postgres) │
   ▲  service    │   tela Hoje, Início,        tabelas e funções    │
   │  worker     │   Perfil, inscrição push    do schema audita     │
   │             │                                   ▲              │
   └── push ─────┤ audita-robos (Node, novo) ────────┘              │
     (Apple)     │   agenda interna (fuso de SP): pesquisador,     │
                 │   fila diária, resumo 8h, cadência, guardião    │
                 │ cron do host: vigia do audita-robos (a cada 30m)│
                 └─────────────────────────────────────────────────┘
```

- **audita-robos**: container novo (Node 20), imagem própria em `deploy/servidor/robos/`, serviço no
  `deploy/servidor/audita-sistema/docker-compose.yml`, `restart: unless-stopped`, healthcheck. Conecta direto no
  Postgres com o papel **`audita_robo`** (criado `NOLOGIN` na migração com GRANT mínimo; o LOGIN e a senha são ligados à
  mão no servidor e guardados em `robos.env`, 600, fora do Git). Segredos em `robos.env`: `DATABASE_URL`,
  `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `AUDITA_SECRETS_KEY` (para ler a chave do Brevo já guardada
  cifrada), `APP_URL`.
- **Lógica de dados em funções SQL** (testáveis no PGlite): o robô só faz HTTP (sites, Brevo, push) e agenda. Cada
  execução grava em `robot_runs`.
- **Push na web** (padrão Web Push com VAPID, biblioteca `web-push`). No iPhone funciona com o app instalado na tela
  inicial (iOS 16.4 ou mais novo) e depois que o usuário toca em "Ativar notificações" (exige um toque, não pode ser
  automático).

## 4. Banco (migração única da etapa R1, aditiva)

| Tabela | Para quê | Quem lê / escreve |
|---|---|---|
| `prospect_research` | Resultado do pesquisador por empresa da carteira: site, WhatsApp publicado (só dígitos), se é celular, URL da página onde achou (evidência), e-mail próprio achado, situação (`encontrado`, `sem_whatsapp`, `sem_site`, `bloqueado`, `erro`), data, tentativas | prospecção lê; só `audita_robo` escreve |
| `daily_queue` | Fila do dia: data, posição (1–20), lead, motivo curto ("Indústria · Votorantim"), situação (`pendente`, `enviado`, `sem_whatsapp`, `pulado`, `nao_contatar`, `respondeu`, `quer_diagnostico`), quando e quem marcou | prospecção lê e marca; robô cria |
| `message_templates` | Textos que chegam ao cliente (WhatsApp, e-mails D2/D7/D14), com versão e situação (`aguardando_aprovacao`, `aprovado`, `substituido`), quem aprovou e quando | Diretor aprova; robô lê os aprovados |
| `email_cadence` | Envios programados da cadência por lead: passo, data prevista, enviado em, id do Brevo, situação, erro | robô escreve; prospecção lê |
| `push_subscriptions` | Inscrições de notificação por usuário e aparelho (endpoint, chaves, aparelho, último sucesso, último erro, ativa) | o próprio usuário cria e desativa; robô lê e atualiza o resultado |
| `notifications` | Central de avisos: usuário, tipo, título, texto, endereço, criada, enviada, aberta | o próprio usuário lê e marca como lida; robô cria |
| `reminders` | Lembretes do que precisa do Diretor (data, título, detalhe, endereço, concluído em) | o próprio usuário |
| `robot_runs` | Execução de cada tarefa do robô: tarefa, início, fim, situação, itens, mensagem curta | admin lê; robô escreve |

Funções principais (SECURITY DEFINER, `search_path = ''`, EXECUTE só para `audita_robo`, salvo indicação):
`robo_candidatos_pesquisa(n)`, `robo_registrar_pesquisa(...)`, `robo_montar_fila(dia, qtd)` (cria os leads com origem
"robô — site da empresa" e a evidência), `robo_resumo_do_dia(usuario, dia)`, `robo_cadencia_devida(agora)`,
`robo_registrar_envio(...)`, `robo_saude()`. Para o app (com a sessão do usuário, pela RLS): `hoje_marcar(item, situação)`.

Critérios da fila diária (dias úteis; feriados nacionais contam como fim de semana): empresas da carteira nos grupos
`quente` e depois `morno`, com WhatsApp publicado no site, que ainda não são lead nem cliente nem "não contatar",
seguindo as regras de região e porte do `PLANEJAMENTO_PROSPECCAO_V2.md`; no máximo 5 do mesmo segmento por dia; telefone
compartilhado por várias empresas (contabilidade) é descartado.

## 5. Robôs (container `audita-robos`)

| Tarefa | Quando (fuso de SP) | O que faz |
|---|---|---|
| Pesquisador | toda noite, 0h30–5h30, em lotes | Lê a página inicial e a de contato do site da empresa (derivado do e-mail de domínio próprio), acha links `wa.me`, `api.whatsapp.com/send?phone=` e `whatsapp://send?phone=`, e o e-mail de contato. Respeita o `robots.txt`, no máximo 4 sites ao mesmo tempo, 8 s por página, identifica-se como `AUDITA-robo/1.0 (+https://audita.seg.br)`. Para quando houver pelo menos 60 contatos prontos para os próximos dias. |
| Fila diária | dias úteis, 7h30 | Monta os 20 contatos do dia (função `robo_montar_fila`). |
| Resumo das 8h | **todos os dias, 8h** | Calcula o resumo de cada usuário que recebe avisos, grava em `notifications` e envia o push. |
| Cadência de e-mails | dias úteis, 9h–11h | Envia os e-mails devidos (D2, D7, D14) **só com textos aprovados**, para e-mail de domínio próprio, respeitando o limite diário, a pausa por devolução e o descadastro já existentes no módulo de e-mail. Quem respondeu ou pediu para sair sai da sequência. |
| Resumo da semana | sexta, 17h | Push curto com contatos, respostas e diagnósticos da semana. |
| Guardião | a cada 15 min | Confere se cada tarefa rodou na hora; tenta de novo até 2 vezes; se continuar falhando, avisa o Diretor (push e central de avisos), **no máximo 1 aviso por problema por dia**. Desativa inscrições de push que a Apple recusou (410) e avisa para reativar. |
| Vigia do host | cron do `deploy`, a cada 30 min | Se o container `audita-robos` estiver parado ou sem saúde, reinicia e manda e-mail pelo `audita-email`. |

## 6. Notificações (texto curto, cabe inteiro na tela do iPhone)

Limites rígidos, com teste automático: **título até 32 caracteres** e **texto até 90 caracteres**, emojis
contados como 2. No máximo **3 notificações por dia** por pessoa, nenhuma entre 20h e 7h (o guardião também espera
as 7h). Ao tocar, abre o endereço do aviso (padrão: `/hoje`). O selo do ícone do app mostra quantas coisas
estão pendentes no dia.

| Tipo | Título (exemplo) | Texto (exemplo) |
|---|---|---|
| Resumo do dia útil | ☀️ Bom dia, Vinícius! | 📲 20 contatos prontos · 🔁 3 retornos · ✋ 1 decisão sua. Comece por aqui. |
| Resumo do fim de semana | 🌤️ Bom sábado, Vinícius! | Nada urgente hoje. 🔁 2 retornos ficam para segunda. |
| Aprovação pendente | ✍️ Aprovação pendente | Os textos dos e-mails de prospecção aguardam seu OK. |
| Guardião, resolvendo | ⚠️ Robô com problema | A pesquisa da noite falhou. Já tentei de novo; nada a fazer agora. |
| Guardião, precisa dele | 🛠️ Preciso de você | As notificações pararam neste iPhone. Toque para reativar. |
| Semana | 📊 Sua semana na AUDITA | 96 contatos · 6 respostas · 1 diagnóstico. Meta: 100 contatos. |

## 7. App (visual V2, celular primeiro)

Identidade do AUDDOC003: paleta atual (`globals.css`), Inter, logotipo conforme as regras já usadas (sobre fundo escuro,
marca original sobre a placa branca). Texto sobre verde é azul-marinho. Botões com área de toque de pelo menos 44 px.
Tema **Automático (segue o iPhone)**, Claro ou Escuro; o escuro em azul-marinho profundo.

- **Barra inferior flutuante** (celular), em formato de pílula, com 4 abas: **Início · Hoje · Prospectar · Perfil**
  (a aba Perfil mostra a inicial do nome em círculo). A aba ativa ganha destaque. Selo na aba Hoje com o número de
  pendências. No computador, a barra lateral continua, com o mesmo estilo novo.
- **Início**: saudação ("Bom dia, Vinícius" e a data), uma linha de **botões grandes em círculo** (Prospectar,
  Clientes, Orçamentos, Demandas), **cartões em carrossel** (Hoje: X contatos prontos; Academy; Biblioteca; Caixa) e
  **"Continue de onde parou"** com os 3 últimos registros abertos (guardados só no aparelho). Os indicadores e
  gráficos atuais vão para a página **Indicadores** (nada é removido; os testes que os conferem passam a apontar para lá).
- **Hoje** (`/hoje`, abre pela notificação): no topo, o anel de progresso "x de 20" e um único cartão **"Por onde
  começar"** com a próxima ação. **Modo contato a contato**: um cartão por empresa (nome, segmento, cidade, por que foi
  escolhida), botão grande "Abrir WhatsApp" com a mensagem pronta e, ao voltar, resultado em um toque (✅ Enviei ·
  🚫 Sem WhatsApp · ⏭️ Pular · ⛔ Não contatar); passa sozinho para o próximo. Abaixo, seções recolhidas com contador:
  🔁 Retornos, ✋ Precisa de você (aprovações, documentos, robô que precisa dele), 📋 Demandas e propostas. Rodapé
  pequeno: "🤖 Robôs em dia · última pesquisa 05h12".
- **Perfil**: cartões grandes (Minha conta, Configurações, Biblioteca, Ajuda), **Ativar notificações** (com teste
  "Enviar notificação de teste"), tema, todos os módulos em grade, Sair.
- **Todas as telas** revisadas no celular (390×844): sem rolagem lateral, tabelas viram cartões no celular, cabeçalhos
  compactos, ações principais ao alcance do polegar, textos curtos.

## 8. Agentes, posse dos arquivos e ordem

| Agente | Faz | Arquivos dele |
|---|---|---|
| **Robôs** | migração R1, funções SQL, container `audita-robos`, push (servidor e `public/sw.js`), rotas `/api/push/*`, consultas e ações da tela Hoje (`src/lib/hoje/`), textos das notificações, vigia do host, testes | `supabase/migrations/*_r1_*`, `robos/`, `deploy/servidor/robos/`, `deploy/servidor/cron/`, `deploy/servidor/audita-sistema/docker-compose.yml`, `public/sw.js`, `src/app/api/push/`, `src/lib/push/`, `src/lib/hoje/`, `tests/**/r1-*` |
| **App** | visual V2: tokens, tema automático, casca (barras), Início, Indicadores, Perfil, `/hoje` (tela), componentes compartilhados, revisão de todas as telas no celular, testes e2e com celular | `src/app/**` (menos `api/push`), `src/components/**`, `src/lib/theme.ts`, `src/app/globals.css`, `tests/e2e/**` (menos `r1-*`) |
| **Auditor** | só lê: confere cada entrega contra esta especificação, o `CLAUDE.md`, a LGPD e os testes no celular; aponta o que barra a publicação | nenhum |
| **Documentação** | revisão do AUDDOC020 em rascunho, com as decisões de 25/12/2026 | arquivos da Biblioteca |

Ordem: **Onda 1** em paralelo (Robôs; App sem a tela Hoje final). **Onda 2**: o App liga a tela Hoje e o botão de
notificações às funções do agente Robôs. Depois, auditoria, testes no ambiente de desenvolvimento do servidor e
publicação pela sessão principal.

## 9. Pronto quando

- Testes unitários, de integração (PGlite, inclusive RLS e GRANT) e e2e (computador e celular) passando.
- Notificação de teste recebida num iPhone com o app instalado; resumo das 8h conferido no ambiente de desenvolvimento.
- Auditor sem item que barre a publicação.
- Evidência registrada em `docs/HISTORICO.md` (sem dados de clientes nem números da produção).
