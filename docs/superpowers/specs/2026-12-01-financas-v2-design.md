# Design v2 — Finanças Pessoais (`F1`–`F10`)

**Data:** 2026-12-01  
**Origem:** `proximas-features.md` + `prototipo-financas-v2.html` + sistema v1 em produção (`e:\finanças`).  
**Status:** Aprovado pelo usuário em 2026-12-01.

---

## 1. Intenção e Porquê

O app v1 já está publicado no GitHub Pages (`https://gabezrodz.github.io/financas/`) e conectado ao Google Sheets privado por usuário (uso diário no computador pelo autor e no celular pela namorada). A v2 evolui o sistema para um acompanhamento financeiro completo:
- eliminar fricção inicial e no celular (tela de boas-vindas com modo de teste isolado, espaçamento revisado em 320–430 px, instalação PWA real Android/iOS);
- transformar o Dashboard em central acionável (painel de avisos de previstos atrasados/hoje + barras listradas expansíveis);
- entregar telas dedicadas de **Liberdade financeira** (meta principal, reserva obrigatória, investimentos, rendimento e metas) e **Gráficos** completos (substituindo todos os gráficos da planilha antiga);
- comemorar marcos (**Conquistas**), agilizar registros diários (**Vários lançamentos de uma vez**) e aplicar visual estilo Apple/iOS em todo o app mantendo a paleta atual.

---

## 2. Objetivos, Não-Objetivos e Anti-Objetivos

### Objetivos
1. Reorganizar o projeto em fatias por feature (`js/core/`, `js/shared/`, `js/features/`) preservando 100% da v1 e os 40 testes existentes.
2. Garantir **migração automática não-destrutiva** de planilhas v1 já em uso para o schema v2 (12 abas).
3. Entregar `F1`–`F10` em **4 Marcos independentes e implantáveis** (mais Fase 0 estrutural), cada um testado e funcional no GitHub Pages.
4. Garantir qualidade mobile-first (320/360/390/430 px, zero rolagem horizontal, safe areas iOS, inputs ≥ 16 px, toque ≥ 44 px).

### Não-Objetivos
- Não introduzir frameworks (React/Vue/Tailwind), bundlers ou dependências npm de runtime.
- Não criar backend próprio nem expor credenciais/segredos no front-end.
- Não detalhar papéis/tickers individuais em Liberdade financeira (visão simplificada por categoria e tipo).
- Não construir calculadoras de independência financeira nem integrar cotações externas.
- Não incluir o assistente 3D (continua fora de escopo).

### Anti-Objetivos
- Corromper, deslocar colunas ou apagar dados reais de uma planilha v1 já conectada.
- Misturar dados do modo de teste com a planilha Google real do usuário.
- Quebrar layout mobile (scroll horizontal, conteúdo sob a barra inferior ou notch, zoom ao focar inputs no iOS).
- Fazer múltiplas chamadas de API linha a linha no lançamento em lote (deve gravar em **uma única chamada** à Sheets API).

---

## 3. Restrições Técnicas
- **Stack fixa:** HTML5 + CSS3 (design tokens) + JavaScript ES Modules nativo + `node --test`.
- **Hospedagem e auth:** GitHub Pages (HTTPS) + Google Identity Services OAuth client-side (`drive.file`).
- **Compatibilidade v1:** `escopo.md` e `Protótipo Finanças App.html` permanecem intactos; planilhas v1 existentes migram automaticamente sem perda de dados.
- **Service Worker (`sw.js`):** todo arquivo novo/movido entra em `PRECACHE_ASSETS` (validado por `tests/pwa-assets.test.js`) com bump de `CACHE_NAME` a cada marco.

---

## 4. Abordagens Avaliadas e Arquitetura Aprovada

- **Opção A — Feature-first (`js/core/`, `js/shared/`, `js/features/*`) *(Aprovada)*:** agrupa domínio puro + views na pasta de cada funcionalidade, mantém adaptadores/migração/auth no `core/` e primitivas compartilhadas em `shared/`. Trade-off: exige 1 refatoração inicial segura (`safe-refactor`), mas evita o crescimento desordenado de `js/ui/` e `js/data/data.js`.
- **Opção B — Camadas horizontais (`domain/`, `data/`, `ui/views/`, `ui/components/`):** descartada porque espalha cada nova feature por 4 pastas diferentes.

