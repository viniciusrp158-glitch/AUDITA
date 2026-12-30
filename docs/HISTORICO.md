# Histórico de desenvolvimento — AUDITA

## Decisões aprovadas pelo Diretor (09/10/2026)

| # | Decisão |
|---|---|
| D-01 | Desenvolvimento e testes em projeto Supabase separado (`audita-dev`); mesmas migrações irão ao projeto corporativo após validação. |
| D-02 | Estrutura própria, separada do Audita PRO (cadastro de clientes e códigos próprios). |
| D-03 | Repositório `viniciusrp158-glitch/AUDITA`. |
| D-04 | Desenvolvimento com instalação de pacotes no computador do Diretor (pasta Documentos\AUDITA). |
| D-05 | Vercel (time AUDITAPRO) para previews. |
| D-06 | Ajustes G-01 a G-10 do S0 aprovados, incluindo cálculo decimal exato e margens com 4 casas (fórmulas AUDDOC011 inalteradas). |
| — | Todas as telas devem funcionar em celular e computador (verificação automática de rolagem horizontal em 360 px e 768 px). |
| — | Ficha cadastral em Word (AUDFOR001) descartada; o cadastro pelo cliente é feito pelo link do I2.1. |
| — | Nome do sistema: **AUDITA**. Dados fictícios permitidos para testes, sempre identificados. |

## Fluxo de branches e publicação

- `feat/*`: desenvolvimento de cada incremento.
- `develop`: integração dos incrementos validados; preview estável na Vercel (protegido por login Vercel).
- `main`: **produção — só recebe merge com autorização expressa do Diretor.** Sem variáveis de ambiente de produção configuradas, qualquer build de produção falha por segurança.

## I1 — Fundação (validado pelo Diretor em 09/10/2026)

**Objetivo:** aplicação base, login protegido, lista de autorizados, trilha de auditoria e layout institucional.
**Requisitos:** AUDDOC017 RF-01, RF-08 (parcial), §4, §10, §15; CA-01, CA-10 (parcial), CA-12.

Entregue:
- Migrações `20261009170036_i1_fundacao` e `20261009170134_i1_expor_schema_api` aplicadas em `audita-dev`.
- Login, saída, recuperação e redefinição de senha; página de acesso negado; sessão validada no servidor.
- Menu lateral com as 7 áreas do AUDDOC017 §4; páginas dos módulos futuros sem dados simulados.
- Registro de atividades (Configurações → Registro de atividades).
- Usuários fictícios no ambiente de desenvolvimento: `admin.teste@audita.test` (autorizado) e `intruso.teste@audita.test` (autenticado, sem autorização).

### Evidências de teste (09/10/2026)

| Verificação | Resultado |
|---|---|
| `tsc --noEmit` | sem erros |
| `eslint src tests` | sem erros |
| `next build` | sucesso (14 rotas) |
| Vitest — unitários (formatação pt-BR/fuso) | 2/2 |
| Vitest — acesso por chamada direta à API (anônimo, autenticado sem autorização, administrador, imutabilidade da trilha) | 7/7 |
| Playwright — redirecionamento sem sessão, senha incorreta, usuário não autorizado, fluxo do administrador, layout no celular | 5/5 |
| Supabase advisors (segurança) | apenas "proteção contra senhas vazadas" desativada (configuração do painel) |

### Pendências do I1

- Configurar no painel do Supabase (`audita-dev`): desativar cadastro público; URL do site e URLs de redirecionamento para a recuperação de senha.
- Vercel: autorizar o app da Vercel no GitHub para o repositório AUDITA (necessário para criar o projeto e os previews).
- Criar o usuário administrador real do Diretor (após a configuração de URLs, para definir a senha pelo link de recuperação).
- MFA (TOTP) do administrador: previsto para depois do I1.

Atualizações pós-validação: link "Alterar senha" no menu; usuário administrador do Diretor criado no `audita-dev` (senha provisória a ser trocada); Vercel conectada (preview `develop`); cadastro público desativado no Supabase (verificado via `/auth/v1/settings`: `disable_signup: true`).

## I2 — Clientes, unidades e contatos (validado pelo Diretor em 09/10/2026)

**Objetivo:** cadastro mestre de clientes com código permanente, unidades, contatos, pesquisa, duplicidade, inativação e histórico.
**Requisitos:** AUDDOC017 RF-02, RF-03, RF-04, RF-08, FL-01, CA-02, CA-03, CA-10 (dados); AUDDOC013 §§3–5.

Solução:
- Migração `20261009173351_i2_clientes`: `clients`, `client_units`, `client_contacts`, `code_counters`; validação de CNPJ/CPF no banco; código `CLI-NNNN` gerado por gatilho (valor enviado é ignorado), imutável e nunca reutilizado; sem DELETE; inativação exige motivo; unicidade de documento; nome de unidade único por cliente; um contato principal ativo por cliente; contato só pode apontar unidade do mesmo cliente.
- Duplicidade plausível (`find_similar_clients`): mesmo documento (bloqueia) ou nome semelhante por trigramas sem acentos (exige confirmação explícita).
- Histórico por cliente: a trilha passou a registrar `parent_entity_id`, reunindo alterações do cliente, unidades e contatos.
- Extensões `pg_trgm` e `unaccent` instaladas no schema `extensions` (em produção compartilhada: aditivo, avaliar no plano de migração).
- Decisão técnica: o S0 previa schema `core` para dados mestres; mantido tudo em `audita` conforme a decisão de estrutura totalmente separada (D-02). Na futura integração, o cadastro mestre poderá ser exposto por visão/serviço sem mover dados.

### Evidências de teste (09/10/2026)

| Verificação | Resultado |
|---|---|
| `tsc --noEmit`, `eslint`, `next build` | sem erros |
| Vitest — unitários (documentos BR, formatação, histórico legível) | 7/7 |
| Vitest — integração I1 (acesso/RLS) | 7/7 |
| Vitest — integração I2 (código gerado/imutável/não reciclado, inativação, CNPJ inválido/duplicado, duplicidade plausível, 2 unidades + contatos, vínculo unidade×cliente, histórico, isolamento de usuário não autorizado) | 10/10 |
| Playwright — I1 (5) + FL-01 completo de cliente (cadastro, validação, unidade, contato, pesquisa por código/CNPJ/nome sem acento, duplicidade, edição, inativação, histórico, filtro de inativos) | 6/6 |

I2 validado pelo Diretor em 09/10/2026.

## Documento — Ficha Cadastral de Cliente (descartada)

Minuta v0.1 em Word elaborada em 09/10/2026 e **descartada pelo Diretor** no mesmo dia, substituída pelo autocadastro por link (I2.1). O código AUDFOR001 chegou a ser proposto, mas nunca foi aprovado nem emitido; arquivos removidos do repositório.

## I2.1 — Autocadastro do cliente por link individual (validado pelo Diretor em 09/10/2026)

**Objetivo:** o cliente preenche os próprios dados por um link enviado pelo Diretor; os dados chegam ao banco como solicitação pendente e só viram cadastro após aprovação.
**Decisões do Diretor:** link individual por cliente; uso único; validade de 24 h; acompanhamento enviado/preenchido/expirado; botão genérico de compartilhar; termo recolhido com opção de expandir + caixa de aceite.
**Requisitos:** AUDDOC017 RF-02/03/04, §10; AUDDOC006 (formulário público: validação no servidor, limitação de abuso, armazenamento controlado, privacidade); AUDDOC015 G0 (somente dados fictícios até produção).

Solução:
- Migração `20261009184208_i2_1_autocadastro`: `client_invites` (somente hash SHA-256 do token; validade máxima de 24 h imposta pelo banco; uso registrado apenas pelo envio; cancelamento), `client_registration_requests` (envio preservado como recebido; aprovação/recusa com motivo), `consent_terms` (termo versionado e imutável, `TERMO-CAD-v0.1`).
- Área pública: o papel anônimo não lê nenhuma tabela; só executa `invite_context` (situação do link + termo, sem revelar destinatário) e `submit_registration` (valida link, aceite da versão vigente, CNPJ/CPF, contatos e limites).
- Aprovação (`approve_registration`): cria cliente (código CLI), unidades e contatos numa transação; administrador pode corrigir dados antes; verificação de duplicidade reaproveitada do I2.
- Telas: Clientes → "Link de cadastro" (gerar, compartilhar/copiar, situação, cancelar) e "Solicitações" (pendentes/aprovadas/recusadas, análise, aprovação, recusa); contador de pendentes no menu; página pública `/cadastro/[token]` otimizada para celular, com campo-armadilha antirrobô.
- Correção encontrada pelos testes: listas de seleção (ex.: UF) voltavam à opção inicial após erro de validação (comportamento do React 19); corrigido no componente compartilhado, com teste de regressão.

### Evidências de teste (09/10/2026)

| Verificação | Resultado |
|---|---|
| `tsc`, `eslint`, `next build` | sem erros |
| Vitest — total | 35/35 (I2.1: 11 novos — validade 24 h, área pública fechada, termo vigente, CNPJ inválido, uso único, expirado/cancelado, uso não forjável, aprovação com unidades/contatos vinculados, envio imutável, recusa com motivo, isolamento de não autorizados) |
| Playwright — total | 7/7 (I2.1: gerar link → preencher no celular sem login → bloqueio sem aceite → termo expansível → envio → link já utilizado → "Preenchido" → análise → aprovação → cliente com unidade e contato) |
| Supabase advisors (segurança) | sem alertas novos (apenas avisos já registrados) |

Pendências para uso real: produção (G1), subdomínio do audita.seg.br (a página pública não pode ficar atrás da proteção de login da Vercel), revisão jurídica do termo, aviso por e-mail de novas solicitações (requer provedor de e-mail).

Observação: os testes automatizados criam clientes fictícios "[Teste automatizado] …" (marcados TESTE) no ambiente de desenvolvimento; por regra, não há exclusão física.

## I3 — Catálogo de serviços e situação de liberação (em validação)

**Objetivo:** catálogo interno a partir da AUDDOC004/005, com a situação comercial de cada serviço e o registro das decisões de liberação.
**Requisitos:** AUDDOC017 RF-05, RF-17, CA-04; AUDDOC004 Rev.00 (matriz e treinamentos por NR); AUDDOC005 §§3, 13, 14; AUDDOC011 §6 (unidade de cobrança e SaaS).

Solução:
- Migração `20261009192650_i3_catalogo_servicos`: `services` (33 serviços + 12 ofertas de treinamento vinculadas ao TRN-005, com escopo, limites, requisitos, referências, classe A/B/C, verificação documentos/RT/recursos e observações) e `service_status_history`.
- Situações conforme AUDDOC005 §14: Não liberado, Apto tecnicamente, Apto comercialmente, Expansão futura. **Todos iniciam "Não liberado"** (AUDDOC004 Rev.00); nenhuma liberação foi feita pela carga.
- Mudança de situação exige fundamento (mín. 10 caracteres) e gera histórico imutável (de/para, fundamento, referência, data, responsável). Fundamento não pode ser reescrito sem nova decisão. Código, tipo e vínculo são permanentes; sem inclusão/exclusão pela API.
- `service_allows_commercial_proposal`: só "Apto comercialmente" e ativo no catálogo permitem proposta comercial final (será usada no I6). Serviço inativo não pode ser liberado.
- SIS-001 (HUB) e SIS-002 (PRO) marcados "sem modelo definido": não usam a hora técnica automaticamente (AUDDOC011 §6).
- Telas em Configurações → Catálogo de serviços: contadores por situação, pesquisa (código, nome, norma), filtros por família e situação; tabela no computador e cartões no celular; ficha com escopo, requisitos, ofertas, verificação operacional, decisão e histórico.

Recuperação (09/10/2026): o código das telas do I3 foi escrito numa sessão cujo ambiente temporário foi encerrado antes do envio ao GitHub; só a migração estava aplicada no banco. O arquivo da migração foi reconstruído a partir do banco e conferido byte a byte (MD5 `385d84dfce4b23e95ed2e0b8bfaceb4a`, idêntico ao aplicado); as telas foram reconstruídas a partir das capturas daquela sessão. Para evitar repetição, todo trabalho passa a ser enviado ao GitHub antes dos testes.

### Evidências de teste (09/10/2026)

| Verificação | Resultado |
|---|---|
| `tsc`, `eslint`, `next build` | sem erros |
| Vitest — total | 43/43 (I3: 8 novos — 33+12 itens e vínculo ao TRN-005; carga inicial toda "Não liberado"; SaaS sem hora técnica; CA-04; fundamento obrigatório; histórico imutável; inativo não libera; código permanente e sem inclusão/exclusão; isolamento de anônimo e não autorizado) |
| Playwright — total | 11/11 (I3: lista, pesquisa por norma, filtro por família, ficha, decisão com fundamento e reversão, verificação operacional; catálogo e ficha no celular; **responsividade: 14 telas sem rolagem horizontal em 360 px e 768 px**) |

Observação: os testes registram decisões fictícias em ESP-006/ESP-007 no ambiente de desenvolvimento e as revertem ao final; ficam visíveis no histórico desses serviços.

I3 validado pelo Diretor em 09/10/2026.

## I4 — Demandas / Registro Único de Atendimento

**Objetivo:** registrar as solicitações dos clientes numa única tela e acompanhá-las até o encerramento, sem burocracia.
**Requisitos:** AUDDOC017 RF-06, FL-05, RF-08; AUDDOC009 §8 (RUA) e §8.1 (estados); AUDDOC013 (código não reutilizável).

Solução:
- Migração `20261009215329_i4_demandas`: `demands` (código `DEM-AAAA-NNNN` gerado pelo banco, permanente; cliente, unidade, contato e serviço do catálogo; origem, resumo, escopo, local, recebimento, prazo; contrato recorrente; viabilidade AUDDOC004; observações) e `demand_events` (linha do tempo somente inclusão: anotação, contato, visita e mudança de situação).
- Situações do AUDDOC009 §8.1 (decisão G-04): Recebida, Em análise, Aguardando cliente, Proposta enviada, Aceita, Em execução, Entregue, Encerrada, Não viável, Cancelada. **Transições livres** (etapas podem ser puladas); reabertura permitida; cancelar e "não viável" exigem motivo. A situação só muda pela função `change_demand_status`, que registra o evento.
- Contrato recorrente: visitas e contatos ficam na mesma demanda, sem novo cadastro por visita (AUDDOC009).
- Vínculos coerentes: unidade e contato devem ser do mesmo cliente; cliente inativo não recebe nova demanda; prazo não anterior ao recebimento; sem exclusão física.
- Serviço não liberado pode ser registrado e analisado, com aviso de que não gera proposta comercial final (RF-17).
- Telas: Demandas (Em aberto / Encerradas / Todas, pesquisa por código, resumo e cliente, filtro por situação, aviso de prazo vencido; tabela no computador e cartões no celular), Nova demanda (pode partir da ficha do cliente), ficha da demanda (situação, acompanhamentos, linha do tempo), edição; aba "Demandas e propostas" no cliente.
- As alterações das demandas também aparecem no histórico do cliente.

Observação: os campos de data usam o seletor nativo do navegador, que exibe o formato do idioma do aparelho (dd/mm/aaaa em navegadores em português); todas as datas exibidas pelo sistema seguem dd/mm/aaaa.

### Evidências de teste (09/10/2026)

| Verificação | Resultado |
|---|---|
| `tsc`, `eslint`, `next build` | sem erros |
| Vitest — total | 53/53 (I4: 8 novos — código gerado/sequencial e ignorando valores enviados; código permanente e sem exclusão; situação só pela função; transições livres, encerramento e reabertura com eventos; motivo obrigatório; recorrente com visitas/contatos e linha do tempo imutável; vínculos coerentes e cliente inativo; prazo; histórico do cliente e isolamento) |
| Playwright — total | 13/13 (I4: fluxo FL-05 completo a partir da ficha do cliente — cadastro com unidade/contato/serviço não liberado, visita, análise, motivo obrigatório, encerramento, filtros e pesquisa por cliente; demandas no celular; responsividade de 17 telas em 360 px e 768 px) |

I4 validado pelo Diretor em 09/10/2026; ramo `develop` atualizado com o I4.

## I5 — Parâmetros financeiros e motor AUDDOC011

**Objetivo:** calcular o preço de cada item de orçamento exatamente como o simulador aprovado, sem presumir nenhum valor.
**Requisitos:** AUDDOC017 RF-09 a RF-14, CA-05, CA-06, CA-07; AUDDOC011 §§2–9 e AUDDOC011-ANX01 (abas Parâmetros e Simulador); decisões G-01, G-02 e G-07 do S0; regra do Diretor de aritmética decimal exata e margens comparadas com 4 casas.

Solução:
- **Motor** (`src/lib/pricing/engine.ts`): reproduz as células B27–B45 do simulador ANX01, inclusive "vazio ≠ zero" e a ordem das situações (PENDENTE: IDENTIFICAÇÃO → PENDENTE: CUSTOS / PARÂMETROS → REVER VALORES → REVER DESCONTO → REVER MARGEM → PRONTO PARA ANÁLISE INTERNA). Aritmética decimal exata (decimal.js, 40 dígitos); margem efetiva × alvo comparadas com 4 casas; arredondamento a centavos só na exibição. Horas em 5 campos (deslocamento técnico separado — G-02).
- **Fidelidade comprovada**: 15 cenários calculados pela própria planilha ANX01 oficial (LibreOffice) conferidos célula a célula (`tests/fixtures/anx01-simulador.json`).
- Migração `20261009224738_i5_precificacao` (MD5 `bba73fa0013cdb6627648744fd2650fb`, idêntico ao aplicado):
  - `pricing_parameter_sets`: versões numeradas pelo banco; Rascunho → Vigente → Substituída; **uma vigente**; publicação só pela função `publish_parameter_set` (a anterior vira substituída); vigente e substituída **imutáveis**; todos os valores podem ficar vazios (⇒ PENDENTE). Percentuais gravados em fração.
  - `quotes`: código `PROP-AAAA-NNNN` gerado pelo banco; **uma cotação por demanda** (AUDDOC011 §2); cliente derivado da demanda; só adota a versão vigente; demanda encerrada/não viável/cancelada não recebe cotação; situação travada em Rascunho (fluxo de emissão no I6).
  - `quote_items`: serviço do catálogo, descrição, periodicidade única/mensal (G-07), 5 campos de horas, 4 de custos diretos, contingência/margem/desconto específicos e justificativa; alteráveis apenas em rascunho.
  - RLS e trilha de auditoria em tudo (itens aparecem vinculados à cotação).
- **Telas**:
  - Configurações → Parâmetros financeiros: lista de versões; rascunho com prévia do custo/hora e da soma de percentuais (alerta se ≥ 100%), aviso de campos vazios, origem/validação; publicação com confirmação; versão publicada só para leitura.
  - Demanda → card "Orçamento": botão "Criar cotação" (o serviço da demanda entra como item 1).
  - Orçamentos: lista com pesquisa (PROP, DEM, cliente); ficha com itens, situação de cada item, motivos das pendências, totais **separados em valor único e valor mensal** (nunca somados; total só aparece quando todos os itens da periodicidade estão prontos), parâmetros usados e opção de passar para a nova versão vigente; condições (validade, pagamento, observações).
  - Item: formulário com **prévia ao vivo** de todas as etapas do cálculo; no celular, resumo fixo (situação + preço) enquanto preenche.
- Desconto acima do máximo ⇒ REVER DESCONTO; desconto exige justificativa (AUDDOC011 §6). Serviço não liberado pode ser simulado, com aviso (emissão bloqueada no I6). SaaS sem modelo (SIS-001/002) não é calculado por hora técnica e fica fora dos totais.
- Entrada em pt-BR: "8.000,00", "2.000" (milhar) e "11,2" (%); valores inválidos são recusados com mensagem.

Defeito encontrado e corrigido durante os testes: "2.000" era lido como 2 (ponto tratado como decimal). Corrigido para o padrão brasileiro (ponto = milhar) e coberto por teste unitário.

### Evidências de teste (09/10/2026)

| Verificação | Resultado |
|---|---|
| `tsc`, `eslint`, `next build` | sem erros |
| Vitest — total | 85/85 (I5: 24 do motor — 15 cenários do ANX01 célula a célula, fórmulas §4, 5 campos de horas, CA-05 parâmetro vazio ⇒ PENDENTE sem preço, RF-12 soma ≥ 100% bloqueada, desconto no limite × acima, G-01 com 2.000 casos aleatórios, vazio ≠ zero, valores específicos, formatação BRL/% e leitura pt-BR; 8 de integração — versão e situação geradas pelo banco, limites, publicação só pela função e imutabilidade, trilha, PROP-AAAA-NNNN/uma por demanda/cliente derivado/só versão vigente, demanda encerrada, itens com trilha e cálculo a partir dos valores gravados, isolamento de anônimo e não autorizado) |
| Playwright — total | 16/16 (I5: parâmetros — prévia R$ 100,00/h e 44,19%, vazio ⇒ PENDENTE, valor inválido, confirmação obrigatória, publicação e bloqueio de edição; FL-06 — demanda → cotação → item com prévia até R$ 4.237,59 (mesmo valor do simulador) → total único, item mensal com desconto acima do máximo exige justificativa e fica REVER DESCONTO, total mensal PENDENTE e não somado, validade inválida, remoção com confirmação, vínculo na demanda e pesquisa; celular; responsividade de 21 telas em 360 px e 768 px) |
| Supabase advisors (segurança) | sem alertas novos (apenas os dois já registrados) |
| Prévia Vercel | ramo `feat/i5-precificacao` — implantação pronta |

Observações:
- No ambiente de desenvolvimento a versão vigente é a fictícia "[TESTE] Parâmetros fictícios…" (marcada TESTE). **Os parâmetros reais da AUDITA continuam pendentes** e serão cadastrados como nova versão quando o Diretor/contador os definirem; no ambiente corporativo não haverá versão alguma até lá (orçamentos ficam PENDENTE).
- O número da versão é atribuído na criação do rascunho; por isso uma versão publicada depois pode ter número menor. A lista mostra sempre a vigente primeiro.

I5 validado pelo Diretor em 09/10/2026.

## I6 — Revisões, emissão de propostas (DOCX/PDF) e decisão do cliente

**Objetivo:** transformar a cotação calculada em proposta ao cliente — revisão congelada, emissão em Word e PDF pelos modelos aprovados, registro de aceite/recusa — sem nunca alterar o que já foi emitido.
**Requisitos:** AUDDOC017 RF-14, RF-15, RF-16, RF-17, RF-21, RF-22, RF-23, RF-24, CA-04, CA-08, CA-10; AUDDOC010 §§4–7 e anexos M01 (ANX01) e M02 (ANX02); AUDDOC011 §2.

Decisão do Diretor (09/10/2026): **para a versão de testes, considerar alguns serviços liberados**, para simular a emissão sem bloqueio; no sistema oficial, só serviços liberados geram proposta. Feito pelo fluxo normal do catálogo, com fundamento "[TESTE] Liberação fictícia, somente no ambiente de desenvolvimento…" e histórico imutável: **SST-001, SST-009, DOC-002, TRN-001 e TRN-NR06** (script `scripts/dev-liberar-servicos-teste.mjs`, que se recusa a rodar fora do projeto de desenvolvimento). A regra do sistema não foi afrouxada.

Solução:
- Migração `20261009233901_i6_revisoes_emissao` (MD5 `30b79d193aabe153b6f2ea87f4549ce6`) e correção `20261010023314_i6_corrige_reabertura` (MD5 `6e522724ff8d41ef7335167fa4daf921`; variável ambígua na reabertura, encontrada pelos testes). Ambas idênticas ao aplicado.
- **Conteúdo da proposta** na cotação: modelo (M01 proposta integrada ou M02 orçamento simplificado) e os campos customizáveis de cada modelo (objetivo, escopo incluído/excluído, local/modalidade, prazo, metodologia, entregáveis, critério de conclusão, pagamento, despesas adicionais, reagendamento/cancelamento, próximo passo). Escopo, exclusões e modalidade vêm pré-preenchidos do catálogo e são revisáveis.
- **Fluxo (RF-16):** Rascunho → **Concluir revisão (Rev.00, Rev.01…)** → Revisada → **Emitir** → Emitida → Aceita / Recusada; Cancelada a partir de qualquer etapa aberta. "Nova revisão" exige motivo e preserva a anterior (Substituída, com seus documentos). Situações só mudam pelas funções do banco.
- **Revisão congelada (RF-14, CA-08):** snapshot imutável com cliente (inclusive CNPJ e endereço), contato, demanda, conteúdo, itens, cópia integral dos parâmetros e resultados do motor. O banco confere que os resultados correspondem aos itens atuais, todos PRONTOS, com a versão de parâmetros da cotação. Antes de emitir, a aplicação recalcula a partir do snapshot e interrompe a emissão se algo divergir.
- **Pendências antes da revisão** (mostradas na tela e repetidas no banco): CNPJ/CPF do cliente, contato, parâmetros, itens com serviço do catálogo, validade e campos obrigatórios do modelo escolhido.
- **Bloqueio de emissão (RF-17, CA-04):** qualquer item com serviço não "Apto comercialmente" bloqueia a emissão, com o motivo listado.
- **Documentos (RF-15, RF-23):** DOCX e PDF gerados a partir de um único conteúdo, A4, margens 20 mm, fonte compatível com Arial (AUDDOC001), logotipo e cores do AUDDOC003; estrutura e textos fixos dos modelos M01/M02. **Nunca** contêm horas, custos, parâmetros ou margens. Totais único e mensal separados. Proponente aparece como "AUDITA — razão social e CNPJ pendentes de formalização" (não inventado). Ambiente ou dados de teste ⇒ **marca d'água "DOCUMENTO DE TESTE — SEM VALIDADE COMERCIAL" obrigatória** (verificada também no banco).
- **Modelos técnicos (RF-21):** M01 e M02 cadastrados com revisão do anexo (Rev.00), versão técnica (v1), nome e SHA-256 do arquivo oficial (conferidos com o dossiê); imutáveis. Tela Configurações → Modelos de documentos.
- **Armazenamento (RF-22, CA-10):** bucket privado `audita-documentos`; só usuários autorizados leem; sem sobrescrita, exclusão ou caminho fora do padrão. Download por link assinado de 60 s, gerado após conferência de permissão; cada download vai para a trilha (RF-24). SHA-256 de cada arquivo registrado.
- **Decisão do cliente:** aceite exige data (entre a emissão e hoje), quem aceitou e referência (e-mail, protocolo, assinatura); recusa e cancelamento exigem motivo. A demanda acompanha: emissão ⇒ "Proposta enviada"; aceite ⇒ "Aceita"; demais registros entram na linha do tempo da demanda.
- Validade: data-limite calculada na emissão; proposta vencida recebe aviso.

### Evidências de teste (10/10/2026)

| Verificação | Resultado |
|---|---|
| `tsc`, `eslint`, `next build` | sem erros |
| Vitest — total | 99/99 (I6: 3 unitários — snapshot íntegro e adulteração detectada, M01 com todos os campos, totais separados, marca d'água e **ausência de dados internos**, M02; 11 de integração — modelos e SHA-256, pendências, congelamento e travas, imutabilidade, bloqueio por serviço não liberado, emissão com SHA-256 conferido no download, marca d'água obrigatória, emissão única, CA-10 (anônimo/não autorizado, sem sobrescrita/exclusão), **CA-08** (mudança de parâmetros não altera a revisão emitida; nova revisão usa a nova versão), aceite, recusa/cancelamento e isolamento) |
| Playwright — total | 19/19 (I6: FL-02 completo — pendências → item → conteúdo → Rev.00 → emissão → download por link assinado (PDF/DOCX) e bloqueio sem sessão → aceite → demanda "Aceita" → nova revisão Rev.01; serviço não liberado bloqueia a emissão e cancelamento exige motivo; orçamento emitido no celular; responsividade de 22 telas em 360 px e 768 px) |
| Emissão na prévia da Vercel | proposta de teste emitida no servidor da Vercel: PDF (145 KB) e DOCX (67 KB) gerados e baixados do bucket privado |
| Conferência visual | PDF e DOCX (aberto no LibreOffice) das propostas M01 e M02 conferidos página a página |
| Supabase advisors (segurança) | sem alertas novos |

Correções durante o incremento: variável ambígua na reabertura (migração aditiva); exemplo de serviço "não liberado" do teste do I3 passou a ser o TRN-NR35 (o SST-001 recebeu liberação fictícia); botão do I5 renomeado para "Salvar conteúdo".

Pendências do sistema real geradas por este incremento: ver `docs/PENDENCIAS_SISTEMA_REAL.md` (formalização e dados institucionais, liberação real dos serviços, condições comerciais padrão, revisão jurídica dos modelos, assinatura eletrônica).

### Ajustes do I6 pedidos na validação (10/10/2026)

O Diretor validou o I6 e pediu três ajustes:

1. **Desconto sempre bloqueava.** Conferido na fórmula oficial do ANX01 (célula B45): o preço sugerido já dá exatamente a margem-alvo, então **qualquer** desconto deixa a margem efetiva abaixo da meta (REVER MARGEM), e a margem específica não resolve, porque passa a ser a própria meta. O AUDDOC011 §4.6 diz que descontos "exigem nova verificação" e o §5 que o preço após desconto é "valor a ser autorizado". **Decisão do Diretor:** desconto até o máximo dos parâmetros segue com **autorização expressa registrada** no item (justificativa, responsável e data, gravados também no snapshot da revisão); a situação continua "REVER MARGEM", fiel à planilha, com o selo "Desconto autorizado"; acima do máximo continua bloqueado. Migração `20261010040656_i6_desconto_autorizado` (MD5 `de4f9a2aa9a777061b3a4db35bb14d26`). Fórmulas do motor inalteradas.
2. **Cabeçalho "CAMPO / PREENCHIMENTO" repetido no PDF** quando a tabela começava no fim da página. Corrigido no PDF e no Word: o cabeçalho de tabela nunca fica sozinho no fim da página.
3. **Tempo de contrato para serviços mensais.** Novos campos "Início previsto do contrato" e "Tempo de contrato (meses)", exigidos quando há item mensal. A proposta mostra a vigência ("12 meses — de 01/11/2026 a 31/10/2027") e, por decisão do Diretor, o **valor total do contrato** (mensal × meses), sem somar com valores únicos. Migração `20261010034458_i6_tempo_contrato` (MD5 `4ded046391d6053e8561edfa7d14df67`).

Testes acrescentados: 7 unitários (desconto autorizado e regras de bloqueio; data final do contrato, inclusive meses curtos e ano bissexto; conteúdo do documento com vigência e valor total) e 2 de integração (autorização exigida, justificativa obrigatória, bloqueio acima do máximo mesmo com resultado forjado, contrato obrigatório para item mensal e gravado no snapshot). Compilação na Vercel concluída. Testes executados em 10/10/2026 (com o I7): todos aprovados, inclusive o e2e "item mensal com desconto autorizado e tempo de contrato até a emissão"; PDF mensal conferido visualmente (cabeçalho da tabela não se repete; vigência e valor total do contrato corretos).

## I7 — Biblioteca documental (validado pelo Diretor em 10/10/2026)

**Objetivo:** guardar os documentos oficiais da AUDITA com código, revisão, aprovação e SHA-256, sem nunca sobrescrever versões, com acesso privado e download rastreado.
**Requisitos:** AUDDOC017 RF-19, RF-20, RF-21, RF-22, RF-24, FL-03, CA-09, CA-10, §18 (minutas nunca vigentes); AUDDOC001; AUDDOC013.

Solução:
- Migração `20261010041535_i7_biblioteca` (MD5 `5b41e4aa2dd5f5b42cd1c4ad16f980d5`): documentos (código AUDDOC/ANX permanente, título, família, fase, visibilidade, anexo vinculado ao principal) e revisões (Rev.NN com arquivo próprio no bucket privado `audita-biblioteca`, SHA-256, aprovação). Rascunho → **Vigente** só com aprovador e data registrados; a vigente anterior vira **Substituída** e continua acessível (CA-09); rascunho pode ser cancelado com motivo; nada é excluído; arquivo de uma revisão nunca muda.
- Envio pela tela: o arquivo vai do navegador direto ao bucket privado por **link de envio assinado** (o servidor define o caminho; nenhuma chave no navegador); o servidor baixa o arquivo, **calcula ele mesmo o SHA-256** e só então registra. Download por link assinado de 60 s, registrado na trilha.
- Tela do documento mostra quando o arquivo vigente é a base de um modelo técnico do sistema (mesmo SHA-256 — RF-21).
- **Acervo oficial:** manifesto dos 25 arquivos (AUDDOC001–015, anexos e AUDDOC017) conferido com os índices LEIA-ME do dossiê: 23 idênticos byte a byte; AUDDOC017 sem índice (aprovação própria). Roteiro `scripts/importar-dossie.mjs` confere tudo antes de enviar e é reexecutável.
- **Achados da conferência (levados ao Diretor):**
  - **AUDDOC001:** o arquivo do dossiê (nome antigo AUDPRO001) é a **minuta** — declara "Status: Rascunho", data e responsável "[Inserir…]" e tem tamanho diferente do índice. Importado como **rascunho**, sem vigente, até o envio da Rev.00 aprovada.
  - **AUDDOC014 e AUDDOC015:** conteúdo e SHA-256 são da Rev.00 aprovada; apenas a propriedade interna de título do Word ainda diz "Minuta v0.1". Importados como vigentes, com observação.
- **Importação executada (10/10/2026):** 25 arquivos conferidos byte a byte com o manifesto antes do envio; 24 publicados como vigentes e o AUDDOC001 mantido como rascunho; reexecução não duplicou nada (0 importados, 25 existentes). Os modelos técnicos M01/M02 do I6 têm o mesmo SHA-256 dos anexos vigentes AUDDOC010-ANX01/ANX02 — a tela do documento mostra esse vínculo.
- Testes criam documentos fictícios "[TESTE]" com códigos AUDDOC9NN e AUDDOC9NN-ANXMM (faixa reservada a teste no desenvolvimento; não existem no acervo oficial).

### Evidências de teste (10/10/2026)

| Verificação | Resultado |
|---|---|
| `tsc`, `eslint`, `next build` | sem erros |
| Vitest — total | 114/114 (I7: 7 de integração — código e vínculo permanentes; revisão só com arquivo no bucket e no caminho do documento; rascunho → vigente com aprovação, Rev.01 substitui e a Rev.00 continua íntegra e acessível (CA-09); imutabilidade do arquivo/SHA-256 e da publicada; cancelamento com motivo; CA-10 — anônimo e não autorizado sem acesso, sem sobrescrita/exclusão/caminho fora do padrão; download na trilha; acervo oficial — AUDDOC001 sem vigente e modelos M01/M02 com o mesmo SHA-256 dos anexos vigentes. Ajustes do I6: 7 unitários + 2 de integração) |
| Playwright — total | 23/23 (I7: acervo oficial com download por link assinado e vínculo ao modelo técnico; AUDDOC001 sem vigente; novo documento → Rev.00 enviada direto ao bucket → confirmação obrigatória → vigente → Rev.01 substitui, Rev.00 baixável com conteúdo original; revisão repetida e tipo de arquivo recusados; celular. I6: item mensal com desconto autorizado e contrato até a emissão; responsividade de 24 telas em 360 px e 768 px) |
| Supabase advisors (segurança) | sem alertas novos |

