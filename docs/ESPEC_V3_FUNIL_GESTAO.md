# V3 — Funil sem manutenção, gestão visual e painel de metas (26/12/2026)

Especificação para os agentes de implementação e para o Auditor. Vale junto com `CLAUDE.md` e
`docs/ESPEC_APP_CELULAR_E_ROBOS.md` (V2 e robôs R1, já em produção). Em conflito, o `CLAUDE.md` prevalece.

## 1. O que o Diretor pediu (26/12/2026, usando o app no iPhone)

- "Ficar atualizando o status contato por contato vai dar mais trabalho do que mandar as mensagens." São 20 contatos
  por dia útil: ele **não volta** para marcar "enviado, sem resposta", "não respondeu" etc.
- O funil, o lead, os orçamentos e as demandas parecem "computador no celular": páginas longas, muitas abas, abas
  saindo da tela, quadro (kanban) que precisa arrastar para os lados, "tudo com a mesma cara, um monte de palavras".
- Quer telas diretas, visuais, bonitas, "que dê vontade de usar"; painéis simples e minimalistas com **meta e
  indicadores** que mostrem se estamos no caminho certo e o que melhorar.
- Gostou: prospecção rápida (manda, volta, marca, próximo), botão flutuante "Nova demanda", Google Maps no lead.
- E-mails automáticos com o **panfleto da AUDITA no corpo** (`public/brand/email/panfleto-servicos.jpg`).
- Meta do negócio: **pelo menos 1 cliente por mês**.

## 2. Decisões do Diretor (respostas de 26/12/2026)

| Tema | Decisão |
|---|---|
| Sem retorno | Lead que **não respondeu** sai sozinho do funil como **"Sem retorno" 21 dias** depois do WhatsApp (dá tempo dos e-mails D2/D7/D14 e de mais uma semana). |
| Reaproveitar | Volta à fila de contatos **6 meses** depois de sair sem retorno; **no máximo 2 ciclos** nesse ritmo. Depois do 2º ciclo sem retorno, só volta após **18 meses** (o triplo). |
| Meta | Painel acompanha **1 cliente por mês**. |
| E-mail | **Texto curto (2–3 linhas) + panfleto** clicável para o WhatsApp. Os textos novos entram como **versão nova "aguardando aprovação"**; só valem depois do OK dele no app (regra do R1). |

## 3. Funil sem manutenção (Agente Funil)

### 3.1 Só se registra quem RESPONDE
- Enviar o WhatsApp (tela Hoje, contato a contato) continua como está. A partir daí o lead fica **"Aguardando"** sem
  nenhuma ação dele.
- **Saída automática:** o robô (`audita-robos`, tarefa diária nova ou dentro da `fila`/`guardiao`, horário fora do
  silêncio e idempotente) encerra os leads com o primeiro contato de saída há **≥ 21 dias corridos** e **nenhuma
  resposta registrada** depois dele: etapa de encerramento "Sem retorno" (aditivo: novo valor de etapa ou motivo de
  perda — sem apagar nada), atividade automática "Encerrado sem retorno após 21 dias", cadência de e-mail parada.
  Quem respondeu, pediu "depois", marcou reunião, virou proposta/cliente ou "não contatar" **nunca** é encerrado
  automaticamente.
- **Reaproveitamento:** `robo_fila_candidatos`/`robo_montar_fila` passam a aceitar a raiz cujo(s) lead(s) estão
  todos encerrados como "Sem retorno", respeitando: 1º encerramento → volta após 6 meses; 2º → após 18 meses (e assim
  por diante, 18 meses). `leads.cnpj` é único: **reabrir o mesmo lead** (contador de ciclos, etapa volta ao início,
  histórico preservado), nunca criar outro nem apagar. "Não contatar", cliente e perdido por outro motivo continuam
  fora para sempre.

### 3.2 "Alguém respondeu?" — o único registro manual
- Um botão/campo bem visível na tela **Hoje** e no topo do **Funil**: busca por nome, telefone ou cidade → cartão do
  lead → **3 botões grandes** em 1 toque:
  - **"Tem interesse"** → fase "Conversando" (opcional: "Marcar diagnóstico" com data/hora → fase "Diagnóstico");
  - **"Falar depois"** → escolhe a data (atalhos: 1 semana, 1 mês, 3 meses) → lembrete; não é encerrado;
  - **"Não tem interesse"** → encerrado "Perdido".
  - Em menu secundário: "Pediu para não ser contatado" (com confirmação) e "Contato errado".