```text
js/
  app.js
  config.js
  core/
    auth.js
    schema.js
    migrations.js
    data-service.js
    adapters/
      local-adapter.js
      sheets-adapter.js
  shared/
    format.js
    tooltip.js
    nav.js
    charts.js
    modal.js
    pwa-install.js
  features/
    welcome/       (welcome-view.js)
    dashboard/     (dashboard-domain.js, dashboard-view.js, avisos-domain.js, avisos-panel.js)
    lancamentos/   (lancamentos-domain.js, lancamentos-view.js, novo-view.js, lote-domain.js, lote-view.js)
    recorrentes/   (recorrentes-domain.js, recorrentes-view.js)
    orcamento/     (orcamento-domain.js, orcamento-view.js)
    liberdade/     (liberdade-domain.js, liberdade-view.js)
    graficos/      (graficos-domain.js, graficos-view.js)
    patrimonio/    (patrimonio-domain.js, conquistas-domain.js, patrimonio-view.js)
    config/        (config-view.js)
```

---

## 5. Decisões de Produto Aprovadas

1. **Navegação no celular:** barra inferior fixa com **`Início | Extrato | + | Liberdade | Ajustes`**. **Gráficos**, **Recorrentes**, **Orçamento** e **Patrimônio** abrem via atalhos/cartões no Dashboard. No desktop, menu lateral completo: `Dashboard`, `Gráficos`, `Lançamentos`, `Recorrentes`, `Orçamento`, `Liberdade financeira`, `Patrimônio`, `Configurações`.
2. **Separação Patrimônio × Liberdade financeira:**
   - **Patrimônio** cuida exclusivamente de **contas bancárias/carteiras, saldos manuais, histórico auditado de encerramento de contas e histórico de conquistas + barra do próximo marco (F5)**.
   - **Liberdade financeira** concentra **meta principal de liberdade, reserva de emergência obrigatória, categorias de investimento, rendimento, distribuição e todas as Metas**.
3. **Metas (F8):** saem da tela Patrimônio e ficam **somente em Liberdade financeira**. A ação "Excluir meta" (com confirmação) faz **arquivamento lógico (`ativa = false`)**, registrando no `Config.historico_metas`, removendo a meta da tela, do dashboard e de conquistas futuras, mas preservando conquistas já alcançadas e auditoria.
4. **Reserva de emergência e resgates (F8 / F9):**
   - Em **Liberdade financeira (F8)** aparece dentro do grupo (obrigatória, não excluível nem renomeável).
   - Em **Alocação dos investimentos (F9)** aparece como fatia separada (`Reserva de emergência`, `Liberdade financeira` sem reserva, `Metas`).
   - A faixa mínima/ideal (padrão `R$ 5.000` / `R$ 10.000`) é **editável em Configurações** (`Config.reserva_minimo`, `Config.reserva_ideal`).
   - Resgate de investimento entra como lançamento de **Entrada → subcategoria `Investimentos`**, sem abater o total aportado histórico.
5. **Visual estilo Apple/iOS (F7):** aplicado **no celular e no computador** (estilo Apple/iOS, fonte de sistema `-apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui`, barra inferior translúcida no mobile, títulos grandes, bottom sheets/modais suaves e gestos interruptíveis), **mantendo a paleta de cores atual** (`#0F6B5F`, `#F4F5F2`, modo escuro `#0F1214`, 6 cores dos grupos).
6. **Modo de teste e defaults:** ao conectar conta Google saindo do modo de teste, os dados demo são **descartados**; limite de **1 a 50** lançamentos por lote (F6); painel de avisos (F4) cobre **conquistas novas, previstos atrasados e previstos de hoje**; Soma de categorias (F9) permite **salvar combinações nomeadas** (`Config.somas_salvas`); marcos padrão de patrimônio (R$ 1k até 1M e depois a cada 1M) editáveis em Config; textos provisórios mantidos (*"Boas-vindas! Organize suas finanças mês a mês e veja o que vem pela frente."* e *"Vários lançamentos"*).

---

## 6. Decisões Técnicas Assumidas pelo Construtor (verifique ao ler)