Observação: numa das rodadas, um passo do e2e do I2 ("inativo não aparece no filtro padrão") falhou uma vez e passou nas repetições isolada e em grupo; registrado como intermitente, a acompanhar no I9.

### Ajuste do I7 pedido na validação (10/10/2026)

**Anexos recolhíveis na lista da biblioteca.** Documentos com anexos aparecem só com a linha do documento principal e um botão com seta para baixo ("N anexos"). Ao clicar, os anexos aparecem logo abaixo, recuados; um novo clique recolhe. Funciona na tabela (computador) e nos cartões (celular). Durante uma busca, os anexos encontrados aparecem já abertos, para que o resultado não fique escondido. Teste e2e acrescentado: AUDDOC010 mostra "6 anexos", abre as 6 linhas e recolhe.

## I8 — Indicadores gerenciais (validado pelo Diretor em 10/10/2026)

**Objetivo:** mostrar ao Diretor, na tela Início, os números do negócio calculados a partir dos registros do sistema, com período selecionável e sem misturar dados de teste com registros reais.
**Requisitos:** AUDDOC017 §14 (indicadores gerenciais), RF-18 (caixa: previsto para V1.1, fora do MVP), CA-11 (indicador conferível com os registros de origem); AUDDOC011 §2 (valores únicos e mensais nunca somados).

Solução:
- Migração `20261010151517_i8_indicadores` (MD5 `e12ba2028df09cf8ec65aa742035f87e`, idêntica ao aplicado): função `audita.dashboard_indicators(de, até, incluir_teste)` com **segurança do chamador** (só calcula o que o usuário já pode ver pelas regras de acesso; anônimo é recusado). Datas avaliadas no fuso America/Sao_Paulo. Somente leitura, sem tabelas novas.
- **Indicadores:** clientes ativos; propostas em aberto (agora e criadas no período); **valor cotado** (última revisão emitida de cada cotação no período); **valor aceito** e **ticket médio aceito**; **conversão** = aceitas ÷ (aceitas + recusadas) no período (aparece "sem dados" quando não há decisões, sem dividir por zero); demandas pendentes, vencidas e recebidas; cotações do período por situação atual.
- Cotação reaberta e aceita de novo conta **uma vez**, pela última revisão. Valores **únicos e mensais aparecem separados**, nunca somados. Aviso fixo: valores de propostas **não são dinheiro recebido**; o caixa fica para a V1.1 (RF-18).
- **Período:** este mês, mês anterior, últimos 30 e 90 dias, ano atual ou personalizado (de/até).
- **Dados de teste:** em produção ficam **fora por padrão**; no desenvolvimento (só há dados fictícios) entram por padrão, com o selo "Inclui dados de TESTE"; um link alterna.
- **Alertas:** sem parâmetros vigentes; propostas emitidas vencidas ou vencendo em até 7 dias; demandas com prazo vencido; pedidos de autocadastro pendentes; rascunhos na biblioteca.
- "Andamento do desenvolvimento" passou a ficar recolhido no fim da página.

### Evidências de teste (10/10/2026)

| Verificação | Resultado |
|---|---|
| `tsc`, `eslint`, `next build` (Vercel) | sem erros |
| Vitest — total | 118/118 (I8: 4 de integração — **CA-11**: cada indicador recalculado de forma independente a partir das tabelas e conferido; variações exatas após criar cliente, demanda, emissão (+R$ 4.237,59), aceite, reabertura com novo aceite (conta uma vez), recusa e conversão; exclusão de dados de teste; período vazio; isolamento — usuário sem permissão vê zeros e anônimo é recusado) |
| Playwright — total | 26/26 (I8: painel com KPIs, alternância de dados de teste, período personalizado e mês anterior (01/09/2026 a 30/09/2026), andamento recolhível, celular sem rolagem horizontal. I7: anexos recolhíveis. Responsividade das telas em 360 px e 768 px, incluindo o Início) |
| Conferência visual | painel no computador e no celular |
| Supabase advisors (segurança) | sem alertas novos |

### Ajustes do I8 pedidos na validação (10/10/2026)

1. **Alertas em destaque:** passaram para o topo do painel, em vermelho-claro, com ícone e contagem; alertas de atenção (parâmetros, prazos e propostas vencidas) têm ainda uma faixa vermelha à esquerda.
2. **Gráficos fáceis de ler**, nas cores do AUDDOC003 (azul `#0296fd` para valor cotado e verde `#4a9f1a` para valor aceito; paleta conferida pelo validador de contraste e daltonismo; verde e vermelho de situação sempre acompanhados de rótulo). Cada gráfico tem título em forma de pergunta e um "Como ler" em linguagem simples:
   - "Quanto cotamos e quanto foi aceito por mês" — colunas dos últimos 6 meses (valores únicos);
   - "Contratos mensais" — o mesmo para valores recorrentes, em gráfico separado (nunca somados aos únicos), exibido quando houver;
   - "Em que etapa estão as cotações do período?" — barras por situação;
   - "Das propostas respondidas, quantas foram aceitas?" — conversão com barra aceitas × recusadas;
   - "As demandas em aberto estão no prazo?" — barra no prazo × prazo vencido.
   A evolução mensal usa a mesma função do banco de cada mês (mesma regra dos indicadores — CA-11). No celular, os indicadores ficam em duas colunas. Sem migração nova.

Testes: e2e do painel ampliado (6 meses no gráfico, "Como ler" em cada gráfico, cor dos alertas, gráfico de conversão vazio sem dados de teste) e responsividade — aprovados; telas conferidas no computador e no celular.


## Planejamento registrado em 10/10/2026 — I9.1 (após a homologação)

Pedido do Diretor na validação do I8, registrado para **depois do I9**, sem desviar do plano:

1. **Tema claro / escuro** — chave no canto inferior esquerdo (junto ao nome do usuário), lembrada por usuário; todas as telas, gráficos e documentos em tela conferidos nos dois temas (os PDFs/DOCX emitidos não mudam).
2. **"Minha conta"** no lugar de "Alterar senha": nome, e-mail, cargo e alteração de senha.
3. **Usuário mestre e criação de usuários** — só o Diretor (usuário mestre) vê e usa "Novo usuário".

Ponto que dependerá de decisão do Diretor antes da implementação (AUDDOC017 §1 e §10): o MVP prevê **um único administrador** e manda "preparar permissões para expansão futura sem exibir papéis fictícios"; os perfis futuros são **Operador administrativo** (cadastra e prepara orçamentos, sem alterar permissões, liberar serviços nem aprovar preços) e **Marketing**. Criar usuários exige definir com qual perfil cada um entra — e as restrições de cada perfil precisam estar no banco (RLS), não só na tela. A criação de usuários usa a chave privilegiada **somente no servidor** (AUDDOC017 §10). Trocar e-mail exige confirmação pelo próprio e-mail.

Como o I9.1 vem depois da homologação, ele terá sua própria regressão completa antes de ser considerado concluído.

**Decisão do Diretor (10/10/2026):** por enquanto, manter **apenas o usuário mestre** (o Diretor). No I9.1, o usuário mestre — e somente ele — poderá criar contas de **qualquer nível** previsto no AUDDOC017 §10 (Administrador, Operador administrativo, Marketing). As permissões de cada nível serão confirmadas pelo Diretor na matriz do documento de pendências (seção do Diretor) e aplicadas no banco (RLS), não só na tela.

## I9 — Homologação do MVP (validado pelo Diretor em 10/10/2026)

**Objetivo:** comprovar, com testes executados e evidências, que o MVP atende aos critérios de aceite CA-01 a CA-12 e aos fluxos do AUDDOC017 §13, antes de qualquer decisão sobre produção.
**Requisitos:** AUDDOC017 §10 (segurança, backups e recuperação testável), §13 (FL-01 a FL-05), §15, §16 (CA-01 a CA-12).

Relatório completo: **`docs/HOMOLOGACAO_MVP.md`**. Lista final de pendências: **`docs/PENDENCIAS_SISTEMA_REAL.md`** (26 itens em 5 etapas, cada um com o AUDDOC).

Solução:
- **Jornada contínua** `tests/e2e/homologacao-i9.spec.ts`: FL-01 → FL-05 → FL-02 → FL-05 (Em execução → Entregue → Encerrada) → FL-03 → painel (variações exatas) → saída. FL-04 fica no I10 (V1.2).
- **Varredura de segurança** que se atualiza sozinha: função `audita.security_self_check()` (só administrador) + `tests/integration/seguranca-i9.test.ts` (todas as tabelas e buckets por chamada direta).
- **CA-12** `tests/unit/ca12-escopo.test.ts`: migrações só no schema `audita` (e buckets/políticas próprias), nenhuma migração destrutiva, nenhum domínio do PRO/HUB e nenhum segredo no Git.
- **Cópia de segurança e restauração** `scripts/backup-restauracao.mjs`: exportação com o login do administrador, restauração num Postgres separado (PGlite) a partir das migrações do repositório e conferência por quantidade de linhas e MD5.
- Migração `20261010164610_i9_autoverificacao` (MD5 `44b2eae468cea11d9d0d40e79ba544b6`, idêntica ao aplicado).
- **Correção (achado H-01):** pesquisa de clientes não usa mais os dígitos soltos de termos com letras para procurar no CNPJ — era também a causa da falha intermitente registrada no I7.

### Evidências de teste (10/10/2026)

| Verificação | Resultado |
|---|---|
| `tsc`, `eslint`, `next build` | sem erros |
| Vitest — total | 130/130 (I9: 6 da varredura de segurança, 4 do CA-12, 2 da pesquisa por documento; teste de contadores do I2 atualizado: leitura só do administrador, escrita de ninguém) |
| Playwright — total | 27/27 (I9: jornada completa de homologação; responsividade de todas as telas em 360 px e 768 px) |
| Cópia e restauração | 21/21 tabelas idênticas (linhas e MD5 iguais na origem e na restaurada); 209 arquivos copiados (24 MB), 160 com SHA-256 conferido com o banco, 0 divergências, 0 registros sem arquivo |
| Supabase advisors (segurança) | apenas "proteção contra senhas vazadas desligada" (configuração do painel — pendência 17); o aviso "RLS sem política" dos contadores foi eliminado |

## I9.1 — Minha conta, usuários e tema claro/escuro (validado pelo Diretor em 10/10/2026)

**Objetivo:** atender ao pedido do Diretor (10/10/2026): tema claro/escuro no canto inferior do menu; "Minha conta" no lugar de "Alterar senha" (nome, e-mail, cargo, senha); usuário mestre que cria contas de qualquer nível.
**Requisitos:** AUDDOC017 §1 (operador inicial único; preparar permissões) e §10 (perfis, RLS testada no banco, chave privilegiada só no servidor); AUDDOC013 §8; AUDDOC003 (identidade visual).

**Decisões do Diretor (10/10/2026):** por ora só o usuário mestre (o Diretor) opera; o mestre — e somente ele — cria contas de qualquer nível; pontos em aberto da matriz D7 do caderno ficam no **modo mais restritivo** (sem acesso) até a resposta.

Registro de rastreabilidade: uma execução anterior desta sessão, interrompida, começou o I9.1 com permissões mais amplas para o Operador (preços, emissão, aceite, biblioteca). As migrações dela (`20261010175436_i9_1_usuarios_niveis`, `20261010181151_i9_1_mestre_teste`) e a função `usuarios` já estavam aplicadas no desenvolvimento; o commit `da877c4` ("docs(i9): I9 validado pelo Diretor") levou junto, por engano, os arquivos em andamento dessa execução. Após a escolha do Diretor pelo modo mais restritivo, as permissões foram **restringidas por migração aditiva** — nada foi apagado.

Solução:
- **Níveis** (`app_users.role`): Administrador, Operador administrativo, Marketing. **Usuário mestre** (`is_master`, exatamente um; o Diretor). No desenvolvimento, o administrador fictício de teste é "mestre de teste" (marca separada, exige `is_test`; não existe em produção). Mestre e marca de teste só pela administração do banco, nunca pela API.
- **Modo mais restritivo** — migração `20261010194825_i9_1_permissoes_restritivas` (MD5 `fc0adb89d351c564e289edd8d8d43fa2`): políticas RESTRITIVAS adicionais e funções do fluxo de volta ao administrador.
  - Operador: clientes, unidades, contatos, demandas (inclusive mudança de situação) e preparo de orçamentos (itens, horas, despesas, conteúdo). Não vê parâmetros, preços, margens, revisões, documentos emitidos, autocadastro, biblioteca nem histórico de orçamentos; não conclui revisão, não emite, não registra aceite/recusa, não autoriza desconto, não adota versão de parâmetros (gatilho `pricing_admin_guard` no banco). Na tela, o orçamento aparece sem valores, com aviso de que preço e emissão ficam com o administrador.
  - Marketing: nenhuma tabela além da própria conta até o I10.
- **Gestão de usuários** (só o mestre, em Minha conta): criar (nome, e-mail, cargo, nível, senha provisória gerada com 16 caracteres), redefinir senha provisória, alterar nível e situação (inativar; nada é excluído). A conta de login é criada pela função do Supabase `usuarios` (v2): a chave privilegiada existe só dentro do Supabase; a função confere no banco se quem chama é o mestre e grava o usuário com o token do próprio mestre (trilha correta). **Primeiro acesso exige troca da senha provisória.**
- **Minha conta:** resumo, nome e cargo editáveis, e-mail exibido (troca de e-mail depende de envio de e-mails com domínio próprio — pendência D8), aparência e segurança (alterar senha).
- **Tema claro/escuro:** chave no canto inferior do menu e escolha em Minha conta; gravado na conta e em cookie (a página já abre no tema certo). Tokens do AUDDOC003 redefinidos para fundo azul-marinho profundo; logotipo sobre área branca de proteção; PDFs/DOCX emitidos não mudam.
- **Achado H-02 da homologação corrigido:** avisos de sucesso que chegam pela URL (ex.: "Demanda registrada…") aparecem uma vez e a URL é limpa; não ficam mais na tela após as ações seguintes (verificado na jornada de homologação).
- **Achado da autoverificação:** a função de gatilho `app_users_guard` ficou executável por PUBLIC; corrigido pela migração `20261010195558_i9_1_revoga_guarda` (MD5 `d1475677afcc658e313de6c0b053fa44`). A autoverificação passou a informar se cada política de Storage é permissiva ou restritiva.

### Evidências de teste (10/10/2026)

| Verificação | Resultado |
|---|---|
| Migrações | conferidas antes num banco descartável (`scripts/verificar-migracoes.mjs`) e aplicadas com MD5 idêntico; função `usuarios` publicada e conferida com o repositório |
| `tsc`, `eslint`, `next build` | sem erros |
| Vitest — total | 136/136 (I9.1: 6 de integração por chamada direta — níveis e mestre; operador cadastra, prepara orçamento sem preço e é barrado em parâmetros, revisões, documentos, autocadastro, biblioteca, histórico de orçamentos e nas 6 funções do fluxo; marketing sem acesso a nenhuma tabela; conta própria x mestre; função de usuários: só o mestre, criação com troca obrigatória, duplicidade, redefinição e inativação que derruba o acesso) |
| Playwright — total | 31/31, regressão completa repetida após a correção do H-02 (I9.1: tema escuro persistente, mestre cria operador → primeiro acesso troca a senha → operador só vê o seu escopo e o orçamento sem valores → mestre inativa e o acesso cai; item do orçamento sem margem/desconto para o operador; marketing no celular). Uma falha intermitente de login (tempo de 5 s) no e2e do I6 passou na repetição |
| Conferência visual | Início, orçamento, item, clientes, demandas, biblioteca, catálogo, parâmetros e novo cliente no tema escuro; Minha conta do mestre; orçamento do operador; conta do marketing no celular |
| Supabase advisors (segurança) | apenas "proteção contra senhas vazadas" (pendência 17). Desempenho: avisos informativos de políticas permissivas duplicadas (consolidar quando o D7 for respondido) |

### Ajustes do I9.1 pedidos na validação (10/10/2026)

1. **Usuário mestre adicional.** O mestre pode criar (ou promover) outro usuário com as **mesmas permissões e acessos do mestre**, cada um com o próprio login — ex.: a pessoa que opera o sistema no dia a dia. Em "Nível de acesso" aparece **Usuário mestre**. Migração aditiva `20261010205336_i9_1_mestre_adicional` (MD5 `5f3dba401e99c75c69941900bd5476fc`): o mestre titular (o Diretor, único) continua como está; a nova marca `is_comaster` identifica os mestres adicionais e `is_master()` reconhece os dois. Regras no banco: só um mestre concede ou retira a marca (sempre com nível Administrador); **ninguém altera o próprio nível ou situação**; o titular não pode ser alterado nem ter a senha redefinida por outro mestre. Função `usuarios` v3 (nível "mestre", listagem com a marca, proteção do titular e de si mesmo).
2. **Minha conta em blocos recolhíveis.** Ao abrir a página aparecem só os títulos — Informações da conta, Aparência, Segurança e Gerenciamento de usuários; cada bloco abre ao clicar. Dentro do gerenciamento, "Novo usuário" e "Gerenciar acesso e senha" (por usuário) também abrem ao clicar, e os usuários inativos ficam numa lista recolhida.

Testes acrescentados: 1 de integração (mestre adicional: mesmas permissões, lista usuários, altera outros, não altera a si mesmo nem o titular, não redefine a senha do titular; quem não é mestre não concede a marca; titular retira a marca) e 1 e2e (mestre cria outro mestre → primeiro acesso → mesmo menu e gestão de usuários; blocos fechados ao abrir a página). Vitest 13/13 nos arquivos do I9.1 e de segurança; Playwright 5/5 no arquivo do I9.1.

Regressão completa após os ajustes (10/10/2026, junto com o I9.2): Vitest 145/145 e Playwright 35/35 (inclui os testes do I9.1 e do I9.2). A falha intermitente conhecida de login (tempo de 5 s) apareceu uma vez no e2e do I6 e passou na repetição.

## I9.2 — Dados institucionais da AUDITA (em validação)

**Objetivo:** cadastrar razão social, CNPJ, endereço, contatos e responsáveis da AUDITA e ligá-los ao campo "Empresa proponente" das propostas, sem inventar nada: o que não estiver formalizado aparece como PENDENTE até as respostas C1 (contabilidade) e D6 (Diretor) do caderno de pendências.
**Requisitos:** AUDDOC013 §3–§4 (cadastro e identificação); AUDDOC010-ANX01 (campo "Empresa proponente"); AUDDOC010 §7 (constituição, razão social, CNPJ, CNAEs, inscrições e regime pendentes); AUDDOC015 §2 (e-mail oficial); AUDDOC017 CA-08 (snapshot imutável da revisão); CLAUDE.md regra 6.

Solução:
- **Banco** — migração aditiva `20261010210514_i9_2_dados_institucionais` (MD5 `df4cbcc42090ad7f167be1b4c87b1e1b`, conferida antes no PGlite). Tabela `audita.institutional_profiles` em **versões** (rascunho → vigente → substituída), com as mesmas validações do formulário (CNPJ com dígitos verificadores, CEP, UF, e-mail, telefone). O banco define status e número da versão; versão publicada é **imutável** (nem o administrador altera; só a função de publicação muda o status). Publicação por `publish_institutional_profile` (somente administrador). RLS: somente o administrador lê e grava (operador e marketing sem acesso — modo mais restritivo). Trilha de auditoria em criação, edição e publicação. A migração **não carrega dados**.
- **Congelamento nas propostas** — gatilho na criação de cada revisão grava em `snapshot.proponent` os dados da versão vigente (sem as observações internas), como já é feito com os parâmetros. Revisões antigas e revisões sem versão publicada saem com "AUDITA — razão social e CNPJ pendentes de formalização" (texto anterior, preservado).
- **Documentos** — M01: campo "Empresa proponente" com nome, razão social, CNPJ, endereço (opcional), contato e responsável técnico (opcional, só com registro confirmado); o que faltar aparece como **PENDENTE**. M01 e M02: rodapé com nome, CNPJ e contatos quando preenchidos. Marca d'água de teste também quando os dados institucionais forem de teste.
- **Tela** — Configurações → Dados institucionais (somente administrador): situação (o que falta), prévia de como sai na proposta e no rodapé, lista de versões; rascunho com formulário em grupos (identificação, endereço, contato oficial, responsáveis, exibição, observações internas), prévia e publicação com confirmação. Campos essenciais marcados; publicar com essenciais vazios é permitido, com aviso. O card "Usuários" das Configurações passou a levar a Minha conta.
- Signatário e cargo do signatário ficam guardados para os modelos de contrato (M03–M06, V1.1); o M01 atual não tem campo de assinatura da AUDITA.

### Evidências de teste (10/10/2026)

| Verificação | Resultado |
|---|---|
| Migração | conferida no PGlite e aplicada com MD5 idêntico; funções SECURITY DEFINER com `search_path` vazio; anônimo sem execução; RLS ativa |
| `tsc`, `eslint`, `next build` | sem erros |
| Vitest — total | 145/145. I9.2: 4 unitários (proponente ausente → texto de pendência; vigente → campo do M01, rodapé do M01/M02, DOCX e PDF; dados parciais → PENDENTE e opções de exibição; validação do formulário igual à do banco) e 4 de integração — 3 num banco descartável com todas as migrações (rascunho, validações, publicação só pelo administrador, vigente anterior substituída, imutabilidade inclusive para superusuário, trilha de auditoria, congelamento no snapshot sem observações) e 1 no banco de desenvolvimento, somente leitura (operador, marketing, sem acesso e anônimo não leem, não gravam e não publicam). O teste de emissão do I6 passou a conferir o proponente no snapshot real |
| Playwright — total | 35/35 (I9.2: Configurações → Dados institucionais, prévia com PENDENTE, erros de CNPJ/CEP/e-mail/telefone sem gravar; operador barrado; celular 390 px sem rolagem horizontal; a rota entrou no teste responsivo) |
| Supabase advisors (segurança) | apenas "proteção contra senhas vazadas" (pendência 17) |

Observação: a publicação **não** é feita nos testes do banco de desenvolvimento (deixaria uma versão de teste vigente); ela é verificada no banco descartável. O e2e deixa um rascunho vazio marcado TESTE (versão 1), reaproveitado nas execuções seguintes.

## I10 — Comunicação, sem IA (em validação)

**Objetivo:** módulo Comunicação com o fluxo FL-04 sem inteligência artificial: modelo → briefing → texto escrito pela equipe → revisão de marca e texto pelo administrador → exportação autorizada e registrada.
**Requisitos:** AUDDOC017 §4 (menu Comunicação), RF-25 (modelos e campanhas com a identidade do AUDDOC003), RF-26 (somente o briefing — a geração por IA continua bloqueada até a decisão D-08 do §18), RF-27 (biblioteca de logos oficiais com versões), RF-28 (exportação só após revisão, com fonte, versão e autorização registradas; nada é publicado ou agendado), §10 (perfil Marketing) e §13 FL-04; AUDDOC003 §01–§04, §06, §11 e §12.

Observação de ambiente (11/10/2026): repositório confirmado como `viniciusrp158-glitch/AUDITA` (remoto atualizado no ambiente de trabalho e no computador do Diretor) e banco `audita-dev`; nada do Audita PRO/HUB foi acessado.

Solução:
- **Banco** — migração aditiva `20261010215009_i10_comunicacao` (MD5 `8a3aa1fc2aa13e1f0ef17ffd210d74bf`, conferida antes no PGlite): `brand_assets` e `brand_asset_versions` (arquivos de marca com SHA-256, dimensões, origem; uma versão aprovada por ativo; versões imutáveis), `comm_campaigns` (código CAM-AAAA-NNN), `comm_pieces` (código COM-AAAA-NNNN; briefing e texto), `comm_piece_versions` (conteúdo congelado a cada envio, com logo, serviço e contatos oficiais do momento) e `comm_exports` (somente inclusão). Bucket privado `audita-marca`. Funções do fluxo: enviar, revisar (aprovar/devolver), reabrir, cancelar, registrar exportação; aprovar logo / cancelar versão.
- **Regras no banco:** só o administrador aprova peças e logos; aprovação exige os 5 itens da revisão (logo sem alteração, identidade, texto, tom de voz, dados reais), **logo oficial aprovado**, **serviço citado “Apto comercialmente”** (AUDDOC004) e **contatos oficiais publicados** quando a peça os mostra. Exportação só de versão aprovada. O marketing cria e edita rascunhos, envia para revisão e exporta o aprovado; vê só os logos aprovados. Operador sem acesso (modo mais restritivo). Sem exclusão física.
- **Peças** — 5 modelos (post quadrado 1080×1080, post retrato 1080×1350, story 1080×1920, capa de apresentação 1920×1080 e comunicado A4), desenhados no servidor com a paleta e a tipografia do AUDDOC003 (Montserrat, licença OFL, subconjunto latino), marcas AUDITA / Audita PRO / Audita HUB (“Uma solução AUDITA”), slogan e assinatura aprovados; logo sobre fundo branco; sem logo aprovado aparece “LOGO OFICIAL PENDENTE”; contatos somente dos dados institucionais (I9.2). Exportação em PNG e PDF, com a faixa “TESTE — SEM VALIDADE” fora da produção.
- **Telas** — Comunicação (contadores, filtros e lista de peças), Nova peça (briefing), Peça (texto com avisos de tom de voz e de excesso de texto por modelo, prévia, envio, revisão com checklist, versão aprovada com exportação e legenda, histórico de versões e de exportações), Campanhas e Biblioteca de marca (paleta, envio por link assinado, conferência e aprovação). O marketing passa a entrar direto em Comunicação.

### Evidências de teste (11/10/2026)

| Verificação | Resultado |
|---|---|
| Migração | conferida no PGlite e aplicada com MD5 idêntico; advisors de segurança: só a pendência 17 |
| `tsc`, `eslint`, `next build` | sem erros nem avisos |
| Vitest — total | 153/153. I10: 4 unitários (5 modelos em PNG e PDF nas dimensões certas, com e sem logo; contatos; avisos de tom de voz e de tamanho) e 4 de integração — 3 no banco descartável (logos: só o administrador envia/aprova, versões imutáveis, marketing vê só a aprovada; peça: fluxo completo com devolução por serviço não liberado e por contatos ausentes, checklist obrigatório, imutabilidade, exportação só aprovada, reabertura, cancelamento, operador barrado, trilha) e 1 no banco real (marketing cria e envia, não aprova; operador, sem acesso e anônimo barrados). Varredura de segurança atualizada com o bucket de marca; teste de níveis atualizado para o marketing |
| Playwright — total | 37/37 (I10: logo aprovado → peça do marketing → aviso “zero multas” → prévia → envio → revisão com checklist → aprovação → exportação PNG (administrador) e PDF (marketing) registradas → cancelamento da peça de teste; operador barrado; 4 telas no celular sem rolagem horizontal; rotas novas no teste responsivo) |

Dados de teste deixados no desenvolvimento: ativo “[TESTE] Logo AUDITA (arquivo do sistema)” com uma versão aprovada (é o arquivo `public/brand/audita-logo.png` já usado no sistema) e peças COM-2026-0001 a 0004 canceladas.

Logos oficiais (10/10/2026): o Diretor enviou os PNGs da AUDITA, do Audita PRO e do Audita HUB; cadastrados como “PNG original” e aprovados na biblioteca de marca (o da AUDITA é idêntico, byte a byte, ao arquivo já usado no sistema). O ativo de teste foi inativado. Cópias em `Documents\AUDITA\_logos_oficiais`.

## V1.1 — Serviço contratado e execução, documentos M03–M06 e caixa gerencial (em validação)

**Objetivo:** concluir os itens da V1.1 que não dependem do caderno de pendências: registrar o serviço contratado a partir da proposta aceita e acompanhar a execução; gerar as minutas M03–M06 a partir dos cadastros; controlar recebimentos e pagamentos efetivos.
**Requisitos:** AUDDOC017 RF-07 (serviço contratado, início/fim, execução, entregáveis, histórico — sem replicar o PRO/HUB), RF-18 (recebimentos e pagamentos, sem substituir a contabilidade), RF-23 (preencher modelos com dados do cliente e evidenciar campos ausentes antes da emissão), RF-24 (histórico de documentos), RF-30 (entradas e saídas efetivas nos indicadores); AUDDOC009 §6.3–§6.5 e §8; AUDDOC010 §2–§4 e ANX03–ANX06; AUDDOC011 §7 e aba “Caixa Mensal” do ANX01. Menu mantido com 7 entradas (AUDDOC017 §4): serviços contratados ficam em Demandas (aba) e o caixa é aberto pelo Início.

Solução:
- **Banco** — migração aditiva `20261011020200_v1_1_execucao_caixa` (MD5 `ad979092c8c81d4183811dc4c595ec5d`, conferida no PGlite): `service_contracts` (CTR-AAAA-NNNN, só a partir de proposta aceita, dados vindos da revisão aceita), `service_contract_events` (linha do tempo somente inclusão), `service_orders` (M05, OS-COM-AAAA-NNNN), `scope_changes` (M06, ALT-AAAA-NNNN), `contract_documents` (arquivos gerados, imutáveis; bucket privado em `contratos/`) e `cash_entries` (caixa, imutável com estorno). Funções: registrar serviço, mudar situação (sincroniza a demanda: Em execução → Entregue → Encerrada), liberar/concluir/cancelar OS (liberação exige responsável, data, atividade e nenhuma condicionante), aprovar/cancelar alteração (aprovação exige aceite rastreável do cliente e validação AUDITA), estornar lançamento. Somente o administrador.
- **Documentos** — M03, M04 (texto-base do ANX04, cláusulas 11 e 12 como PENDENTE de assessoria jurídica), M05 e M06 em DOCX e PDF; contratada a partir dos dados institucionais vigentes (I9.2); campos ausentes listados antes da geração e confirmação para gerar com “[PENDENTE: …]”; sempre “MINUTA — PENDENTE DE REVISÃO JURÍDICA” (e marca de teste fora da produção); SHA-256 registrado.
- **Caixa** — quadro mensal igual à planilha (recebimentos, custos diretos, fixos, pró-labore, tributos, outros, saldo do mês e acumulado), aritmética decimal exata, data futura recusada; Início ganhou “Caixa efetivo” (recebido, pago, resultado do mês e saldo do exercício).
- **Telas** — Demandas → Serviços contratados (lista, ficha com situação, linha do tempo, dados, OS, alterações e documentos); botão “Registrar serviço contratado” na proposta aceita; Caixa gerencial.

### Evidências de teste (11/10/2026)

| Verificação | Resultado |
|---|---|
| Migração | conferida no PGlite e aplicada com MD5 idêntico; advisors de segurança: só a pendência 17 |
| `tsc`, `eslint`, `next build` | sem erros nem avisos |
| Vitest — total | 162/162 (V1.1: 4 unitários — caixa mensal com decimal exato, atividades da OS, M03/M04 com PENDENTE e minuta, M05/M06 — e 5 de integração: 4 no banco descartável com o fluxo completo e as regras, 1 no banco real com as permissões por nível) |
| Playwright — total | 40/40 (V1.1: proposta aceita → serviço → execução → M03 → OS-COM barrada por condicionante e liberada → M05 → alteração barrada sem aceite e aprovada → M06 → entregue/encerrado com a demanda encerrada; caixa com data futura recusada, lançamento e estorno; operador barrado; celular). Teste de demandas ajustado para a nova aba |

## V1.2 — Aplicação do Caderno de Pendências respondido (14/10/2026) — em validação

**Objetivo:** aplicar as respostas do caderno (seções C, J, D e I) e as decisões complementares do Diretor de 14/10/2026 (itens 1–13 da conferência), sem publicar em produção.
**Decisões do Diretor (14/10/2026):** liberar todos os serviços marcados "Apto comercialmente" no D3 (inclusive NR-11, NR-33 e NR-35, "com prática realizada na estrutura do cliente"); manter o banco `audita-dev` e **limpar os dados de teste** antes do uso real; sistema em **audita.seg.br/empresa** (raiz reservada ao site institucional); tributos **0%** com o DAS nas despesas fixas e o valor de impostos omitido na proposta; **pró-labore-alvo R$ 3.000,00**; taxa de cobrança 0% no cálculo com observação de **acréscimo de 5% no cartão**; metas: conversão 30% e 5 demandas/mês; qualificação "Técnico em Segurança do Trabalho, registro MTE nº 0120523"; textos e percentuais entre colchetes confirmados como definitivos; descarte = **somente anonimização**; e-mail do domínio (D8) fica como única pendência; nada vai para a rede até tudo estar pronto.

Solução:
- **Endereço** — `basePath` `/empresa`; a raiz e os caminhos antigos redirecionam para `/empresa` (o site institucional poderá ocupar a raiz depois sem mudar o endereço do sistema). Links de download, logo e retorno de e-mail de senha ajustados. Domínios `audita.seg.br` e `www.audita.seg.br` (redireciona) cadastrados no projeto Vercel `audita`, sem nenhuma publicação de produção.
- **Banco** — migração aditiva `20261015012319_v1_2_caderno` (MD5 `8997680756105937ac5f24227d06ae6e`, conferida no PGlite e aplicada com MD5 idêntico): CPF do titular nos dados institucionais (M04); versão técnica **v2** do M01/M02 (v1 preservada como substituída); tabela `retention_rules` com os 8 prazos do J4; anonimização controlada (`anonymization_candidates`, `anonymize_record` — só o mestre, um registro por vez, com motivo, só após o prazo; trilha sem dados pessoais); **MFA exigido no banco**: quem ativou a verificação em duas etapas só tem papel com sessão `aal2` (`mfa_ok` em `current_app_role` e `is_master`).
- **Documentos** — "Empresa proponente" e rodapé no formato do J1.10 (MEI, atividade pelo CNAE, contatos oficiais, responsável técnico); M01 com a seção 6 "Condições gerais" (mora, reajuste e rescisão dos mensais, alcance e limitações, responsabilidade, foro de Sorocaba); M02 com o proponente e o texto curto de alcance; **M04 aprovado** (contrato de treinamento, cláusulas 1, 5, 6, 8, 10, 11 com tabela de penalidades e 12; sem testemunhas); M03/M05/M06 com "Emitido por…"; marca "MINUTA" retirada (a de teste continua fora da produção).
- **Cotação** — nova cotação já vem com validade de 15 dias, pagamento (Pix/boleto/transferência/depósito no C6 sem acréscimo; cartão +5%; NF após aceite e validação), despesas (sem deslocamento em Sorocaba), reagendamento/cancelamento (J1.04), próximo passo e 12 meses para mensais — tudo editável.
- **Telas** — Início com as metas (D9); Configurações → **Guarda e anonimização**; Minha conta → **Verificação em duas etapas** (QR Code/chave, confirmação, desativação) e etapa de código no login (`/verificacao`).
- **Biblioteca** (carga com `scripts/carga-biblioteca-v1-2.mjs`, pela conta técnica de teste): AUDDOC001 Rev.00 **vigente** com o arquivo aprovado (SHA-256 `6ea2c145…0254`; o registro da minuta passou a apontar para o arquivo aprovado — a minuta AUDPRO001 continua guardada no armazenamento e nunca foi vigente); AUDDOC014 e AUDDOC015 **Rev.01** (só a propriedade de título; Rev.00 substituída); **AUDDOC018** + ANX01–ANX10 Rev.00 vigentes (modelos operacionais aprovados em 12/10/2026).
- **Preparado, aguardando autorização** — `scripts/limpeza-dados-teste.sql` (a execução automática foi barrada pela proteção do ambiente por ser exclusão em massa; precisa de execução/autorização expressa do Diretor) e `scripts/carga-configuracao-real.mjs` (dados institucionais, parâmetros reais e liberações do D3, a rodar logo após a limpeza).