- Respostas ao e-mail que chegam pelo Brevo não são lidas automaticamente nesta fase (registrar pelo mesmo botão).

### 3.3 Fases visíveis (sem mexer nas etapas guardadas)
Mostrar ao usuário **5 fases + encerrados**, mapeando as etapas existentes (`src/lib/prospect/labels.ts`):

| Fase visível | Etapas atuais |
|---|---|
| Aguardando | identificada, importado, qualificado, primeiro_contato, aguardando_retorno |
| Conversando | negociacao (e "tem interesse"/"falar depois") |
| Diagnóstico | reuniao |
| Proposta | proposta |
| Cliente | cliente |
| Encerrados | perdido (motivos: sem retorno, sem interesse, não contatar, contato errado) |

O mapeamento fica num único lugar (`src/lib/prospect/fases.ts`) e é usado pelo funil, pelo Hoje e pelo painel.

### 3.4 Telas
- **Prospecção:** de 7 abas para **3**: **Contatos** (oportunidades/fila), **Funil** e **Resultados** (painel, seção 4).
  Pesquisar, Regiões e Nichos vão para um botão "Explorar" (folha/menu). As páginas e rotas continuam existindo
  (não apagar; manter `data-testid`).
- **Funil:** em vez do quadro arrastável, os chips das fases com a contagem no topo (rolam se preciso, sem sair da
  tela) e a lista da fase escolhida em cartões compactos (nome, cidade, há quantos dias, próximo passo). No
  computador pode continuar o quadro.
- **Lead:** cartão principal (nome, segmento, cidade, fase em chip, botões grandes WhatsApp · Ligar · Mapa),
  cartão "Próximo passo", os 3 botões de resposta, histórico resumido (últimos 3, "ver tudo") e "Dados da empresa"
  recolhido. Meta: caber em até ~2 telas do iPhone.
- **Hoje → Retornos:** só o que precisa dele (respondeu com interesse, "falar depois" vencido, diagnóstico do dia).
  Os "aguardando" **não aparecem** mais como pendência (são automáticos). Isso também corrige o selo "99+".

## 4. Painel de metas (Agente Painel)

- Lugar: aba **Resultados** da Prospecção (rota existente `/prospeccao/resultados`, refeita) e um cartão resumido no
  Início (administrador). `/indicadores` continua para os indicadores atuais.
- **Uma tela, sem rolagem extensa:**
  1. **Anel "Clientes no mês: X de 1"** (meta 1, dia do mês e ritmo).
  2. **Funil do mês** (barras horizontais): contatos → respostas → diagnósticos → propostas → clientes, com as taxas
     de conversão reais.
  3. **Semana:** contatos feitos × meta (dias úteis × 20), semáforo verde/amarelo/vermelho.
  4. **"Para chegar a 1 cliente/mês"**: contatos/mês necessários calculados **com as taxas reais dos últimos 90 dias**.
     Sem dados suficientes (ex.: nenhum cliente ainda) → mostrar "ainda sem dados para calcular" — **nunca inventar
     taxa de mercado** (regra 6).
  5. **"O que melhorar"**: uma frase só, apontando a etapa com a maior queda ou a meta de contatos não cumprida.
- Gráficos em SVG simples (sem biblioteca pesada), cores da marca, legíveis no claro e no escuro.
- Dados por função agregada SECURITY DEFINER (`search_path = ''`, só para quem opera/administra, sem dado pessoal na
  saída) ou consultas pela RLS. Respeitar `is_test` (produção esconde teste).

## 5. Orçamentos e Demandas (Agente Gestão)

- **Tela principal:** chips de situação com contagem (e soma em R$ nos orçamentos) no topo; abaixo, cartões
  compactos ordenados por urgência (validade/prazo), com cor por situação. Nada de quadro arrastável no celular:
  agrupamento vertical (seções recolhíveis por situação) ou filtro por chip. Computador pode manter o quadro.
- **Mudar situação** por toque no cartão (folha de baixo com as opções permitidas pelo fluxo atual — não criar
  transições novas).
