# Escopo — Controle de Finanças Pessoais

Documento de especificação para Spec Driven Development no Claude Code.

## 1. Visão geral
Aplicação web pessoal de controle financeiro, contínua (sem refazer planilha a cada ano).
- Usuários: o autor (uso principal no computador) e a namorada (uso só no celular). Cada um com a própria planilha e dados separados.
- Front-end estático em HTML, CSS e JavaScript, hospedado no GitHub Pages e instalável como PWA (celular e desktop).
- Login com Google; o app lê e grava direto na planilha da pessoa pela API do Google Sheets, sem Apps Script.
- Dados iniciais: lançamentos de novembro migrados manualmente; a partir de dezembro, tudo pelo app. Histórico antigo fora do escopo inicial.

## 2. Requisitos não funcionais
- Responsivo, mobile-first, boa usabilidade no celular e no desktop.
- PWA feito só com HTML, CSS e JS: manifest.json (nome, cores, ícones), service worker (guarda os arquivos do app no aparelho) e HTTPS do GitHub Pages. Sem internet, o app abre e mostra os últimos dados salvos; gravar exige conexão (fila de lançamentos offline fica para versão futura).
- Autenticação: Google Identity Services (OAuth) com escopo drive.file, que só dá acesso a arquivos criados pelo próprio app. Projeto no Google Cloud em modo de teste, com apenas as duas contas cadastradas como usuários de teste.
- Sem senha própria: o controle de acesso é a lista de usuários de teste do Google Cloud. Nenhum segredo no código do front-end.
- Planilha nunca pública.
- Sem frameworks pesados; bibliotecas leves permitidas (ex.: Chart.js).

## 3. Modelo de dados (planilha "Financas App - Backend")
Uma linha por registro, sem blocos por mês. O mês vem da coluna de data; a ordem das linhas não importa. O app filtra por período.

### Aba Lancamentos
| Coluna | Descrição |
|---|---|
| id | Identificador único |
| data | Data da transação (cartão: data da compra, não da fatura) |
| tipo | entrada ou saida |
| valor | Valor positivo |
| descricao | Texto livre |
| forma_pagamento | Só saídas: cartao ou pix_dinheiro |
| cartao_id | Se cartão, qual cartão cadastrado |
| grupo | Só saídas: um dos seis grupos |
| categoria | Categoria detalhada (saída) ou subcategoria (entrada) |
| status | previsto ou realizado |
| recorrencia_id | Recorrente que gerou o lançamento (opcional) |
| parcela | Ex.: 3/10 (opcional) |
| conta_id | Conta de origem/destino (opcional) |
| criado_em | Timestamp |

### Aba Categorias
Colunas: tipo, grupo, categoria, ordem, ativa. Editável pela interface.

### Aba Cartoes
Colunas: id, nome (ex.: Nubank, Bradesco), cor (hex), dia_fechamento (opcional), ativo. Quantos cartões a pessoa quiser.

### Aba Recorrentes
Colunas: id, descricao, tipo, valor_estimado, valor_variavel, forma_pagamento, cartao_id, grupo, categoria, dia_vencimento, modalidade (permanente ou temporaria), total_parcelas, parcela_inicial, data_inicio, data_fim, ativa.

### Aba Orcamento
Colunas: mes (AAAA-MM), escopo (grupo ou categoria), nome, valor_teto.

### Aba Metas
Colunas: id, nome, valor_alvo, prazo, valor_atual, ativa.

### Aba Contas
Colunas: id, nome, tipo (conta_corrente, investimento, carteira), saldo_inicial, data_saldo_inicial, ativa.

### Aba Saldos
Registros manuais: data, conta_id, saldo.

### Aba Config
Chave/valor: porcentagens-alvo dos grupos, moeda, nome, preferências.

## 4. Classificação dos lançamentos