### Evidências de teste (15/10/2026)

| Verificação | Resultado |
|---|---|
| Migração | conferida no PGlite e aplicada com MD5 idêntico; advisors de segurança: só a proteção contra senhas vazadas (painel) |
| `tsc`, `eslint`, `next build` | sem erros |
| Vitest — total | 167/167 (V1.2: MEI/J1.10, M01 com condições gerais, M02 com proponente, M04 aprovado; integração no PGlite — CPF, templates v2, prazos J4, anonimização só pelo mestre e após o prazo com trilha limpa, MFA aal2 no banco) |
| Playwright — total | 43/43 (V1.2: raiz → /empresa, metas e guarda, condições padrão na cotação, MFA completo — ativar, código errado recusado, entrada com código, desativar — com limpeza garantida). Ajustes: URLs com /empresa e tempos maiores nas telas com muitos usuários de teste acumulados |

## Implantação — Supabase próprio e site na VPS (15/10/2026)

**Objetivo:** colocar o Sistema AUDITA de Operação no ar em **https://audita.seg.br/empresa** com os dados reais (prompt de continuidade v2, seção 8, substituído na publicação pelo guia `GUIA-SISTEMA-AUDITA.md` do Diretor).
**Decisões do Diretor (15/10/2026):** remover o usuário `teste01rosalia@hotmail.com`; consultoria SST/DOC/AUD/AMB usa a proposta M01 + aceite, sem contrato (o M04 é só de treinamento); carga real feita com o login do Diretor e conta técnica de teste mantida **inativa e bloqueada** (não apagada, porque registrou a Biblioteca oficial e os logos); publicação em **VPS própria com Supabase self-hosted** (o plano gratuito do Supabase em nuvem deixa de importar); dados copiados do `audita-dev` para a VPS.

Execução, em ordem:
1. **Etapa A (conferência)** — pasta local sincronizada com `develop` (`b1dee76`); `tsc`, `eslint` e `next build` sem erros; Vitest **167/167**; Playwright em lote **13/13** (dois testes que falharam em paralelo passaram um a um: o "Sair" encerra a sessão em todos os aparelhos da mesma conta). Senhas das 4 contas de teste redefinidas só no `.env.local`.
2. **Etapa B (limpeza)** — `scripts/limpeza-dados-teste.sql` revisado antes da execução: corrigida a coluna do ativo de marca (`title`; com `name` o roteiro pararia e nada seria apagado); trilha passou a guardar só o que continua existindo; testado no PGlite. Executado no `audita-dev`: 0 clientes, demandas, propostas, contratos, caixa, peças, convites, parâmetros e dados institucionais; catálogo de volta ao AUDDOC004 (45 serviços, nenhum liberado); Biblioteca com 36 documentos e 37 revisões oficiais; 3 logos oficiais sem marca de teste; trilha com 168 linhas. Varredura `seguranca-i9` 6/6.
3. **Etapa C (carga real)** — `scripts/carga-configuracao-real.mjs` passou a pedir e-mail, senha e CPF na tela, recusa contas `@audita.test` e confirma antes de gravar. Rodado pelo Diretor: dados institucionais v1 e parâmetros v1 **vigentes** publicados por `viniciusrp158@hotmail.com`; **37 serviços/ofertas liberados** e 8 não liberados (TRN-004, ESP-001 a 007). Cotação de conferência pelo motor (8 h, custo direto R$ 0,00): custo/hora R$ 55,17, preço sugerido **R$ 606,83** (com todos os custos diretos vazios o item fica PENDENTE, como na planilha).
4. **Etapa D (usuários)** — conta técnica `admin.teste@audita.test` inativa e bloqueada (marca de mestre de teste retirada, exigida pela regra `app_users_test_master_is_test`); demais 50 contas de teste e `teste01rosalia` removidas. Fica só o mestre real com acesso.
5. **VPS** (`164.68.112.61`, compartilhada com o Audita PRO — nada do PRO foi alterado; conferido ao fim de cada passo):
   - Supabase self-hosted `self-hosted/v0.8.2` em `/opt/supabase-audita`, projeto Compose `supabase-audita`, containers `audita-*`, portas só em loopback (API 8100, Postgres 5442, pooler 6553) — `deploy/vps/docker-compose.vps.yml`; cadastro público desligado; esquema `audita` exposto na API.
   - 23 migrações aplicadas e registradas em `supabase_migrations.schema_migrations` (`deploy/vps/apply-migrations.sh`; MD5 da última `8997680756105937ac5f24227d06ae6e`, igual à nuvem).
   - Dados copiados do `audita-dev` (dump só de dados do esquema `audita` e de `auth.users`/`auth.identities`, feito pelo Diretor com `audita-copiar-banco-nuvem`): **35 tabelas com contagens idênticas** e conteúdo idêntico por MD5 (dados institucionais, catálogo, Biblioteca); 2 usuários com as senhas mantidas. Arquivos: 40 (37 revisões da Biblioteca + 3 logos) baixados por `scripts/migracao-baixar-arquivos.mjs` e enviados ao Storage da VPS, **40/40 conferidos pelo SHA-256**. Cópias temporárias apagadas.
   - Função `usuarios` publicada. Site em container (`deploy/vps/web/`, imagem `audita-sistema:<data>`, `127.0.0.1:3200`, `NEXT_PUBLIC_APP_ENV=producao`); Nginx próprio (`deploy/vps/nginx-audita-sistema.conf`) e HTTPS Let's Encrypt para `audita.seg.br`, `www` e `api`.
   - Backup diário próprio às 04h00 (`/usr/local/bin/audita-sistema-backup`, 14 dias, testado). Comando `audita-email` e modelo de recuperação de senha em português prontos para o SMTP do Brevo.

### Evidências (15/10/2026)

| Verificação | Resultado |
|---|---|
| Serviços do Supabase do AUDITA | 11/11 *healthy* |
| API pela internet | `auth/v1/health` 200; anônimo barrado ao ler `audita.services` (42501); cadastro público recusado (`signup_disabled`); raiz da API 404 |
| Site | `https://audita.seg.br` → `/empresa`; login 200; **o Diretor entrou com o próprio e-mail e senha** |
| Audita PRO | containers `supabase-*` sem reinício; `auditapro.app.br` e API respondendo como antes |
| Advisors do Supabase em nuvem | só "Leaked Password Protection" (o `audita-dev` deixa de ser o banco real) |

Pendente nesta implantação: SMTP do Brevo (autenticar `audita.seg.br` e rodar `audita-email producao`) e teste de "Esqueci minha senha"; ativar a verificação em duas etapas do mestre; retirar o domínio do projeto da Vercel; decidir o destino do `audita-dev` em nuvem (ambiente de testes, com a retirada do CPF, ou pausa).

### Ajustes após a implantação (15/10/2026)

- **E-mail (Brevo)** — domínio `audita.seg.br` autenticado (código Brevo, DKIM `brevo1`/`brevo2`, DMARC e SPF `v=spf1 include:spf.brevo.com -all`), remetente `nao-responda@audita.seg.br`. Na primeira execução de `audita-email producao` o Login SMTP foi digitado no campo da porta: o Auth do AUDITA entrou em reinício contínuo (o que também deixava o site lento); corrigido para a porta 587. "Esqueci minha senha" testado pelo Diretor: e-mail entregue (caiu no spam antes do SPF; domínio novo ganha reputação com o uso).
- **Lentidão** — dentro da VPS a página responde em 0,02 s; a causa é **perda de pacotes na rede do provedor da VPS** (30–40% até destinos próximos; 0% do lado do Diretor). Com autorização do Diretor, **proxy do Cloudflare ligado** nos 3 registros A, SSL **Full (strict)**: conexão + TLS estáveis em ~0,3 s, página de login em 0,6–1 s na maioria das vezes (antes 0,9–9 s) e arquivos fixos servidos pelo cache do Cloudflare (~0,45 s). Os picos ocasionais de ~3 s só somem com a correção do provedor (chamado a abrir pelo Diretor).
- **Logo sem aparecer** — o otimizador de imagens do Next.js não tinha permissão para gravar em `.next/cache/images` dentro do container (pasta copiada como root, processo como `node`); ao converter o logo para WebP/AVIF a gravação falhava e a resposta nunca era enviada (pedido pendurado em todas as telas, o que também aumentava a sensação de lentidão). Corrigido no container em uso (permissão da pasta + reinício do site) e no `deploy/vps/web/Dockerfile` (`COPY --chown=node:node .next`). Logo em WebP de 16 KB: 1 s na primeira vez e 0,01 s em seguida. Renovação do certificado simulada com sucesso pelo proxy do Cloudflare.

### Incidente: conflito de IP na Contabo e cópia de segurança fora da VPS (19–20/10/2026)

- **Sintoma:** `audita.seg.br/empresa` mostrando "404 Not Found — LiteSpeed" e, com o Cloudflare em Full (strict), erro 526 em parte dos acessos.
- **Causa (fora do AUDITA):** outro servidor da Contabo, `vmi3288967.contaboserver.net` (CyberPanel/OpenLiteSpeed, certificado vencido em 07/08/2026), responde no IP 164.68.112.61. Em 20 conexões seguidas, o certificado e a chave SSH da máquina estranha (`SHA256:xdoiwYSn…`) se alternaram com os da VPS do AUDITA (`SHA256:FVocuf2T…`). Explica também a "perda de pacotes" de 15/10. A Contabo atribuiu a uma manutenção de segurança (reinícios dos hosts a partir de 15/10); novo chamado aberto pelo Diretor com as evidências (`_suporte/`, fora do Git).
- **Origem conferida e correta:** certificado Let's Encrypt `audita.seg.br` (com `www` e `api`), válido até 13/01/2027, cadeia completa, renovação automática ativa; `nginx -t` sem erros; HTTP → HTTPS funcionando. Nenhuma alteração no servidor.
- **Cloudflare (token temporário criado pelo Diretor, com escopo de zona):** mantido **Full (strict)** no AUDITA (o modo Full aceitaria o certificado vencido da máquina estranha); ligados "Always Use HTTPS" e TLS mínimo 1.2 nas zonas `audita.seg.br`, `auditapro.app.br` e `auditahub.app.br`, e Full (strict) no HUB, com autorização do Diretor. Proxy do PRO e do HUB continua desligado (essas opções só valem com o proxy).
- **Preparação para trocar de VPS:** backup novo gerado e copiado para o computador do Diretor (`Documents\AUDITA-BACKUP-VPS\2026-10-20_2136`: banco, `.env`, `web.env` e configurações do servidor, conferidos pelo SHA-256; do Storage, 38 de 55 pedaços de 200 KB chegaram antes de o Diretor reinstalar a VPS, o que recupera 34 arquivos — os 40 arquivos do Storage vieram do `audita-dev` em 15/10 e não mudaram depois, então continuam disponíveis lá); comparação dos arquivos da VPS com o repositório (todos iguais, exceto o Nginx com o HTTPS do certbot, agora guardado em `deploy/vps/nginx-audita-sistema.certbot.conf`); novos `scripts/baixar-backup-vps.sh` (download em pedaços com novas tentativas, verificação estrita da chave do servidor) e `deploy/vps/MIGRAR-VPS.md`.
- **VPS reinstalada pelo Diretor em 20/10/2026** para sair do conflito; o sistema fica fora do ar até a reinstalação descrita em `deploy/vps/MIGRAR-VPS.md`.

### Reinstalação na VPS reinstalada (20–21/10/2026)

Com a VPS `vmi3662674` reinstalada pelo Diretor (Ubuntu 24.04 limpo, mesmo IP; conflito de IP ainda ativo), o sistema foi reposto seguindo `deploy/vps/MIGRAR-VPS.md`. A identidade SSH nova (`SHA256:XRzcFZcl…`) foi registrada como a única confiável antes de qualquer senha ser digitada; a chave de acesso foi instalada pelo Diretor.

- **Programas:** Docker 29 / Compose v5.6, Nginx 1.24, certbot; Supabase `self-hosted/v0.8.2` (baixado pelo computador do Diretor, porque a VPS não conseguia baixar do GitHub) com o `.env` original (mesmas chaves e sessões).
- **Banco:** restaurado do backup de 20/10 21h36. Na primeira passagem os usuários não entraram (tabelas do Auth ainda na estrutura inicial); corrigido recarregando só os dados do Auth, completando `auth.schema_migrations` (62 → 77, o Auth estava reiniciando) e reaplicando do backup 5 restrições (`audita.app_users_user_id_fkey`, `auth.identities_pkey` e 3 chaves de `identities`/`sessions`/`one_time_tokens`). Conferência final: **69 tabelas com as mesmas contagens do backup**, 2 usuários, 141 políticas de RLS, 87 funções do esquema `audita`, todos os gatilhos e índices (faltam só restrições internas do pooler, recriadas por ele).
- **Storage: 43 de 46 arquivos.** 34 do backup parcial; 6 da Biblioteca da pasta `_migracao` e 3 PDFs de propostas da pasta Downloads do Diretor, todos com o MD5 igual ao `eTag` registrado no banco. **Perdidos:** os 3 `.docx` das propostas PROP-2026-0001 (Rev00 e Rev01) e PROP-2026-0002 (Rev00); os dados das propostas estão no banco.
- **Site:** imagem `audita-sistema:20261021-0000` (código do `develop` 5ca2084). **Nginx:** arquivo do AUDITA + `deploy/vps/nginx-conf.d/` (IP real do Cloudflare e o `map` do WebSocket, que antes vinha do arquivo do PRO). **HTTPS:** certificado Let's Encrypt `audita.seg.br`/`www`/`api` (até 19/01/2027) emitido pela **validação DNS do Cloudflare**, porque a validação pelo site dependeria de o IP responder; renovação simulada com sucesso.
- **Backup diário e e-mail (Brevo):** repostos e testados (backup de 21/10 00h07 gerado).
- **Pela internet:** login 200 em 9 de 10 acessos; as falhas restantes (526) são do conflito de IP, ainda sem solução da Contabo.
- **Tela branca "Application error" durante o uso (21/10/2026):** a ligação interna site → API na VPS está correta (6/6, sem erros no servidor); a falha ocorre no trecho navegador → Cloudflare → VPS, quando um pedido de tela recebe o 526 do conflito de IP. Criada a tela de erro em português (`src/app/(app)/error.tsx`, `src/app/global-error.tsx`, `src/components/load-error.tsx`): tenta de novo sozinha uma vez por endereço e oferece "Tentar de novo" e "Recarregar a página". `tsc`, `eslint` e `next build` sem erros; publicada como `audita-sistema:20261021-1000`. Teste e2e `tests/e2e/erro-conexao.spec.ts` (simula o 526, computador e celular) escrito, **ainda não executado**: as contas de teste do `audita-dev` foram bloqueadas na etapa D (pendência V4).

### Mudança de servidor (21/10/2026)

Por causa do conflito de IP na Contabo, o Sistema AUDITA (e o Audita PRO/HUB) passou a rodar na **VPS do Leandro**
(`109.205.179.53`, usuário `deploy`, porta SSH 58212, sem root), em Docker atrás do Nginx Proxy Manager. Os dados foram
migrados do backup de 21/10 21h38 do servidor antigo. As 69 tabelas têm as mesmas contagens, o Storage está completo e o
e-mail pelo Brevo foi mantido. As pastas equivalentes ficam em `~/audita/` (`supabase-audita`, `audita-sistema`). O guia
completo está com o Leandro (`README-VPS1.md`). Os roteiros de `deploy/vps/` continuam descrevendo o servidor antigo.

## T1 — Plataforma de Treinamentos, etapa 1: cadastro de treinamentos (22/10/2026) — em validação

O plano está em `docs/TREINAMENTOS.md`. Protótipo aprovado pelo Diretor em 22/10/2026: o padrão visual novo vale só na aba
Treinamentos e as etapas do aluno ficam só na lateral. Os vídeos ficam no YouTube "não listado".

- **Banco** (`20261022180000_t1_treinamentos.sql`, aditiva):
  - treinamentos, versões (rascunho → publicada congelada → nova versão), módulos (Ambientação sempre o M01) e arquivos
    privados com SHA-256, separados em aluno e equipe;
  - RLS só para administradores, gatilhos de imutabilidade e trilha.
- **Telas:**
  - nova aba **Treinamentos** no menu (só administradores);
  - lista, novo treinamento, abas do treinamento (módulos e materiais, ficha técnica, documentos, venda e preço,
    versões) e página de cada módulo, com envio direto ao bucket privado (vários slides de uma vez, em ordem).
- **Ambiente de desenvolvimento novo:** Supabase separado na VPS do Leandro (`~/audita/supabase-audita-dev`, só em
  `127.0.0.1:8200`, acesso por túnel SSH), com dados de teste. O curso L01 v1.2 foi carregado nele com os 7 módulos, a
  ficha técnica e os 141 arquivos.

### Evidências de teste (22/10/2026)

- `tests/integration/treinamentos-t1.test.ts` (PGlite), **6/6**:
  - criação com o M01;
  - operador e visitante bloqueados;
  - ordem dos módulos;
  - arquivos imutáveis, um ativo por tipo, e remoção sem exclusão;
  - publicação com as exigências e versão congelada;
  - nova versão copiando, substituição e cancelamento com motivo.
- Suíte completa: **81 testes passaram** (os demais dependem de banco de desenvolvimento configurado e foram pulados,
  como antes). `tsc` e `eslint` sem erros, e `next build` concluído.
- `tests/e2e/t1-treinamentos.spec.ts`, contra o ambiente de desenvolvimento, **2/2**: o fluxo completo no navegador e o
  celular (390 px) sem rolagem horizontal. O fluxo cobre:
  - cadastro;
  - módulo novo;
  - apostila e slides com a ordem certa;
  - link do YouTube recusado e aceito;
  - arquivo aberto por link assinado (303);
  - ficha técnica;
  - publicação exigindo confirmação;
  - versão congelada;
  - nova versão.
- `tests/e2e/responsivo.spec.ts` não roda no ambiente novo de desenvolvimento, porque ele ainda não tem cliente nem
  serviço cadastrados. É uma pendência do ambiente, não da etapa.

### Publicação da etapa 1 em produção (22/10/2026, com o SIM do Leandro)

- **Backup antes:** `audita-sistema-backup` de 22/10 16h49.
- **Migração:** `20261022180000_t1_treinamentos` aplicada (MD5 igual ao do repositório), 24 migrações registradas,
  bucket `audita-treinamentos` criado.
- **Site:** imagem `audita-sistema:20261022-1950-t1`, gerada da branch `feat/t1-treinamentos-base`. Container saudável;
  `/empresa/login` responde 200 e `/empresa/treinamentos` pede login, como as demais abas. Para voltar:
  `AUDITA_WEB_TAG=20261021-2054-dados` e `docker compose up -d`.
- **Carga do L01 v1.2 em produção**, feita no servidor porque as senhas dos administradores são pessoais:
  - treinamento, versão em **rascunho** com a ficha técnica (4 h, instrutor Vinicius Rocha Pereira) e 7 módulos com
    objetivos, tópicos e minutos;
  - 141 arquivos (8 do aluno e 133 da equipe, dos quais 102 slides em PNG) no bucket privado, com o SHA-256 conferido num
    arquivo baixado de volta.
- **Falta:**
  - colar os links do YouTube;
  - conferir e publicar a versão 1.2;
  - definir preço e prazo de acesso, na aba "Venda e preço".

## T2a — Alunos, matrículas e área do aluno em /treinamentos (22/10/2026) — em validação

O Diretor confirmou o endereço `audita.seg.br/treinamentos` e as três formas de criar alunos. Esta entrega cobre a
matrícula individual e em lote, com convite por e-mail, e a área do aluno (entrar, criar senha, esqueci a senha e Meus
cursos). O cadastro com compra fica para as etapas 5 e 6. Detalhes em `docs/TREINAMENTOS.md`.

### Evidências de teste (22/10/2026)

- `tests/integration/alunos-t2.test.ts` (PGlite), **4/4**:
  - matrícula só pela função, na versão publicada, com prazo padrão, recusa de duplicada e de prazo no passado;
  - aluno restrito ao próprio cadastro e ao conteúdo do aluno, com o arquivo da equipe barrado no armazenamento;
  - outro aluno sem acesso;
  - prazo vencido, matrícula suspensa e aluno inativado cortando o acesso;
  - cancelamento definitivo, com nova matrícula permitida.
- Suíte completa: **85 testes passaram**, e os demais continuam pulados por dependerem de banco configurado. `tsc` e
  `eslint` (sistema e área do aluno) sem erros. `next build` do sistema e `next build aluno` concluídos.
- `tests/e2e/t2-alunos.spec.ts`, contra o ambiente de desenvolvimento com a caixa de testes, **2/2**. O fluxo cobre:
  - matrícula pela aba Alunos e convite lido na caixa de testes (assunto e link certos);
  - senha curta recusada, senha criada e "Meus cursos" com o L01;
  - sair, senha errada recusada e entrar de novo;
  - aluno barrado no sistema da equipe;
  - celular sem rolagem horizontal;
  - matrícula em lote com prévia e resultado por linha (2 de 3, com o e-mail inválido apontado).
- `tests/e2e/t1-treinamentos.spec.ts` repetido: **2/2**.
- Correção encontrada no teste: o retorno do link de convite redirecionava para o host interno do servidor (e perdia o
  cookie da sessão). Agora usa o host e o protocolo que o navegador pediu (`x-forwarded-*`).

### Publicação em produção (22/10/2026, com o SIM do Leandro)

- Backup antes (`audita-sistema-backup`, 19:07).
- **Banco:** migração `20261023090000_t2_alunos` aplicada; 25 migrações registradas. As 3 tabelas novas têm RLS, 9
  políticas, e a política do aluno no armazenamento foi criada.
- **Convites:**
  - função `alunos` publicada;
  - Auth do AUDITA com o modelo `convite-aluno.html` e o assunto "Seu acesso aos treinamentos AUDITA"
    (`deploy/vps/docker-compose.vps.yml`); o Auth baixa o modelo e encontra o botão "Criar minha senha".
- **Área do aluno:**
  - container `audita-aluno`, imagem `audita-aluno:20261022-1915-t2`, saudável;
  - o Nginx manda `/treinamentos` para ele.
- **Sistema:** imagem `audita-sistema:20261022-1915-t2` (aba Alunos), saudável.
- **Conferido sem criar dados** (regra 7):
  - `/treinamentos/entrar` 200;
  - `/meus-cursos` e `/definir-senha` sem login voltam para `/treinamentos/entrar` no endereço público;
  - link de convite falso cai em "link inválido";
  - sem login, a função `alunos` recusa ("Somente administradores matriculam alunos."), as funções `training_me` e
    `training_enroll` dão "permission denied" e a tabela de alunos é negada;
  - `/empresa/login` 200.
- **Para voltar:**
  - `AUDITA_WEB_TAG=20261022-1950-t1`;
  - parar o `audita-aluno`;
  - restaurar `~/audita/proxy/audita.conf.bak-20261022-t2` e `docker-compose.vps.yml.bak-20261022-t2`.
  - As tabelas novas podem ficar (aditivas).
- **Para matricular** em produção, o L01 precisa ter a versão 1.2 publicada (hoje em rascunho).

## T2b/c/d — Curso do aluno, provas e certificado (22/10/2026) — em validação

Pedido do Leandro: avançar o máximo sem ele, depois da publicação da 2a. Entrega o player do curso, o banco de questões
lido dos gabaritos com as provas e o certificado com verificação. Detalhes em `docs/TREINAMENTOS.md`.

### Evidências de teste (22/10/2026)

- `tests/unit/gabarito.test.ts`, **2/2**: leitura de objetivas e abertas, cabeçalho e rodapé ignorados, orientações ao
  corretor retiradas, avisos de chave rápida divergente, módulo errado e arquivo sem questões.
- Leitura dos 7 gabaritos reais do L01 (pdftotext): **34 objetivas e 11 abertas, nenhum aviso** (conferido também na
  tela, no teste de navegador).
- `tests/integration/curso-do-aluno-t2b.test.ts` (PGlite), **7/7**:
  - importação só em rascunho, reimportação por código, nota mínima conferida na publicação e versão congelada;
  - aluno sem acesso às questões; módulos e etapas em sequência;
  - correção no servidor, retorno completo nas avaliações sem nota;
  - resposta aberta mínima;
  - final sem retorno antes da aprovação, com os módulos a revisar, limite de tentativas, conclusão e certificado;
  - verificação só pela chave de serviço;
  - tempo esgotado e nova versão copiando as avaliações.
- Suíte completa: **94 testes passaram** (os demais continuam pulados por dependerem de banco configurado). `tsc` e
  `eslint` sem erros (1 aviso antigo em `mfa-actions.ts`). `next build` do sistema e da área do aluno concluídos.
- `tests/e2e/t2b-curso-do-aluno.spec.ts`, contra o ambiente de desenvolvimento, **2/2**:
  - gestão: nova versão do L01, leitura dos 7 gabaritos (45 questões, sem avisos), gravação, nota 7 e 3 tentativas na
    final, link do YouTube no M02 e publicação;
  - aluno: convite, senha e os 7 módulos em sequência (apostila no leitor, videoaula com detecção do fim, avaliações
    com cronômetro e retorno);
  - final reprovada sem retorno e com os módulos a revisar, aprovada na 2ª tentativa (10/10);
  - certificado com nome, nota e código; verificação pública "válido" e código inexistente "não encontrado";
  - celular sem rolagem horizontal (curso e certificado) e gaveta "Conteúdo";
  - gestão com "7 de 7 módulos · nota final 10/10" e o código.
- `tests/e2e/t1-treinamentos.spec.ts` e `tests/e2e/t2-alunos.spec.ts` repetidos: **4/4**.
- Ajustes encontrados nos testes:
  - o leitor de PDF em JavaScript perdia hífens e parênteses das fontes do L01, por isso a leitura dos gabaritos usa o
    `pdftotext`;
  - o certificado em tamanho A4 ficava cortado ao lado da lateral e empurrava a largura no celular; agora se ajusta à
    largura disponível.
- Prints em `D:\Audita-deploy\etapa2b-prints`.
- **Pendências:**
  - o Diretor definir o número de tentativas e o intervalo da avaliação final (hoje "sem limite");
  - aprovar a página pública de verificação do certificado antes da publicação.

### Publicação em produção (22/10/2026, com o SIM do Leandro)

- Backup antes (`audita-sistema-backup`, 21:03).
- **Banco:** migração `20261023120000_t2b_curso_do_aluno` aplicada (26 migrações registradas). As 5 tabelas novas têm RLS.
- **Função `certificado`** publicada. Sem login, um código inexistente devolve "não encontrado". `training_verify_certificate`
  e a tabela de questões dão "permission denied" para visitantes.
- **Imagens:** `audita-sistema:20261022-2105-t2b` (com `pdftotext` 25.12) e `audita-aluno:20261022-2105-t2b`, ambas saudáveis
  (release `releases/20261022-2105-t2b`).
- **Lock de dependências:** o `npm ci` da imagem falhou porque o lock gerado no Windows não tinha as dependências opcionais
  do Linux (`@emnapi/*`, do leitor de PDF). Foi regerado num container Linux e conferido no Linux e no Windows (commit
  84dbaf0).
- **Conferido sem criar dados (regra 7):**
  - `/empresa/login` 200; `/treinamentos/entrar` 200;
  - curso, arquivo e Meus cursos sem login voltam para `/treinamentos/entrar`;
  - a verificação pública de um código inexistente mostra "Certificado não encontrado";
  - o leitor de PDF do aluno é servido;
  - o gabarito do M07 do L01 de produção, lido dentro do container, traz as 10 questões.
- **Para voltar:**
  - `.env.bak-20261022-t2b` (tags `20261022-1915-t2`) e `docker compose up -d web aluno`;
  - as tabelas novas podem ficar (aditivas).
- **Para o L01 funcionar para alunos em produção:** o Diretor lê os gabaritos na versão 1.2 (rascunho), define as regras
  da final, cola os links do YouTube e publica.

## T2e — Importador do pacote .zip e histórico de tentativas (22/10/2026) — em validação

Retorno do Diretor:
- 45 questões gravadas no L01 v1.2;
- sem limite de tentativas, com histórico;
- dados de venda salvos;
- vai publicar o L01 depois de colar os links;
- verificação pública aprovada;
- vitrine aprovada;
- Mercado Pago no checkout;
- pedido: executar o importador do pacote .zip inteiro.

Detalhes em `docs/TREINAMENTOS.md`.

### Evidências de teste (22/10/2026)

- `tests/unit/pacote.test.ts`, **4/4**:
  - classificação de todos os tipos e módulos;
  - repetidos e arquivos fora do padrão de fora, lixo do sistema ignorado;
  - avisos de gabarito e módulo faltando;
  - título pela pasta;
  - leitura completa de uma ficha fictícia (campos, módulos e minutos).
- Conferido com o pacote real do L01:
  - **141 arquivos** classificados (7 de cada tipo por módulo, 102 imagens e 4 documentos do curso), sem avisos;
  - a ficha real lida por inteiro (título, versão 1.2, 240 min, instrutor, textos, 7 módulos com objetivos, conteúdos e
    minutos).
- `tests/integration/importador-t2e.test.ts` (PGlite), **3/3**:
  - treinamento novo com ficha e módulos;
  - recusa com rascunho aberto e com versão repetida, e nova versão depois da publicação;
  - validações (código, versão, M01, ordem) e só administrador.
- Suíte completa: **101 testes passaram**.
- Durante o teste no navegador, o envio de 141 arquivos estava lento (105 em 8 min no ambiente de teste, que passa pelo
  túnel até a VPS): as ações do servidor correm uma de cada vez. O envio passou a usar uma rota comum, com 4 arquivos
  em paralelo.
- `tests/e2e/t2e-importador.spec.ts`, com o pacote real do L01 no ambiente de desenvolvimento, **1/1** (4,1 min,
  passando pelo túnel):
  - conferência com 7 módulos, 141 arquivos e 45 questões, nota mínima 7 na final, carga e instrutor lidos, sem avisos;
  - importação bloqueada para o L01 v1.2, que já existe;
  - com outro código e título "[TESTE]", o rascunho foi criado com:
    - apostilas 7 de 7 e avaliações com questões 7 de 7;
    - carga de 4 h;
    - "11 questões · nota 7" no M07;
    - material da equipe e as 12 imagens do M01.
- `tests/e2e/t2b-curso-do-aluno.spec.ts` (agora com o histórico de tentativas na gestão e em "Suas tentativas"),
  `t1-treinamentos` e `t2-alunos`: **6/6**.
- Prints em `D:\Audita-deploy\etapa2e-prints`.
- **Avisos ao Diretor:**
  - no L01 v1.2 de produção (rascunho), a avaliação final está sem nota mínima. Basta informar 7 em "Nota mínima" no
    M07, ou, depois desta publicação, clicar de novo em "Ler os gabaritos";
  - sobre o tempo das videoaulas, o Plano Pedagógico já define: "Cronometrar a gravação e ajustar se passar de 20% do
    tempo-alvo".

### Publicação em produção (22/10/2026, com o SIM do Leandro)

- Backup antes (22:39). Migração `20261023150000_t2e_importador_pacote` aplicada (27 registradas); a função não é
  executável por visitantes.
- Imagens `audita-sistema:20261022-2240-t2e` e `audita-aluno:20261022-2240-t2e`, saudáveis.
- Conferido:
  - `/empresa/login` e `/treinamentos/entrar` 200;
  - o importador pede login;
  - a verificação do certificado responde;
  - um envio de 6 MB à rota do importador passa pelos proxies (sem 413).
- Disco: as imagens `…-1915-t2` e o cache de build foram apagados, ficando 7,5 GB livres. Ficaram as imagens
  `…-2105-t2b` para voltar.
- **Para voltar:** `.env.bak-20261022-t2e` e `docker compose up -d web aluno`.

## T2f — Troca do link da videoaula com o curso publicado (22/10/2026) — em validação

- `tests/integration/link-video-t2f.test.ts` (PGlite), **2/2**:
  - troca aceita na versão publicada (e recusada no rascunho, onde vale o formulário do módulo);
  - o resto do módulo continua congelado;
  - não inclui nem retira videoaula;
  - link inválido recusado;
  - só administrador.
- `tests/e2e/t2f-link-video.spec.ts`, no ambiente de desenvolvimento, **1/1**: link inválido recusado, troca no M02 do
  L01 publicado e o link original restaurado.
- Suíte completa: **103 testes passaram**.
- Pedido do Diretor ao testar a área do aluno: aproveitar melhor a tela na apostila e na videoaula.
  - Essas duas páginas passaram a usar a largura toda (até 1.700 px), e a apostila passou a abrir na largura da área
    (100% = página inteira na largura), com altura pela tela.
  - O vídeo fica o maior que couber na largura e na altura da tela.
  - A prova e o resultado continuam na largura de leitura.
  - Conferido no `t2b-curso-do-aluno` em 1920 × 1080 (página da apostila com mais de 1.200 px e vídeo com mais de
    1.150 px), **2/2**, e no celular, sem rolagem horizontal.

### Publicação em produção (23/10/2026, com o SIM do Leandro)

- Backup antes (00:01). Migração `20261023170000_t2f_link_video` aplicada (28 registradas); a função de troca não é
  executável por visitantes.
