# Robôs do AUDITA (container audita-robos): pesquisador, fila do dia, resumos, cadência de e-mails, guardião e
# despachante das notificações. Guia: deploy/servidor/robos/README.md.
#
# Contexto do build = raiz do repositório (o robô reaproveita src/lib/prospect/messages.ts):
#   docker build -f deploy/servidor/robos/Dockerfile -t audita-robos:<tag> .
# O contexto enviado ao build é filtrado por Dockerfile.dockerignore (ao lado; exige BuildKit, padrão no Docker atual).
# Nenhum segredo na imagem: tudo vem do robos.env (env_file) em tempo de execução.
FROM node:20-alpine AS build
WORKDIR /repo/robos
COPY robos/package.json robos/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY robos/tsconfig.json ./
COPY robos/src ./src
COPY src/lib/prospect/messages.ts /repo/src/lib/prospect/messages.ts
RUN npm run typecheck && npm run build

FROM node:20-alpine
# tzdata: agenda no fuso de São Paulo (o robô também calcula o fuso sozinho, sem depender do relógio do container)
RUN apk add --no-cache tzdata
ENV NODE_ENV=production TZ=America/Sao_Paulo
WORKDIR /app
# Um único arquivo: dependências (postgres, web-push) já vão empacotadas pelo esbuild
COPY --from=build /repo/robos/dist/main.cjs ./main.cjs
USER node
# Sinal de vida: o robô grava /tmp/audita-robos.vivo a cada rodada (30 s); parado há 3 minutos = sem saúde
HEALTHCHECK --interval=60s --timeout=5s --start-period=60s --retries=3 CMD find /tmp/audita-robos.vivo -mmin -3 | grep -q .
CMD ["node", "main.cjs"]
