# Design de Arquitetura e Migração — TypeScript Estrito + Core Hexagonal + React (Vite)

**Data:** 2026-12-02  
**Status:** Aguardando revisão e aprovação do usuário  
**Escopo:** Evolução arquitetural completa do aplicativo **Minhas Finanças** (`e:\finanças`) de JavaScript ES Modules estático para **TypeScript estrito + Core Hexagonal Puro + React 19 + Vite**, dividida em **6 fases incrementais, reversíveis e implantáveis**.

---

## 1. Intenção e Porquê

O **Minhas Finanças** atingiu maturidade funcional (12 telas/rotas, 12 abas no Google Sheets, PWA instalável, modo offline de leitura, conquistas, lançamento em lote e gráficos interativos, com 111 testes automatizados). Os próximos passos do produto — especialmente a **Importação Assistida de Extratos e Planilhas** — exigem tabelas editáveis grandes, wizards multi-etapas e transformações intensas de dados.

A migração resolve três fontes reais de risco observadas na evolução recente do projeto:

1. **Contratos internos sem verificação estática:** chamadas entre views, domínio e `DataService` com argumentos faltantes ou assinaturas divergentes só falhavam em execução.
2. **Fronteira externa sem validação tipada unificada:** os dados vêm do Google Sheets (ambiente externo sujeito a edições acidentais ou colunas legadas) e precisam de parsing/validação em runtime alinhado aos tipos estáticos.
3. **Manutenção manual de DOM (`innerHTML` + `draw()`) e Service Worker (`sw.js`):** re-renderizações manuais exigiam guardas ad-hoc para não perder foco de inputs, `escapeHtml` manual em dezenas de templates e incremento manual de `CACHE_NAME` (`v1` → `v29`).

---

## 2. Objetivos, Não-Objetivos e Anti-Objetivos

### Objetivos
1. Adotar **TypeScript em modo estrito** (`strict: true`, `noUncheckedIndexedAccess: true` nos parsers de borda, `allowJs: false` ao final da Fase 6) em 100% do código-fonte.
2. Manter **separação hexagonal estrita**: `src/core/` e `src/features/*/*-domain.ts` permanecem **100% TypeScript puro**, sem qualquer dependência de React ou DOM, preservando execução ultrarrápida nos testes.
3. Unificar **tipos estáticos e validação em runtime** na costura com o Google Sheets usando schemas declarativos (**Zod**).
4. Migrar todas as telas para **React 19 (`.tsx`)** em fases graduais usando uma ponte de coexistência (`<LegacyViewHost />`), mantendo o Design System v3 ([DESIGN.md](../../../DESIGN.md), `tokens.css` e `app.css`) intacto.
5. Automatizar build, geração de Service Worker (`vite-plugin-pwa`) e deploy no **GitHub Pages via GitHub Actions**, bloqueando publicação se `tsc` ou testes falharem.
6. Deixar a costura arquitetural pronta para o futuro módulo de **Importação de Extratos** (`CSV`/`OFX` → mapeamento → `saveLancamentosBatch`).

### Não-Objetivos
- **Não** redesenhar o visual, paleta, tipografia ou layout do Design System v3 já aprovado.
- **Não** adicionar backend próprio, banco de dados externo ou bibliotecas pesadas de estado global (Redux, MobX) ou CSS-in-JS.
- **Não** construir o Importador de Extratos dentro desta migração (ele será o primeiro recurso construído sobre a nova base logo após a Fase 6).
- **Não** alterar rotas por hash existentes (`#dashboard`, `#graficos`, `#lancamentos`, etc.).

### Anti-Objetivos (o que configuraria falha mesmo funcionando tecnicamente)
- Quebrar compatibilidade com planilhas Google Sheets já em uso (v1 ou v2, com ou sem a linha 1 de alerta vermelho) ou perder qualquer dado existente.
- Invalidar chaves existentes de `localStorage` (`financas_spreadsheet_id`, `financas_google_token_v1`, `financas_app_mode_v1`, `financas_app_theme_v1`, `financas_app_mes_v1`, caches offline e rascunhos de lote).
- Fazer "big bang" que deixe o branch `main` quebrado ou não-implantável entre fases.
- Acoplar regras de cálculo financeiro (`*-domain.ts`) a hooks ou componentes React.

---

## 3. Restrições e Garantias de Compatibilidade