- **Formulários em etapas** (componente compartilhado novo, ex.: `src/components/form-steps.tsx`): 3–4 passos
  (ex.: Cliente → O que precisa → Prazo/valores → Revisar), botão fixo "Continuar", campos opcionais recolhidos em
  "Mais detalhes". **Todos os campos e validações atuais continuam** (só muda a apresentação).
- **Cálculos financeiros intocados** (AUDDOC011, regra 8): nenhuma fórmula, arredondamento ou margem muda.
- Corrigir abas/elementos saindo da tela; botão flutuante "Novo orçamento" como o de demandas.

## 6. E-mail com panfleto (Agente Funil, parte dos robôs)

- Imagem pública: `https://audita.seg.br/empresa/brand/email/panfleto-servicos.jpg` (arquivo do Diretor, sem
  alteração; `/brand/` já é público no middleware). Largura 600 px no e-mail, `alt` com os serviços em texto, link
  para `https://wa.me/5515996891049`. Rodapé (saída, descadastro, LGPD) igual.
- Textos D2, D7 e D14 **curtos** (2–3 linhas, sem preço, sem promessa), como **versão 2** "aguardando aprovação"
  (script idempotente em `scripts/robos/`, nunca aprovar automaticamente). A versão 1 continua valendo até a 2 ser
  aprovada (ou continua não aprovada).

## 7. Regras que não mudam
- Tudo do `CLAUDE.md`: schema `audita`; migrações só aditivas (`supabase/migrations/2026122712xxxx_v3_*.sql`); RLS em
  tabela nova; GRANT mínimo; nada para `anon`; SECURITY DEFINER com `search_path = ''`; sem exclusão física; nada
  inventado; pt-BR, BRL, dd/mm/aaaa, America/Sao_Paulo; celular **e** computador.
- Sem envio automático de WhatsApp; WhatsApp só o publicado no site da empresa.
- Notificações: limites do R1 (título ≤ 32, texto ≤ 90, máx. 3/dia, silêncio 20h–7h; resumo só para o Diretor).
- Testes de integração/e2e só no ambiente de testes (nunca na produção), dados "[TESTE]".
- Agentes não publicam nem fazem push; a sessão principal integra, faz backup e publica.

## 8. Agentes e arquivos (dois agentes nunca editam o mesmo arquivo)

| Agente | Arquivos |
|---|---|
| **Funil** | `src/app/(app)/prospeccao/**` (exceto `resultados/`), `src/lib/prospect/**`, `src/app/(app)/hoje/**`, `src/components/hoje/**`, `src/lib/hoje/**`, `robos/**`, `scripts/robos/**`, migração `20261227120000_v3_funil.sql`, testes `tests/**/v3-funil*` |
| **Gestão** | `src/app/(app)/orcamentos/**`, `src/app/(app)/demandas/**`, `src/components/form-steps.tsx` (novo) e componentes novos com prefixo `gestao-`, testes `tests/**/v3-gestao*` |
| **Painel** | `src/app/(app)/prospeccao/resultados/**`, `src/lib/indicators/**` (arquivos novos `painel*`), cartão no Início (`src/app/(app)/page.tsx`), migração `20261227130000_v3_painel.sql`, testes `tests/**/v3-painel*` |
| **Auditor** | só leitura; confere esta especificação, o `CLAUDE.md`, segurança, regressões e as telas em 390×844 |

O Painel usa o mapeamento de fases da seção 3.3 (pode ler `src/lib/prospect/fases.ts` quando existir, sem editá-lo;
no SQL, replicar o mesmo mapeamento e citar esta seção).

## 9. Pronto quando
- Ele envia, e o resto acontece sozinho: nenhum "aguardando" vira pendência; 21 dias depois sai como "Sem retorno";
  reaproveitamento nas regras da seção 2.
- Registrar uma resposta leva **2 toques** a partir do Hoje.
- Prospecção com 3 abas; lead, funil, orçamentos e demandas sem rolagem lateral e sem página interminável em
  390×844; computador continua funcionando.
- Painel em uma tela com meta, funil do mês, semana e "o que melhorar", sem número inventado.
- E-mail com panfleto pronto, textos v2 aguardando aprovação.
- Typecheck, lint dos arquivos novos, unitários, integração (PGlite) e e2e (ambiente de testes, celular e
  computador) passando; capturas em `_telas_v3/`; evidência em `docs/HISTORICO.md` (pela sessão principal).