- **Usuários Google recorrentes / offline (F1):** a tela de boas-vindas aparece apenas na primeira visita (quando não há modo salvo) ou após clique explícito em **"Sair"** / **"Sair do modo de teste"**. Se o usuário já estava conectado ao Google (`financas_app_mode_v1 === 'sheets'`) e o token de 1h expirou ou o aparelho está offline, o app continua abrindo o Dashboard com o snapshot em cache (somente leitura) + banner **"Reconectar Google"** deixando explícito que a reconexão serve para **sincronizar as informações** com a planilha (ex.: *"Reconecte sua conta Google para sincronizar as informações com sua planilha (exibindo últimos dados salvos)."*).
- **Botão "Entrar com o Google" (F1):** botão estilizado seguindo estritamente as *Google Sign-In Branding Guidelines* (SVG oficial do "G" colorido, tipografia e contraste padrão) chamando o `initTokenClient` em 1 único passo (`drive.file`), evitando o popup duplo que `google.accounts.id.renderButton` exigiria.
- **Migração v1 → v2 de `Metas` e `Categorias` existentes (Fase 0):**
  - se a planilha v1 já possuir uma meta chamada `"Reserva de emergência"`, a migração atualiza a linha existente com `categoria = 'Reserva de emergência'` e `obrigatoria = true` **preservando o `valor_alvo` existente** (só usa `reserva_ideal` quando cria uma nova linha);
  - editar `Config.reserva_ideal` em Configurações atualiza o `valor_alvo` da meta obrigatória `Reserva de emergência` para manter consistência;
  - categorias v1 existentes do grupo `Liberdade financeira` sem `tipo_investimento` assumem padrão `'outros'` (exceto `Reserva de emergência`, que assume `'reserva'`).
- **Fórmulas de domínio F8 e F9:**
  - `total aportado` (F8) = soma dos `Lancamentos` de saída **`realizado`** (todo o histórico) naquela categoria;
  - categoria de investimento que ainda não tem snapshot em `ValoresInvestimento`: `valor hoje` assume `total aportado` (rendimento R$ 0 / 0% + rótulo `"Sem atualização ainda"`), evitando exibir `-100%` falso;
  - progresso de `Config.meta_liberdade` = soma dos valores de hoje de **todo o grupo `Liberdade financeira` (incluindo `Reserva de emergência`)**, fiel ao `prototipo-financas-v2.html`;
  - na **Alocação dos investimentos (F9)** ("posição de hoje", fixa independente do mês selecionado): fatia `Reserva de emergência` = valor hoje da reserva; fatia `Liberdade financeira` = soma dos valores hoje das demais categorias de `Liberdade financeira`; fatia `Metas` = soma do saldo acumulado de cada categoria ativa do grupo `Metas` (último `ValoresInvestimento` se existir, com fallback para soma de saídas `realizado` naquela categoria).
- **Painel de Avisos (F4):** sempre ancorado na data real de hoje (`todayISO()`), independente do mês navegado na barra superior, lendo `Lancamentos` `previsto` já materializados (`data < todayISO()` para atrasados; `data === todayISO()` para hoje). Ao confirmar um previsto cuja `data === todayISO()`, registra um marcador leve `tipo = 'confirmado_hoje'` em `Avisos` para exibir *"X de hoje já foi confirmado"* com botão **Dispensar**.
- **Conquistas (F5):** chave de deduplicação `tipo + '|' + ref` para marcos (`ref = valor`) e metas (`ref = meta_id`), e `tipo + '|' + ref + '|' + valor` para `reserva_minimo`/`reserva_ideal` (assim, se o usuário elevar a faixa ideal da reserva, pode comemorar o novo patamar). No primeiro uso com patrimônio alto (zero conquistas prévias do tipo `marco`), marca marcos anteriores como `visto = true` e comemora apenas o maior; saltos múltiplos posteriores também celebram o maior marco atingido registrando os intermediários como atingidos. Gatilhos de avaliação: `saveSaldo`, `saveConta` (se `saldo_inicial > 0`), `saveValorInvestimento`, `saveMeta` e alteração de `marcos_patrimonio`/`reserva_*` em Config.
- **Lançamento em Lote (F6):** suporta `entrada` e `saida`, `realizado` e `previsto` (sem opção *"Repetir todo mês"* para garantir 1 única chamada batch à Sheets API via `saveLancamentosBatch`). Campos replicáveis na linha-modelo: `tipo`, `data`, `categoria`, `forma_pagamento`, `cartao`, `grupo`, `status` e `valor`.

---

## 7. Contrato de Dados e Migração Aditiva v1 → v2

### Abas novas (planilha passa de 9 para 12 abas)
| Aba | Colunas | Propósito |
|---|---|---|
| `Avisos` | `id, tipo, ref_id, chave, dispensado_em` | Dispensas sincronizadas (`chave = ref_id + '|' + data`) e marcadores `confirmado_hoje`. |
| `Conquistas` | `id, tipo, ref, valor, atingido_em, visto` | Marcos de patrimônio, faixas da reserva e metas alcançadas (comemoração única). |
| `ValoresInvestimento` | `data, categoria, valor` | Histórico manual do valor de hoje por categoria de investimento. |