- **Hospedagem:** GitHub Pages (`https://gabezrodz.github.io/financas/`), compilado para arquivos 100% estáticos (`base: './'` no Vite para funcionar tanto em `/financas/` quanto localmente).
- **Autenticação e Dados:** Google Identity Services (GIS) carregado no cliente + Google Drive/Sheets REST API (`drive.file`), zero segredos no código (`APP_CONFIG.googleClientId` público).
- **Contrato de Planilha Intacto:** As 12 abas (`Lancamentos`, `Categorias`, `Cartoes`, `Recorrentes`, `Orcamento`, `Metas`, `Contas`, `Saldos`, `Config`, `Avisos`, `Conquistas`, `ValoresInvestimento`), a ordem exata de colunas em `SHEET_SCHEMAS` e a linha 1 de alerta vermelho (`SHEET_ALERT_TEXT`) permanecem idênticas.
- **Terminologia de Domínio:** Nomes de tipos, funções e interfaces seguem estritamente o [GLOSSARY.md](../../../GLOSSARY.md) (`Lancamento`, `StatusLancamento`, `FormaPagamento`, `GrupoNome`, `Categoria`, `Cartao`, `Recorrente`, `OrcamentoTeto`, `Aviso`, `Conquista`, `ValorInvestimento`, `Conta`, `Saldo`).

---

## 4. Abordagens Avaliadas

1. **Opção 1 — TypeScript Puro + Vite sem framework de UI:** resolve tipagem de domínio e `sw.js` automático com menor esforço inicial, mas mantém `innerHTML` + `querySelector` manual nas 12 telas — pouco adequado para evoluir tabelas interativas grandes como o futuro Importador de Extratos.
2. **Opção 2 — Core Hexagonal Puro em TS + UI em React 19 (`.tsx`) + Vite *(Escolhida)*:** isola 100% das regras financeiras e adaptadores em TS puro e leva a tipagem estática até os componentes, props, formulários e eventos da interface, permitindo migração gradual tela por tela via `<LegacyViewHost />`.
3. **Opção 3 — Zero-Build TypeScript via JSDoc (`checkJs`):** mantém deploy sem bundler, porém torna a manutenção de tipos verbosa em 40+ módulos e não resolve `sw.js` manual nem complexidade de UI.

---

## 5. Desenho da Arquitetura Alvo

### 5.1 Estrutura de Pastas (`src/`)

```text
index.html
public/
  manifest.json
  assets/icons/...
src/
  main.tsx                       # Ponto de entrada Vite + registro do SW
  config.ts                      # APP_CONFIG tipado (readonly)
  styles/
    tokens.css                   # Tokens DS v3 (preservados)
    app.css                      # Primitivos DS v3 (preservados)
  core/                          # ZERO import de React ou DOM de UI
    schema.ts                    # Schemas Zod + tipos canônicos inferidos + constantes
    migrations.ts                # Migrações puras de estado (v1 -> v2) e abas faltantes
    auth.ts                      # Módulo profundo Google OAuth (GIS)
    reconnect.ts                 # Orquestração atômica de reconexão
    api-activity.ts              # Rastreador reativo de chamadas em andamento
    data-service.ts              # Módulo profundo de leitura/escrita + cache + eventos
    ports/
      storage-adapter.ts         # Interface StorageAdapter (costura de persistência)
      auth-provider.ts           # Interface AuthProvider
    adapters/
      local-adapter.ts           # Adapter localStorage + seed de Modo de Teste
      sheets-adapter.ts          # Adapter Google Sheets + linha de alerta + codec Zod
  app/                           # Casca React da aplicação
    App.tsx                      # Roteamento + seleção Welcome vs AppShell
    AppProvider.tsx              # Contexto reativo conectado ao DataService
    useHashRoute.ts              # Hook de rota por hash (#rota?query) com redirect #lote
    LegacyViewHost.tsx           # Ponte temporária (Fases 3–5, removida na Fase 6)
  shared/
    format.ts                    # Formatação pura pt-BR (moeda, datas, meses)
    components/
      AppShell.tsx               # Sidebar + Topbar + BottomNav + StatusBanner
      ApiActivityBar.tsx         # Barra superior GPU + pílula "Sincronizando…"
      Icon.tsx                   # Biblioteca única SVG 24x24 (stroke 2px)
      TooltipPortal.tsx          # Tooltip acessível global (hover 800ms / foco 0ms)
      Modal.tsx                  # Dialog acessível + BottomSheet com física touch 1:1
      ConfirmDeleteBox.tsx       # Confirmação reutilizável exigindo digitar o nome
      StackedBar.tsx             # Barra horizontal empilhada interativa (data-viz)
      SaveSuccessPopup.tsx       # Popup de confirmação pós-salvamento
      ToastViewport.tsx          # Fila reativa de toasts posicionados fora dos botões
      SkeletonView.tsx           # Skeleton estrutural (delay 150ms anti-flicker)
  features/
    welcome/                     # WelcomeView.tsx + lógica de modo de teste
    dashboard/                   # dashboard-domain.ts, avisos-domain.ts, DashboardView.tsx, AvisosPanel.tsx
    lancamentos/                 # lancamentos-domain.ts, lote-domain.ts, lote-storage.ts, LancamentosView.tsx, NovoLancamentoView.tsx, LoteView.tsx
    recorrentes/                 # recorrentes-domain.ts, RecorrentesView.tsx
    orcamento/                   # orcamento-domain.ts, OrcamentoView.tsx
    liberdade/                   # liberdade-domain.ts, LiberdadeView.tsx
    graficos/                    # graficos-domain.ts, GraficosView.tsx
    patrimonio/                  # patrimonio-domain.ts, conquistas-domain.ts, PatrimonioView.tsx
    config/                      # ConfigView.tsx
    ajuda/                       # ajuda-domain.ts, AjudaView.tsx
    design/                      # DesignView.tsx
tests/                           # Suíte Vitest (domínio/core em Node + views em Testing Library)
```

