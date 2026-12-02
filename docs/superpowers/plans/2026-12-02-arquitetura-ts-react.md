# Migração Arquitetural (TypeScript Estrito + Core Hexagonal + React + Vite) — Plano de Implementação

> **For agentic workers:** Executar fase por fase com verificação obrigatória (`npm run typecheck`, `npm test`, `npm run build`) e commit ao final de cada fase.

**Goal:** Migrar o **Minhas Finanças** para TypeScript estrito (`allowJs: false` ao final) com Core Hexagonal puro (`Zod` na borda do Google Sheets), UI declarativa em React 19 + Vite + `vite-plugin-pwa`, preservando 100% da compatibilidade com planilhas e `localStorage` existentes.

**Architecture:** Vertical Slices (`src/features/<feature>/*-domain.ts` + `*View.tsx`) sobre um Core profundo 100% agnóstico de React (`src/core/` com costura `StorageAdapter` satisfeita por `LocalAdapter` e `SheetsAdapter`), com ponte temporária `<LegacyViewHost />` durante as Fases 3–5.

**Tech Stack:** TypeScript 5.x (`strict: true`), React 19, Vite 6, `vite-plugin-pwa` (Workbox), Zod 3, Vitest + `@testing-library/react` + `jsdom`, GitHub Actions Pages.

**Spec:** `docs/superpowers/specs/2026-12-02-arquitetura-ts-react-design.md`

## Global Constraints
- `src/core/` e `src/features/*/*-domain.ts` nunca importam `react` ou APIs de DOM de UI.
- Todas as 12 abas do Google Sheets, ordem exata de colunas, linha 1 de alerta vermelho e chaves de `localStorage` permanecem 100% compatíveis.
- Design System v3 (`src/styles/tokens.css`, `src/styles/app.css`, `DESIGN.md`) mantido intacto.
- Service Worker gerado automaticamente por `vite-plugin-pwa` nunca intercepta `googleapis.com` ou `accounts.google.com`.
- Cada fase termina com `npm run typecheck`, `npm test` e `npm run build` verdes + commit próprio.

## Review Focus
1. **Planilha legada / linha corrompida:** `SheetsAdapter.loadAll()` tolera abas v1/v2 sem linha de alerta e coloca em quarentena linhas estruturalmente inválidas sem derrubar o app nem sobrescrever silenciosamente a aba.
2. **Sessão e chaves `localStorage` preservadas:** reconexão Google, troca de conta, modo de teste, caches offline e rascunho de lote continuam usando exatamente as mesmas chaves.
3. **Sem perda de foco em formulários vivos:** digitação de `%` em Configurações, edição em grid de 1–50 linhas no Lote e confirmação digitada de exclusão mantêm foco estável.
4. **Coexistência limpa nas Fases 3–5:** `<LegacyViewHost />` re-executa e limpa corretamente ao trocar rota/mês/aba sem vazar listeners ou estado obsoleto.
5. **PWA e GitHub Pages (`base: './'`):** `index.html`, manifest, ícones PNG/SVG e Workbox funcionam sob subcaminho `/financas/` e sem interceptar chamadas OAuth/Sheets.

---

### Fase 1: Fundação — Vite + TypeScript + Vitest + `vite-plugin-pwa` + CI/CD
**Files:**
- Modify: `package.json`, `.gitignore`, `index.html`
- Create: `tsconfig.json`, `vite.config.ts`, `src/types/google-accounts.d.ts`, `public/manifest.json`, `public/assets/icons/*`, `.github/workflows/deploy.yml`
- Modify: `tests/*.test.js` (adaptar import para `vitest` / `node:test` rodando no Vitest com 111+ testes verdes; ajustar `tests/pwa.test.js` para validar `vite.config.ts` + `public/manifest.json` + ícones)

- [ ] Instalar dependências (`react`, `react-dom`, `zod`, `typescript`, `vite`, `@vitejs/plugin-react`, `vite-plugin-pwa`, `vitest`, `@testing-library/react`, `@testing-library/jest-dom`, `jsdom`, `@types/react`, `@types/react-dom`).
- [ ] Configurar `tsconfig.json` (`strict: true`, `allowJs: true` temporário, `noEmit: true`), `vite.config.ts` (`base: './'`, `VitePWA` com `navigateFallbackDenylist` e exclusão de `googleapis.com`/`accounts.google.com`) e `.github/workflows/deploy.yml`.
- [ ] Copiar `manifest.json` e `assets/icons/*` para `public/` e atualizar `index.html` para entrada Vite.
- [ ] Adaptar os 111 testes existentes para `vitest run`, verificar `npm run typecheck`, `npm test` e `npm run build`.
- [ ] Commit da Fase 1.

### Fase 2: Core Hexagonal & Domínios em TypeScript Estrito
**Files:**
- Create: `src/config.ts`, `src/shared/format.ts`, `src/core/ports/storage-adapter.ts`, `src/core/ports/auth-provider.ts`, `src/core/schema.ts`, `src/core/migrations.ts`, `src/core/auth.ts`, `src/core/reconnect.ts`, `src/core/api-activity.ts`, `src/core/adapters/local-adapter.ts`, `src/core/adapters/sheets-adapter.ts`, `src/core/data-service.ts`
- Create: todos os domínios em `src/features/*/*-domain.ts` + `src/features/lancamentos/lote-storage.ts` + `src/features/ajuda/ajuda-domain.ts`
- Modify: re-exports temporários em `js/` apontando para `src/` (ou imports diretos nas views legadas) + atualizar testes para importar `src/`