### Regras imutáveis
- Tipo: entrada ou saída.
- Forma de pagamento (saídas): cartão ou Pix/dinheiro. Se cartão, escolhe qual cartão cadastrado.
- Grupos (saídas): Custo fixo, Liberdade financeira, Metas, Conforto, Lazer, Conhecimento.

### Configurável pelo usuário
- Subcategorias de entrada (sugestões iniciais: salário, clientes, investimentos, bonificações; o usuário pode criar, por exemplo, pensão ou auxílio).
- Categorias detalhadas de saída: o app nasce sem nenhuma; o usuário cria as suas dentro de cada grupo (ex.: aluguel, mercado, Uber, iFood).
- Cartões: nome e cor.

### Porcentagens por grupo
Editáveis, somando 100%. Valores iniciais: Custo fixo 30%, Liberdade financeira 25%, Metas 15%, Conforto 15%, Lazer 10%, Conhecimento 5%. O dashboard mostra alvo, realizado, previsto e se está dentro ou acima.

## 5. Funcionalidades

### 5.1 Lançamentos
- Criar, editar, excluir e listar entradas e saídas.
- Formulário encadeado: tipo → forma de pagamento (→ cartão) → grupo → categoria.
- Status previsto ou realizado; confirmar previsto ajustando o valor real.
- Filtros por tipo, grupo, categoria, forma de pagamento, cartão e status; busca por descrição.

### 5.2 Navegação por mês
- Seletor de mês com setas; qualquer mês passado ou futuro pode ser aberto.
- Meses não são criados: a visão é um filtro por data.
- Mês futuro mostra recorrentes projetadas, gastos planejados e tetos.
- Visão anual com consolidado mês a mês.

### 5.3 Recorrentes
- Cadastro interativo.
- Permanentes: aluguel, internet, assinaturas, sem data de fim.
- Temporárias: parcelamentos e dívidas, com "parcela X de N" e saldo restante.
- Valor variável (água, luz): gera previsto com valor estimado; usuário confirma o real.
- Geração automática dos previstos ao abrir um mês, sem duplicar (chave: recorrencia_id + mês).
- Distinção visível entre custo fixo essencial e recorrente temporário.

### 5.4 Planejamento e orçamento
- Gastos planejados pontuais em meses futuros (ex.: presentes de Natal), lançados como previstos.
- Teto por grupo ou categoria por mês (ex.: Uber em dezembro: R$ 300).
- Previsto x realizado por categoria, grupo e total, com alerta ao se aproximar ou estourar o teto.

### 5.5 Patrimônio
- Cadastro de contas e investimentos.
- Registro manual periódico de saldos.
- Patrimônio total e evolução no tempo.

### 5.6 Dashboard
- Resumo do mês: entradas, saídas, saldo, previsto x realizado.
- Distribuição por grupo x porcentagens-alvo.
- Gastos por categoria, por forma de pagamento e por cartão (com a cor de cada cartão).
- Total por cartão no mês (data da compra).
- Compromissos futuros: recorrentes e parcelas.
- Evolução do patrimônio.

### 5.7 Configurações
- Cartões: cadastrar, editar e desativar (nome e cor).
- Subcategorias de entrada: criar, renomear, desativar, reordenar.
- Categorias detalhadas de saída: criar, editar e desativar em qualquer grupo.
- Porcentagens-alvo dos grupos (soma 100%).
- Metas com nome, valor-alvo e prazo, com progresso.
- Contas e investimentos.
- Item desativado some dos formulários, mas continua válido no histórico.

## 6. Assistente 3D — fora da versão inicial
Ideia registrada para o futuro: personagem 3D (Three.js) no canto do dashboard que, ao ser clicado, entra em modo de inspeção e explica com IA o componente clicado. Design e provedor de IA definidos depois.