### 5.2 Costuras e Módulos Profundos (`codebase-design`)

1. **Costura `StorageAdapter` (`src/core/ports/storage-adapter.ts`):**
   - Interface enxuta: `mode: 'local' | 'sheets'`, `loadAll(): Promise<RawAppState>`, `saveSheet<K extends SheetName>(sheet: K, rows: AppState[K]): Promise<void>`, `saveAll(state: AppState): Promise<void>`.
   - Satisfeita por `LocalAdapter` e `SheetsAdapter`. Testes de `DataService` e de componentes React usam `LocalAdapter` em memória sem mocks frágeis.
2. **Validação e Coerção na Borda (`src/core/schema.ts` + `SheetsAdapter`):**
   - *Decisão técnica (proposta do arquiteto):* Os schemas Zod aplicam primeiro a mesma coerção tolerante já existente hoje (ex.: decimais `1.234,56` → `1234.56`, booleanos `'true'`/`1` → `true`, colunas opcionais finais ausentes em planilhas antigas preenchidas com padrão). Se mesmo após coerção uma linha específica da planilha estiver estruturalmente inválida (ex.: usuário editou manualmente apesar do alerta e apagou o `id` ou colocou texto inválido em `tipo`), o `SheetsAdapter` **não derruba a tela inteira**: registra o diagnóstico de linha inválida para aviso não-bloqueante na UI e ignora aquela linha na leitura, bloqueando gravações naquela aba até recarregar/corrigir caso haja risco de sobrescrita silenciosa.
3. **`DataService` Reativo (`src/core/data-service.ts`):**
   - Expõe `subscribe(listener: () => void): () => void` além dos métodos de domínio já existentes.
   - Qualquer mutação bem-sucedida (`saveLancamento`, `saveLancamentosBatch`, `saveRecorrente`, `deleteRecorrente`, `confirmarPrevistoInline`, `saveConfig`, `refresh`, etc.) notifica os assinantes automaticamente. O `AppProvider` escuta essa assinatura e atualiza o snapshot React sem precisar de `render()` imperativo global.
4. **Preparação para Importação de Extratos (pós-Fase 6):**
   - Como `DataService.saveLancamentosBatch(linhas: NovoLancamentoInput[])` e os tipos `Lancamento`, `GrupoNome`, `Categoria` e `FormaPagamento` estarão 100% tipados no `core`, o futuro módulo `src/features/importacao/` precisará apenas transformar arquivos externos (`CSV`/`OFX`) em `NovoLancamentoInput[]` validados.

### 5.3 Build, Service Worker e CI/CD

- **Bundler:** `Vite` com `@vitejs/plugin-react` e `base: './'`.
- **PWA (`vite-plugin-pwa`):** estratégia `generateSW` (Workbox) com precache automático de todos os bundles gerados (com hash no nome do arquivo), `skipWaiting: true`, `clientsClaim: true`, e regra `NetworkOnly` / exclusão explícita para `googleapis.com` e `accounts.google.com` (preservando exatamente a regra crítica de segurança do `sw.js` atual).
- **Script externo GIS:** `<script src="https://accounts.google.com/gsi/client" async defer></script>` permanece em `index.html`, tipado via `src/types/google-accounts.d.ts`.
- **Testes e Qualidade:**
  - `npm run typecheck` → `tsc --noEmit`
  - `npm test` → `vitest run` (roda todos os testes de domínio/core + testes de componentes React com `@testing-library/react` + `jsdom`)
  - `npm run build` → `tsc --noEmit && vite build`
- **Deploy GitHub Pages (`.github/workflows/deploy.yml`):**
  - Em todo push no `main`, executa `npm ci` → `npm run typecheck` → `npm test` → `npm run build` e publica `dist/` via `actions/deploy-pages@v4`.
  - *Ação única necessária no repositório GitHub na Fase 1:* em `Settings → Pages → Build and deployment → Source`, selecionar **GitHub Actions** (em vez de *Deploy from a branch*).

---

## 6. Plano das 6 Fases de Migração

Cada fase termina com **100% dos testes passando**, `tsc --noEmit` limpo, build de produção válido e app funcional (podendo ser revertida isoladamente se necessário).