- [ ] Definir schemas Zod + tipos canônicos + constantes em `src/core/schema.ts` e interfaces de costura em `src/core/ports/`.
- [ ] Implementar `SheetsAdapter.ts` com parsing Zod tolerante + quarentena de linhas corrompidas (bloqueando gravação na aba afetada + expondo diagnóstico) + linha de alerta vermelha.
- [ ] Implementar `LocalAdapter.ts`, `Migrations.ts`, `Auth.ts`, `Reconnect.ts`, `ApiActivity.ts` e `DataService.ts` (com `subscribe()` reativo).
- [ ] Migrar todos os 10 módulos `*-domain.ts` + `lote-storage.ts` + `format.ts` em TS estrito.
- [ ] Adicionar testes de validação runtime e quarentena em `tests/sheets-adapter.test.ts`; rodar `typecheck`, `test`, `build` e commitar.

### Fase 3: Shell React + Primitivos Compartilhados + 3 Telas Piloto
**Files:**
- Create: `src/styles/tokens.css`, `src/styles/app.css`, `src/main.tsx`, `src/app/App.tsx`, `src/app/AppProvider.tsx`, `src/app/useHashRoute.ts`, `src/app/LegacyViewHost.tsx`
- Create: `src/shared/components/{AppShell,ApiActivityBar,Icon,TooltipPortal,Modal,ConfirmDeleteBox,StackedBar,SaveSuccessPopup,ToastViewport,SkeletonView}.tsx`, `src/shared/pwa-install.ts`, `src/shared/modal.ts`, `src/shared/charts.ts`
- Create: `src/features/welcome/WelcomeView.tsx`, `src/features/ajuda/AjudaView.tsx`, `src/features/design/DesignView.tsx`

- [ ] Mover estilos DS v3 para `src/styles/` e montar `src/main.tsx` + `AppProvider` + `AppShell` + `LegacyViewHost`.
- [ ] Implementar todos os primitivos compartilhados tipados (`Icon`, `Modal`/`BottomSheet`, `ConfirmDeleteBox`, `StackedBar`, `SaveSuccessPopup`, `TooltipPortal`, `ApiActivityBar`, `ToastViewport`, `SkeletonView`).
- [ ] Migrar `WelcomeView.tsx`, `AjudaView.tsx` e `DesignView.tsx` e adicionar testes de UI com `@testing-library/react`.
- [ ] Rodar `typecheck`, `test`, `build` e commitar.

### Fase 4: Migração das Telas de Gestão e Planejamento
**Files:**
- Create: `src/features/orcamento/OrcamentoView.tsx`, `src/features/recorrentes/RecorrentesView.tsx`, `src/features/liberdade/LiberdadeView.tsx`, `src/features/patrimonio/PatrimonioView.tsx`
- Modify: `src/app/App.tsx`

- [ ] Migrar as 4 telas mantendo 100% da paridade funcional (tetos, exclusão confirmada de recorrentes, tooltips de Liberdade, 4 modais auditados de Patrimônio).
- [ ] Adicionar testes de UI cobrindo confirmação digitada e modais.
- [ ] Rodar `typecheck`, `test`, `build` e commitar.

### Fase 5: Migração das Telas Analíticas e Configurações
**Files:**
- Create: `src/features/dashboard/AvisosPanel.tsx`, `src/features/dashboard/DashboardView.tsx`, `src/features/graficos/GraficosView.tsx`, `src/features/config/ConfigView.tsx`
- Modify: `src/app/App.tsx`

- [ ] Migrar `DashboardView` + `AvisosPanel`, `GraficosView` (`<StackedBar />` + todos os drill-downs + combinações salvas) e `ConfigView` (swatches, input numérico direto de `%`, categorias + `tipo_investimento` + `<ConfirmDeleteBox />`).
- [ ] Adicionar testes de UI cobrindo drill-downs e digitação direta de `%`.
- [ ] Rodar `typecheck`, `test`, `build` e commitar.

### Fase 6: Migração de Lançamentos (`Extrato`, `Novo`, `Lote`) + Limpeza Final
**Files:**
- Create: `src/features/lancamentos/LancamentosView.tsx`, `src/features/lancamentos/NovoLancamentoView.tsx`, `src/features/lancamentos/LoteView.tsx`
- Modify: `src/app/App.tsx`, `tsconfig.json` (`allowJs: false`), `DESIGN.md`
- Delete: `src/app/LegacyViewHost.tsx`, `js/`, `css/`, `sw.js`, `manifest.json` (raiz duplicada), `assets/` (raiz duplicada)

- [ ] Migrar `LancamentosView`, `NovoLancamentoView` (prévia ao vivo + `<SaveSuccessPopup />`) e `LoteView` (grid de 1–50 linhas com rascunho persistido em `localStorage`).
- [ ] Remover `<LegacyViewHost />`, arquivos legados duplicados e ativar `allowJs: false` no `tsconfig.json`.
- [ ] Rodar `npm run typecheck`, `npm test`, `npm run build` e revisão independente do branch inteiro antes do push final.
