# Robôs do AUDITA (container `audita-robos`)

Um container Node 20, sem porta aberta, que faz sozinho (fuso de São Paulo):

| Tarefa | Quando | O que faz |
|---|---|---|
| Pesquisador | toda noite, 00h30–05h30 | lê o site da própria empresa (domínio do e-mail dela) e guarda o WhatsApp publicado, com a página de prova; para quando há 60 contatos prontos |
| Fila do dia | dias úteis, a partir de 7h30 | escolhe até 20 contatos (5 por segmento) e cria os leads |
| Resumo | todo dia, 8h | notificação curta no celular do Diretor (só o usuário mestre; cabe inteira no iPhone) |
| Cadência de e-mails | dias úteis, 9h–11h | D2, D7 e D14 depois do WhatsApp, **só com texto aprovado** pelo Diretor, pelo Brevo da prospecção |
| Resumo da semana | sexta, 17h (só o Diretor) | contatos, respostas e diagnósticos da semana |
| Guardião | a cada 15 min | repete o que falhou (até 2 vezes) e avisa no máximo 1 vez por dia por problema |
| Despachante | a cada ~30 s | envia as notificações pendentes (inclusive o teste do app); desativa aparelhos recusados |

Tudo fica registrado em `audita.robot_runs`. O robô **não envia WhatsApp** (quem envia é o Diretor, pela tela Hoje) e
não consulta se um número tem WhatsApp em serviço nenhum: só lê o que a empresa publicou no próprio site.

Peças no servidor (usuário `deploy`, VPS compartilhada com o Audita PRO — não tocar em `/opt/supabase`,
`/opt/auditapro-*` nem no Nginx do PRO):

- imagem `audita-robos:<tag>` (este `Dockerfile`);
- serviço `robos` em `~/audita/audita-sistema/docker-compose.yml` (perfil `robos`; precisa do Docker Compose 2.24 ou
  mais novo: `docker compose version`);
- segredos em `~/audita/audita-sistema/robos.env` (modo 600, nunca no Git);
- papel `audita_robo` no banco (criado sem login pela migração `20261226120000_r1_robos_celular`);
- vigia `~/audita/bin/audita-robos-vigia` no cron (a cada 30 min);
- `VAPID_PUBLIC_KEY` no `web.env` do site (para o botão "Ativar notificações").

**Ordem: primeiro no ambiente de desenvolvimento (`auditadev-*`), depois na produção.** Nunca rodar os testes do
repositório contra a produção.

## 1. Imagem

No servidor, na cópia do repositório (mesmo commit do site):

```bash
cd ~/audita/repo            # onde está o clone do repositório
git log -1 --format=%h      # use como tag
docker build -f deploy/servidor/robos/Dockerfile -t audita-robos:$(git log -1 --format=%h) .
```

## 2. `robos.env` (segredos — nada é mostrado na tela)

```bash
cd ~/audita/audita-sistema
umask 077
touch robos.env && chmod 600 robos.env

# Chaves VAPID do Web Push, geradas pelo próprio robô direto no arquivo (não aparecem na tela)
docker run --rm audita-robos:<tag> node main.cjs gerar-vapid >> robos.env

# Mesma AUDITA_SECRETS_KEY do site (abre a chave do Brevo guardada cifrada no banco)
grep '^AUDITA_SECRETS_KEY=' web.env >> robos.env

cat >> robos.env <<'EOF'
VAPID_SUBJECT=https://audita.seg.br
# Obrigatório (sem ele, ou com outro valor, o robô não parte): producao ou desenvolvimento
ROBO_AMBIENTE=producao
# E-mail que recebe os avisos do vigia (robô parado). Sem ele, o aviso fica só no log.
ROBO_ALERTA_EMAIL=<e-mail do Diretor>
EOF
```

A linha `DATABASE_URL` entra no passo 3 (com a senha gerada lá). Conferir sem mostrar valores:
`sed 's/=.*/=…/' robos.env`.

## 3. Ligar o login do papel `audita_robo` (senha gerada no servidor)

A migração cria o papel **sem login** e com permissão só para executar as funções `robo_*` (não lê nem grava tabela
nenhuma diretamente). Ligar o login com uma senha aleatória, sem que ela apareça na tela, no histórico nem na lista de
processos: a senha vai pela **entrada padrão** do psql (`printf` é comando interno do shell), nunca na linha de comando.

```bash
cd ~/audita/audita-sistema
SENHA=$(openssl rand -hex 24)
printf "alter role audita_robo with login password '%s';\ngrant connect on database postgres to audita_robo;\n" "$SENHA" \
  | docker exec -i audita-db psql -X -q -U postgres -d postgres -v ON_ERROR_STOP=1
echo "DATABASE_URL=postgres://audita_robo:${SENHA}@audita-db:5432/postgres" >> robos.env
unset SENHA
```

(`audita-db` é o nome do banco do AUDITA na rede `supabase-audita_default`; o robô não usa o pooler.)

## 4. Chave pública no site

```bash
cd ~/audita/audita-sistema
grep '^VAPID_PUBLIC_KEY=' robos.env >> web.env
# Atenção: recriar o audita-web tira o sistema do ar por alguns segundos (fazer fora do horário de uso)
docker compose up -d web          # recria o audita-web lendo o web.env novo
curl -s http://127.0.0.1:3200/empresa/api/push/vapid    # deve responder {"key":"B…"}
```

## 5. Subir o robô e o vigia