| Fase | Escopo | O que entra | Critério de conclusão (Gate) |
| --- | --- | --- | --- |
| **Fase 1 — Fundação: Vite + TS + PWA Automático + CI** | Infraestrutura de build, testes e deploy sem quebrar o código atual | `package.json` (`typescript`, `vite`, `@vitejs/plugin-react`, `vite-plugin-pwa`, `zod`, `vitest`), `tsconfig.json` (`strict: true`, `allowJs: true` temporário), `vite.config.ts`, migração dos 111 testes de `node:test` para `Vitest`, substituição do `sw.js` manual pelo `vite-plugin-pwa`, e `.github/workflows/deploy.yml`. | `npm run typecheck`, `npm test` (111+ testes verdes) e `npm run build` gerando `dist/` funcional no navegador. |
| **Fase 2 — Core Hexagonal & Domínios em TS Estrito** | Camada de dados, adaptadores e regras financeiras 100% tipadas | `src/core/schema.ts` (Zod + tipos canônicos), `StorageAdapter`, `LocalAdapter.ts`, `SheetsAdapter.ts` (codec + linha de alerta + proteção contra linhas corrompidas), `Migrations.ts`, `Auth.ts`, `Reconnect.ts`, `ApiActivity.ts`, `DataService.ts` (com `subscribe`), `format.ts` e todos os 10 módulos `*-domain.ts`. | Zero arquivos `.js` em `core/` e `*-domain`; novos testes cobrindo validação runtime de linhas válidas/corrompidas do Sheets. |
| **Fase 3 — Shell React + Primitivos + 3 Telas Piloto** | Casca React, coexistência com legado e componentes base | `main.tsx`, `AppProvider.tsx`, `useHashRoute.ts`, `AppShell.tsx`, `ApiActivityBar.tsx`, `Icon.tsx`, `TooltipPortal.tsx`, `Modal.tsx` (incluindo bottom sheet touch), `ConfirmDeleteBox.tsx`, `StackedBar.tsx`, `SaveSuccessPopup.tsx`, `ToastViewport.tsx`, `SkeletonView.tsx` e `<LegacyViewHost />`. Migração de `WelcomeView.tsx`, `AjudaView.tsx` e `DesignView.tsx`. | Navegação fluida entre as 3 telas React e as 9 telas ainda hospedadas no `<LegacyViewHost />`; testes de componentes React ativos. |
| **Fase 4 — Telas de Gestão e Planejamento** | Migração de 4 telas de complexidade média | `OrcamentoView.tsx`, `RecorrentesView.tsx` (edição, desativação limpando previstos futuros e exclusão via `<ConfirmDeleteBox />`), `LiberdadeView.tsx` e `PatrimonioView.tsx` (contas, metas e 4 modais de histórico/encerramento). | 7 de 12 telas em `.tsx`; testes de UI cobrindo confirmação de exclusão e modais auditados de Patrimônio. |
| **Fase 5 — Telas Analíticas e Configurações** | Migração de 3 telas ricas em interação visual | `DashboardView.tsx` + `AvisosPanel.tsx` (ações inline com estado ocupado), `GraficosView.tsx` (`<StackedBar />`, drill-downs e combinações salvas) e `ConfigView.tsx` (cartões/swatches, input numérico direto de `%`, categorias inline e edição de `tipo_investimento`). | 10 de 12 telas em `.tsx`; zero perda de foco ao digitar `%` ou interagir com filtros/segmentos; testes cobrindo drill-downs e regras de Config. |
| **Fase 6 — Lançamentos (`Extrato`, `Novo`, `Lote`) + Limpeza Final** | Migração das 3 telas mais densas e remoção total do legado JS | `LancamentosView.tsx`, `NovoLancamentoView.tsx` (prévia ao vivo + `<SaveSuccessPopup />`) e `LoteView.tsx` (grid de 1–50 linhas com replicação de linha-modelo e rascunho em `localStorage` nativo em estado React). Remoção de `<LegacyViewHost />` e da pasta `js/` antiga; ativação de `allowJs: false` no `tsconfig.json`. | **100% TypeScript estrito (`allowJs: false`)**, zero `.js` residual, todos os testes unitários e de UI verdes, app pronto para iniciar o Importador de Extratos. |

---

## 7. Decisões Deixadas para o Implementador

- Organização fina de subcomponentes privados dentro de cada pasta `src/features/<feature>/` (ex.: extrair `LoteRow.tsx` ou manter junto de `LoteView.tsx` conforme legibilidade).
- Escolha entre manter helpers de teste compartilhados em `tests/helpers/` para montar `<AppProvider>` com `LocalAdapter` em memória.
- Configuração exata de chunks no `vite.config.ts` (ex.: separar `vendor-react` do código do app para otimizar cache de longo prazo no PWA).