- Imagens `audita-sistema:20261023-0005-t2f` e `audita-aluno:20261023-0005-t2f`, saudáveis; `/empresa/login`,
  `/treinamentos/entrar` e a verificação do certificado responderam 200.
- **Disco:**
  - a geração das duas imagens levou o disco a 100% (711 MB livres) por alguns minutos;
  - o cache de build foi apagado na hora e todos os 47 containers seguiram no ar;
  - depois de apagar as imagens `…-2105-t2b`, ficaram 5,8 GB livres;
  - cada publicação precisa de cerca de 6 GB temporários, então é preciso apagar o cache logo depois de cada geração e
    reduzir o tamanho das imagens (pendência).
- **Para voltar:** `.env.bak-20261023-t2f` e `docker compose up -d web aluno` (imagens `…-2240-t2e` guardadas).

## Imagens enxutas na VPS (23/10/2026)

Motivo: cada publicação gerava imagens de 1,4 a 1,7 GB e precisava de cerca de 6 GB temporários, e em 23/10 o disco
da VPS chegou a 100%. Os dois sites passaram a gerar o servidor "standalone" do Next: só o servidor e os arquivos que
ele usa.
- **Sistema:** `output: "standalone"`; o `Dockerfile` leva `.next/standalone`, `.next/static` e `public` e roda
  `node server.js`.
- **Área do aluno:** `output: "standalone"` com o rastreamento a partir da raiz do repositório; roda
  `node aluno/server.js`.

### Evidências de teste (23/10/2026)

- **Tamanho dos servidores:**
  - sistema **74 MB** (antes, imagem de 1,68 GB);
  - área do aluno **64 MB** (antes, 1,43 GB).
- **Dependências que ficam fora do pacote, conferidas:**
  - `pdfmake` e `pdfkit` com os arquivos de fonte; um PDF gerado no servidor enxuto;
  - `sharp`: o logo é otimizado em WebP.
- **Servidores enxutos rodando no PC contra o ambiente de desenvolvimento:**
  - `t2e-importador` **1/1** (pacote real do L01);
  - `t2b-curso-do-aluno` **2/2**;
  - `t1-treinamentos` **2/2**;
  - `t2-alunos` **2/2**;
  - `t2f-link-video` **1/1**.
- `i10-comunicacao` não roda no ambiente de desenvolvimento: faltam os usuários de marketing e operador (variáveis
  `TEST_MARKETING_*` e `TEST_OPERADOR_*`). É uma lacuna do ambiente, sem relação com esta mudança; a geração de PDF
  foi conferida direto no servidor.
- O teste do curso agora espera a apostila e o vídeo redesenharem antes de medir a largura em 1920 × 1080.

### Publicação em produção (23/10/2026, com o SIM do Leandro)

- Backup antes (00:52). Sem migração.
- Imagens `audita-sistema:20261023-0130-enxuta` (**402 MB**, com o Node e o `pdftotext`; antes, 1,86 GB) e
  `audita-aluno:20261023-0130-enxuta` (**359 MB**; antes, 1,65 GB), ambas saudáveis.
- **Conferido:**
  - `/empresa/login` e `/treinamentos/entrar` 200;
  - os redirecionamentos (login da equipe, área do aluno e link de convite inválido) ficam no endereço público;
  - o logo otimizado sai em WebP;
  - a verificação do certificado responde;
  - `pdftotext` e um PDF do `pdfmake` gerado dentro do container.
- **Disco:** com o cache apagado e as imagens `…-2240-t2e` removidas, ficaram **15 GB livres (85%)**. As imagens
  `…-0005-t2f` foram guardadas para voltar.
- **Para voltar:** `.env.bak-20261023-enxuta` e `docker compose up -d web aluno`.

## T3 — Vitrine e vendas pelo Mercado Pago (23/10/2026) — em validação

Pedido do Leandro: avançar o máximo sem ele. Vitrine e Mercado Pago aprovados pelo Diretor em 22/10/2026. Detalhes em
`docs/TREINAMENTOS.md`.

### Evidências de teste (23/10/2026)

- `tests/integration/vendas-t3.test.ts` (PGlite com Vault simulado), **3/3**:
  - **abertura das vendas:** a venda só abre completa; CNPJ inválido é recusado;
  - **credenciais:**
    - gravadas só pela função, com só o final visível;
    - o Access Token precisa começar por APP_USR- ou TEST-;
    - só `service_role` lê;
  - **acessos:** nada para usuário comum nem para `anon`;
  - **catálogo:** só curso à venda, publicado e com preço;
  - **pedido:**
    - validação de aceite, CPF, nome e curso;
    - valor diferente recusado;
    - pendente → aprovado com matrícula automática (origem "compra", prazo do curso);
    - aviso repetido sem duplicar, e aprovado não volta para pendente;
    - token público conferido;
    - a mesma pessoa com acesso não compra de novo;
    - estorno suspende a matrícula;
    - vendas fechadas recusam pedido.
- `tests/e2e/t3-vitrine-vendas.spec.ts`, no ambiente de desenvolvimento com o Mercado Pago simulado, **2/2**:
  - **gestão:** vendedor, CNPJ, suporte e textos "[TESTE]"; credencial errada recusada; credenciais de teste com só o
    final visível; abrir as vendas; L01 com preço, prazo e "Mostrar na vitrine";
  - **visitante:**
    - vitrine → página do curso (preço, 7 módulos) → compra → página do "Mercado Pago" com o valor certo (19700
      centavos);
    - pedido aguardando;
    - aviso com assinatura errada recusado (401); o certo libera, e a repetição não duplica;
    - pedido aprovado → convite → senha → "Meus cursos" com o L01;
    - segunda compra do mesmo e-mail recusada;
    - celular sem rolagem horizontal (vitrine, curso, compra, termos);
  - **gestão:** pedido "Pago" com "matrícula liberada".
- Suíte completa: **106 testes passaram**. Prints em `D:\Audita-deploy\etapa3-prints`.
- **Pendências do Diretor:**
  - textos reais de termos e de privacidade, vendedor, CNPJ e suporte;
  - credenciais do Mercado Pago (primeiro as de teste, para uma compra de verdade no ambiente de testes do Mercado
    Pago, e depois as de produção);
  - cadastrar a URL de notificações;
  - marcar "Mostrar na vitrine" no L01.
- **Fora desta etapa:** lançamento das vendas no Caixa do AUDITA e emissão de nota fiscal.

### Publicação em produção (23/10/2026, com o SIM do Leandro)

- Backup antes (01:48). Migração `20261023200000_t3_vitrine_vendas` aplicada (29 registradas).
- **Vendas FECHADAS:** nenhum vendedor, texto ou credencial cadastrado; o Vinícius preenche em Treinamentos › Vendas.
- **Funções** `vitrine` e `mercadopago` publicadas (o simulador `mp-mock` não foi copiado).
- **Vault conferido:** uma credencial temporária gravada e lida dentro de uma transação desfeita; não ficou nada gravado.
- **Aviso de pagamento:** `location = /pagamentos/mercadopago` no `audita-proxy`, direto para `audita-functions:9000`.
  - GET é recusado (403);
  - um aviso sem tipo é ignorado;
  - um aviso de pagamento sem credenciais devolve 503.
  - Cópia anterior: `proxy/audita.conf.bak-20261023-t3`.
- **Imagens** `audita-sistema:20261023-0150-t3` e `audita-aluno:20261023-0150-t3`, saudáveis.
- **Conferido:**
  - `/treinamentos` leva o visitante à vitrine, que mostra "As inscrições abrem em breve";
  - a página do L01 e os termos dão 404 enquanto não liberados;
  - `/treinamentos/certificado` 200;
  - a tela de Vendas pede login.
- **Disco:** 18 GB livres, depois de apagar o cache e as imagens `…-0005-t2f`.
- **Para voltar:** `.env.bak-20261023-t3`, `docker compose up -d web aluno` e restaurar o `audita.conf` do proxy
  (imagens `…-0130-enxuta` guardadas). A migração é só de acréscimos.

## T2g/T3b — Prova com tempo esgotado e alinhamento com os textos legais (23/10/2026)

- **Relato do Diretor:** deixou o tempo da avaliação do M04 acabar, saiu e voltou; aparecia "Esta avaliação já foi
  concluída" e o módulo travava.
  - **Causa:** `training_attempt_start` enviava e corrigia a tentativa vencida e, em seguida, levantava o aviso, o que
    desfazia o próprio envio; a tentativa ficava "em andamento" para sempre.
  - **Correção:** migração `20261023220000_t2g_prova_tempo_esgotado`. A tentativa vencida fica enviada e o aluno vai ao
    resultado.
  - **Teste:** `tests/integration/prova-vencida-t2g.test.ts` **2/2**, com a avaliação sem nota concluída e o próximo
    módulo liberado, e a avaliação com nota abrindo nova tentativa. Sem a correção, o teste reproduz o travamento.
- **Termos e política de privacidade** cadastrados pelo Diretor e revisados a pedido dele (CDC, Decreto 7.962/2013,
  LGPD, Marco Civil):
  - versão 1.1 gravada em produção;
  - originais em `~/backups/textos-legais` e `D:\Audita-deploy\textos-legais\originais-22-10`.
- **Sistema alinhado aos textos (migração `20261023230000_t3b_termos_alinhamento`):**
  - o estorno ou reembolso no Mercado Pago cancela também o certificado;
  - caixa opcional e separada de "novidades e ofertas", registrada no pedido (`marketing_opt_in`) e visível na gestão;
  - novo texto da caixa de aceite, sugerido pelo Diretor;
  - termos e privacidade exibidos formatados (títulos, negrito, listas e tabelas);
  - o campo da credencial limpa depois de guardar.
- **Testes:**
  - `vendas-t3` **3/3**, agora com o certificado cancelado no estorno e o consentimento;
  - `t3-vitrine-vendas` **2/2**, com as duas caixas, o consentimento na gestão e os termos formatados;
  - suíte completa: **108 testes passaram**.

### Publicação em produção (23/10/2026, com o SIM do Leandro)

- Backup antes (11:06). Migrações `20261023220000_t2g_prova_tempo_esgotado` e `20261023230000_t3b_termos_alinhamento`
  aplicadas (31 registradas). Função `vitrine` atualizada.
- Imagens `audita-sistema:20261023-1110-t3b` e `audita-aluno:20261023-1110-t3b`, saudáveis.
- **Conferido:**
  - `/treinamentos/termos` e `/privacidade` 200, formatados (título, sem `**`, tabela na privacidade) e sem os
    trechos do rascunho;
  - vitrine, área do aluno e login da equipe 200.
- A tentativa vencida do Diretor no M04 é encerrada quando ele clicar em "Continuar avaliação", e o M05 é liberado.
- Disco: 17 GB livres, depois de apagar o cache e as imagens `…-0130-enxuta`.
- **Para voltar:** `.env.bak-20261023-t3b` e `docker compose up -d web aluno` (imagens `…-0150-t3` guardadas).
- 23/10/2026, 11:44: o Diretor informou o CEP (18079-026) e o horário de atendimento (de segunda a sexta-feira, das
  7h às 21h), já incluídos nos termos e na privacidade em produção. Ele considera os textos revisados. Próximo passo:
  compra real de teste, que o Diretor faz.

## T3c — Primeira compra real: aviso do Mercado Pago (23/10/2026)

- **Primeira compra real do Diretor (L01, R$ 10,00):** o Pix só apareceu depois que ele cadastrou uma chave Pix na
  conta do Mercado Pago. O pagamento foi aprovado, mas a página ficou "aguardando" e o convite não saiu.
- **Causa:** o Mercado Pago enviou os avisos (às 19h05, 19h25 e 20h01 para o primeiro pedido; às 20h04 e 20h05 para o
  segundo) e a função recusou todos com 401:
  - os avisos "Feed" (`topic=payment`) não são assinados;
  - os "WebHook" vieram com uma assinatura que não conferiu com a assinatura secreta cadastrada.
- **Correção (`supabase/functions/mercadopago`):**
  - o aviso passou a ser só um gatilho; a situação vem sempre da API do Mercado Pago com a credencial da conta, com
    valor, moeda e pedido conferidos no banco;
  - a assinatura continua conferida, e o motivo de quando ela não confere vai para o log;
  - um aviso falso não aprova pagamento que o Mercado Pago não aprovou.
- **Produção:**
  - função publicada e os dois avisos reenviados pelo endereço público;
  - **pedido das 20:04 (Pix) aprovado**, com matrícula ativa até 21/01/2027 e convite enviado (Auth 200);
  - **pedido das 19:02 (cartão) "recusado"**, porque o Mercado Pago recusou o cartão por alto risco
    (`cc_rejected_high_risk`).
- **Teste:** `t3-vitrine-vendas` **2/2**. O aviso falso de pagamento pendente fica pendente, e o de valor diferente é
  recusado (422).
- **Pendência:** ver no log o motivo da assinatura no próximo aviso real e, se for o caso, recadastrar a assinatura
  secreta (Webhooks da mesma aplicação do Access Token).

## S2 — Site institucional: estrutura (Etapa 2 do briefing) na raiz de audita.seg.br (24/10/2026)

- **Pedido:** o Diretor quer acompanhar as etapas do site no endereço principal, sem senha. A equipe passa a entrar
  direto por `audita.seg.br/empresa`, onde o sistema já está desde o caderno I2.01 (a raiz só redirecionava).
- **Conferido antes:** nada do sistema depende da raiz.
  - Auth: `SITE_URL=https://audita.seg.br/empresa`;
  - convites e recuperação de senha usam `/empresa/...`;
  - os pagamentos usam `/treinamentos/...` e `/pagamentos/mercadopago`.
- **Código:**
  - pasta `site/` (Next.js com páginas estáticas, mesmas dependências da raiz);
  - conteúdo em `site/src/content`: dados oficiais, serviços do Anexo A com a flag `publicado` e o limite de cada um,
    cursos (só o L01 publicado) e menu;
  - home com as 15 seções na ordem do briefing;
  - 5 páginas de famílias de serviço;
  - menus com dropdown (clique, teclado e Esc) e menu do celular em tela cheia;
  - botões de WhatsApp com mensagem pronta;
  - logins do PRO e do HUB em nova aba.
- **Visual:** wireframe em cinza (Etapa 2). Os tokens já têm os nomes da marca, e a Etapa 3 troca os valores para os do
  AUDDOC003. Fotos são lugares marcados IMG-xx e os logos são lugares tracejados.
- **Fora dos buscadores** até a publicação autorizada: meta `noindex`, `robots.txt` e cabeçalho `X-Robots-Tag`.
- **Servidor:** container `audita-site` (Nginx com os arquivos estáticos). No `audita-proxy`:
  - a raiz vai para o site;
  - `/empresa` vai para o sistema;
  - endereços antigos do sistema (`/login`, `/clientes`…) redirecionam para `/empresa/…`.
- **Testes:** `playwright.site.config.ts`, **12/12** (6 no computador 1440 px, 6 no celular Pixel 7). Cobrem:
  - textos aprovados e ordem das seções;
  - aviso de curso livre e só o L01 publicado;
  - frases proibidas ausentes;
  - links de WhatsApp, logins e cursos;
  - os 7 serviços com limite;
  - dropdowns por teclado e menu do celular;
  - header ao rolar;
  - barra superior numa linha;
  - nenhuma rolagem lateral.
- **Produção (24/10/2026, 16:01):** publicado com o SIM do Leandro, a pedido do Diretor. O que mudou:
  - imagem `audita-site:20261024-1558-site` (76 MB) e container `audita-site` no compose da VPS 1;
  - `audita.conf` do `audita-proxy`: raiz e `www` vão para o site, `/empresa` para o sistema, endereços antigos com
    302 para `/empresa/...`. Aplicado com `nginx -t` e reload.
- **Conferido pelo endereço público:**
  - `/`, `www`, `/solucoes/...`, `/robots.txt`, `/_next/static/...`, `/empresa/login`, `/treinamentos/entrar`,
    `/treinamentos/cursos` e `/email-templates/...`: 200;
  - `/login` e `/clientes`: 302 para `/empresa/...`;
  - `/pagamentos/mercadopago` (GET): 403, igual a antes, porque o endereço só aceita POST;
  - página inexistente: 404;
  - Audita PRO e Audita HUB: sem mudança;
  - cabeçalho `X-Robots-Tag: noindex, nofollow`.
- **Para voltar:**
  - no `~/audita/proxy`: `cp audita.conf.bak-20261024-site conf.d/audita.conf`, depois
    `docker exec audita-proxy nginx -t` e `docker exec audita-proxy nginx -s reload`;
  - o compose e o `.env` anteriores estão em `~/audita/audita-sistema/*.bak-20261024-site`.

## S3 — Site institucional: home com a identidade visual (Etapa 3 do briefing) (24/10/2026)

- **Pedido do Diretor:** a estrutura foi aprovada sem mudanças, com duas trocas de texto na faixa de destaques:
  - "Cursos EAD com certificado" virou "Capacitação AUDITA: Cursos EAD";
  - "Atendimento no estado de São Paulo" virou "A melhor escolha para sua empresa".
- **Visual:**
  - tokens do guia de UI (AUDDOC003) no lugar dos cinzas, com texto navy sobre verde e sobre azul PRO;
  - `green-text` e `pro-text` só em texto pequeno;
  - Montserrat e Inter.
- **Logos oficiais** em WebP (`site/public/images/marca`, de 6 a 25 KB):
  - AUDITA negativa no topo e no rodapé, positiva no header branco;
  - PRO e HUB negativos nos cards de vidro, originais nas metades PRO/HUB e no mega-menu;
  - tamanhos mínimos do manual respeitados.
- **Linguagem visual:** marca-texto, curva verde, losangos com ícones Lucide (hover verde), kicker com traço verde,
  cards de vidro com desfoque, metades PRO (faixa azul) e HUB (faixa verde) e diagrama do ecossistema no rodapé.
- **Movimento:**
  - zoom lento no fundo do hero e entradas ao rolar (500 ms, só transform e opacity);
  - destaques e cards entram em sequência, mockups entram pelas laterais;
  - os passos de "Como trabalhamos" acendem um a um;
  - o fundo de "O que resolvemos" troca com o card ativo;
  - com "reduzir movimento", nada se mexe.
  - Optei por CSS e JavaScript próprios em vez de Framer Motion e Embla (citados no briefing): o efeito é o mesmo, com
    menos peso para o Lighthouse ≥ 90 no celular.
- **VLibras** (gov.br) carregado depois da página.
- **Imagens:** continuam como lugares marcados IMG-xx, com a descrição do briefing, até o Diretor escolher as definitivas
  (o briefing permite placeholders no protótipo).
- **Correções achadas no teste:**
  - numa rolagem rápida ou num salto pelo menu, blocos já ultrapassados podiam ficar invisíveis; agora a posição é
    conferida a cada quadro;
  - a entrada pela lateral empurrava a página 2 px no celular;
  - o logo do HUB (fundo branco) aparecia como caixa sobre o cinza;
  - no celular, o logo encostava na barra verde.
- **Testes:** `playwright.site.config.ts`, **14/14** (7 no computador, 7 no celular). Além dos anteriores, cobrem os
  textos novos, os logos carregados (PRO ≥ 318 px no vidro) e todo bloco visível depois de rolar a página.
- **Produção (24/10/2026, 17:20):** publicada com o SIM do Leandro.
  - imagem `audita-site:20261024-1715-site3`, com `AUDITA_SITE_TAG` no `.env` da VPS 1;
  - só o container `audita-site` foi trocado; proxy, sistema e área do aluno ficaram como estavam.
- **Conferido pelo endereço público:**
  - site, `www`, `/solucoes/...` e logos em WebP: 200;
  - textos novos presentes e `noindex` mantido;
  - `/empresa/login`, `/treinamentos/entrar`, `/treinamentos/cursos` e `/email-templates/...`: 200;
  - `/login`: 302 para `/empresa/login`;
  - `/pagamentos/mercadopago` (GET): 403, como antes;
  - PRO e HUB: sem mudança.
- **Para voltar:** `cp .env.bak-20261024-site3 .env && docker compose up -d site` em `~/audita/audita-sistema`
  (a imagem `…-1558-site` continua guardada).

## S4 — Site institucional: páginas internas (Etapa 4 do briefing) (24/10/2026)

- **Páginas novas**, todas com hero menor, curva, migalhas e chamada de contato:
  - `/a-audita`: quem somos, público, propósito, missão, visão, os 7 valores com descrição, por que a AUDITA, o que
    resolvemos e como trabalhamos (textos do AUDDOC002, sem mudar o sentido);
  - `/solucoes`: os 3 pilares com as 5 famílias e seus serviços, as plataformas e os formatos de contratação do Anexo A
    1.8 (sem preços), com o aviso de que nenhuma oferta é certificação acreditada;
  - `/audita-pro` e `/audita-hub`: a marca do produto predomina (logo negativo grande, cor do produto na curva e nos
    botões, com texto navy), com o texto-base do AUDDOC006, para quem é, o que resolve, funcionalidades do briefing,
    telas (IMG-24/25 e IMG-06/07), como contratar, "Quero conhecer" (WhatsApp) e "Acessar" (área exclusiva para
    clientes). Os limites estão nas duas páginas:
    - PRO não emite certificação e o selo não é certificado ISO;
    - HUB é licença de software e não assume a responsabilidade técnica;
    - o HUB mostra as duas jornadas, sendo a consultoria um serviço separado;
  - `/cursos`: grade dos cursos publicados com filtro por área, aviso fixo de curso livre e links para `/treinamentos`;
  - `/contato`: WhatsApp, e-mail, endereço com "Abrir no mapa" (Google Maps em nova aba, sem mapa embutido, para não
    gravar cookies de terceiros) e acessos de cliente e de aluno;
  - `/privacidade`: política do site, que não tem formulário nem cookies próprios. Cita registros de acesso por 6 meses,
    Cloudflare, VLibras, Contabo e os direitos do art. 18, e remete à política da plataforma de cursos.
- **Menu, header ("Fale conosco" vai para `/contato`), home e rodapé** passaram a apontar para as páginas novas.
- **`sitemap.xml`** com as 14 páginas. Dados estruturados `Organization` + `LocalBusiness` com CNPJ, endereço, telefone e
  e-mail. O `robots.txt` continua bloqueando os buscadores até a publicação final.
- **Logos** refeitos em WebP sem perdas (9 a 45 KB): a compressão com perdas deixava um véu claro no fundo.
- **Pendências para o Diretor (Etapa 5):**
  - confirmar as funcionalidades homologadas do PRO e do HUB;
  - enviar prints e imagens;
  - informar a razão social para o rodapé, a política e os dados estruturados (o site usa "AUDITA | SSMA & SGI" e o
    CNPJ, sem nome pessoal);
  - dizer se haverá `/termos`;
  - validar os textos de apoio que escrevi a partir do briefing: os "o que resolve" do PRO/HUB e as frases de
    contratação.
- **Testes:** `playwright.site.config.ts`, **22/22** (11 no computador, 11 no celular). Os novos cobrem:
  - as 7 páginas (200, migalhas, sem rolagem lateral, sem frases proibidas);
  - o conteúdo obrigatório de cada uma;
  - o filtro de cursos;
  - os links do menu e do rodapé;
  - o mapa do site e os dados estruturados.
- **Produção (24/10/2026, 19:25):** publicada com o SIM do Leandro.
  - imagem `audita-site:20261024-1921-site4b` em `AUDITA_SITE_TAG`; só o container `audita-site` foi trocado;
  - as 14 páginas, `sitemap.xml`, `robots.txt` e logos respondem 200;
  - `/empresa/login`, `/treinamentos/...` e `/email-templates/...`: 200;
  - `/login`: 302 para `/empresa/login`;
  - `/pagamentos/mercadopago` (GET): 403, como antes;
  - PRO e HUB: sem mudança.
- **Defeito achado na conferência e corrigido (vinha desde a Etapa 2):** um endereço sem a barra final
  (`/contato`) era redirecionado para `http://audita.seg.br:8080/contato/`, a porta interna do container.
  - Correção: `absolute_redirect off` em `deploy/vps/site/nginx.conf`;
  - imagem testada numa porta separada antes da troca;
  - agora o redirecionamento vai para `https://audita.seg.br/contato/`.
- **Para voltar:** `.env.bak-20261024-site4` (Etapa 3, imagem `…-1715-site3`). A imagem `…-1558-site` foi apagada.

## S5 — Site institucional: Audita PRO e Audita HUB com o material dos sistemas (Etapa 5) (25/10/2026)

- **Material do Diretor:** `audita-pro-e-hub-para-o-site.md` (tirado do código e da documentação dos dois sistemas)
  e 27 imagens: telas reais com dados fictícios e composições. Ficou em
  `D:\Audita-deploy\site-institucional\pacote-pro-hub`.
- **Decisões do Diretor:** sem razão social no rodapé de nenhuma página (o site já usava só "AUDITA | SSMA & SGI" e o
  CNPJ) e sem página de Termos de uso por enquanto.
- **Páginas `/audita-pro` e `/audita-hub`** (conteúdo em `site/src/content/plataformas.ts`):
  - o que é, para quem (perfis), módulos e funcionalidades, telas reais, diferenciais, como contratar e limites;
  - PRO: os 8 passos de uma auditoria;
  - HUB: as duas formas de uso;
  - a foto de fundo do topo é uma tela real do sistema.
- **Notas do material seguidas:**
  - treinamentos saíram do PRO, inclusive na home;
  - o HUB ainda não foi liberado comercialmente: a chamada virou "Solicitar demonstração", sem "contrate", sem preço e
    sem "por assinatura" como oferta disponível na home, no menu e em Soluções;
  - a ciência no HUB aparece como "registro de ciência do trabalhador";
  - no PRO, o aviso explica que a ciência no sistema não é assinatura legal (a assinatura é feita pelo GOV.br);
  - nada de "garante conformidade" nem de integração entre PRO e HUB;
  - os nomes de empresas e pessoas das telas não são apresentados como clientes.
- **Imagens:** 18 escolhidas e convertidas para WebP (1,2 MB no total, contra 18 MB). As que mostram o nome do Diretor
  como usuário logado ficaram de fora, porque o briefing proíbe nome pessoal no site: tela 01 e página inteira do PRO,
  composição "PRO no computador e celular" e "ecossistema".
- **Home, seção 7:** textos dos cartões do material e as composições reais no lugar das imagens provisórias IMG-06 e
  IMG-07.
- **Testes:** `playwright.site.config.ts`, **24/24**. Os novos cobrem:
  - nenhuma menção a treinamentos no PRO;
  - HUB só com "Solicitar demonstração" e registro de ciência;
  - nada de assinatura digital, "contrate agora" ou nome do Diretor;
  - as 8 etapas do PRO;
  - telas carregadas;
  - home sem "por assinatura" nem treinamentos nas plataformas.
- **Produção (25/10/2026, 11:30):** publicada com o SIM do Leandro.
  - imagem `audita-site:20261025-1127-site5`; só o container `audita-site` foi trocado;
  - páginas, telas em WebP, `/empresa/login`, `/treinamentos/...` e `/email-templates/...`: 200;
  - `/login`: 302 para `/empresa/login`;
  - `/pagamentos/mercadopago` (GET): 403, como antes;
  - PRO e HUB: sem mudança;
  - sem barra final, 301 para `https://audita.seg.br/.../`.
- **Para voltar:** `.env.bak-20261025-site5` (imagem `…-1921-site4b`). Imagens antigas do site apagadas: `…-site3` e
  `…-site4`.

## S6 — Site institucional: fechamento das Etapas 5, 6 e 7 (menos a trava dos buscadores) (25/10/2026)

- **Pedido do Diretor (via Leandro):** terminar todas as etapas sem esperar. Imagens definitivas e redes sociais entram
  depois; a trava dos buscadores continua.
- **Etapa 5 (conteúdo):**
  - **Cursos:** a vitrine em `/treinamentos/cursos` tem só o L01 à venda, igual ao site.
  - **Imagens definitivas:** basta colocar o arquivo em `site/public/images/site/` com o código no nome (`img-02…`,
    `img-01m…`, `capa-l01…`, vídeo `img-01.mp4`). O `next.config.ts` monta a lista no build e o espaço marcado vira a
    foto, com camada escura onde há texto por cima (hero, páginas internas, rodapé, "O que resolvemos" e véu claro em
    MVV). Testado com arquivos temporários: com o arquivo a foto entra, sem ele volta o espaço marcado.
  - **Vídeo do hero:** não toca com "reduzir movimento" nem em conexão lenta ou economia de dados.
  - **Redes sociais:** `REDES_SOCIAIS` com as URLs vazias e a chave desligada; quando ligadas, entram no rodapé e nos dados
    estruturados.
  - **Guia:** `docs/SITE-CONTEUDO.md`.
- **Etapa 6 (qualidade):**
  - **Lighthouse 12.6 no celular**, 9 páginas, servidor local com gzip como o nginx de produção:
    - desempenho de 90 a 97;
    - acessibilidade 100;
    - boas práticas 96, por causa da imagem do VLibras (gov.br, terceiro);
    - SEO 69, só pela trava `noindex`; sem ela, nenhum item de SEO falha.
  - **Correções feitas:**
    - contraste: kicker sobre fundo provisório e texto cinza sobre cinza (agora navy-2);
    - área de toque das bolinhas do carrossel: 24 px;
    - deslocamento na home (CLS 0,14 para 0): cards do topo alinhados em cima e fontes `optional` pré-carregadas;
    - LCP recontado pela troca de fonte;
    - imagem de fundo das páginas PRO/HUB com prioridade baixa.
  - **Medições com o PC carregado** (CPU em 73%) variaram muito: foram repetidas até estabilizar.
  - **Links:** 15 páginas, 64 links internos e 50 externos distintos, todos funcionando (WhatsApp com o número oficial,
    e-mail oficial, logins do PRO e do HUB, Google Maps, ANPD, `/treinamentos`).
  - **Testes:** `playwright.site.config.ts` agora roda em computador, Android (Pixel 7) e iPhone 13 (emulado no
    Chromium; o WebKit não está instalado): **39/39**.
- **Etapa 7 (publicação, exceto a trava):**
  - endereço canônico em todas as páginas e imagem de compartilhamento (Open Graph);
  - favicon e ícone da Apple a partir da folha do logo oficial, sobre o azul-marinho, a validar pelo Diretor;
  - `www.audita.seg.br` redireciona para `audita.seg.br` no proxy;
  - DNS e HTTPS já estavam no ar desde a Etapa 2;
  - `/treinamentos` continua servido pela plataforma;
  - fica para a autorização: tirar `noindex` e `robots.txt` e cadastrar no Search Console (passo a passo em
    `docs/SITE-CONTEUDO.md`, seção 4).
- **Achado em produção: a "proteção de e-mail" da Cloudflare.**
  - Ela reescrevia todo `mailto:` e todo e-mail do HTML e injetava `email-decode.min.js`, que segurava a primeira pintura
    da home (~0,5 s).
  - Correção: o texto do e-mail leva `<wbr>` antes do @, e o link sai apontando para `/contato/` e vira `mailto:` no
    navegador (`site/src/components/email.tsx`).
  - Conferido em produção: nenhuma reescrita, nenhum script da Cloudflare, os 3 links de e-mail da página de Contato
    viram `mailto:` e o console fica sem erros.
- **Cache:** logos, telas e ícones agora têm 7 dias de cache e as fotos definitivas, 1 dia (antes eram buscados de novo a
  cada visita).
- **Produção (25/10/2026, 12:50):** publicada com a autorização do Leandro ("avance até o fim, sem aguardar").
  - imagem `audita-site:20261025-1247-site8`; no proxy, `www` → `audita.seg.br` (301, mantendo o caminho);
  - conferido: páginas, ícones, `sitemap.xml`, trava (`robots.txt` e `X-Robots-Tag`), `/empresa/login`,
    `/treinamentos/...`, `/email-templates/...`, `/login` (302), webhook (403 no GET), PRO e HUB;
  - todos os arquivos referenciados pelas páginas em produção respondem.
- **Lighthouse no celular em produção** (5 páginas):
  - desempenho de 85 a 94, acessibilidade 100, boas práticas 96 e SEO 69 (só pela trava);
  - a primeira resposta do HTML vem da França a cada visita (0,3 a 0,7 s), porque a Cloudflare não guarda páginas HTML
    em cache.
  - **Recomendação**, a fazer no painel da Cloudflare (sem acesso daqui): uma regra de cache para `audita.seg.br`
    exceto `/empresa*`, `/treinamentos*`, `/pagamentos*`, `/email-templates*` e `/caixa-de-testes*`, com limpeza do cache
    a cada publicação.
- **Para voltar:**
  - site: `.env.bak-20261025-site8` (imagem `…-1240-site7`);
  - `www`: `~/audita/proxy/audita.conf.bak-20261025-www`, depois `nginx -t` e reload.

## Correções da auditoria de segurança (25/10/2026)

Branch `fix/seguranca-auditoria` (a partir de `chore/migracao-vps-propria`). Base: registros da auditoria em
`D:/Audita-deploy/seguranca/auditoria/AUDITA/run-1/findings.json` e fatos de produção observados pelo dono (somente
leitura) em `D:/Audita-deploy/seguranca/auditoria/fatos-servidor.md`. **Nada foi publicado e a VPS não foi tocada.**
Testes só locais (PGlite e unidade), nunca contra a produção (regra 7).

- **Migrações novas (só acréscimos; funções substituídas com a mesma assinatura):**
  - `20261025120000_seg1_precos_do_item.sql`;
  - `20261025120100_seg2_acesso_do_aluno.sql`;
  - `20261025120200_seg3_pedidos_da_vitrine.sql`;
  - `20261025120300_seg4_tipo_dos_arquivos.sql`.