### Evolução aditiva de abas existentes (colunas novas sempre ao final!)
- `Categorias`: `['tipo', 'grupo', 'categoria', 'ordem', 'ativa', 'tipo_investimento', 'obrigatoria']`
- `Metas`: `['id', 'nome', 'valor_alvo', 'prazo', 'valor_atual', 'ativa', 'categoria', 'obrigatoria']`
  - `categoria === '*'` → ligada ao grupo `Liberdade financeira` todo; `categoria === '<Nome>'` → ligada à categoria; `categoria === ''` → meta legada v1 (`valor_atual` manual).
- `Config`: novas chaves `marcos_patrimonio`, `meta_liberdade`, `reserva_minimo` (`5000`), `reserva_ideal` (`10000`), `somas_salvas`.

---

## 8. Especificação Normativa Inlined (KPIs, Gráficos e Copy)

### Dashboard v2 (F10)
- **4 KPIs no topo:**
  1. **Entradas** (base do mês: realizadas + previstas).
  2. **Saídas realizadas** + subtexto `"+ R$ X previstos"` quando houver previstos.
  3. **Saldo do mês** (já descontando os previstos, com subtexto `"Já descontando os previstos"` quando houver).
  4. **Realizado × previsto** (`R$ X de R$ Y` + barra de progresso).
- **Barras expansíveis:** *Gastos por grupo × alvo* e *Por forma de pagamento* exibem trecho realizado sólido + continuação prevista listrada (`repeating-linear-gradient(135deg, ...)`), legenda `Realizado / Previsto / Alvo do grupo`, `"+ R$ X prev."`, clique expande lista dos previstos daquele grupo/forma (ou `"Nenhum gasto previsto"`), e aviso `"Com os previstos, passa do alvo em R$ X"` quando aplicável.

### Tela Liberdade Financeira (F8)
- **Sugestões de nome ao criar categoria de investimento em Config:** `Renda fixa`, `Tesouro Direto`, `Renda variável`, `Fundos imobiliários`, `Previdência`, `Criptomoedas`, `Negócio próprio`.
- **Tipos de investimento:** `reserva` (`Reserva`), `renda_fixa` (`Renda fixa`), `renda_variavel` (`Renda variável`), `aposentadoria` (`Aposentadoria`), `outros` (`Outros`).
- **Mensagens da Reserva de Emergência:**
  - `valor < reserva_minimo`: `"Abaixo do mínimo: faltam R$ X."`
  - `reserva_minimo <= valor < reserva_ideal`: `"Mínimo atingido, faltam R$ X para o ideal."`
  - `valor >= reserva_ideal`: `"Reserva completa."`
- **10 Tooltips `i` (área de toque ≥ 44 px, `aria-expanded`, `role="tooltip"`, balão no desktop, bloco abaixo do título no celular):**
  1. *Liberdade financeira:* "É o grupo onde fica todo o dinheiro que trabalha para você: a reserva de emergência e os investimentos. A ideia é juntar patrimônio até poder viver dos rendimentos, sem depender do trabalho."
  2. *Meta de liberdade:* "Quanto você precisa ter investido para viver só dos rendimentos. Você define esse número a partir de quanto quer receber por mês. O app não faz esse cálculo."
  3. *Aportes do mês:* "Soma das saídas lançadas no grupo Liberdade financeira neste mês. O alvo vem da porcentagem do grupo em Configurações."
  4. *Total aportado:* "Todo o dinheiro que você já colocou nas categorias deste grupo. Não inclui rendimentos."
  5. *Rendimento:* "Diferença entre quanto seus investimentos valem hoje e quanto você aportou. O valor de hoje é você quem atualiza."
  6. *Reserva de emergência:* "Dinheiro para imprevistos, como perder a renda ou um conserto urgente. Comece com pelo menos R$ 5.000 e chegue a R$ 10.000, num investimento que você possa resgatar no mesmo dia. É obrigatória." *(valores dinâmicos se editados em Config)*
  7. *Onde está o dinheiro:* "Quanto do grupo está em cada categoria, pelo valor de hoje. As categorias vêm de Configurações."
  8. *Tipos de investimento:* "Renda fixa: rendimento combinado ou ligado a um índice (CDB, LCI, Tesouro). Renda variável: o valor sobe e desce (ações, fundos imobiliários, ETFs). Aposentadoria: previdência privada. Outros: negócio próprio, cripto ou o que você quiser."
  9. *Valor hoje:* "Quanto a categoria vale hoje. Atualize de tempos em tempos olhando o app do banco ou da corretora."
  10. *Metas:* "Objetivos de valor ligados a uma categoria ou ao grupo todo. Você pode criar e excluir metas; só a reserva de emergência é fixa."