## 7. Arquitetura
- Front-end estático (GitHub Pages) → login Google (Google Identity Services) → APIs do Google Sheets e do Drive, chamadas direto do navegador.
- No primeiro login, o app procura no Drive a planilha "Financas App - Backend". Se não existir, cria com todas as abas e cabeçalhos e guarda o ID localmente.
- Camada de dados no front-end (data.js): listLancamentos(mes), saveLancamento, deleteLancamento, listRecorrentes, saveRecorrente, gerarPrevistos(mes), getOrcamento, saveOrcamento, getConfig, saveConfig, listCategorias, saveCategoria, listCartoes, saveCartao, listMetas, saveMeta, getPatrimonio, saveSaldo.
- Cálculos do dashboard feitos no navegador.
- Google Cloud: criar projeto, ativar APIs do Sheets e do Drive, criar OAuth Client ID (aplicação web) com a origem do GitHub Pages, tela de consentimento em modo de teste com as duas contas.

## 8. Fases de entrega
1. Projeto no Google Cloud, OAuth e login funcionando no GitHub Pages.
2. Criação automática da planilha padrão e camada de dados.
3. Configurações: cartões, categorias, subcategorias de entrada, porcentagens.
4. Lançamentos: formulário, lista e seletor de mês; migração de novembro.
5. Recorrentes e geração de previstos.
6. Orçamento, planejamento e previsto x realizado.
7. Dashboard com gráficos.
8. Patrimônio e metas.
9. Responsividade final e PWA.
10. Guia de replicação.

## 9. Interface e protótipo
O visual segue o protótipo (https://claude.ai/artifact/Fsxm1wLjLvkWt2WMp84Fyf), com cada tela em duas versões: computador e celular.
- Navegação: no computador, menu lateral; no celular, barra inferior com botão "+" central para novo lançamento.
- Tema claro e escuro, alternável pelo usuário; a preferência fica salva no aparelho.
- Tipografia: Inter no texto, Space Grotesk em títulos e valores.
- Cores: cada grupo tem uma cor fixa (Custo fixo azul, Liberdade financeira verde-água, Metas roxo, Conforto âmbar, Lazer rosa, Conhecimento cinza); cada cartão usa a cor escolhida pelo usuário; entradas em azul, saídas em laranja.
- Acessibilidade: áreas de toque de pelo menos 44 px, contraste mínimo de 4,5:1, botões e campos reais com rótulos.

| Tela | Computador | Celular | O que mostra |
|---|---|---|---|
| Dashboard | Feito | Feito | Seletor de mês; entradas, saídas, saldo e realizado x previsto; barras por grupo com marca do alvo e aviso quando acima; total por cartão e Pix/dinheiro; lançamentos do mês com selo "Previsto"; recorrentes do mês seguinte com progresso das parcelas; patrimônio. |
| Novo lançamento | Feito | Feito | Formulário encadeado com botões para tipo, forma de pagamento, cartão, grupo e categoria; "Repetir todo mês" com modalidade permanente ou temporária e número de parcelas. No computador, prévia do lançamento e impacto no alvo do grupo. |
| Configurações | Feito | Feito | Cartões com nome e cor; porcentagens com botões + e − e aviso quando a soma não fecha 100%; categorias por grupo; subcategorias de entrada. No celular, dividida em abas. |
| Lançamentos | A fazer | A fazer | Lista completa com filtros e busca. |
| Recorrentes | A fazer | A fazer | Contas fixas e parcelamentos. |
| Orçamento | A fazer | A fazer | Tetos por grupo e categoria, previsto x realizado. |
| Patrimônio e metas | A fazer | A fazer | Contas, saldos, evolução e metas. |

## 10. Decisões tomadas
Porcentagens iniciais, regras fixas x configuráveis, cartões com nome e cor, login com Google, hospedagem no GitHub Pages, PWA sem bibliotecas extras, assistente 3D adiado, visual definido no protótipo (seção 9).

Pendente: prototipar as telas de Lançamentos, Recorrentes, Orçamento e Patrimônio e metas (computador e celular).