- **Achados e correções:**
  1. **Operador lia margem, contingência e desconto do item** (`quote_items`) pela API. Privilégio de coluna: o
     `authenticated` só lê as colunas que o operador prepara; o administrador lê os ajustes pela função
     `audita.quote_item_pricing` (só admin). A tela não manda mais esses campos ao navegador do operador
     (`src/lib/pricing/item-columns.ts`, `getQuoteOr404(id, { pricing })`). Produção: 0 operadores ativos (latente).
  2. **`training_outline` e as consultas de prova ignoravam situação e prazo da matrícula.** `training_enrollment_of_caller`
     aplica ao aluno a mesma condição da RLS (ativa ou concluída, no prazo, acesso não encerrado).
  3. **Estorno de matrícula concluída não tirava o acesso.** Nova marca `training_enrollments.access_revoked_at`
     (gravada só pelo fluxo, definitiva), honrada pela RLS, pelo armazenamento, pelas funções e pela área do aluno; o
     certificado continua sendo cancelado.
  4. **Apostila de módulo bloqueado ou inativo saía direto do armazenamento.** `training_student_can_read_object` exige
     módulo ativo e liberado para uma matrícula do aluno (ficha técnica sem mudança).
  5. **Pedido de estranho pendurado na matrícula da vítima, e o estorno suspendia/cancelava a dela.** A liberação só cria
     (e só é dona de) matrícula nova (`training_enrollments.order_id`); se o e-mail já tem matrícula em aberto, o pedido
     fica aprovado, sem matrícula, **marcado para reembolso manual** (`manual_refund_reason`, em destaque na tela de
     vendas). O estorno só mexe na matrícula criada pelo pedido. Pedidos antigos: vínculo preenchido pela nota da
     liberação.
  6. **Pedidos não venciam e eram liberados depois de fechar a venda ou mudar o preço.** Pedido vale 3 dias
     (`training_order_validity()`), com o mesmo vencimento na preferência do Mercado Pago; na aprovação o banco confere de
     novo vencimento, vendas, curso, vitrine, versão e preço (se falhar: reembolso manual, sem conta nem matrícula).
  7. e 8. **Compra anônima sem limite e oráculo "já tem acesso".** Limite de 5 tentativas por e-mail e 20 por IP por
     hora (IP como HMAC, e-mail como SHA-256, descartados após 2 dias), reaproveitamento do pedido pendente do mesmo
     comprador (sem nova chamada ao Mercado Pago) e e-mail com até 254 caracteres. O aviso "já tem acesso" foi mantido e
     conta nos limites; o oráculo residual está descrito em `docs/TREINAMENTOS.md`.
  9. **Sessões legíveis por script na mesma origem do VLibras.** Cookie da equipe `audita-equipe` (HttpOnly, Secure em
     produção, SameSite=Lax, path `/empresa`; o antigo `sb-*-auth-token` em `/` é apagado pelo middleware, então **a
     equipe precisa entrar de novo uma vez** depois da publicação) e `audita-aluno` HttpOnly. VLibras carregado só no
     clique em "Libras". Rota `/caixa-de-testes/` (Mailpit) retirada de `deploy/servidor/proxy/conf.d/audita.conf`.
  10. **Desfazer da matrícula ("alunos") podia apagar conta que já existia.** Só apaga a conta criada pela própria
      requisição (`created_at` do GoTrue ≥ início do convite) e sem aluno vinculado (conferido com a chave de serviço).
  11. **Arquivo do aluno exibido com o tipo gravado no banco.** A rota só exibe PDF/PNG/JPEG/WebP; o resto vai como
      `application/octet-stream` em anexo, sempre com `nosniff` e CSP com `sandbox`. Restrição
      `training_files_mime_allowed` (NOT VALID e depois VALIDATE; produção: 0 arquivos fora da lista).
  - **MFA (registro "rejected"):** proteção a mais em `startEnrollAction`/`confirmEnrollAction`: quem já tem fator
    verificado só cadastra outro em aal2, como na desativação (o GoTrue v2.196.0 já exige).
- **Evidências (25/10/2026, PC Leandro, worktree da branch):**
  - `npx vitest run tests/integration` (PGlite; variáveis do banco remoto vazias, então os testes que usam o banco de
    desenvolvimento ficaram pulados): **12 arquivos passaram, 11 pulados; 50 testes passaram, 92 pulados**. Novo
    `tests/integration/seguranca-auditoria.test.ts` **9/9** (achados 1 a 8 e 11); sem as quatro migrações, os 9
    falham. `alunos-t2` ajustado (apostila do módulo 2 bloqueada até concluir o 1) e `vendas-t3` (resposta com
    `manual_refund`).
  - `npx vitest run tests/unit`: **73 passaram, 1 falhou**; novo `tests/unit/seguranca-auditoria.test.ts` **7/7**
    (achados 1, 10 e 11). A falha é anterior a esta branch: `ca12-escopo` acusa `tests/e2e-site/site.spec.ts` (links de
    login do PRO/HUB do site institucional), arquivo não alterado aqui.
  - `npx tsc --noEmit` (sistema), `-p aluno/tsconfig.json` e `-p site/tsconfig.json`: sem erros.
  - `npx next build` (sistema), `npx next build aluno` e `npx next build site`: concluídos; o HTML do site não traz mais
    o script do VLibras (só o botão "Libras").
  - Não executados aqui: e2e (Playwright) e os testes de integração do banco de desenvolvimento (`emissao-i6`,
    `precificacao-i5`, `indicadores-i8`, `niveis-i9-1`, já ajustados para ler os preços pela função do administrador);
    as funções do Supabase (Deno) não foram compiladas (Deno não instalado neste PC).
- **Para publicar (com o SIM do Diretor/Leandro):**
  - aplicar as 4 migrações (backup antes);
  - publicar as funções `vitrine`, `mercadopago` e `alunos` (a `alunos` agora importa `conta-criada.ts`);
  - gerar um valor aleatório para `VITRINE_CHAVE_INTERNA` e colocá-lo no `web.env` (área do aluno) e no `.env` da
    pilha `supabase-audita` (função; ver `docker-compose.vps.yml`);
  - novas imagens do sistema, da área do aluno e do site; recarregar o proxy (`nginx -t && systemctl reload nginx` ou o
    reload do `audita-proxy`) para tirar `/caixa-de-testes/`;
  - avisar a equipe de que vai precisar entrar de novo (cookie novo).


### Evidência no banco de desenvolvimento (26/10/2026)

- As 4 migrações `20261025120000`–`20261025120300` aplicadas no Supabase de desenvolvimento (auditadev-db) sem erro.
- Funções `usuarios`, `alunos`, `certificado`, `mercadopago` e `vitrine` publicadas no desenvolvimento (a `usuarios` nunca
  tinha sido publicada lá: era a causa do 500 nos testes da I9.1). Usuários de teste operador, marketing e intruso criados
  só no desenvolvimento (`*.dev@teste.audita`, `is_test`).
- `scripts/dev-liberar-servicos-teste.mjs` passa a aceitar o desenvolvimento self-hosted (localhost:8200 com
  `NEXT_PUBLIC_APP_ENV=desenvolvimento`); continua recusando produção.
- `tests/integration/seguranca-i9.test.ts`: lista de buckets inclui `audita-treinamentos` (privado, com limites; T1).
- `npx vitest run tests/integration` contra o desenvolvimento: **23 de 23 arquivos, 142 de 142 testes passaram**.

## Migração para a VPS do Diretor e publicação das correções (26/10/2026)

- Destino: VPS 164.68.112.61 (Ubuntu 24.04). Kit `deploy/servidor` (borda HTTPS própria + audita-proxy). Detalhes e lições
  em `deploy/servidor/README.md`, seção "Estado: migração concluída em 26/10/2026".
- Vendas fechadas (`sales_enabled=false`), pilhas paradas na VPS 1, cópia fria das pilhas Supabase (dados, `.env`,
  funções, volumes `*_db-config`), subida na VPS nova: 22 containers saudáveis; Vault abre os 2 segredos do Mercado Pago.
- Migrações aplicadas em produção: AUDITA `20261025120000`–`120300` (4), PRO `20261025120000`–`120200` (3), HUB
  `20261025213100`–`213400` (4). Funções publicadas: AUDITA `alunos`, `certificado`, `mercadopago`, `usuarios`,
  `vitrine`; PRO/HUB as 9 do PRO + `hub-usuarios` e a nova `hub-emitidos`.
- Imagens: `audita-sistema`, `audita-aluno` e `audita-site` `20261026-1011-seg`; HUB `202610251949-3576367`; telas do PRO
  `20261025225343-5041fe3` (supabase-js 2.57.0 em `vendor/`, CSP).
- Conferência pelo IP novo antes do DNS (`curl --resolve`): sites e logins 200, `/caixa-de-testes/` 404, `www` → 301,
  APIs `auth/v1/health` 200 com a chave pública, `vitrine` (catálogo) e `training-certificate` respondendo, CSP e HSTS.
- DNS: 8 registros A trocados para 164.68.112.61 pela API do Cloudflare; conferido de fora (PRO/HUB resolvem para o IP
  novo; `audita.seg.br` pelo Cloudflare com `/caixa-de-testes/` 404 e HSTS). Vendas reabertas; backups rodados na VPS
  nova (60 MB e 7,9 MB); crons instalados; crons e containers do Audita parados na VPS 1 (reserva até 02/11/2026).
- A equipe do AUDITA precisa entrar de novo uma vez (cookie `audita-equipe` HttpOnly).

### Limpeza da instalação antiga na VPS do Diretor (26/10/2026)

Depois da migração de volta (sistemas em `/home/deploy/audita`, ver `deploy/servidor/README.md`), conferido de fora e por dentro: DNS dos 3 domínios em 164.68.112.61; os 5 endereços (`/empresa`, site, `/treinamentos`, PRO e HUB) com 200; 30 containers saudáveis; código publicado (`20261026-1011-seg`) idêntico ao `develop` (418/420 arquivos; os 2 restantes são o guia e o script de notificações do HUB, alterados depois — o script em uso já é o novo); 35 migrações no banco = 35 no Git; certificados novos (renovação pela validação DNS) até 23/01/2027.

Com autorização do Diretor, removidos os restos da instalação de 20–21/10: cron de backup das 04h00 e scripts `/usr/local/bin/audita-*` (apontavam para `/opt`, o backup gravava arquivos desatualizados), pastas `/opt/supabase-audita` e `/opt/audita-sistema`, backups antigos de `/var/backups/audita-sistema`, imagens `audita-sistema:20261021-*`, certificado `audita.seg.br` do servidor e o token temporário do Cloudflare (`/root/.secrets`), e o site do Nginx do servidor (desligado). Cópia de segurança antes da remoção: `/root/seguranca-instalacao-antiga-20261026.tar.gz` (116 MB, SHA-256 `7ad63517…`), também no computador do Diretor (`Documents\AUDITA-BACKUP-VPS\instalacao-antiga-20261026`). Depois da limpeza: os 5 endereços 15/15 com 200 e nenhum container fora do ar. `deploy/vps/` marcado como obsoleto.

## Demandas do Diretor de 27/10/2026 (demanda, orçamento, lista mestra e artes com IA)

Pedido: busca de cliente por nome ou código na demanda; escopo puxado do catálogo ao escolher o treinamento; aviso de
demanda em "Aguardando cliente" há mais de 48 h; lista mestra de serviços e treinamentos automática, com nova revisão na
Biblioteca sem baixar/enviar arquivos; vistoria dos 3 sistemas; agente de IA (Claude) para artes de redes sociais na
Comunicação, com imagens de referência. Decisões do Diretor no dia: lista mestra = documento novo gerado pelo sistema;
vistoria = "proponho, você aprova" (nada vira vigente nem muda situação de serviço sem aprovação).

- **Busca de cliente** (`src/components/client-picker.tsx`): o select virou campo de pesquisa por nome (razão social ou
  fantasia) ou código, sem acento, por partes ("cli 12", "padaria"); teclado (setas/Enter/Esc) e celular.
- **Escopo automático** (`src/lib/services/scope.ts`): ao escolher o serviço/treinamento, a "Descrição / escopo pretendido"
  da demanda recebe escopo preliminar, limites, modalidade, evidências e referência legal do catálogo (sem repetir campos
  iguais). Se a pessoa já escreveu, o sistema oferece "Usar o escopo do catálogo" em vez de apagar. O resumo vazio recebe
  o nome do serviço. No item do orçamento, a descrição e as notas de escopo vazias também são preenchidas.
- **Aviso de 48 h** (`WAITING_LIMIT_HOURS` em `src/lib/demands/labels.ts`, a partir de `status_changed_at`): selo
  "Aguardando há N h/dias" na lista e no detalhe, faixa no topo de Demandas com o filtro `?alerta=aguardando`, item nos
  Alertas do Início e número no menu lateral (Demandas).
- **Lista Mestra AUDDOC019** (`src/lib/library/master-list*.ts`, tela `/biblioteca/lista-mestra`): conteúdo sempre do
  catálogo e dos treinamentos EAD (serviços liberados por família, EAD com versão/carga/preço ou PENDENTE, não liberados,
  inativos). Impressão digital do conteúdo guardada na observação da revisão; quando o catálogo muda, aviso no Início e na
  Biblioteca, lista do que mudou e prévia em Word; "Aprovar e publicar a Rev.NN" gera o Word, registra a revisão com
  SHA-256 e publica (a anterior fica substituída). O documento AUDDOC019 é criado na primeira aprovação. Pontos de atenção
  para orçar (liberado sem modelo de preço, sem escopo, EAD sem preço/sem versão) na mesma tela.
- **Artes com IA — D-08 decidida pelo Diretor em 27/10/2026** (migração `20261027120000_c1_artes_ia.sql`;
  `src/lib/comunicacao/ai.ts`, `art-layout.ts`, `images.ts`; telas em `comunicacao/ia-*.tsx`): provedor Claude
  (`claude-opus-5-5`, esforço alto, saída estruturada, reserva automática de modelo em recusa indevida), chamado só no
  servidor com `ANTHROPIC_API_KEY`; a IA recebe a descrição, as imagens anexadas, a marca, o formato e o serviço (com o
  escopo do catálogo), nunca dados de clientes. A arte é SVG desenhado na área entre a faixa branca do logo oficial e o
  rodapé oficial (aplicados pelo sistema), rasterizado no servidor com a Montserrat (resvg). Até 3 imagens de referência
  (reduzidas pelo sharp, sem metadados): referência de estilo ou, marcando a opção, a primeira vira a **foto de fundo** e
  a IA desenha faixas, formas e textos por cima. Pedidos, artes e imagens são imutáveis e registrados; a peça aponta para
  a arte (`art_id`, congelado no snapshot da revisão). A geração roda depois da resposta (`after`), a tela se atualiza
  sozinha; pedido parado há 15 min vira erro. Revisão humana do I10 continua obrigatória antes de exportar.
- **Vistoria dos 3 sistemas**: relatório em `docs/VISTORIA_2026-10-27.md` (propostas para o Diretor decidir).

### Evidência (27/10/2026, computador do Diretor)

- `npx tsc --noEmit` e `npx eslint` sem erros; `npx next build` concluído (resvg e sharp no pacote standalone).
- Unitários: 86 de 87; a falha é anterior a esta entrega (`ca12-escopo`: `tests/e2e-site/site.spec.ts`, de 25/10, cita os
  domínios do PRO/HUB). Novos: `demandas-avisos`, `lista-mestra`, `artes-ia` (inclui a montagem real logo + arte +
  rodapé e a foto de fundo).
- PGlite com todas as migrações: 13 arquivos, 53 testes, incluindo `artes-ia-c1` (rascunho obrigatório, um pedido por vez,
  conclusão única, artes e imagens imutáveis, sem conteúdo ativo, foto de fundo só da própria peça, operador sem acesso,
  `art_id` no snapshot).
- **Não executados:** e2e e integração contra o banco de desenvolvimento (contas de teste do `audita-dev` em nuvem
  bloqueadas, V4; o desenvolvimento self-hosted do Leandro não está nesta VPS) e a chamada real ao Claude (sem chave).

### Publicação em produção (27/10/2026, 20h30–20h50)

Com autorização do Diretor: backup do banco antes (`/home/deploy/backups/audita-sistema/*_2026-10-27_2029`); migração
`20261027120000_c1_artes_ia` aplicada pelo `apply-migrations.sh` (36 registradas; 3 tabelas novas com RLS e a coluna
`comm_pieces.art_id`); imagem `audita-sistema:20261027-2030-ia` gerada do commit `c30e8f2` (resvg e sharp testados dentro
da imagem) e trocada só no `audita-web` (área do aluno e site sem mudança). Retorno: `.env.antes-20261027-ia`.
Conferência: os 5 endereços 15/15 com 200; `/biblioteca/lista-mestra`, `/comunicacao/pecas/nova` e `/demandas` pedindo
login; nenhum erro no registro do `audita-web`. A IA fica desligada até a chave `ANTHROPIC_API_KEY` entrar no `web.env`.

## Comunicação retirada do sistema (28/10/2026)

A pedido do Diretor ("remova a aba de Comunicação do sistema AUDITA"), depois de ver o resultado das artes com IA:
- Saem a aba e todas as telas da Comunicação (peças, campanhas, biblioteca de marca e artes com IA), o código em
  `src/lib/comunicacao`, os testes do I10 e da IA e as dependências `@anthropic-ai/sdk`, `@resvg/resvg-js` e `sharp`.
- O nível **Marketing** deixa de ser oferecido ao criar usuários (só existia para a Comunicação; nenhum usuário o tinha);
  se algum aparecer, cai em "sem acesso".
- **Banco sem mudança:** nada foi apagado (CLAUDE.md, regra 3). As tabelas `comm_*`, `brand_*` e as da migração
  `20261027120000_c1_artes_ia` continuam, com os 2 rascunhos de peça e os 3 logos já enviados. A migração segue no
  repositório porque está aplicada. Para voltar com a aba, basta restaurar o código pelo Git (commit anterior a esta
  retirada).
- Evidência: `tsc` e `eslint` sem erros; unitários 77/78 (a falha é a antiga do `ca12-escopo`, V11); PGlite 53/53;
  `next build` concluído.
- Publicado em produção em 28/10/2026 com autorização do Diretor: imagem `audita-sistema:20261028-sem-comunicacao`
  (commit `3a8665f`), só o `audita-web`; os 5 endereços 15/15 com 200; nenhum erro no registro. Retorno:
  `.env.antes-20261028-sem-comunicacao`.

## Biblioteca sob responsabilidade do Claude e AUDDOC003 Rev.01 (05/11/2026)

O Diretor delegou ao Claude a atualização e a publicação dos documentos da Biblioteca: quando ele informar uma mudança,
a nova revisão é gerada e publicada, com rastreabilidade (regra 12 do `CLAUDE.md`).

- **Situação da Biblioteca em 05/11/2026** (consulta em produção): 37 documentos; AUDDOC019 Rev.01 em dia com o catálogo
  (nenhuma alteração de serviço ou curso depois de 02/11 23:57); AUDDOC014 e AUDDOC015 na Rev.01; os demais na Rev.00.
  Desatualizados: AUDDOC004 e AUDDOC005 (descrevem a carga inicial do catálogo). Sem arquivo: AUDDOC018 (só os anexos).
- **AUDDOC003 — Manual de Identidade Visual, Rev.01**: inclusão das versões negativas oficiais de AUDITA, Audita PRO e
  Audita HUB (as do site, `site/public/images/marca/*-negativa.webp`, convertidas para PNG sem alteração). Seção 06 com
  as três marcas sobre #031B35, regras da versão negativa (conforme as folhas de validação enviadas pelo Diretor) e
  situação das variantes; linha "Negativo" nos arquivos de distribuição (12); validação e histórico (13); controle
  documental, capa, cabeçalho e rodapé na Rev.01. Gerada por `scripts/biblioteca/auddoc003-rev01.cjs` a partir do Word
  da Rev.00 (o restante do documento fica idêntico).
- **Publicação**: cópia de segurança antes (`db_2026-11-05_2037.sql.gz`); arquivo enviado ao armazenamento
  `audita-biblioteca` e revisão registrada e publicada por `scripts/biblioteca/publicar-revisao.sh` (mesma regra da tela:
  `publish_library_revision`, com o usuário do Diretor). Rev.00 passou a "substituída".

### Evidência (05/11/2026)

- Word abriu a Rev.01 sem erro (19 páginas); páginas 2, 8, 9, 18 e 19 conferidas em imagem.
- Produção: `AUDDOC003 Rev.00 substituido`, `Rev.01 vigente 05/11/2026 20:38`.
- SHA-256 do arquivo baixado do armazenamento igual ao registrado (`c97eb27b…a6a2`).

## AUDDOC004 Rev.01, AUDDOC005 Rev.01 e AUDDOC018 Rev.00 em rascunho para aprovação (05/11/2026)

Pedido do Diretor: atualizar o que estava desatualizado na Biblioteca; ele aprova no sistema. As três revisões foram
registradas como **rascunho** (sem aprovação) e aparecem na Biblioteca com o formulário "Aprovar e publicar".

- **Fonte dos dados**: catálogo de produção (`audita.services`, 45 itens) e dados institucionais vigentes; nada novo foi
  decidido nos documentos. Situação em 05/11/2026: 25 serviços e 12 ofertas de treinamento aptos comercialmente (decisão
  do Diretor de 14/10/2026, D3/D4, registrada em 15/10); não liberados: ESP-001 a ESP-007 e TRN-004; MEI formalizado
  (CNPJ 69.563.249/0001-01, 11/10/2026), inscrição municipal pendente.
- **AUDDOC004 Rev.01** (planilha; `scripts/biblioteca/auddoc004-rev01.cjs`): coluna M da matriz com "Liberado"/"Não
  liberado" (vocabulário da própria matriz, fórmula de contagem = 25), J–L do catálogo, observações com o fundamento de
  cada decisão; abas Treinamentos por NR, Materiais dos Cursos, Habilitações (registro TST, instrutor, auditor ISO,
  formalização) e Pendências (11 etapas) atualizadas; Controle de Revisões com Rev.00 substituída e Rev.01.
- **AUDDOC005 Rev.01** (Word; `scripts/biblioteca/auddoc005-rev01.cjs`): identificação, aviso inicial (situação no
  catálogo e AUDDOC019; preços pelo AUDDOC011, sem parâmetro = PENDENTE), §3 situação do portfólio, nova §3.1 com a
  situação de cada um dos 45 itens, §14, três pendências da §15 concluídas, §16 controle, cabeçalho e rodapé.
- **AUDDOC018 Rev.00** (Word; `scripts/biblioteca/auddoc018-rev00.ts`, gerador de Word do sistema): o documento só
  tinha os anexos. Documento-índice com os 10 modelos (formato, revisão vigente e serviços do catálogo que os citam) e
  regras de uso.
- `scripts/biblioteca/publicar-revisao.sh` passou a ter os modos `rascunho` e `publicar`.

### Evidência (05/11/2026)

- Word abriu AUDDOC005 (8 páginas) e AUDDOC018 (2 páginas) sem erro; páginas conferidas em imagem. Excel abriu o
  AUDDOC004, recalculou (33 / 26 / 7 / 25) e os valores das abas alteradas foram conferidos.
- Cópia de segurança antes do registro (`db_2026-11-05_2050`). Produção: AUDDOC004 Rev.01, AUDDOC005 Rev.01 e
  AUDDOC018 Rev.00 em "rascunho"; Rev.00 do 004 e do 005 continuam vigentes até a aprovação.
- SHA-256 do arquivo gerado = arquivo guardado = registro, nos três casos.

## Varredura dos arquivos guardados e reparo do AUDDOC018-ANX02 (05/11/2026)

Ao montar o pacote das revisões vigentes da Biblioteca (pedido do Diretor), a conferência por SHA-256 encontrou o
arquivo do **AUDDOC018-ANX02 Rev.00** truncado no armazenamento (9.216 de 93.280 bytes, data do arquivo 20/10/2026,
anterior à migração de 26/10; também truncado nas cópias de segurança de 26/10 e 05/11).

- Varredura completa (495 objetos, tamanho em disco × registro; todas as revisões da Biblioteca por SHA-256): só o
  ANX02 estava errado. Ausentes: os 3 Word de propostas já conhecidos (V9).
- Reparo autorizado pelo Diretor: o arquivo truncado foi guardado em
  `/home/deploy/backups/audita-sistema/reparos/AUDDOC018-ANX02_truncado_9216b_2026-11-05` e substituído pela cópia
  local `_migracao/audita-biblioteca/…/AUDDOC018-ANX02_Avaliacao_de_Aprendizagem.docx`, cujo SHA-256 é igual ao
  registrado (`bea13896…1b40`). O registro da revisão não mudou.
- Evidência: download pelo armazenamento depois do reparo com SHA-256 igual ao registro.
- Pacote entregue: 37 revisões vigentes + `INDICE.csv`, todas conferidas por SHA-256.

## S7 — Site institucional: fotos definitivas, painel principal e ajustes da conferência (08/11/2026)

- **Responsável e autorização:** nova sessão do Claude dedicada ao site. **Quem autoriza as publicações e o lançamento
  é o Diretor (Vinicius)**, por decisão dele de 07/11/2026. Esta publicação: "Aprovo, pode publicar" (08/11/2026).
- **Decisões do Diretor (07/11/2026):**
  - "A melhor escolha para sua empresa" fica na faixa de destaques;
  - logos negativas do PRO e do HUB e favicon aprovados (estudar outras opções de ícone depois);
  - redes: Instagram `https://www.instagram.com/audita.ssma/` e LinkedIn
    `https://www.linkedin.com/company/audita-ssma-sgi/` (YouTube ainda não existe);
  - fotos: ambientes e paisagens em destaque, pessoas sem rosto (de costas ou só mãos) e a **logo oficial da AUDITA nos
    uniformes**. A logo é o arquivo de `marca/derivados_aprovados` aplicado por cima da foto, sem alteração (a IA não
    desenha a marca);
  - faixa "Prévia do site em construção" retirada. **A trava dos buscadores continua** (noindex, robots.txt e
    X-Robots-Tag).
- **Fotos:** 29 imagens geradas no Canva (sem logotipo nem texto, EPI e conduta conferidos uma a uma), exportadas em
  alta e convertidas para WebP em `site/public/images/site/` (IMG-01/01m a 05, 08 a 23, 26, 27, `painel/` e
  `fundo-como-trabalhamos`). Descartadas: as do pacote do Diretor com logo redesenhada pela IA e as de altura com
  conduta insegura. Design de apoio no Canva: "AUDITA site - fotos para exportar".
- **Layout:**
  - painel principal da home com rodízio de fotos (`site/src/content/painel.ts`, 7 s cada, transição suave; parado com
    "reduzir movimento");
  - "Como trabalhamos" com foto de fundo em tela cheia e passos em cartões translúcidos;
  - fotos dos cartões com aproximação leve ao passar o mouse.
- **Ajustes da conferência de 24/10:** "Abrir no mapa" em linha própria (Contato); no celular, WhatsApp só depois de
  uma pequena rolagem, legendas de imagens provisórias escondidas e espaço no fim do rodapé para os botões flutuantes.
- **Testes:** `npx next build site` e `playwright.site.config.ts`, **45/45** (computador, Android e iPhone 13). Novos:
  redes sociais ligadas, WhatsApp/mapa/legendas no celular, sem faixa de prévia, painel em rodízio e fotos carregadas.
  No Windows sem Python, o site foi servido por um servidor Node na porta 3400 (`E2E_REUSE=1`).
- **Código:** ramo `feat/site-s7-ajustes` (commit `ff226d8`), saído do `develop` de 08/11/2026 e juntado no `develop` em 10/11/2026 (avanço direto, com o OK do Diretor).
- **Produção (08/11/2026, VPS do Diretor 164.68.112.61):**
  - versão enviada por `git archive` para `~/audita/audita-sistema/releases/20261108-s7-fotos`; imagem
    `audita-site:20261108-s7-fotos` (85,6 MB) testada antes numa porta separada (3499);
  - `AUDITA_SITE_TAG=20261108-s7-fotos` e `docker compose up -d site`: só o container `audita-site` foi trocado;
  - conferido pelo endereço público: as 9 páginas, `sitemap.xml`, `robots.txt` e fotos: 200; trava mantida
    (`X-Robots-Tag: noindex, nofollow`); `/empresa/login`, `/treinamentos/entrar` e `/treinamentos/cursos`: 200;
    `/login`: 302; `www`: 301 para `audita.seg.br`; PRO e HUB abrem a tela de login; console do navegador sem erros.
- **Para voltar:** em `~/audita/audita-sistema`: `cp .env.bak-20261108-s7 .env && docker compose up -d site` (imagem
  `audita-site:20261026-1011-seg`, guardada).

## S8 — Site institucional: página do Audita HUB com o material da sessão do HUB (10/11/2026)

- **Pedido:** a sessão do HUB enviou o pacote `audita-hub-pagina-site.zip` (protótipo, prompt, imagens finais em WebP
  com dados fictícios e prévias). Primeira versão seguiu o protótipo à risca (página fora do padrão); **o Diretor
  pediu para manter o padrão do site** (topo, curva e seções das páginas de produto) e só incorporar o conteúdo, a
  apresentação e as telas do HUB.
- **Decisões do Diretor:** "Documentos técnicos" no lugar de "Documentos e laudos" (a regra de "laudo" do site
  continua); manter "Contrate os módulos" e a "assinatura" da entrega de EPI como no material.
- **Página `/audita-hub/`** (componente `PaginaProduto` com blocos opcionais em `content/plataformas.ts`; o PRO não
  muda):
  - 4 destaques (14 módulos, computador e celular, avisos de prazo, dados protegidos);
  - blocos Indicadores e PGR com texto, itens e duas telas sobrepostas com moldura de navegador (no celular, texto
    primeiro e uma tela só);
  - gestão completa com os 14 módulos (SST e Meio Ambiente) e as funções de toda a plataforma, no lugar da lista
    antiga de funcionalidades;
  - galeria com telas novas (Dashboard, Inspeção, EPI, Kanban, Calendário, Documentos) e 4 celulares com as legendas
    do material; "Como contratar" com os 3 passos;
  - título, descrição, Open Graph próprio (`hub-og.jpg`, 1200×630) e JSON-LD `SoftwareApplication`.
- **Imagens:** em `site/public/images/plataformas/` (as de mesmo nome substituíram as antigas). A home passou a usar a
  composição nova `hub-computador-e-celular.webp`. Imagens antigas sem uso ficaram no lugar (nada apagado).
- **Testes:** 48/48 (computador, Android e iPhone 13). Novo teste S8 (destaques, blocos, 14 módulos, passos, SEO,
  nada de "laudo", PRO sem os blocos novos). Conferido sem rolagem lateral e com botões ≥ 48 px em 360, 390, 430,
  820, 1440 e 1920 px.
- **Código:** ramo `feat/site-hub-pagina`, juntado no `develop` (avanço direto) com o OK do Diretor.
- **Produção (10/11/2026, com o "Aprovo, pode publicar" do Diretor):** imagem `audita-site:20261110-s8-hub`, testada
  antes na porta 3499; só o container `audita-site` trocado. Conferido no ar: páginas e imagens 200, título e Open
  Graph do HUB, JSON-LD, trava `noindex` mantida, `/empresa/login`, `/treinamentos/...`, PRO e HUB (login) e console
  do navegador sem erros.
- **Para voltar:** em `~/audita/audita-sistema`: `cp .env.bak-20261110-s8 .env && docker compose up -d site` (imagem
  `audita-site:20261108-s7-fotos`, guardada).

## Fase 0 do AUDITA PROSPECT (14/11/2026)

Autorização do Diretor em 14/11/2026 ("Sim, pode iniciar"), com as decisões da seção 16 do planejamento (custo zero, SP,
sem IA, base de CNPJ autorizada no servidor).

- **Base pública de CNPJ:** `scripts/prospect/baixar-cnpj.sh` (6 conexões em paralelo, baixa prioridade, retomada) baixou a
  publicação 2026-10 para `/home/deploy/audita/cnpj/2026-10` (6,4 GB, todos os .zip abertos e conferidos);
  `scripts/prospect/cnpj_sp.py` gerou o recorte de SP (8.833.181 estabelecimentos ativos) e os agregados;
  `scripts/prospect/cnpj_nichos.py` contou empresas-alvo por nicho, porte e distância; `scripts/prospect/ibge_municipios.py`
  calculou o centro dos 645 municípios (malha do IBGE) e a distância a Sorocaba; `scripts/prospect/ioc_prototipo.py` calculou
  o IOC do protótipo. Nenhuma tabela do banco foi criada ou alterada nesta fase.
- **AUDDOC020 Rev.00** (`scripts/biblioteca/auddoc020-rev00.ts`): documento cadastrado na Biblioteca (família Sistemas) e
  revisão registrada como rascunho; Word conferido (4 páginas); SHA-256 `481bd2c9…5caf`; backup antes
  (`db_2026-11-14_0823`).
- **Protótipo navegável:** quadro com 7 telas em https://claude.ai/artifact/62EkNAtmLqMPBxyWk5LgLL.
- **Resultados e proposta de nichos/regiões:** seção 17 de `docs/PLANEJAMENTO_MELHORIAS_E_PROSPECT.md`.
- **Não executado:** auditoria das telas por captura. O `audita-dev` em nuvem não responde (V4) e o Docker Desktop do PC não
  inicia (instalação incompleta). O roteiro de captura (computador 1366 px e celular 390 px, com medições de rolagem
  horizontal, alvos de toque pequenos e erros do navegador) fica pronto para quando houver ambiente de testes.

## AUDITA PROSPECT — Fase 1, etapa 1: banco, regras e carga da base (16/11/2026)

Protótipo e nichos aprovados pelo Diretor em 14/11/2026 ("Aprovado"). Enquanto não há ambiente de testes com Docker,
esta etapa cobre o que se testa sem ele.

- **Migração `20261114120000_p1_prospect.sql`** (não aplicada em produção): `cnpj_publications`, `ibge_municipalities`,
  `cnpj_establishments` (empresas-alvo de SP: ativas, sem empresário individual/MEI — espelho recarregável de dado público,
  fora do backup), `prospect_niches` (6 nichos, 3 de entrada), `prospect_keyword_groups`/`prospect_keywords` (25 palavras),
  `prospect_searches`/`prospect_search_runs`, `leads`, `lead_stage_history`, `lead_activities`, `contact_suppressions`.
  Regras no banco: uma empresa por CNPJ no funil; histórico de etapas automático e imutável; contato avança a etapa
  (primeiro contato; reunião marcada); atividades sem data futura e imutáveis; "perdido" exige motivo; "cliente" exige o
  cliente e não volta; "não contatar" imutável, bloqueia contato e entrada no funil, e pedido registrado no contato tira a
  empresa do funil. RLS: administrador e operador; marketing e usuário sem cadastro não veem nada.
- **Qualificação** (`src/lib/prospect/score.ts`, versão v1): nota 0–100 em 6 critérios explicados (aderência 30, porte 20,
  contato 15, proximidade 15, tempo de atividade 10, situação 10), faixas prioritário ≥ 80 / alto ≥ 65 / intermediário ≥ 45,
  serviços sugeridos só entre os liberados e escritos como hipótese; dados ausentes não pontuam.
- **Carga da base:** `scripts/prospect/cnpj_carga.py` gerou no servidor os arquivos da publicação 2026-10
  (3.853.320 empresas-alvo; 4.979.861 descartadas por serem MEI/empresário individual; 645/645 municípios com o código
  da Receita); `scripts/prospect/carregar-base.sh` faz a carga numa transação (só depois do backup, da migração e da
  autorização do Diretor para publicar); `scripts/prospect/verificar-carga.ts` confere uma amostra contra a migração.

### Evidência (16/11/2026)