### Tela Gráficos (F9)
- **5 KPIs do mês:** `Entradas`, `Saídas`, `Investido no mês` (grupos `Liberdade financeira` + `Metas`), `Balanço do mês` (entradas − saídas) e `Saldo em conta` (soma do último saldo de contas `conta_corrente`/`carteira` ativas). Selo `"Valores previstos"` em meses futuros.
- **6 blocos gráficos (todos com título, legenda visível, `role="img"` + `aria-label`, nome + valor junto às cores):**
  1. *Para onde foi o dinheiro:* rosca de saídas por grupo com total no centro + legenda valor e %.
  2. *Meta × real (% da renda):* para cada grupo + linha `Total`, barra cinza da meta e barra colorida do real (em destaque se > meta); escala `0–125%` (ou múltiplo de 25% acima do maior valor).
  3. *Alocação dos investimentos:* rosca clicável (posição de hoje) em 3 fatias (`Reserva de emergência`, `Liberdade financeira`, `Metas`) com total investido no centro.
  4. *Composição:* sincronizado à fatia selecionada em Alocação (por legenda ou abas): para `Reserva` mostra barra mínimo/ideal + status; para `Liberdade financeira` mostra ranking % e R$ por categoria; para `Metas` mostra ranking % e R$ por categoria do grupo `Metas`.
  5. *Gastos por categoria:* barras horizontais ordenadas (maior → menor) empilhadas `Pix e dinheiro` × `Cartão`, filtro `Todos / Pix e dinheiro / Cartão`, top 8 com botão `"Ver todas"`.
  6. *Custos fixos detalhados* (barras ordenadas das categorias do grupo `Custo fixo` com valor e % do total do grupo) + *Soma de categorias* (chips selecionáveis de categorias, barra empilhada Pix × Cartão com total e percentuais, e opção de salvar/carregar combinações nomeadas em `Config.somas_salvas`).

---

## 9. Divisão em Marcos e Skills Mapeadas

1. **Fase 0 — Reorganização Feature-First + Migração v1→v2:** `codebase-design`, `safe-refactor`, `migration`, `tdd`, `verification-before-completion`.
2. **Marco 1 — Fundação & Mobile (`F1` + `F2` + `F3`):** boas-vindas + modo teste isolado; escala de espaçamento 320–430 px sem scroll horizontal; PWA instalável com PNGs `180/192/512/maskable`, `beforeinstallprompt` (Android) e guia visual (iOS). *(Skills: `tdd`, `mobile-native`, `break-ui`, `ponytail`, `code-review`)*
3. **Marco 2 — Dashboard Vivo (`F4` + `F10`):** painel de avisos sincronizado (conquistas, atrasados, hoje, confirmar/remarcar/excluir/dispensar) + barras listradas expansíveis de previstos. *(Skills: `tdd`, `emil-design-eng`, `ponytail`, `code-review`)*
4. **Marco 3 — Liberdade Financeira, Gráficos & Conquistas (`F8` + `F9` + `F5`):** tela Liberdade financeira → tela Gráficos → Conquistas/marcos automáticos com micro-animação e histórico em Patrimônio. *(Skills: `tdd`, `animate`, `break-ui`, `ponytail`, `code-review`)*
5. **Marco 4 — Lançamento em Lote & Visual Apple/iOS (`F6` + `F7`):** protótipo clicável prévio do lote (`prototype`) → implementação 1–50 linhas com pré-preencher + override + 1 chamada batch → camada visual estilo Apple/iOS no mobile e desktop mantendo paleta (`apple-design`, `mobile-native`, `animate`, `code-review`).

---

## 10. O que Fica a Critério do Construtor
- Geração dos PNGs (`180`, `192`, `512`, `512-maskable`) a partir de `assets/icons/icon.svg`.
- Implementação de gráficos com CSS `conic-gradient` + SVG nativo (zero bibliotecas externas).
- Divisão interna de sub-módulos de `js/core/data-service.js` sobre o seam único `LocalAdapter` / `SheetsAdapter`.
- Micro-animações CSS respeitando `prefers-reduced-motion`.