```bash
cd ~/audita/audita-sistema
echo "AUDITA_ROBOS_TAG=<tag>" >> .env      # .env ao lado do compose (onde já estão as outras tags)
docker compose up -d robos
docker compose ps robos                     # depois de ~1 min: "healthy"
docker logs --tail 30 audita-robos          # "Robô iniciado (produção: …)"

# Vigia (como deploy) — copiar o script e incluir a linha do crontab-audita do repositório
cp ~/audita/repo/deploy/servidor/bin/audita-robos-vigia ~/audita/bin/ && chmod 755 ~/audita/bin/audita-robos-vigia
cp ~/audita/repo/deploy/servidor/bin/audita-email ~/audita/bin/audita-email      # modo "enviar" (aviso do vigia)
sudo install -m 755 ~/audita/bin/audita-email /usr/local/bin/audita-email
crontab -l | grep -q audita-robos-vigia || (crontab -l; echo '*/30 * * * * $HOME/audita/bin/audita-robos-vigia >> $HOME/backups/audita-robos-vigia.log 2>&1') | crontab -
~/audita/bin/audita-robos-vigia status
```

O aviso do vigia sai pelo SMTP do Supabase Auth do AUDITA (`audita-email status`). Se o `SMTP_HOST` for um container
(ex.: o Mailpit da VPS 1), o host não alcança: configure com `audita-email producao` (Brevo).

Rodar uma tarefa na hora (teste ou correção), sem esperar a agenda:

```bash
docker exec audita-robos node main.cjs rodar resumo       # pesquisador | fila | resumo | cadencia | semana | guardiao | despachante
```

## 6. Conferir

- No app (iPhone, aberto pelo ícone da Tela de Início): Perfil → Ativar notificações → Enviar notificação de teste.
  Chega em até 1 minuto.
- Administrador, na tela Hoje: rodapé "🤖 Robôs em dia · última pesquisa 05h12".
- No banco (só leitura):
  `docker exec -i audita-db psql -X -U postgres -d postgres -c "select task, status, started_at, message from audita.robot_runs order by started_at desc limit 20"`.
- Textos propostos (WhatsApp e e-mails D2/D7/D14): `scripts/robos/textos-propostos.sql`, uma vez por ambiente; o
  Diretor aprova na tela Hoje. Sem texto de e-mail aprovado e sem a validação jurídica do e-mail da prospecção
  (`legal_validated_on`), a cadência não envia nada.

## Ambiente de desenvolvimento (fazer antes da produção)

O ambiente de testes usa o banco `auditadev-db` (rede `supabase-audita-dev_default`) e só tem dados fictícios.

```bash
# O apply.sh lê as migrações de /home/deploy/audita/dev/supabase/migrations: copiar antes a migração nova
mkdir -p /home/deploy/audita/dev/supabase/migrations
cp ~/audita/repo/supabase/migrations/*.sql /home/deploy/audita/dev/supabase/migrations/
sh ~/audita/repo/deploy/servidor/dev/apply.sh          # aplica as pendentes (inclui a R1) no auditadev-db
docker exec -i auditadev-db psql -X -q -U postgres -d postgres -v ON_ERROR_STOP=1 < ~/audita/repo/scripts/robos/textos-propostos.sql
```

`robos-dev.env` (600, fora do Git) como no passo 2, mas com `ROBO_AMBIENTE=desenvolvimento` (e-mails **só simulados**, registrados
como "simulado"), chaves VAPID próprias do desenvolvimento, a senha do passo 3 aplicada no `auditadev-db` e
`DATABASE_URL=postgres://audita_robo:<senha>@auditadev-db:5432/postgres`. Para testar fila e cadência num dia útil,
pode-se usar `ROBO_AGORA=2027-01-04T07:45:00-03:00` (relógio de teste; recusado na produção).

```bash
docker run -d --name auditadev-robos --restart unless-stopped --read-only --tmpfs /tmp \
  --network supabase-audita-dev_default --env-file robos-dev.env audita-robos:<tag>
docker logs -f auditadev-robos
docker exec auditadev-robos node main.cjs rodar fila
```

Remover depois do teste: `docker rm -f auditadev-robos` (o vigia só cuida do `audita-robos` da produção).

## Pausar e voltar

```bash
touch ~/audita/audita-sistema/robos.pausado && docker stop audita-robos     # pausa (o vigia respeita)
rm ~/audita/audita-sistema/robos.pausado && docker start audita-robos       # volta
```

## Desfazer (rollback)

Nada é apagado: a migração é só aditiva e fica; os dados (fila, avisos, execuções) continuam no banco.

```bash
touch ~/audita/audita-sistema/robos.pausado
cd ~/audita/audita-sistema && docker compose stop robos && docker compose rm -f robos
docker exec -i audita-db psql -X -q -U postgres -d postgres -c "alter role audita_robo with nologin"
crontab -l | grep -v audita-robos-vigia | crontab -
# Opcional: tirar VAPID_PUBLIC_KEY do web.env e "docker compose up -d web" (o botão de notificações some)
```

Para voltar a uma versão anterior do robô: `AUDITA_ROBOS_TAG=<tag anterior>` no `.env` e `docker compose up -d robos`.

## Segurança

- Sem porta publicada; o container roda como `node`, com sistema de arquivos só leitura (`/tmp` em memória),
  `no-new-privileges` e 256 MB de memória.
- O papel `audita_robo` só executa as funções `robo_*` (SECURITY DEFINER, `search_path` vazio); não tem acesso direto a
  tabelas, nem ao schema do Audita PRO/HUB.
- O pesquisador respeita o `robots.txt`, se identifica (`AUDITA-robo/1.0 (+https://audita.seg.br)`), espera no máximo
  8 s por página, lê no máximo 4 sites ao mesmo tempo e nunca acessa endereços internos (rede privada, loopback,
  metadados de nuvem).
- A chave privada VAPID, a senha do banco e a cópia da `AUDITA_SECRETS_KEY` existem só no `robos.env` (que entra no
  backup diário `audita-sistema-backup`, também 600).