- `tests/integration/prospect-p1.test.ts` (PGlite com todas as migrações): **6/6**. Todos os testes de banco embutido:
  **14 arquivos, 59 passaram, 3 ignorados** (os mesmos de antes), sem regressão.
- `tests/unit/prospect-score.test.ts`: **9/9**.
- Amostra de 5.000 linhas espalhadas pelo arquivo + 645 municípios carregados no PGlite com os mesmos COPY da carga:
  nenhuma recusa (porte 01/03/05; 4.773 com telefone; 4.412 com e-mail; 3.286 com CNAE secundário; busca por nome ok).
- `npx tsc --noEmit` e `eslint` dos arquivos novos sem erros.
- **Pendente:** telas (Fase 1, etapa 2) e testes de tela em celular e computador, que dependem do ambiente de testes
  (Docker do PC a reinstalar). Nada foi publicado em produção.

## AUDITA PROSPECT — Fase 1, etapa 2: telas do ciclo principal (16/11/2026)

- **Menu:** item "Prospecção" (administrador e operador), com abas Painel, Pesquisar, Funil e Nichos e palavras-chave.
- **Pesquisar** (`/prospeccao/pesquisar`): nicho, região (50/100/150 km de Sorocaba ou o Estado), município, nome, porte,
  com telefone, abertas nos últimos 12 meses; esconde quem já é lead, cliente ou "não contatar"; lista ordenada pela nota
  (lê no máximo 1.500 candidatos por pesquisa e avisa quando há mais); seleção e "Enviar ao funil" (entram como "Lead
  importado", já com nota, explicação e serviços sugeridos); cada pesquisa fica no histórico.
- **Funil** (`/prospeccao/funil`): 10 colunas, parados há mais de 7 dias primeiro, filtros por nome/CNPJ, nicho e "só os meus".
- **Ficha do lead** (`/prospeccao/leads/[id]`): contato assistido — modelo de mensagem por nicho (editável), botão do
  WhatsApp (link oficial "clique para conversar", envio pela própria pessoa), ligar e e-mail; registro do contato com
  resultado e próximo retorno; etapa (perdido exige motivo); contato confirmado (o do cadastro da Receita costuma ser do
  contador — a tela avisa); nota explicada; dados cadastrais com a fonte; linha do tempo; "não contatar".
- **Painel** (`/prospeccao`): metas da semana (25 contatos, 8 respostas, 2 reuniões — propostas do planejamento),
  retornos de hoje e atrasados, leads por etapa, parados e "não contatar".
- **Nichos** (`/prospeccao/nichos`): consulta dos nichos, CNAEs, serviços ligados (riscados se não estiverem liberados)
  e palavras-chave. Edição e a tela de Regiões (IOC) ficam para a etapa 3.
- Migração: índices do CNAE com `text_pattern_ops` para a busca por prefixo.

### Evidência (16/11/2026)

- `npx tsc --noEmit`, `eslint` dos arquivos novos e `npx next build` sem erros (5 rotas novas).
- Unitários: 97 de 98; a falha é a conhecida V11 (`ca12-escopo`, por causa de `tests/e2e-site/site.spec.ts`), sem arquivo
  novo acusado. Novos: `prospect-labels` (5/5), `prospect-score` (9/9). PGlite: `prospect-p1` 6/6.
- `tests/e2e/responsivo.spec.ts` inclui as telas do PROSPECT (celular 360 px e tablet).
- **Não executado:** uso real das telas e testes de navegação — dependem do ambiente de testes (Docker do PC a
  reinstalar). Nada publicado em produção.

## S9 — Audita Academy: marca, vitrine, compra e início do aluno (16/11/2026)

- **Pedido:** o Diretor renomeou a plataforma de treinamentos para **Audita Academy** (logo próprio) e aprovou o
  planejamento e o protótipo. Situação das etapas e mudanças de banco pendentes em `docs/ACADEMY.md`.
- **Etapas 1 a 4** (ramo `feat/academy-etapa1-marca`), só visual, sem mudança no banco:
  - marca nas telas de acesso, topo, rodapé, títulos das abas e no e-mail de convite;
  - página inicial da Academy em `/treinamentos`, catálogo, página do curso com quadro e barra de compra;
  - compra com indicador de etapas e retorno do pagamento;
  - Meus cursos com "Continuar de onde parei" e progresso; logo no topo da sala de aula;
  - certificado continua com o logo da AUDITA até decisão do Diretor.
- **Site institucional:** "Cursos EAD" virou "Audita Academy" no menu, rodapé e página inicial; página `/cursos` do
  site retirada; `/cursos`, `/auditaacademy` e `/academy` levam à plataforma (Nginx do site).
- **Testes:** site 48/48; área do aluno conferida com Supabase simulado no PC (18 telas, computador e iPhone 13, sem
  rolagem lateral e sem erros).
- **Produção (16/11/2026, com o "Pode, etapas 1 a 4" do Diretor):** imagens `audita-aluno:20261116-academy` e
  `audita-site:20261116-academy`, testadas antes nas portas 3498 e 3499; modelo `email/convite-aluno.html` trocado
  (assunto do e-mail sem mudança). Conferido no ar: páginas 200, redirecionamentos 301, `/empresa/login`, PRO e HUB,
  `noindex` mantido, console sem erros.
- **Para voltar:** em `~/audita/audita-sistema`: `cp .env.bak-20261116-academy .env && docker compose up -d aluno site`
  e `cp email/convite-aluno.html.bak-20261116 email/convite-aluno.html`.

## Incidente no Audita PRO e ambiente de testes no servidor (16/11/2026)

**Incidente (causado na montagem do ambiente de testes).** O arquivo `supabase-audita/dev/docker-compose.dev.yml` que já
estava na VPS não era o do projeto: não tinha `name:` nem `container_name`. Copiado para a pasta de testes e usado com o
`docker-compose.yml` (que tem `name: supabase`), o Docker tratou o ambiente de testes como o projeto do **Audita PRO** e
recriou o container `supabase-db` (e reiniciou o `realtime` dele) apontando para a pasta vazia de testes. **PRO e HUB ficaram
com o banco errado das 00:29 às 06:17 de 16/11/2026**; 4 tentativas de login no período. Os dados do PRO não foram tocados
(`/home/deploy/audita/supabase/volumes/db/data`, 118 MB). Restauração autorizada pelo Diretor: `docker compose up -d db` na
pasta do próprio PRO (`/home/deploy/audita/supabase`, configuração original). Conferido: `auth.users` = 14, PostgREST com
217 relações, todos os serviços do PRO saudáveis, PRO/HUB respondendo.
**Prevenção:** o ambiente de testes usa o arquivo do projeto (`deploy/servidor/supabase-audita-dev/docker-compose.dev.yml`,
`name: supabase-audita-dev`, containers `auditadev-*`), `COMPOSE_PROJECT_NAME` no `.env` e `-p supabase-audita-dev` em todo
comando; antes de ligar, `docker compose config` foi conferido (nenhum nome de container, volume ou rede coincide com PRO
ou produção). A pasta de dados criada pelo container errado ficou separada (`volumes/db/data.descartado-20261116`).

**Ambiente de testes** (`deploy/servidor/dev/montar-ambiente-testes.sh`): `~/audita/supabase-audita-dev`, chaves e senhas
novas (nenhuma igual à produção), API só em 127.0.0.1:8200 (túnel SSH), serviços mínimos (~0,9 GB). 37 migrações aplicadas
(`deploy/servidor/dev/apply.sh`), usuários fictícios administrador, operador e sem acesso (credenciais em
`usuarios-teste.env` no servidor e em `.env.dev-servidor` no PC, fora do Git). Testes de tela:
`playwright.dev-servidor.config.ts`.

**Base de CNPJ no ambiente de testes:** `carregar-base.sh 2026-10 auditadev-db` — 3.853.320 empresas e 645 municípios numa
transação (1,86 GB). A primeira tentativa falhou e foi desfeita inteira (CSV com CRLF; corrigido no gerador e no script).
Desempenho: pesquisa "construção até 50 km" com o banco frio levou 47 s; depois de ordenar a tabela por município e CNAE
(`CLUSTER` + `VACUUM ANALYZE`, agora parte da carga mensal), "atacado e logística até 100 km" leva 1,4 s no banco.

### Evidência (16/11/2026)

- `tests/e2e/p1-prospect.spec.ts` no ambiente de testes, **2/2** (repetível): pesquisa na base real (9.449 empresas de
  construção até 50 km), envio de 3 ao funil sem duplicar, ficha com WhatsApp pelo link oficial, registro com retorno
  (etapa vai a "Aguardando retorno"), "não contatar" bloqueando o contato, painel; telas do PROSPECT no celular (360 px)
  sem rolagem horizontal. Tempo da pesquisa na tela, com o sistema no PC e o banco pelo túnel: 7–11 s.
- **Auditoria das telas atuais** (26 telas × computador 1366 px e celular 390 px, roteiro de captura): todas 200, nenhuma
  rolagem horizontal, nenhum erro do navegador. Corrigidos: Registro de atividades no celular (123.850 px → 15.906 px, resumo
  longo recolhido) e eixo do gráfico do Início sem dados (repetia "R$ 1"). Lista "Porte" da pesquisa abreviada (ME/EPP).
- Unitários: só a falha conhecida V11 (`ca12-escopo`). `tsc`, `eslint` e `next build` sem erros.
- Observações para calibrar: muitas empresas próximas tiram nota 100 (a ordenação perde força); telefones do cadastro de
  outros DDDs reforçam o aviso de que o contato costuma ser do contador.

## AUDITA PROSPECT — Fase 1, etapa 3: Regiões (IOC) e edição de nichos (16/11/2026)

- **Migração `20261117120000_p2_prospect_regioes.sql`** (não aplicada em produção): `prospect_region_counts(p_max_km)`
  (SECURITY INVOKER, contagem por município e nicho com junções por igualdade em cada tamanho de prefixo) e
  `prospect_region_stats` + `refresh_prospect_region_stats()` (resumo pronto: na base real a contagem leva 6,9 s; ler o
  resumo leva 0,005 s). O recálculo roda na carga mensal (`carregar-base.sh`) e ao salvar um nicho.
- **Falha encontrada pelo teste antes de publicar:** a primeira versão da permissão do recálculo usava `current_user`, que
  dentro de função SECURITY DEFINER é o dono da função — qualquer usuário recalcularia. Corrigido para `session_user`
  (só a carga no servidor) ou `can_operate()`. Conferidas as funções antigas com `current_user`: não são SECURITY DEFINER,
  sem o mesmo problema.
- **Limite da API:** o PostgREST devolve no máximo 1.000 linhas por consulta (`PGRST_DB_MAX_ROWS`). O resumo de regiões
  (3.440 linhas no Estado) passou a ser lido em páginas; a pesquisa lê no máximo 1.000 candidatos (antes pedia 1.500 e
  recebia 1.000 sem avisar). A captura de tela mostrou o defeito (Sorocaba fora da lista) e o teste agora o cobre.
- **Telas:** `/prospeccao/regioes` (nichos e raio escolhidos, totais por nicho, municípios ordenados pelo IOC, explicação
  do primeiro, atalho para pesquisar o município); edição e criação de nichos em `/prospeccao/nichos` (nome, CNAEs,
  serviços liberados, nicho de entrada, situação, observações; inativação lógica).
- **IOC** (`src/lib/prospect/ioc.ts`, v1): quantidade 30 (log), concentração 20, distância 10, normalizado para 0–100.
  Com os três nichos de entrada até 60 km: Sorocaba 87, Salto 80, Indaiatuba 78, Cotia 78…
- **Anomalia esclarecida (17/11/2026):** no ambiente de testes a P2 foi "registrada" sem criar a função porque a
  migração `20261116120000_a5_academy_aluno` (sessão da Academy, ramo `feat/academy-etapa1-marca`) usa **a mesma
  versão** e já estava registrada; o aplicador pula versões existentes. O script estava certo (teste com migração
  fictícia `29990101000000_teste_apply`, depois removida). Correção: a P2 passou a `20261117120000_p2_prospect_regioes`
  (commit `bbdaf7a`), registrada também no ambiente de testes. Regra prática: antes de criar uma migração, conferir as
  versões dos outros ramos e do registro da produção.

### Evidência (16/11/2026)

- PGlite `prospect-p1`: **7/7** (inclui contagem por município/nicho, prefixos de 2 e 4 dígitos, raio, recálculo e bloqueio
  para marketing). Unitários: `prospect-ioc` 3/3, `prospect-score` 9/9, `prospect-labels` 5/5.
- Ambiente de testes com a base real, `tests/e2e/p1-prospect.spec.ts`: **4/4** (fluxo completo; Regiões com Sorocaba na
  lista e atalho para a pesquisa; edição de nicho com recálculo; celular sem rolagem horizontal, incluindo Regiões).
- `tsc`, `eslint` e `next build` sem erros. Nada publicado em produção.

### Publicação em produção (17/11/2026, 03h54–04h20, com o "Sim, publique" do Diretor)

- **Backup antes:** `audita-sistema-backup` → `~/backups/audita-sistema/*_2026-11-17_0354` (banco, Storage e configurações).
- **Migrações:** `20261114120000_p1_prospect` e `20261117120000_p2_prospect_regioes` pelo `apply-migrations.sh`
  (**39 registradas**); conferidas as funções `is_suppressed`, `prospect_region_counts` e `refresh_prospect_region_stats`,
  RLS ligada nas tabelas novas e os 6 nichos.
- **Base de CNPJ:** `carregar-base.sh 2026-10 audita-db` → **3.853.320** empresas-alvo, publicação `2026-10` vigente,
  tabela de 1,7 GB ordenada por município e CNAE; resumo de regiões com 3.440 linhas. Construção até 50 km: 9.449
  empresas em 0,3 s (igual à Fase 0). O PRO continuou respondendo durante a carga.
- **Sistema:** imagem `audita-sistema:20261117-prospect` (commit `bbdaf7a`, 401 MB), testada antes na porta 3299, e
  trocada só no `audita-web` (área do aluno e site sem mudança). Endereços públicos: `/empresa/login`, `/treinamentos/entrar`
  e `/` com 200, `/empresa/prospeccao` pedindo login, PRO e HUB abrindo; nenhum erro no registro.
- **Para voltar o sistema:** em `~/audita/audita-sistema`, trocar `AUDITA_WEB_TAG` no `.env` para `20261028-sem-comunicacao`
  e `docker compose up -d web` (não copiar o `.env.bak-20261117-prospect` inteiro: a sessão da Academy trocou o
  `audita-aluno` no mesmo dia). As tabelas novas podem ficar: nada antigo depende delas.
- **Atenção:** o backup diário passa a levar a base de CNPJ (~300 MB a mais por dia comprimido, ~4 GB nos 14 dias; 49 GB
  livres no disco).
- **Fora desta imagem:** a tela `/empresa/treinamentos/comunicados` da S10 (a imagem saiu do `develop` antes da junção
  da Academy); entra na próxima publicação do `audita-web`.
- **Não conferido:** login e uso das telas do PROSPECT em produção (só com a senha do Diretor); fica para o primeiro uso.

### Correção da pesquisa em raio grande (17/11/2026, 15h)

- **Falha relatada pelo Diretor** no primeiro uso: Indústria, "Até 150 km" → "Não foi possível pesquisar na base".
  Registro da API: `57014 canceling statement due to statement timeout` (limite de 8 s do papel `authenticated`).
- **Causa:** a região ia como lista literal de 181 municípios e, sob RLS, o banco não usa índice no `LIKE` (operador não
  "leakproof"): lia a tabela inteira (1,7 GB), 9,8 s para buscar + 5,6 s para contar. Nos testes (50 km, cache quente)
  não aparecia. No Estado inteiro o mesmo acontecia.
- **Correção:** migração `20261117130000_p3_prospect_pesquisa` — função `audita.prospect_search` (SECURITY DEFINER,
  `search_path` vazio, confere `audita.can_operate()` no início; sem acesso para `anon`), um ramo por prefixo de CNAE
  (UNION) lido só no índice novo `cnpj_establishments_busca` (282 MB), região como subconsulta e total junto. O sistema
  passa a chamar a função (`src/lib/prospect/queries.ts`). Commit `8a6d118`.
- **Testes:** PGlite `prospect-p1` 8/8 (novo: filtros, raio, prefixos sobrepostos, entradas inválidas, permissão 42501),
  unitários 17/17, `tsc` e `eslint` sem erros; ambiente de testes, `p1-prospect.spec.ts` **5/5** (novo: indústria em
  150 km e no Estado inteiro, sem erro).
- **Produção:** backup `*_2026-11-17_1512`; P3 aplicada (40 migrações registradas, 35 s com o índice); imagem
  `audita-sistema:20261117-prospect2` (commit `8a6d118`, já com a tela de comunicados da S10) testada na porta 3299 e
  trocada só no `audita-web`. Com o perfil do Diretor, só leitura: Estado inteiro (indústria) 1,9 s, indústria até
  150 km 0,9 s (86.458 empresas), construção até 50 km 1,4 s (9.449). Endereços públicos normais.
- **Para voltar:** `AUDITA_WEB_TAG=20261117-prospect` no `.env` e `docker compose up -d web` (a função e o índice podem ficar).

## S10 — Audita Academy: menu do aluno, Perfil, Histórico, Financeiro e Notificações (17/11/2026)

- **Etapas 5 a 7** (ramo `feat/academy-etapa1-marca`, commits a48721c e 268ef3f): menu do aluno (iniciais, sino e
  barra inferior no celular), Meu Perfil com busca de endereço pelo CEP, Histórico de cursos com PDF, Financeiro com
  comprovante e relatório anual de pagamentos (sem promessa de dedução no IR) e Notificações automáticas com aviso de
  prazo de acesso.
- **Banco:** migração `20261116120000_a5_academy_aluno.sql` (md5 a807daf2e5389a1dd2d0b1d1bafbc271), primeiro no
  desenvolvimento e, em 17/11/2026, na produção (`audita-db`), sozinha: a `20261114120000_p1_prospect.sql` continua
  fora da produção. Cópia antes da mudança: `~/audita/backups/audita-db-antes-a5-20261117.sql.gz` (esquemas `audita` e
  `supabase_migrations`). Conferido: funções novas visíveis na API e negadas para visitante sem login.
- **Testes:** integração 9/9 novos e 30 existentes; 16 telas conferidas com Supabase simulado (computador e iPhone 13).
- **Produção (17/11/2026, com o "Pode publicar" do Diretor):** imagem `audita-aluno:20261117-academy2`, testada antes
  na porta 3498. Só o container `audita-aluno` foi trocado; `audita-web` e `audita-site` sem mudança. Conferido no ar:
  páginas 200, áreas logadas levam ao login, redirecionamentos 301, `/empresa/login`, celular sem rolagem lateral e
  console sem erros.
- **Fica para a próxima publicação do sistema:** a tela `/empresa/treinamentos/comunicados` (está no código, mas a
  imagem do `audita-web` levaria junto a prospecção, ainda não liberada). Envio dos avisos por e-mail: decisão do Diretor.
- **Para voltar:** em `~/audita/audita-sistema`: `cp .env.bak-20261117-academy2 .env && docker compose up -d aluno`. A
  migração só acrescenta colunas opcionais, tabelas e funções; a área do aluno anterior funciona com ela no banco.

## Frente A — melhoria geral do sistema, 1ª entrega (17/11/2026)

- **Pedido do Diretor:** "Sim, comece" (Frente A) e "Siga executando conforme documentado, faça o máximo que puder sem
  mim, depois publique no sistema real para minha validação". Planejamento: `docs/PLANEJAMENTO_MELHORIAS_E_PROSPECT.md` §2.
- **A3 — menu por área** (`src/components/sidebar.tsx`): Início; Comercial (Prospecção, Clientes, Demandas, Orçamentos);
  Operação (Serviços em execução, Treinamentos); Gestão (Caixa, Biblioteca, Configurações). Serviços em execução e Caixa,
  antes só acessíveis por dentro de Demandas e do Início, ganharam item (só administrador, como as telas já exigiam).
  Item ativo = endereço mais específico. Menu compactado: cabe inteiro em 1366×768.
- **A5 — "Meu dia" no Início** (`src/lib/indicators/meu-dia.ts`, `src/components/my-day.tsx`): retornos da prospecção
  atrasados e de hoje, demandas com prazo vencido ou aguardando o cliente há mais de 48 h, propostas emitidas vencidas
  ou a vencer em 7 dias, leads novos da semana; cada linha abre o registro. O Início continua só do administrador
  (o operador segue entrando em Clientes, como no AUDDOC017).
- **A4 — busca global** (`src/components/global-search.tsx`, `src/lib/search/actions.ts`): Ctrl+K, campo no menu e lupa
  no celular; clientes, leads, demandas, orçamentos (código ou cliente) e, para o administrador, Biblioteca e
  Treinamentos. Cada palavra precisa aparecer, em qualquer ordem; consultas pela RLS do usuário.
- **A8 — cadastro pelo CNPJ** (`src/lib/prospect/cnpj-lookup.ts`): botão "Preencher pelo CNPJ" no formulário de
  cliente (pessoa jurídica), pela base pública já carregada (ativas de SP, sem MEI). Preenche razão social, fantasia,
  CNAE, telefone, e-mail e endereço; nada é salvo sem o usuário conferir; fora da base, avisa.
- **A10 — celular:** barra inferior com 4 atalhos do nível do usuário e "Mais" (menu completo), barra superior fixa com
  busca, toques maiores no menu.
- **Sem mudança no banco.**
- **Testes (ambiente de testes):** `tests/e2e/a-frente-a.spec.ts` **3/3** (menu do administrador e do operador, Meu dia,
  busca com Enter e Esc, cadastro pelo CNPJ real e não encontrado, barra inferior, sem rolagem lateral em 6 telas no
  celular, menu inteiro em 1366×768); `i1-acesso` **5/5** (atualizado: lista do menu sem a Comunicação e o link
  duplicado pela barra inferior); `p1-prospect` 5/5; `tsc` e `eslint` sem erros; Vitest 164 passaram, 1 falha antiga
  (`ca12-escopo`, V11). `responsivo.spec.ts` não roda no ambiente de testes (não há cliente cadastrado para abrir a ficha).
- **Defeito achado nos testes e corrigido:** a busca por "AC. GESSO" não achava o lead (pontuação); passou a buscar
  palavra por palavra.
- **Produção (17/11/2026):** backup `*_2026-11-17_1621`; imagem `audita-sistema:20261117-frente-a` (commit `82d42db`),
  testada na porta 3299 e trocada só no `audita-web`; endereços públicos normais, sem erro no registro.
- **Para voltar:** `AUDITA_WEB_TAG=20261117-prospect2` no `.env` de `~/audita/audita-sistema` e `docker compose up -d web`.
- **Falta da Frente A:** A2 (padrão de tabelas com ordenar/filtrar/exportar), A6 (ficha 360° do cliente), A7 (quadro em
  colunas para Demandas e Orçamentos), A9 (formulários), A11 (filtros salvos e exportações) e listas em cartões no celular.

### Frente A — ajuste após validação: "Audita Academy" (17/11/2026, 18h30)

- **Pedido do Diretor:** "Validado, apenas troque o nome "Treinamentos" por "Audita Academy"".
- Menu (Operação), título da tela `/treinamentos` e grupo da busca global passam a se chamar **Audita Academy**
  (o endereço continua `/empresa/treinamentos`). Commit `243a5de`. Sem mudança no banco.
- **Testes (ambiente de testes):** `a-frente-a` + `i1-acesso` **8/8**; `tsc` sem erros.
- **Produção:** cópia de segurança `*_2026-11-17_1830`; imagem `audita-sistema:20261117-academy-menu` pré-testada na
  porta 3299 (login 200, sem erros no log); no ar com `/empresa/login` 200, `/empresa` 307, site 200.
- **Reversão:** `AUDITA_WEB_TAG=20261117-frente-a` no `.env` (cópia `.env.bak-20261117-academy-menu`) e
  `docker compose up -d web`.

## Frente A — 2ª entrega (17/11/2026, 19h15)

- **Pedido do Diretor:** "Sim, siga" (continuar a Frente A).
- **A6 — ficha 360° do cliente** (`src/lib/clients/timeline.ts`, `src/components/client-timeline.tsx`): resumo no topo
  (demandas em aberto, orçamentos/aceitos, serviços ativos só para o administrador, último contato) e aba "Linha do
  tempo" com prospecção, demandas, propostas emitidas/decididas, serviços, OS e caixa, filtro por tipo, pela RLS.
  A aba "Demandas e propostas" passou a listar os orçamentos.
- **A7 — quadro em colunas** (`src/components/board.tsx`) em Demandas (por situação, respeitando o grupo) e Orçamentos
  (por situação; a tela ganhou filtro de situação). Alternância Lista | Quadro.
- **A2/A11 — exportação CSV** (`src/lib/csv.ts`; rotas `/clientes/exportar`, `/demandas/exportar`,
  `/orcamentos/exportar`) com os filtros da tela, ";" + BOM para o Excel, proteção contra fórmula, até 1000 linhas,
  sem valores de preço.
- **A10 — Clientes em cartões no celular.**
- **Correção (anomalia encontrada):** a lista de Orçamentos falhava desde 25/10 (`quote_items(count)` negado pela
  restrição de colunas da seg1, erro 42501). Passou a contar pelos ids. Sem mudança no banco.
- **Testes (ambiente de testes):** `a-frente-a-2` **4/4**, `a-frente-a` **3/3**, `i1-acesso` 5/5, unidade `csv` 5/5;
  unidade geral 99/100 (ca12 já falhava). `i5-precificacao` falha no login por espera de 5 s (mesmo problema já
  corrigido no i1) — pendente ajustar o teste.
- **Produção:** cópia `*_2026-11-17_1915`; imagem `audita-sistema:20261117-frente-a2` pré-testada na porta 3299; no ar
  (healthy, login 200). **Reversão:** `AUDITA_WEB_TAG=20261117-academy-menu` e `docker compose up -d web`.

## PROSPECT — conversão do lead (RP-12), WhatsApp pelo fixo e AUDDOC020 aprovado (17/11/2026, 20h)

- **Pedidos do Diretor:** "Sobre o botão “Tentar no WhatsApp pelo fixo do cadastro” > execute"; "AUDDOC020 aprovado na
  biblioteca"; "Continue executando conforme documentado, faça o máximo que puder sem mim".
- **AUDDOC020 (evidência):** no banco de produção, `AUDDOC020 | Rev.00 | vigente | aprovado 2026-11-17 | emitido
  2026-11-17` (consulta só leitura em `audita.library_revisions`).
- **WhatsApp pelo fixo** (`src/app/(app)/prospeccao/leads/[id]/lead-forms.tsx`): sem celular, aparece "Tentar no
  WhatsApp pelo fixo do cadastro" (link oficial wa.me com a mensagem do modelo), com o aviso de que o próprio WhatsApp
  informa se o número não tiver conta. Continua assistido: quem envia é a pessoa.
- **RP-12 — converter lead em cliente** (`src/lib/prospect/conversion.ts`, `clientes/novo?lead=…`, quadro "Cliente" na
  ficha do lead): formulário de cliente já preenchido pelo lead e pela Receita (contato confirmado tem preferência);
  verificação por CNPJ — se a empresa já é cliente, "Vincular a este cliente" (confere CNPJ igual) em vez de cadastrar
  de novo; ao cadastrar, o lead fica vinculado (`leads.client_id`) e a tela indica "abrir a demanda". O orçamento segue
  o fluxo atual. "Cliente conquistado" manual passa a ser aceito quando o lead já tem cliente.
- **Migração aditiva `20261118120000_p4_prospect_conversao`:** função `audita.leads_follow_quote` (SECURITY DEFINER,
  `search_path = ''`, sem acesso pela API) e gatilho em `audita.quotes`: orçamento emitido → leads ativos do cliente em
  "Proposta enviada" (exceto proposta/cliente/perdido); aceito → "Cliente conquistado". Histórico de etapas registra.
- **Testes (ambiente de testes):** PGlite `prospect-p1` **9/9** (novo: emissão → proposta, perdido continua perdido,
  aceite → cliente, histórico, função fechada à API); e2e `p4-conversao` **1/1**, `p1-prospect` **5/5** (com o botão
  do fixo), `i5-precificacao` **3/3**, `i4-demandas` **2/2**, `a-frente-a` 3/3, `a-frente-a-2` 4/4, `i1-acesso` 5/5;
  unidade 17/18 arquivos (ca12 já falhava).
- **Testes antigos ajustados:** espera do login (30 s, `new RegExp("/empresa/?$")`) em 14 arquivos e espera padrão das
  verificações de 20 s em `playwright.dev-servidor.config.ts` (banco de testes remoto); `i4` usa o campo oculto do
  seletor de cliente atual.
- **Produção:** cópia `*_2026-11-17_2005`; migração aplicada pelo `apply-migrations.sh` (41 registradas, gatilho
  conferido); imagem `audita-sistema:20261117-prospect4` pré-testada na 3299 e no ar (healthy, login 200).
  **Reversão:** `AUDITA_WEB_TAG=20261117-frente-a2` + `docker compose up -d web` (o gatilho só muda etapas; para
  desligá-lo, `drop trigger leads_follow_quote on audita.quotes` com aprovação).

## PROSPECT — resultados da prospecção (RP-13) (17/11/2026, 20h45)

- **Pedido do Diretor:** "Sim, siga" (painel de resultados da prospecção, AUDDOC020 RP-13).
- **Tela "Resultados"** (`/prospeccao/resultados`, nova aba da Prospecção; `src/lib/prospect/results.ts` e cálculo puro em
  `results-calc.ts`): período 7/30/90 dias ou desde o início; indicadores — pesquisas feitas e empresas encontradas
  (soma das pesquisas), leads no funil, qualificados, prioritários, contatos (WhatsApp/ligação/e-mail), respostas,
  reuniões marcadas, propostas e clientes; conversão por etapa (dos leads que entraram no período, quantos chegaram a
  cada etapa); tabelas por nicho e por canal. Mesmas definições das metas da semana do Painel.
- **Exportação CSV** (`/prospeccao/resultados/exportar`): um lead por linha (empresa, CNPJ, município, nicho, etapa,
  nota, faixa, entrada, contatos e respostas no período, último contato, se virou cliente).
- Na produção os dados marcados como teste ficam de fora; consultas pela RLS e em páginas de 1000 linhas (limite da
  API). **Sem mudança no banco.**
- **Testes (ambiente de testes):** unidade `prospect-resultados` **4/4** (indicadores, conversão, nicho, canal, período);
  e2e `p5-resultados` **2/2** (períodos, tabelas, CSV, celular sem rolagem lateral — corrigida a grade que esticava).
- **Produção:** cópia `*_2026-11-17_2044`; imagem `audita-sistema:20261117-prospect5` pré-testada na 3299 e no ar
  (healthy, login 200). **Reversão:** `AUDITA_WEB_TAG=20261117-prospect4` + `docker compose up -d web`.

## Frente A — formulários (A9) e filtros salvos (A11) (17/11/2026, 21h15)

- **Pedido do Diretor:** "Sim, siga executando conforme documentado, faça o máximo que puder sem mim".
- **Máscaras de digitação** (`src/lib/mask.ts`, propriedade `mask` do `Field`): CNPJ (inclusive alfanumérico), CPF,
  telefone fixo/celular (tira o 55), CEP e CNAE — cliente, unidade, contato, autocadastro público, vendas do Academy
  e contato confirmado do lead. Só formata com o cursor no fim; o servidor continua tirando a pontuação.
- **Rascunho automático** (`src/components/form-draft.tsx`) em Novo cliente (inclusive a conversão do lead) e Nova
  demanda: guarda no navegador do aparelho a cada digitação, oferece "Recuperar rascunho"/"Descartar" ao voltar, apaga
  ao enviar, vale 7 dias; não guarda campos ocultos, senhas nem arquivos; não vai ao servidor.
- **Validação mais clara:** com erro do servidor, a tela rola até o primeiro campo com problema e põe o cursor nele
  (cliente, demanda e autocadastro público).
- **Filtros salvos** (`src/components/saved-filters.tsx`) em Clientes, Demandas, Orçamentos e Funil: "+ Salvar este
  filtro" com nome, até 8 por lista, neste aparelho; remover pelo ×. (Exportações já entregues na 2ª entrega.)
- **Sem mudança no banco.**
- **Testes (ambiente de testes):** unidade `mask` **4/4**; e2e `a-frente-a-3` **2/2** (máscaras, rascunho recuperar e
  descartar, foco no CNPJ inválido, filtro salvo e reaberto); regressão `a-frente-a` 3/3, `a-frente-a-2` 4/4,
  `i2-clientes` 1/1 e `i2-1-autocadastro` 1/1 (ajustados para a máscara e para a lista em cartões), `i4` 2/2, `p4` 1/1.
- **Produção:** cópia `*_2026-11-17_2112`; imagem `audita-sistema:20261117-frente-a3` pré-testada na 3299 e no ar
  (healthy). **Reversão:** `AUDITA_WEB_TAG=20261117-prospect5` + `docker compose up -d web`.
- **Novo pedido do Diretor (registrado para a próxima etapa):** "Na maior parte do tempo a prospecção de clientes vai ser
  feita via mobile. Quero adaptação completa do Sistema AUDITA de Operação para o celular, pode ser um layout próprio
  para mobile com navegação de telas pensada para usar no celular, mantendo as funcionalidades, integração com o
  whatsapp, e-mail etc."

## Celular — 1ª entrega: prospecção pensada para o celular e contato à mão (18–19/11/2026)

- **Pedido do Diretor (17/11):** "Na maior parte do tempo a prospecção de clientes vai ser feita via mobile. Quero
  adaptação completa do Sistema AUDITA de Operação para o celular, pode ser um layout próprio para mobile com navegação
  de telas pensada para usar no celular, mantendo as funcionalidades, integração com o whatsapp, e-mail etc."
- **Diagnóstico (capturas 390 px):** funil em colunas inutilizável no celular (uma coluna e meia visíveis); na ficha do
  lead os botões de contato ficavam no meio de uma página longa e cobertos pela barra de atalhos; na pesquisa a barra
  "Enviar ao funil" ficava atrás da barra de atalhos e a caixinha de seleção era pequena; ficha do cliente e demanda
  sem ação direta de WhatsApp, ligação ou e-mail.
- **Funil no celular** (`prospeccao/funil/page.tsx`): faixa de etapas com contagem (começa na primeira etapa em
  andamento) e lista em cartões grandes da etapa escolhida; o quadro em colunas continua no computador.
- **Ficha do lead no celular:** barra fixa "Ações rápidas" acima da barra de atalhos — WhatsApp (ou "pelo fixo"),
  Ligar, E-mail e Registrar (leva ao registro do contato) —, com a mensagem do modelo; ordem própria: Contatar, Cliente,
  Etapa, Contato confirmado, Linha do tempo e, por último, nota e dados da Receita.
- **Pesquisa no celular:** tocar na linha marca a empresa (caixinha maior) e a barra "Enviar ao funil" fica acima dos
  atalhos.
- **Ficha do cliente e demanda** (`src/components/contact-actions.tsx`): WhatsApp (wa.me com saudação), Ligar e E-mail
  (assunto com o cliente/demanda) — no celular em barra fixa (cliente com "+ Demanda"), no computador como botões no
  topo. Contato usado: o principal ativo (ou o do cadastro); na demanda, o contato dela.
- **Sem mudança no banco.**
- **Testes (ambiente de testes):** e2e `p6-celular` **2/2** (funil por etapa, barra acima dos atalhos, links tel:/wa.me,
  Registrar, toque na pesquisa, ações no cliente e na demanda, sem rolagem lateral); regressão `p1-prospect` 5/5,
  `a-frente-a` 3/3, `a-frente-a-2` 4/4, `p4-conversao` 1/1, `i4-demandas` 2/2 (limite do FL-05 aumentado para 240 s:
  o servidor compartilhado está com carga alta, 13–18).
- **Produção:** sem mudança de dados; última cópia `db_2026-11-19_0420` (automática diária); a 1ª tentativa de publicar
  travou no envio e foi interrompida antes de compilar (nada mudou no ar). Imagem `audita-sistema:20261118-celular1`
  pré-testada na 3299 e no ar (healthy). **Reversão:** `AUDITA_WEB_TAG=20261117-frente-a3` + `docker compose up -d web`.
- **Próximo (celular, 2ª entrega):** Início/“Meu dia” com ações de contato, demais telas internas (orçamento,
  serviços, caixa) revisadas uma a uma, e uso como aplicativo (atalho na tela inicial).
- **Complemento (19/11/2026): aplicativo na tela inicial.** `src/app/manifest.ts` (nome "AUDITA — Sistema de
  Operação", abre em tela cheia em `/empresa/`, cor da marca), ícones gerados do logotipo oficial sem alteração
  (`scripts/gerar-icones-app.cjs` → `public/brand/app-icon-192/512.png`, `apple-icon-180.png`), metadados para iPhone
  (tela cheia, ícone) e `viewport-fit=cover` (área segura). O manifesto é público (`/manifest.webmanifest` entrou nos
  caminhos sem login; não tem dados). Teste `p6-celular` **3/3** (manifesto sem login, ícones 200, tela cheia) e
  `i1-acesso` 5/5. Produção: imagem `audita-sistema:20261119-celular2` no ar (healthy; manifesto 200).
  **Reversão:** `AUDITA_WEB_TAG=20261118-celular1`.

## Celular — 2ª entrega: demais telas (19/11/2026)

- **Pedido do Diretor:** "Sim, siga" (adaptação completa ao celular).
- **Diagnóstico (capturas 390 px de 21 telas internas):** nenhuma com rolagem lateral; três com conteúdo cortado ou
  espremido — Caixa (tabela de 9 colunas), Registro de atividades (tabela de 4 colunas com linhas enormes) e Regiões
  (coluna de empresas fora da tela). As demais (Início, Academy, Biblioteca, Configurações, Catálogo, Parâmetros,
  Modelos, Institucional, Guarda, Vendas, Convites, Solicitações, Lista Mestra, Nichos, Nova demanda, Conta, quadros)
  já funcionam bem no celular.
- **Caixa no celular:** um cartão por mês com movimento (saldo do mês, recebido e acumulado; ao tocar, as saídas por
  categoria) e o saldo do ano — mesmos valores do cálculo exato (`monthlyCash`), sem conta nova; a tabela continua no
  computador.
- **Registro de atividades no celular:** um cartão por atividade (ação, data, área e "Ver detalhes").
- **Regiões no celular:** distância embaixo do nome do município e coluna "Empresas" sempre visível.
- **Meu dia (Início):** retornos da prospecção com contato confirmado ganham botões de WhatsApp e ligação com um toque.
- **Sem mudança no banco.**
- **Testes (ambiente de testes):** `p6-celular` **4/4** (novo: caixa em cartões, atividades em lista, regiões cabendo na
  largura); regressão `a-frente-a` 3/3, `i1-acesso` 5/5, `p1-prospect` 5/5, `v1-1-execucao-caixa` 2/2 (o 1º, que
  depende de serviço contratado no ambiente, ficou de fora como antes).
- **Produção:** imagem `audita-sistema:20261119-celular3` pré-testada na 3299 e no ar (healthy). **Reversão:**
  `AUDITA_WEB_TAG=20261119-celular2` + `docker compose up -d web`.

## S11 — Site institucional: página do Audita HUB com os mockups da segunda rodada (19/11/2026)

- **Pedido do Diretor:** atualizar os mockups do HUB no site com o pacote `AuditaHUB/marketing/mockups-2026-11-r2.zip`
  (telas reais do sistema, empresa fictícia Metalúrgica Exemplo, foto institucional da AUDITA).
- **Página `/audita-hub/`:** topo com notebook e celular (fundo transparente) e a frase "Segurança do trabalho que
  funciona no dia a dia."; blocos de Indicadores (tema escuro), PGR elaborado pela AUDITA, divergências com o PGR, EPIs
  e meio ambiente com os painéis recortados das peças 16:9; seção "Feito para quem está na área" com as três peças
  verticais. As capturas do design anterior saíram da página. Imagens `site/public/images/plataformas/hub2-*`
  (nomes novos por causa do cache de 7 dias da Cloudflare).
- **Também:** imagem do HUB na página inicial e imagem de compartilhamento (`hub2-og.jpg`). Página do PRO sem mudança.
- **Testes:** site 48/48 (computador, Pixel 7 e iPhone 13), sem rolagem lateral e sem erros no console.
- **Produção (19/11/2026, com o "Pode publicar" do Diretor):** imagem `audita-site:20261119-hub-r2`, testada antes na
  porta 3499. Só o container `audita-site` foi trocado. Conferido no ar: páginas 200, imagens novas, `og:image`,
  `noindex` mantido, redirecionamentos, `/empresa/login` e console sem erros.
- **Para voltar:** em `~/audita/audita-sistema`: `cp .env.bak-20261119-hub-r2 .env && docker compose up -d site`.
- **Correção (19/11/2026, com o "Pode publicar" do Diretor):** o notebook aparecia cortado em Divergências, EPIs e Meio
  ambiente (nas peças originais ele passa da borda direita). Os painéis foram remontados com a tela da peça dentro da
  moldura completa do notebook; PGR e Indicadores também ficaram com o notebook inteiro. Arquivos `hub2-*-v2.webp`.
  Imagem `audita-site:20261119-hub-r2b`. Para voltar: `cp .env.bak-20261119-hub-r2b .env && docker compose up -d site`.
- **Celular (20/11/2026, com o "Pode publicar" do Diretor):** a página estava muito longa no celular (~17.000 px no
  iPhone 13). Só no celular: recursos, uso em campo e diferenciais deslizam para o lado; destaques em 2 x 2; perfis em
  lista curta; módulos só com o nome; espaçamentos menores (~9.300 px). Computador e página do PRO sem mudança (classe
  `produto--compacto` só no HUB). Imagem `audita-site:20261120-hub-celular` (o primeiro `docker build` falhou sem
  mensagem, provavelmente por concorrer com o build da outra sessão; o segundo passou). Para voltar:
  `cp .env.bak-20261120-hub-celular .env && docker compose up -d site`.

## Prospecção 2.0 — planejamento e decisões da Direção (19/11/2026)

- **Pedido da Direção:** prospecção refinada automaticamente (sem filtrar segmento), grupos por chance de resposta,
  grandes empresas incluídas e muito pequenas fora, número de contato corrigível, mensagem de WhatsApp definida,
  e-mail de apresentação com imagem, envio para vários leads, painel de indicadores, mais rápido e divertido, celular
  primeiro.
- **Planejamento:** `docs/PLANEJAMENTO_PROSPECCAO_V2.md`. Diagnóstico medido na base de produção (só leitura): 35% dos
  telefones e 34% dos e-mails da região se repetem em 5 ou mais CNPJs (contato da contabilidade); porte "Demais" não
  é "grande" (37 mil produtores rurais PF, 8 mil associações, 4 mil condomínios); ME = 45% da região. Lentidão medida
  no ambiente de testes: Pesquisar 7,2–7,4 s; demais telas 2,2–3,5 s; servidor de 4 núcleos dividido com o PRO.
- **Conflitos com o AUDDOC020 Rev.00 apresentados** (regra 1): disparo automático, e-mail pelo Outlook, linha de saída
  (RP-10), público por porte, validação jurídica antes de ampliar contatos e teto de R$ 0.
- **Decisões (respostas na conversa):** ME só com capital social ≥ R$ 100 mil ou filiais; produtor rural PF,
  associações e condomínios fora da lista automática; grandes empresas com prioridade até 150 km; Fila de envio
  assistida no WhatsApp; remetente @audita.seg.br com serviço gratuito para o e-mail; texto do WhatsApp da Direção com
  linha de saída e segmento; autorizado desligar contêineres ociosos.
- **Executado:** desligados `audita-studio`, `audita-meta`, `auditadev-studio` e `auditadev-meta` (projetos
  `supabase-audita` e `supabase-audita-dev`; nada do PRO), com `docker compose stop studio meta` pelo usuário deploy.
  Sistema e site seguem respondendo (login 200, site 200). Para religar: `docker compose start studio meta` na pasta do
  projeto.

## AUDDOC020 Rev.01 (rascunho) e Avaliação de Legítimo Interesse (19/11/2026, 20h20)

- **Pedido do Diretor:** respostas da lista de 19/11 (meta 20/dia útil; conta Brevo separada; até 100 e-mails/dia;
  WhatsApp (15) 99689-1049; grande empresa conforme sugestão; guarda 6 meses; documento para o advogado sem dados
  dele) e "B) Autorizado, execute tudo" / "Execute tudo conforme documentado".
- **AUDDOC020 Rev.01** (`scripts/biblioteca/auddoc020-rev01.ts`, gerada a partir da Rev.00, só com o que mudou):
  escopo (sem disparo de WhatsApp), decisões revisadas (custo, região, público-alvo, WhatsApp com fila assistida,
  e-mail pelo Brevo com limite e validação jurídica, meta, base com capital social), fonte Brevo, RP-02, RP-06
  (chance de resposta e grupos), RP-09, RP-10 (mensagem padrão do Diretor + linha de saída), novos RP-20 a RP-23,
  RNF-P04 (6 meses, descadastro) e RNF-P06 (tempos), controle de revisões. Word abriu sem erro (5 páginas, conferidas
  em imagem). Backup `db_2026-11-19_2016`; registrada como **rascunho** pelo `publicar-revisao.sh` — SHA-256
  `f7634032…a759f9`. A Rev.00 segue vigente até a aprovação do Diretor na Biblioteca.
- **Avaliação de Legítimo Interesse** (`scripts/juridico/avaliacao-legitimo-interesse.ts` →
  `docs/juridico/AUDITA_Avaliacao_Legitimo_Interesse_Prospeccao.docx`, 3 páginas, Word sem erro): contexto, dados,
  teste em 3 etapas, salvaguardas, riscos, 5 pontos para validar, aviso de privacidade da prospecção (anexo) e campo
  de registro da validação, sem identificar o advogado.

## Prospecção 2.0 — Fases 1 e 2: carteira refinada e modo prospecção (19/11/2026, 21h)

- **Pedido do Diretor:** "Execute tudo conforme documentado" (AUDDOC020 Rev.01 em rascunho; decisões de 19/11).
- **Migração aditiva `20261120120000_p5_prospect_carteira`:** `audita.cnpj_companies` (capital social e nº de
  estabelecimentos por CNPJ básico), `audita.prospect_contact_marks` ("é da contabilidade"), `audita.prospect_portfolio`
  (carteira com dados de exibição) e as funções `refresh_prospect_portfolio` (público-alvo da Rev.01, contato
  compartilhado em 5+ CNPJs = contabilidade, nota de chance de resposta, grupos Quentes ≥ 90 / Mornos 80–89 / Frios /
  Precisa de contato, rebaixa em recuperação judicial/falência/liquidação), `prospect_opportunities` e
  `prospect_opportunity_counts` (aplicam na hora: lead/cliente/"não contatar" novos somem; marcação rebaixa). RLS por
  `can_operate`, SECURITY DEFINER com `search_path = ''`, sem tabelas temporárias nem DROP (CA-12).
- **Carga:** `scripts/prospect/cnpj_empresas.py` + `carregar-empresas.sh` (publicação 2026-10 já no servidor):
  3.433.835 empresas com capital social; carteira de **263.095** empresas até 150 km — produção: 29.839 Quentes,
  41.123 Mornos, 93.912 Frios, 98.221 Precisa de contato. Recálculo noturno às 2h30 (crontab do deploy; demais
  tarefas preservadas), 1 min 33 s.
- **Velocidade (produção, como Diretor):** Quentes 11 ms, contagens 0,4 s, grupos grandes 0,3 s (antes: Pesquisa
  7,2 s no ambiente de testes). Primeira versão da leitura levava 3–9 s; corrigido gravando os dados de exibição na
  carteira e trocando verificações linha a linha por junções.
- **Tela Oportunidades** (`/prospeccao/oportunidades`, nova aba): grupos com contagem; uma empresa por vez com nota,
  porte, segmento, município/km, CNPJ, "por que está aqui", contatos com selo "da empresa"/"provável
  contabilidade"; WhatsApp com a **mensagem do Diretor** (segmento + linha de saída), Ligar e E-mail (texto); "Corrigir
  número" (salvo no lead), "É da contabilidade" (vale para todas as empresas), resultado em um toque (inclui no
  funil, registra o contato, agenda o retorno em dias úteis e passa para a próxima), "Pular", "Não é para nós"
  (perdido com motivo). Botões fixos acima da barra de atalhos no celular; fila do grupo ao lado no computador.
- **Barra de progresso** na navegação (`components/nav-progress.tsx`). **Achado:** o `loading.tsx` do Next.js quebrava
  os links de filtro (`?grupo=…`, `?visao=quadro`) quando se chegava à tela por navegação interna — reproduzido e
  descartado; a barra dá o retorno imediato sem esse efeito.
- **Testes:** PGlite `prospect-p5` **4/4**; unidade `prospect-mensagens` **3/3**; e2e `p7-oportunidades` **2/2**
  (celular: grupos chegando pela aba, mensagem no link wa.me, corrigir número, registrar e seguir, pular, descartar;
  computador: fila); regressão `p1` 5/5, `p4` 1/1, `p6` 4/4, `a-frente-a` 3/3, `a-frente-a-2` 4/4; `ca12` só com a
  falha antiga do teste do site (outra frente).
- **Produção:** cópia `db_2026-11-19_2102`; migração pelo `apply-migrations.sh` (42 registradas); imagem
  `audita-sistema:20261119-prospeccao2` pré-testada na 3299 e no ar (healthy). **Reversão:**
  `AUDITA_WEB_TAG=20261119-celular3` + `docker compose up -d web` (as tabelas novas ficam sem uso).

## Prospecção 2.0 — Fase 4 (painel, meta e comemorações) e e-mail de apresentação (19/11/2026, 22h)

- **Fase 4 (RP-23):** Painel da Prospecção com **"Meta de hoje"** (contatos do usuário no dia / 20 por dia útil,
  barra de progresso, sequência de dias úteis com a meta, dias da semana cumpridos, atalho "Contatar os Quentes" e
  retornos do dia) — cálculo puro em `src/lib/prospect/goal-calc.ts` (fim de semana não quebra a sequência). No modo
  prospecção, cada registro informa "N de 20 hoje" e comemora reunião marcada, interesse e meta batida. O lead criado
  pelo modo prospecção guarda o grupo e a nota da carteira (`score_detail.portfolio`); a tela Resultados ganhou
  **"Chance estimada × resposta real"** por grupo (base da recalibração dos pesos com ~30 leads por grupo).
- **E-mail de apresentação (rascunho para aprovação):** `src/lib/prospect/email-template.ts` — HTML em tabelas
  (Outlook, Gmail, celular), logotipo, foto aprovada do site (técnico da AUDITA em inspeção, convertida para JPG),
  slogan e resumos das famílias de serviço já aprovados no site, mensagem do Diretor com segmento e empresa, botões
  "Conversar pelo WhatsApp" e "Conhecer a AUDITA", rodapé com saída, descadastro e privacidade; versão em texto.
  Prévia: `docs/prospeccao/email-apresentacao-previa.html` (gerada por `scripts/prospect/email-previa.ts`).
  Imagens públicas em `audita.seg.br/empresa/brand/email/`. Passo a passo da conta Brevo separada:
  `docs/prospeccao/PASSO_A_PASSO_BREVO.md`.
- **Testes:** unidade `prospect-meta` 2/2, `prospect-resultados` 5/5, `prospect-email` 3/3; e2e `p7-oportunidades`
  2/2 (agora com Meta de hoje e chance × real), `p5-resultados` 2/2, `p1-prospect` 5/5.
- **Produção:** imagens `audita-sistema:20261119-prospeccao3` (Fase 4) e `20261119-prospeccao4` (e-mail) pré-testadas
  e no ar (healthy; imagens do e-mail 200). **Reversão:** `AUDITA_WEB_TAG=20261119-prospeccao2`.
- **Pendências da Direção:** aprovar o AUDDOC020 Rev.01 na Biblioteca; aprovar o e-mail de apresentação; criar a conta
  Brevo da prospecção (passo a passo); informar a data da validação jurídica. **Próximo (técnico):** envio do e-mail pelo
  sistema (tela de integração para a chave, descadastro por link → "não contatar", limite diário com aquecimento e
  pausa por devolução, lote bloqueado até a validação jurídica).

## Prospecção 2.0 — envio do e-mail de apresentação pelo sistema (20/11/2026, 0h30)

- **Decisões do Diretor (19/11):** "Aprovo o e-mail" (modelo `src/lib/prospect/email-template.ts`, prévia
  `docs/prospeccao/email-apresentacao-previa.html`); autorizada a **3ª função pública** `prospect_unsubscribe`
  (descadastro), registrada como exceção na regra 4 do CLAUDE.md.
- **Migração aditiva `20261121120000_p6_prospect_email`:** `prospect_email_config` (linha única; só administrador;
  remetente @audita.seg.br, "responder para", chave **cifrada**, limites 30→100, data da validação jurídica),
  `prospect_email_sends` (registro imutável; só "enviado → devolvido" pela função própria, por sinal da transação),
  `prospect_email_quota` (aquecimento +5 por dia útil desde o 1º envio real, pausa com devolução > 3% em ≥ 20
  envios), `prospect_email_sender` (entrega a chave só cifrada), `prospect_unsubscribe` (anon: põe CNPJ e e-mail em
  "não contatar", não devolve dados) e `prospect_email_mark_bounced`.
- **Servidor:** `src/lib/secret-box.ts` (AES-256-GCM com `AUDITA_SECRETS_KEY`, gerada direto no `web.env` do servidor e
  no `.env.dev-servidor`, sem exibição); `src/lib/prospect/email-send.ts` (API v3 do Brevo, `List-Unsubscribe`,
  sincronização de devoluções antes do lote; **fora da produção só simula**).
- **Telas:** Configurações → **E-mail da prospecção** (situação, enviados/limite/devoluções de hoje); no cartão
  **"Enviar e-mail"** quando configurado (registra o contato e agenda o retorno); **E-mail em lote** nas Oportunidades
  (bloqueado com o motivo até a validação jurídica); página pública **/descadastro** com confirmação em um toque (à
  prova de leitores automáticos de link).
- **Testes:** PGlite `prospect-p6` **4/4**; unidade `secret-box` **3/3**; e2e `p8-email` **4/4** (chave nunca volta à
  tela, limite > 100 recusado, envio individual simulado, lote bloqueado e depois liberado, descadastro); regressão
  `p7` 2/2, `p6` 4/4, `a-frente-a` 3/3, `i1` 5/5; unidade 22/23 (só a falha antiga do teste do site).
- **Produção:** cópia `db_2026-11-20_0016`; migração (43 registradas); imagem `audita-sistema:20261120-prospeccao5`
  pré-testada (chave presente no contêiner) e no ar (healthy; /descadastro 200). **Reversão:**
  `AUDITA_WEB_TAG=20261119-prospeccao4` (as tabelas novas ficam sem uso).
- **Pendente da Direção:** conta Brevo da prospecção e chave na tela (passo a passo atualizado); data da validação
  jurídica; aprovação do AUDDOC020 Rev.01.

## 20/11/2026 — Conta Brevo da prospecção configurada e validação jurídica registrada

- **Diretor:** criou a conta Brevo separada, autenticou `audita.seg.br` (só o `brevo-code` novo no Cloudflare; SPF,
  DKIM e DMARC já existentes mantidos), gerou chave de API **restrita** (só "E-mails transacionais"; vence em
  20/11/2027 ou após 90 dias sem uso) e salvou em Configurações → E-mail da prospecção.
- **Validação jurídica:** o Diretor confirmou em 20/11/2026 que o advogado validou a Avaliação de Legítimo Interesse
  (dados do advogado não registrados, por decisão do Diretor). Data registrada na tela: 20/11/2026 ⇒ envio em lote
  liberado.
- **Conferência no servidor (sem exibir a chave e sem enviar e-mail):** configuração presente (remetente
  `prospeccao@audita.seg.br`, responder para `engenharia.audita@outlook.com`, limites 30→100); a chave foi decifrada
  com `AUDITA_SECRETS_KEY` dentro do contêiner `audita-web`, tem o formato `xkeysib-` e a leitura de eventos
  transacionais do Brevo respondeu **200 OK**. Script temporário removido do servidor. Nenhum envio registrado ainda.
- **Teste real (20/11, com autorização do Diretor):** script `scripts/prospect/email-teste-payload.ts` monta o e-mail
  aprovado marcado **[TESTE]** (empresa fictícia "Empresa de Teste", descadastro com código inexistente); envio feito
  dentro do contêiner `audita-web`, chave decifrada só ali, para engenharia.audita@outlook.com, sem registro em
  `prospect_email_sends` (não é prospecção). Resultado: Brevo **201** com o remetente `prospeccao@audita.seg.br`
  (também com `contato@` e com o remetente outlook). As recusas "valid sender email required" vistas antes eram
  **erro do script de teste** (o "|" do nome do remetente era usado como separador), não do Brevo nem do sistema;
  corrigido. O remetente foi trocado para `contato@` e devolvido a `prospeccao@` no mesmo dia.
- **Entrega:** os testes chegaram no **lixo eletrônico** do Outlook, sem "via brevosend" (assinatura DKIM do domínio
  alinhada). Causa provável: conta nova no IP compartilhado do plano gratuito, domínio sem histórico de envio e e-mail
  enviado para o próprio endereço. Acompanhar com os primeiros envios reais (aquecimento 30→100).

## 20/11/2026 — Biblioteca: rascunhos visíveis e aviso da lista mestra só com pendência (pedido do Diretor)

- **Problema relatado:** o painel alertava "1 documento da biblioteca em rascunho", mas a Biblioteca não mostrava nada
  (a lista exibe a revisão vigente; o rascunho era o AUDDOC020 Rev.01, visível só dentro do documento). E o aviso
  "Lista Mestra… Rev.02 vigente, igual ao catálogo" ficava sempre no topo, sem nada a fazer.
- **Correção:** Biblioteca com o bloco **"Aguardando sua aprovação"** (link direto a cada documento com revisão em
  rascunho), selo "Rev.NN em rascunho" na lista e filtro `?rascunho=1`; o alerta do painel leva ao documento quando há
  um só rascunho, ou à lista filtrada quando há vários. O aviso da lista mestra só aparece quando o catálogo mudou ou
  ela ainda não foi publicada (a lista continua em Biblioteca → AUDDOC019 e em /biblioteca/lista-mestra).
- **Testes:** e2e novo `p9-biblioteca-rascunho` **1/1** (cria documento fictício [TESTE] com Rev.00 em rascunho; bloco,
  link, filtro, alerta do painel e celular 375 px sem rolagem). Tipos e lint ok. Os testes antigos `i7-biblioteca`
  dependem do acervo oficial, que **não existe no banco de testes da VPS** (0 documentos), e `i8-indicadores` fixa
  "mês anterior = setembro" — falhas antigas de ambiente/data, não desta mudança.
- **Produção:** cópia `db_2026-11-20_1245`; imagem `audita-sistema:20261120-biblioteca1` pré-testada (3299: login 200,
  biblioteca 307 sem sessão, descadastro 200) e no ar (healthy). Reversão: `AUDITA_WEB_TAG=20261120-prospeccao5`.
- **Observação para o Diretor:** o AUDDOC004 Rev.01 tem data de aprovação **05/11/2000** registrada (provável 2026).
  Revisão publicada é imutável (regra 5): corrigir só com decisão do Diretor.
- **E-mail de teste** enviado também a viniciusrp158@hotmail.com (pedido do Diretor), remetente prospeccao@ (Brevo 201).

## 20/11/2026 — Correção da data de aprovação do AUDDOC004 Rev.01 (autorizada pelo Diretor)

- **Decisão do Diretor (20/11):** "Sim, é 05/11/2026". A data registrada no cadastro da revisão era 05/11/2000 (erro
  de digitação); o arquivo da revisão já trazia 05/11/2026 (`scripts/biblioteca/auddoc004-rev01.cjs`). Arquivo,
  SHA-256, situação e demais dados da revisão **não foram alterados**.
- **Como:** cópia `db_2026-11-20_1314`; numa única transação, suspensa só a trava `library_revisions_before_write`,
  atualizado apenas `approved_on` (condicionado ao valor antigo) e reativada a trava. Trilha de auditoria ativa:
  registro 10335 `approved_on: 2000-11-05 → 2026-11-05`. As três travas da tabela conferidas como ativas depois.

## S12 — Site institucional: liberado aos buscadores, SEO, cache e Clarity preparado (24/11/2026)

- **Pedido do Diretor:** site no Google, cache para visitas repetidas, SEO, Microsoft Clarity e plano de artigos.
- **Trava dos buscadores retirada** (autorizada com "Pode publicar"): `robots.txt` aberto, com as áreas com login fora
  (`/empresa/` e telas do aluno da Academy) e o endereço do sitemap; `index, follow`; sem `X-Robots-Tag` no Nginx do
  site. O login do sistema continua com `noindex` (vem do próprio sistema).
- **SEO:** títulos e descrições com os termos buscados e a cidade (home: "AUDITA | Segurança do Trabalho, Meio Ambiente
  e SGI em Sorocaba/SP"); `WebSite` nos dados estruturados; sitemap com data e as páginas públicas da Academy (14
  endereços).
- **Cache:** logos e telas (nome novo a cada troca) 30 dias; fotos 1 dia com `stale-while-revalidate` de 7 dias; páginas
  continuam `no-cache` (uma página antiga guardada apontaria para arquivos de código que somem na publicação seguinte);
  código em `/_next/static` segue com 1 ano.
- **Microsoft Clarity:** pronto e desligado (`CLARITY_ID` vazio em `site/src/content/empresa.ts`). Só carrega depois do
  aceite do visitante; a política de privacidade muda sozinha quando ligar. Falta o Diretor criar o projeto e passar o código.
- **Plano de artigos:** https://claude.ai/artifact/BwcnnVDE24x7VvqEHNWP1u (2 por semana, ter e qui 8h, 24 temas; depende
  de aprovação).
- **Testes:** site 48/48; aviso do Clarity conferido com código falso (nada carrega antes da escolha).
- **Produção:** imagem `audita-site:20261124-buscadores`, testada antes na porta 3499; só o container `audita-site`.
  Conferido no ar: robots, cabeçalhos, título, sitemap, cache e páginas 200.
- **Falta (Diretor):** Google Search Console (registro TXT na Cloudflare), Perfil da Empresa no Google e projeto no Clarity.
- **Para voltar:** em `~/audita/audita-sistema`: `cp .env.bak-20261124-buscadores .env && docker compose up -d site`.

## S13 — Site: seção Artigos no ar, Clarity ligado e publicação automática agendada (24/11/2026)

- **Autorizado pelo Diretor** ("Pode publicar") depois de revisar os dois primeiros artigos. Regras acrescentadas por ele,
  agora no plano e na tarefa: legislação vigente sempre conferida antes de escrever (data visível no artigo), artigos com
  fotos e figuras (etapas, linha do tempo, números) e sem grandes espaços vazios (coluna lateral no computador).
- **Artigos:** seção `/artigos/` (menu "A AUDITA" e rodapé). "PGR: o que é, quem precisa e o que deve conter" entra em
  08/12/2026 e "Riscos psicossociais na NR-1" em 10/12/2026; até lá aparecem em "Em breve" (cartões com foto, sem link),
  sem página própria e fora do sitemap. Artigo com data futura só vai ao ar num build feito a partir da data.
- **Microsoft Clarity ligado:** projeto `zimezvxjn1` ("AUDITA | SSMA & SGI"). O script só carrega depois do "Aceitar" no
  aviso; a política de privacidade passou a citar o Clarity. Conferido: nada carrega antes da escolha.
- **Publicação automática:** tarefa agendada `artigos-site-audita` no aplicativo do Claude deste computador (ter e qui,
  8h; começa em 08/12). Cada execução escreve o próximo artigo da pauta com uma semana de folga, confere as regras, monta,
  testa, tira capturas, publica só o `audita-site` e registra aqui. Scripts em `deploy/vps/site/artigos/`
  (`publicar-site.sh`, `servidor-local.cjs`, `capturas.cjs`). O computador precisa estar ligado e com o aplicativo aberto.
- **Testes:** site 51/51 (computador, Pixel 7, iPhone 13).
- **Produção:** imagem `audita-site:20261124-artigos2`, testada antes na porta 3499. O build do site na VPS falhou duas
  vezes no `next/font` (download das fontes do Google); na repetição passou. O script de publicação tenta 3 vezes.
- **Para voltar:** em `~/audita/audita-sistema`: `cp .env.bak-20261124-artigos2 .env && docker compose up -d site`.

## Artigos — 09/12/2026 (publicação automática)

- **Publicado hoje:** [PGR: o que é, quem precisa e o que deve conter](https://audita.seg.br/artigos/pgr-o-que-e-quem-precisa-e-o-que-deve-conter/)
  (data da pauta 08/12; a execução de terça não rodou, então ele entrou nesta, de quarta). Está no sitemap.
- **Agendado:** "Ficha de EPI: como registrar a entrega e a ciência do trabalhador", para 15/12/2026 (aparece em
  "Em breve" até lá). "Riscos psicossociais na NR-1" continua agendado para 10/12/2026.
- **Fontes conferidas em 09/12/2026:** NR-6 atualizada (redação da Portaria MTP nº 2.175/2022, alterada pelas Portarias
  MTP nº 4.219/2022 e MTE nº 57/2025; PDF `nr-06-atualizada-2025-ii.pdf` do gov.br, itens 6.5.1, 6.5.1.1, 6.5.1.2,
  6.5.2.1, 6.6.1, 6.7.2 e 6.9.3), NR-1 (itens 1.4.1 e 1.6) e CLT (arts. 158 e 166, Planalto).
- **Testes:** site 51/51; capturas em `_capturas_artigos/2026-12-09` (computador 1440 e iPhone 13, sem rolagem lateral).
  As fotos mais abaixo saem em branco na captura por causa do carregamento adiado (`loading="lazy"`); no site elas carregam.
  Com um só artigo publicado, a lista tem metade da largura vazia no computador; isso se resolve com o segundo artigo, em 10/12.
- **Produção:** imagem `audita-site:20261209-artigo` (só o container `audita-site`), testada na porta 3499.
- **Para voltar:** em `~/audita/audita-sistema`: `cp .env.bak-20261209-artigo .env && docker compose up -d site`.

## Artigos — 20/12/2026 (publicação automática)

- **Publicado hoje:** [Ficha de EPI: como registrar a entrega e a ciência do trabalhador](https://audita.seg.br/artigos/ficha-de-epi-como-registrar-a-entrega-e-a-ciencia-do-trabalhador/)
  (data da pauta 15/12; as execuções de 15/12 e 17/12 não rodaram, então ele entrou nesta, de domingo, 20/12). Está no sitemap.
- **Não escrito:** "CA do EPI vencido: o que fazer" (pauta de 17/12). A data já passou e a tarefa só escreve datas futuras;
  falta o Diretor decidir se ele entra mais tarde ou sai da pauta.
- **Agendado:** "Ordem de serviço de segurança do trabalho: o que é e como fazer", para 22/12/2026 (aparece em "Em breve").
- **Fontes conferidas em 20/12/2026:** NR-1 atualizada (PDF `nr-01-atualizada-2025-i-3.pdf` do gov.br, última alteração
  pela Portaria MTE nº 765/2025; nenhuma portaria de 2026 altera a NR-1, conforme a página da NR-1 e a lista de portarias
  de 2026), itens 1.4.1 "c" e "g", 1.4.2, 1.4.2.1, 1.4.3, 1.4.4, 1.4.4.1, 1.6.2, 1.6.4, 1.6.5, 1.7.1.2.3, 1.8.5 e a
  definição de ordem de serviço do Anexo I; CLT arts. 157 e 158 (Planalto).
- **Testes:** site 51/51; capturas em `_capturas_artigos/2026-12-20` e do artigo agendado em
  `_capturas_artigos/2026-12-20-rascunho` (computador 1440 e iPhone 13, sem rolagem lateral).
- **Produção:** imagem `audita-site:20261220-artigo` (só o container `audita-site`), testada na porta privada.
- **Para voltar:** em `~/audita/audita-sistema`: `cp .env.bak-20261220-artigo .env && docker compose up -d site`.

## Artigos — 23/12/2026 (publicação automática)

- **Publicados hoje:** [Ordem de serviço de segurança do trabalho: o que é e como fazer](https://audita.seg.br/artigos/ordem-de-servico-de-seguranca-do-trabalho-o-que-e-e-como-fazer/)
  (pauta de 22/12; a execução de terça só rodou na quarta, 23/12, às 21h40) e
  [Inspeção de segurança: checklist para pequenas empresas](https://audita.seg.br/artigos/inspecao-de-seguranca-checklist-para-pequenas-empresas/)
  (pauta de 24/12, escrito nesta execução). Os dois estão no sitemap.
- **Por que o de 24/12 já entrou:** o site compara a data do artigo com a data do build em UTC
  (`new Date().toISOString()` em `site/src/lib/artigos.ts`). O build foi feito às 21h45 de Brasília, já 24/12 em UTC,
  então o artigo entrou cerca de 2h15 antes da meia-noite de Brasília. Fica a decisão do Diretor se o corte deve passar ao horário de Brasília.
- **Agendado:** nenhum. O próximo da pauta é "CIPA: quando a empresa precisa e como organizar as reuniões" (29/12), a escrever na próxima execução.
  "CA do EPI vencido" (pauta de 17/12) continua sem ser escrito, aguardando decisão do Diretor.
- **Fontes conferidas em 23/12/2026:** NR-1 atualizada (PDF `nr-01-atualizada-2025-i-3.pdf` do gov.br; última alteração pela
  Portaria MTE nº 765/2025, capítulo 1.5 em vigor desde 26/05/2026; nenhuma portaria de 2026 na página da NR-1), itens 1.4.1 "g",
  1.5.3.2, 1.5.4.2, 1.5.4.4.6, 1.5.4.4.6.1, 1.5.5.2.2, 1.5.5.3.1, 1.5.5.3.2, 1.5.5.3.2.1 e 1.8.5; NR-5 (PDF `NR05atualizada2023.pdf`,
  última alteração pela Portaria MTP nº 4.219/2022), itens 5.3.1 "c" e 5.3.3.
- **Testes:** site 51/51; capturas em `_capturas_artigos/2026-12-23` (computador 1440 e iPhone 13, sem rolagem lateral).
- **Produção:** imagem `audita-site:20261223-artigo` (só o container `audita-site`), testada na porta privada.
- **Para voltar:** em `~/audita/audita-sistema`: `cp .env.bak-20261223-artigo .env && docker compose up -d site`.

## Artigos — 24/12/2026 (publicação automática)

- **No ar hoje:** [Inspeção de segurança: checklist para pequenas empresas](https://audita.seg.br/artigos/inspecao-de-seguranca-checklist-para-pequenas-empresas/)
  (pauta de 24/12; já tinha entrado na execução de 23/12, ver acima). Continua no sitemap.
- **Agendado:** "CIPA: quando a empresa precisa e como organizar as reuniões", para 29/12/2026 (aparece em "Em breve").
  Capa IMG-14; fotos no texto img-09 e img-10; figuras `:::numeros` e `:::linha-do-tempo` (prazos da eleição).
  "CA do EPI vencido" (pauta de 17/12) continua sem ser escrito, aguardando decisão do Diretor.
- **Fontes conferidas em 24/12/2026:** NR-5 (PDF `NR05atualizada2023.pdf` do gov.br, última alteração pela Portaria MTP
  nº 4.219/2022), itens 5.2.1, 5.3.1 a 5.3.2, 5.4.1 a 5.4.14, 5.5.1 a 5.5.4, 5.6.1 a 5.6.8, 5.7.1 a 5.7.4.5, 5.9.2 e
  Quadro I; Portaria MTP nº 4.219/2022 (PDF do gov.br); lista de portarias de SST de 2026 do gov.br, sem nenhuma alteração da NR-5.
- **Testes:** site 51/51; capturas em `_capturas_artigos/2026-12-24` e do artigo agendado em
  `_capturas_artigos/2026-12-24-rascunho` (computador 1440 e iPhone 13, sem rolagem lateral). Com um só artigo em
  "Em breve", o card ocupa metade da largura no computador.
- **Produção:** imagem `audita-site:20261224-artigo` (só o container `audita-site`), testada na porta privada.
- **Para voltar:** em `~/audita/audita-sistema`: `cp .env.bak-20261224-artigo .env && docker compose up -d site`.

## Artigos — 25/12/2026 (publicação automática)

- **No ar hoje:** nenhum artigo novo (não há data da pauta em 25/12). Seguem no ar os 5 já publicados, o mais recente
  [Inspeção de segurança: checklist para pequenas empresas](https://audita.seg.br/artigos/inspecao-de-seguranca-checklist-para-pequenas-empresas/) (24/12).
  A publicação de hoje só acrescentou o novo agendado em "Em breve".
- **Agendado:** "Brigada de emergência: como organizar e manter em dia", para 31/12/2026 (aparece em "Em breve"; "CIPA" segue para 29/12).
  Capa IMG-12; foto no texto img-20; figuras `:::numeros` e `:::etapas` (implantação pelo Anexo D da IT 17). As tabelas ficaram
  com 3 colunas porque a de 5 colunas ficava espremida no iPhone. "CA do EPI vencido" (pauta de 17/12) continua aguardando decisão do Diretor.
- **Fontes conferidas em 25/12/2026:** IT 17 – Brigada de incêndio do CBPMESP, **atualizada pela Portaria CCB-021/812/2026 (DOE de
  07/12/2026)**, lida no PDF oficial da consulta de legislação em vigor (itens 2.1, 4.1 a 4.10, Tabelas A.1 e B.2, notas e Anexo D);
  comparada com a IT 17/2025: composição, cargas horárias, validade de 1 ano do atestado, reuniões mensais e simulado anual não mudaram.
  Decreto SP nº 69.118/2024 (ALESP); NR-23 (PDF `nr-23-atualizada-2022.pdf`, Portaria MTP nº 2.769/2022, itens 23.3.1 a 23.3.5);
  NR-1 (PDF `nr-01-atualizada-2025-i-3.pdf`, itens 1.5.6.1 a 1.5.6.3.1); lista de portarias de SST de 2026, sem alteração da NR-1 nem da NR-23.
- **Testes:** site 51/51; capturas em `_capturas_artigos/2026-12-25` e do agendado em `_capturas_artigos/2026-12-25-rascunho`
  (computador 1440 e iPhone 13, sem rolagem lateral).
- **Produção:** imagem `audita-site:20261225-artigo` (só o container `audita-site`), testada na porta privada; `/artigos/` e o sitemap conferidos (200).
- **Para voltar:** em `~/audita/audita-sistema`: `cp .env.bak-20261225-artigo .env && docker compose up -d site`.

## V2 — App no celular, ondas 1 e 2 (25/12/2026, ramo `feat/v2-app-visual`, aguardando validação do Diretor)

**Pedido do Diretor:** uso quase só pelo iPhone, imersão no estilo de apps de viagem (Skyscanner como referência, sem
copiar), telas diretas, notificação das 8h que abre a lista do dia. Espec.: `docs/ESPEC_APP_CELULAR_E_ROBOS.md`.

Entregue:
- **Onda 1 (visual):** tema Automático/Claro/Escuro sem piscar (Automático = nulo em `app_users.theme`, sem migração);
  barra inferior flutuante Início · Hoje · Prospectar · Perfil (operador: Clientes no lugar do Início); Início com
  círculos, carrossel e "Continue de onde parou" (só no aparelho); indicadores em `/indicadores`; Perfil em cartões com
  todos os módulos; revisão de todas as telas a 390 px (tabelas viram cartões, botão principal flutuante, cabeçalhos curtos).
- **Onda 2 (com o R1 dos robôs, `feat/r1-robos` juntado):** `/hoje` com `getHoje()` — anel x de 20, "Por onde
  começar", contato a contato (Abrir WhatsApp com a mensagem pronta e resultado em 1 toque), retornos, "Precisa de
  você" (aprovar texto ou pedir ajuste com observação obrigatória, lembrete feito, aviso visto), demandas e propostas
  (até 3 por bloco), rodapé dos robôs só para admin; selo da aba com `getHojeSelo()`; `clearBadge` ao abrir o Hoje;
  service worker registrado na casca sem pedir permissão; Perfil com "Notificações neste aparelho" no topo.
  `/hoje/exemplo`: dados fictícios [TESTE], só fora da produção e só admin, nada gravado.
- Nenhuma regra de permissão ou de negócio alterada; `NAV_ROLES` só ganhou `/hoje` (admin, operador) e `/indicadores` (admin).

Testes (25/12/2026): typecheck e build OK; `eslint src tests` 0 erros; unitários 184/185 (a falha é antiga:
`ca12-escopo` aponta `tests/e2e-site/site.spec.ts`, não alterado); e2e no ambiente de TESTES: `v2-celular` 4/4,
`v2-hoje` 6/6, A frente A, I1, I2, I4, I8, P1, P5, P6, P7, P9, V1.1, responsivo (360 e 768) e erro de conexão passando.
Falhas do ambiente de testes, não do V2: I7 (acervo oficial AUDDOC010/011 e M01 não carregado lá) e I9.1 (o admin de
teste não é usuário mestre lá). A migração R1 ainda não está aplicada no ambiente de testes, por isso a fila e a
aprovação reais foram testadas pela página de exemplo. Capturas em `_telas_v2/` (fora do Git).

## AUDDOC020 Rev.02 (rascunho) — robôs da prospecção, rotina do Diretor e tráfego pago (25/12/2026)

- **Decisões do Diretor (25/12/2026):** prospecção diária com 20 contatos por dia útil preparados por robô no servidor,
  só de empresas que publicam o WhatsApp no próprio site (com a evidência guardada), envio assistido pelo app, sem
  disparo automático de WhatsApp e sem verificadores de número; cadência de 3 e-mails pelo Brevo (2º, 7º e 14º dia),
  só para domínio próprio, com descadastro, limite diário e pausa por devolução, textos só depois da aprovação no app;
  oferta de entrada (diagnóstico gratuito de 30 min: NR-1 com riscos psicossociais, PGR e treinamentos obrigatórios;
  os treinamentos são a primeira venda); 1 h por dia de vendas e notificação às 8h que abre a tela Hoje; guardião dos
  robôs; tráfego pago com teto de R$ 80/mês a partir de fevereiro de 2027, teste de 3 meses e robô dedicado
  (detalhamento em fevereiro); parcerias só em estudo; robôs no servidor atual, sem custo adicional.
- **Por que Rev.02, e não um novo rascunho da Rev.01:** na Biblioteca o arquivo de uma revisão é permanente (trava
  `library_revisions_before_write`) e o número não se repete (`unique (document_id, revision)`, inclusive para
  revisão cancelada). Um rascunho pode ser cancelado (`cancel_library_revision`; o registro e o arquivo ficam), mas
  não substituído. Caminho adotado: Rev.02 gerada a partir da Rev.01, com todo o conteúdo dela; cancelar o rascunho da
  Rev.01 (com o OK do Diretor) e aprovar só a Rev.02. A publicação não confere a ordem das revisões: aprovar a Rev.01
  depois da Rev.02 tornaria a Rev.01 vigente.
- **AUDDOC020 Rev.02** (`scripts/biblioteca/auddoc020-rev02.ts`, mesmo gerador de Word das revisões anteriores; a
  diferença para o script da Rev.01 se limita às decisões acima): escopo; seção 2 (custo, WhatsApp, e-mail, meta e 7
  temas novos); fonte "Site da própria empresa"; Brevo com a cadência; RP-24 a RP-27; RNF-P03 e novo RNF-P07; controle
  de revisões (Rev.01 como rascunho não aprovado, incorporado à Rev.02).
- **Conferência:** o Word abriu o arquivo sem erro (6 páginas, 6 tabelas); texto extraído sem caracteres quebrados,
  com as 7 seções, cabeçalho e rodapé na Rev.02; prévia em PDF e as 6 páginas conferidas em imagem. Cosmético: o
  título "7. Controle de revisões" fica no fim da página 5 e a tabela na 6 (o gerador não prende o título à tabela).
  SHA-256 do arquivo gerado: `9e90067c…dacbed`.
- **Registro na Biblioteca (25/12/2026, 18h20):** backup completo antes (`audita-sistema-backup`, arquivos de
  `2026-12-25_1816`, gzip do banco íntegro; a limpeza dos backups antigos avisou falta de permissão na pasta `/root`, sem
  efeito no backup: na próxima vez, rodar a partir de `/tmp`), depois `publicar-revisao.sh rascunho AUDDOC020 Rev.02`:
  envio ao Storage 200 e revisão registrada como rascunho, SHA-256 `9e90067c…dacbed` igual ao conferido. Situação no
  banco: Rev.00 vigente, Rev.01 rascunho, Rev.02 rascunho. Falta o Diretor cancelar o rascunho da Rev.01 e aprovar a
  Rev.02 na Biblioteca; a Rev.00 continua vigente até lá.

## 26/12/2026 — Publicação do V2 (app no celular) e dos robôs R1 na produção

- **Auditoria independente:** R1 bloqueado na primeira passada (mesma empresa repetida na fila: matriz e filiais;
  resumo das 8h podendo ficar sem push; silêncio 20h–7h só na criação). Corrigido (`3d93ba1`, `af944a0`, `bcd77b6`) e
  reauditado: **aprovado**. V2: **liberado com ressalvas**; ressalvas corrigidas (`444fe71`: `/hoje/exemplo` só com
  `NEXT_PUBLIC_APP_ENV=desenvolvimento`, um número só no topo do Hoje, contraste `--color-soft`, logo em placa,
  "Só a diretoria aprova").
- **Decisão do Diretor (26/12, no chat):** os resumos das 8h e da semana vão **só para ele** (usuário mestre); os alertas
  do guardião vão para mestre e comestre (`5eb7ebe`).
- **Ambiente de testes (auditadev):** migração `20261226120000_r1_robos_celular` aplicada; textos propostos carregados
  ("aguardando aprovação"); robô `audita-robos:20261226-r1dev` rodado avulso: guardião ok, pesquisador lendo sites,
  fila montada com relógio de teste (dia útil), resumo sem destinatário (o banco de testes não tem usuário mestre —
  esperado).
- **Problema achado no teste real e corrigido:** a consulta `robo_candidatos_pesquisa` levava minutos com a carteira
  completa (o planejador recalculava a contagem de domínios para cada candidato). Migração nova
  `20261226140000_r1_pesquisa_rapida` (só substitui o corpo da função, mesma assinatura e regras; CTEs materializadas):
  6 s no banco de testes e ~15 s na produção. Testes de integração R1 19/19 depois da mudança.
- **Testes do ramo final** (`feat/v2-app-visual`, com o develop juntado): typecheck ok; unitários 186/187 (a falha é a
  antiga `ca12-escopo`, de `tests/e2e-site/site.spec.ts`, fora desta entrega); integração R1 + prospecção ok; e2e do V2
  no ambiente de testes (celular 390×844 e computador) conforme a entrada anterior.
- **Produção (madrugada de 26/12, pouco uso):**
  - backup `2026-12-26_0005` (db, storage, env, web-env) antes de tudo;
  - migrações `20261226120000` e `20261226140000` aplicadas em `audita-db`; textos propostos e lembrete de 01/02/2027
    (tráfego pago, R$ 80/mês) carregados;
  - `robos.env` (600, fora do Git) com chaves VAPID geradas no servidor, cópia da `AUDITA_SECRETS_KEY`,
    `ROBO_AMBIENTE=producao` e login do papel `audita_robo` com senha gerada por `openssl` (pela entrada padrão);
  - `VAPID_PUBLIC_KEY` no `web.env`; imagem `audita-sistema:20261226-v2` testada antes na porta privada 3299 (login 200,
    `/hoje` e `/perfil` 307 sem sessão, `sw.js` 200, chave VAPID 200, descadastro 200) e publicada; `audita-web` healthy;
  - serviço `robos` (`audita-robos:20261226-v2`) ligado: healthy, guardião ok, pesquisador em andamento sem saturar o
    banco; vigia `audita-robos-vigia` no cron a cada 30 min (`status`: running healthy); `audita-email` (modo enviar) e
    `audita-sistema-backup` (inclui `robos.env`) atualizados.
- **Para voltar:** em `~/audita/audita-sistema`: `touch robos.pausado && docker compose stop robos`;
  `cp .env.bak-20261226-v2 .env && cp web.env.bak-20261226-v2 web.env && cp docker-compose.yml.bak-20261226-v2 docker-compose.yml && docker compose up -d web`
  (imagem anterior `audita-sistema:20261120-biblioteca1`). As migrações são aditivas e ficam.
- **Validação do Diretor no iPhone (26/12, 01h23):** app instalado na Tela de Início, notificações ativadas no Perfil e
  notificação de teste recebida (despachante: 1 aviso · 1 entrega; inscrição "iPhone" ativa). Critério da seção 9 cumprido.
- **Pendente:**
  aprovação dos textos na tela Hoje; `ROBO_ALERTA_EMAIL` não configurado (o aviso de robô parado fica no log e no push
  do guardião).

## 26/12/2026 — Correções V3a pedidas pelo Diretor (logo, Voltar, datas)

- **Logo:** versão em cor (fundo transparente) no tema claro e **negativa** no escuro, sem placa branca (arquivos
  enviados pelo Diretor, `public/brand/audita-logo-cor.png` e `audita-logo-negativa.png`; versões previstas no
  AUDDOC003 Rev.01). Regras explícitas `.logo-cor`/`.logo-negativa` no CSS.
- **Erro 404 ao voltar:** no app instalado o `document.referrer` não muda na navegação interna, e o Voltar "subia um
  nível" para endereços sem página (ex.: `/prospeccao/leads`). Agora há a pilha de telas visitadas e, sem histórico,
  a tela-mãe existente (`src/lib/nav/parent.ts`; lead → funil). Teste `tests/unit/v3-voltar.test.ts` (4/4) confere a
  lista de telas com as páginas reais.
- **Campos de data no iPhone** saindo da tela: sem aparência nativa e sem largura mínima.
- **Testes:** typecheck ok; unitários 190/191 (falha antiga `ca12-escopo`); conferência no ambiente de testes
  (iPhone 13, claro e escuro): logo certa, Voltar do lead aberto direto → funil, Voltar interno → funil, campos de data
  dentro da tela (largura do documento = 390).
- **Produção:** backup `2026-12-26_1219`; imagem `audita-sistema:20261226-v3a` testada na porta 3299 e publicada.
  Para voltar: `AUDITA_WEB_TAG=20261226-v2` (`.env.bak-20261226-v3a`).

## 26/12/2026 — V3: funil sem manutenção, Orçamentos e Demandas repaginados, painel de metas

- **Pedido do Diretor (26/12):** parar de atualizar contato por contato; telas diretas e visuais no celular; painel com
  meta. Decisões: sem retorno em 21 dias; volta após 6 meses (uma vez) e depois 18 meses; meta 1 cliente/mês; e-mail
  com texto curto + panfleto. Especificação: `docs/ESPEC_V3_FUNIL_GESTAO.md`.
- **Funil:** só se registra quem responde ("Alguém respondeu?", 2 toques a partir do Hoje); o robô encerra "Sem
  retorno" após 21 dias (tarefa `funil`, 7h–20h, idempotente); reaproveitamento reabre o mesmo lead; Prospecção com 3
  abas + Explorar; funil por fase; ficha do lead em ~1,6 tela; Retornos/selo/Meu dia sem quem só aguarda resposta.
  Migrações `20261227120000_v3_funil`, `20261227140000_v3_funil_desempenho` (colunas do ciclo por gatilho).
- **Painel de metas** (`/prospeccao/resultados`): anel "clientes no mês: X de 1", funil do mês, semana com semáforo,
  "para chegar a 1 cliente/mês" só com taxas reais (sem dados ⇒ "ainda sem dados"), "o que melhorar"; cartão no Início.
  Migrações `20261227130000_v3_painel`, `20261227150000_v3_painel_desempenho`.
- **Orçamentos e Demandas:** pastilhas com contagem (R$ só para o administrador), cartões por situação e urgência,
  folha "Mudar situação" (mesmas transições), formulários em passos, botão flutuante "Novo orçamento". Nenhum cálculo
  mudou (`git diff` vazio em `src/lib` e `supabase` na entrega da gestão).
- **E-mail:** panfleto `public/brand/email/panfleto-servicos.jpg` só com textos v2 ou maiores; textos v2 carregados
  como "aguardando aprovação" (`scripts/robos/textos-v2-panfleto.sql`).
- **Auditoria independente:** 2 rodadas, LIBERADO COM RESSALVAS; ressalvas corrigidas (desempenho das consultas do
  Hoje de ~19 s para ~40 ms no PGlite com 30 mil leads, panfleto só na v2, folha de situação só para o administrador,
  foco da folha, toques de 44 px, papel em `registrarResposta`).
- **Testes:** typecheck ok (app e robôs); unitários 245/246 (falha antiga `ca12-escopo`); integração PGlite 50/50;
  e2e no ambiente de testes 12/12 (`v3-funil`, `v3-painel`, `v3-gestao`, celular e computador) e regressão P5/P6/P7,
  i4, i6, a-frente-a. Falhas antigas por dados do ambiente de testes: i6 FL-02 (serviços não liberados), i9-1 (admin
  de teste não é mestre), homologacao-i9 (indicadores já fora do Início).
- **Produção:** backup `2026-12-26_1727`; 4 migrações aplicadas; textos v2 carregados; imagem
  `audita-sistema:20261226-v3` testada na porta 3299 e publicada (voltar: `.env.bak-20261226-v3`, tag `20261226-v3a`).
  Robô `audita-robos:20261226-v3` ligado com o OK do Diretor (26/12, 18h24): primeira limpeza encerrou os leads com
  21 dias sem resposta (voltar: `.env.bak-20261226-v3robos`, tag `20261226-v2`).
## Artigos — 26/12/2026 (publicação automática)

- **No ar hoje:** nenhum artigo novo (não há data da pauta em 26/12; execução iniciada à mão num sábado). Seguem no ar os 5 já
  publicados, o mais recente [Inspeção de segurança: checklist para pequenas empresas](https://audita.seg.br/artigos/inspecao-de-seguranca-checklist-para-pequenas-empresas/) (24/12).
- **Agendado:** "Plano de ação de SST: como priorizar e acompanhar", para 05/01/2027 (aparece em "Em breve"; "CIPA" segue
  para 29/12 e "Brigada" para 31/12). Capa IMG-08; foto no texto img-03; figuras `:::numeros` e `:::etapas`; serviço
  "Acompanhamento de indicadores e planos de ação" (`/solucoes/gestao-recorrente-de-sst/`). "CA do EPI vencido" (pauta de 17/12)
  continua aguardando decisão do Diretor. Pauta do plano relida no documento do Diretor: sem mudanças.
- **Fontes conferidas em 26/12/2026:** NR-1 (PDF `nr-01-atualizada-2025-i-3.pdf`, última alteração pela Portaria MTE nº 765/2025,
  capítulo 1.5 em vigor desde 26/05/2026), itens 1.4.1 "g", 1.5.3.1.2, 1.5.3.3, 1.5.4.2.1.1 a 1.5.4.2.1.3, 1.5.4.4.2 a 1.5.4.4.6.1,
  1.5.5.1.1 a 1.5.5.3.2.1, 1.5.7.1 a 1.5.7.3.3.1 e 1.8.3 a 1.8.5; Perguntas e Respostas do MTE sobre o GRO/PGR (maio de 2026),
  perguntas 5 e 22; lista de portarias de SST de 2026 do gov.br, sem alteração da NR-1.
- **Testes:** site 51/51; capturas em `_capturas_artigos/2026-12-26` e do agendado em `_capturas_artigos/2026-12-26-rascunho`
  (computador 1440 e iPhone 13, sem rolagem lateral).
- **Produção:** imagem `audita-site:20261226-artigo` (só o container `audita-site`), testada na porta privada; `/artigos/` e o sitemap conferidos (200).
- **Para voltar:** em `~/audita/audita-sistema`: `cp .env.bak-20261226-artigo .env && docker compose up -d site`.

## 26/12/2026 — Fila: "Sem WhatsApp" fora da meta, reposição na hora e "Qualidade da fila"

- **Decisão do Diretor (26/12):** "Sem WhatsApp / número errado" não conta para a meta de 20 contatos; cada número ruim
  faz entrar outra empresa na fila, sem limite fixo (até 20 envios reais ou acabarem os candidatos); tudo vira indicador.
- **Banco** (`20261227160000_v3_fila_reposicao.sql`, aditiva): posição da fila até 200; `replaces_id` (uma reposição
  por item); `fila_repor` (SECURITY DEFINER, `can_operate()`), mesmas regras da fila do robô; `feitos`/`total`,
  resumos das 8h e da semana e painel sem `sem_whatsapp`/`numero_errado`; `painel_fila` (só contagens); marcações da
  fila no `audit_log`.
- **Tela:** anel x/20 com envios reais; selo "🔄 Reposição"; "Sem WhatsApp" pede segundo toque (não volta atrás);
  bloco "Qualidade da fila" em Resultados (oferecidas, envios reais, sem WhatsApp com %, pulados, não contatar,
  reposições; 3 nichos com mais números ruins). Contadores antigos de contato também sem "número errado".
- **Auditoria:** LIBERADO COM RESSALVAS; corrigidos o contador das Oportunidades, os contadores antigos e a
  confirmação do "Sem WhatsApp".
- **Testes:** typecheck ok; unitários 251/252 (falha antiga `ca12-escopo`); integração PGlite 47/47 (`v3-fila`,
  `r1-robos`, `v3-funil`, `v3-painel`, `r1-textos`, `r1-correcoes`); e2e no ambiente de testes 9/9 (`v3-fila`,
  `v2-hoje`, celular e computador).
- **Produção:** backup `2026-12-26_1911`; migração aplicada; imagens `audita-sistema:20261226-v3b` (testada na 3299) e
  `audita-robos:20261226-v3b` publicadas (voltar: `.env.bak-20261226-v3b`, tags `20261226-v3`).

## Artigos — 27/12/2026 (publicação automática)

- **No ar hoje:** nenhum artigo novo (não há data da pauta em 27/12; execução iniciada à mão num domingo). Seguem no ar os 5 já
  publicados, o mais recente [Inspeção de segurança: checklist para pequenas empresas](https://audita.seg.br/artigos/inspecao-de-seguranca-checklist-para-pequenas-empresas/) (24/12).
- **Agendado:** "Indicadores de SST para pequenas empresas", para 07/01/2027 (aparece em "Em breve"). Capa IMG-09; foto no texto
  img-20; figuras `:::numeros` e `:::etapas`; serviço Audita HUB (`/audita-hub/`). "CA do EPI vencido" (pauta de 17/12) continua
  aguardando decisão do Diretor. Pauta do plano relida no documento do Diretor: sem mudanças.
- **Fontes conferidas em 27/12/2026:** NR-1 (PDF `nr-01-atualizada-2025-i-3.pdf`, Portaria MTE nº 765/2025, capítulo 1.5 em vigor
  desde 26/05/2026), itens 1.5.5.3.1 a 1.5.5.3.2.1, 1.5.5.5.1 a 1.5.5.5.2, 1.8.4 e 1.8.5; NR-4 (PDF `nr-04-atualizada-2023.pdf`),
  item 4.3.1 (alíneas "a" a "k"); NR-5 (PDF `NR05atualizada2023.pdf`), itens 5.3.1, 5.6.1 e 5.6.1.1; lista de portarias de SST de
  2026 do gov.br, sem alteração da NR-1, NR-4 ou NR-5. ABNT NBR 14280 citada só pelo número e assunto.
- **Testes:** lint ok; site 51/51; capturas em `_capturas_artigos/2026-12-27` e do agendado em `_capturas_artigos/2026-12-27-rascunho`
  (computador 1440 e iPhone 13, sem rolagem lateral).
- **Produção:** imagem `audita-site:20261227-artigo` (só o container `audita-site`), testada na porta privada; `/artigos/` e o sitemap conferidos (200).
- **Para voltar:** em `~/audita/audita-sistema`: `cp .env.bak-20261227-artigo .env && docker compose up -d site`.

## Artigos — 29/12/2026 (publicação automática)

- **No ar hoje:** [CIPA: quando a empresa precisa e como organizar as reuniões](https://audita.seg.br/artigos/cipa-quando-a-empresa-precisa-e-como-organizar-as-reunioes/) (29/12), agendado em 24/12. Agora são 6 artigos publicados.
- **Agendado:** "Licença de operação da CETESB: prazos e renovação", para 12/01/2027 (aparece em "Em breve"). Capa IMG-22; foto no texto
  img-04; figuras `:::numeros` e `:::etapas`; serviço Meio Ambiente (`/solucoes/meio-ambiente/`) e link para o Audita HUB. Pauta do plano
  relida no documento do Diretor: sem mudanças ("CA do EPI vencido" saiu da pauta em 28/12).
- **Fontes conferidas em 29/12/2026:** Lei nº 15.190/2025 (Planalto), arts. 6º (LO de 5 a 10 anos), 7º (renovação com 120 dias de
  antecedência e prorrogação automática; renovação automática por ato da autoridade, §§ 4º a 6º) e 67 (vigência em 180 dias, fevereiro de
  2026); Resolução CETESB nº 017/2026/P (DOE de 02/04/2026), arts. 2º a 7º e 9º (LO de 5 a 10 anos, W 4,5 e 5 com 5 anos, licenças antigas
  mantêm o prazo, novo preço de análise, LAC só após regulamentação); Decreto SP nº 69.120/2024 (ALESP), que alterou o art. 71 do Decreto
  8.468/1976 (§§ 3º a 6º) e incluiu os arts. 61-C, 61-D e o art. 9º-A do Decreto 47.400/2002; notícia do STF sobre as ações contra a Lei
  15.190/2025 (sem decisão citada). Sites da CETESB e do Planalto recusam download direto: lidos pelo navegador e pelo PDF do DOE.
- **Testes:** lint ok; site 51/51; capturas em `_capturas_artigos/2026-12-29` e do agendado em `_capturas_artigos/2026-12-29-rascunho`
  (computador 1440 e iPhone 13, sem rolagem lateral; no celular a foto do texto sai em branco na captura de página inteira por causa do
  carregamento preguiçoso; a imagem responde 200 e aparece no computador).
- **Produção:** imagem `audita-site:20261229-artigo` (só o container `audita-site`), testada na porta privada; artigo (200), `/artigos/` e o
  sitemap conferidos.
- **Para voltar:** em `~/audita/audita-sistema`: `cp .env.bak-20261229-artigo .env && docker compose up -d site`.

## 29/12/2026 — V4: Caixa com contas de todo mês, Indicadores reformulados e Prospecção só com WhatsApp do site

**Pedido do Diretor (29/12):** a Prospecção mostrava muitos números sem WhatsApp; opções diferentes da Fila de hoje para o mesmo objetivo;
Indicadores "só números jogados"; Caixa com gestão completa e contas recorrentes (ex.: mensalidade do Claude lançada uma vez).
**Respostas do Diretor:** Prospecção só com WhatsApp achado no site; recorrente entra em "A pagar" e ele toca "Pago"; quer contas a
receber, aviso no resumo das 8h e previsão de 3 meses (não quis comprovante em foto).

- **Causa raiz (WhatsApp):** a Fila usa o WhatsApp que o robô acha no site da empresa (celular, com a página de prova); as Oportunidades
  usavam o telefone do cadastro da Receita (quase sempre fixo, antigo ou da contabilidade).
- **Prospecção:** Contatos passou a ser a mesma fila do Hoje (mesmo componente e botões) + bloco "Prontas com WhatsApp confirmado" +
  "Mais 10 empresas" (`audita.fila_mais`, mesmas regras da fila). `/prospeccao/oportunidades` leva para Contatos. Ficha do lead: WhatsApp
  só confirmado (site ou salvo pelo usuário), nunca pelo telefone da Receita. Os envios manuais de e-mail pelo cartão e o lote das
  Oportunidades saíram da tela (a cadência D2/D7/D14 do robô continua); testes p7 e parte do p8 marcados como aposentados.
- **Caixa:** migração `20261229120000_v4_caixa_contas` — `cash_recurrences` e `cash_bills` (RLS, só admin lê; escrita só por funções
  DEFINER com `search_path` vazio; sem exclusão física), geração mensal idempotente (dia 31 → último dia do mês), "Pago/Recebido" cria o
  lançamento efetivo (data futura recusada; AUDDOC011 §7 mantido: conta aberta é previsão), estorno reabre a conta, alterar vale de hoje
  em diante, encerrar cancela as futuras. Tela nova: topo com saldo do mês e o que ainda vem; abas Contas, Lançamentos (por mês), Todo
  mês, Previsão (3 meses, decimal exato) e Ano (quadro da planilha). Robô: o resumo das 8h gera as contas do mês (`robo_caixa_gerar`) e
  avisa "💰 N contas" (que vencem hoje ou atrasadas), dentro do limite da notificação.
- **Indicadores:** período em botões (sem "Aplicar"); "Metas do mês" com 4 indicadores, barra da meta e comparação com o período anterior;
  blocos Dinheiro (caixa efetivo, 6 meses, ainda a receber/pagar), Vendas, Prospecção (clientes no mês × meta 1) e Operação, cada um com
  a fonte e o link para os registros. Mesmas funções do banco (CA-11); "Andamento do desenvolvimento" saiu da tela.
- **Testes:** unitários 264/265 (só a falha antiga `ca12-escopo`); integração V4 8/8 e regressão (v3-fila, r1-robos, r1-correcoes, v1-1
  caixa, v3-funil, v3-painel) 54/54; e2e no ambiente de testes, celular 390×844: V4 3/3, regressão (i8, v1-1 caixa, v3-funil, v3-fila,
  v2-hoje) 21/21 + 1 repetido isolado (login do operador estourou o tempo com 6 em paralelo pelo túnel). Capturas em `_telas_v4`.
- **Produção:** backup `2026-12-29_2043` (banco, arquivos e configurações); migrações aplicadas (52 registradas); imagens
  `audita-sistema:20261229-v4` e `audita-robos:20261229-v4`, testadas na porta privada (200) antes da troca; login em produção 200.
- **Para voltar:** em `~/audita/audita-sistema`: `cp .env.bak-20261229-v4 .env && docker compose --profile robos up -d web robos`
  (as tabelas novas ficam, sem uso).

## Artigos — 30/12/2026 (publicação automática)

- **No ar hoje:** nenhum artigo novo (não há data da pauta em 30/12; execução iniciada à mão numa quarta). Seguem no ar os 6 já
  publicados, o mais recente [CIPA: quando a empresa precisa e como organizar as reuniões](https://audita.seg.br/artigos/cipa-quando-a-empresa-precisa-e-como-organizar-as-reunioes/) (29/12).
- **Agendado:** nenhum artigo novo. O próximo sem arquivo é "MTR no SIGOR: passo a passo do manifesto de resíduos" (14/01/2027), a 15 dias,
  fora da janela de 14 dias; fica para a execução de 31/12. Já agendados: brigada (31/12), plano de ação (05/01), indicadores (07/01) e
  licença da CETESB (12/01). Pauta do plano relida no documento do Diretor: sem mudanças.
- **Fontes:** nenhuma conferência nova (sem artigo escrito hoje).
- **Testes:** lint ok; site 51/51; capturas em `_capturas_artigos/2026-12-30` (computador 1440 e iPhone 13, sem rolagem lateral).
- **Produção:** imagem `audita-site:20261230-artigo` (só o container `audita-site`), testada na porta privada; `/artigos/`, artigo da CIPA (200) e
  sitemap conferidos (6 artigos).
- **Para voltar:** em `~/audita/audita-sistema`: `cp .env.bak-20261230-artigo .env && docker compose up -d site`.
