# Changelog

Todas as mudanças relevantes do **Minhas Finanças** são documentadas neste arquivo.
O projeto segue [Versionamento Semântico (SemVer)](https://semver.org/lang/pt-BR/).

## [1.0.0] - 2026-12-04

Primeira versão estável de produção do PWA **Minhas Finanças** (React 19 + TypeScript estrito + Vite + PWA offline + Google Sheets como backend privado).

### Segurança, Integridade e Proteção contra Perda de Dados (Etapa 1)
- Bloqueio de escrita em modo somente leitura offline (`offlineReadOnly`) para impedir sobrescrita da planilha com cache desatualizado.
- Fila serializada de escrita (`enqueueWrite`) no `data-service`, eliminando condições de corrida entre gravações simultâneas.
- Parsing estrito de números (formato PT-BR e detecção de células corrompidas) e booleanos no `sheets-adapter`, acionando quarentena automática de linhas inválidas.
- Gravação atômica em única requisição `PUT` com padding de linhas remanescentes, pré-verificação de quarentena em operações multi-aba e recuperação segura em retentativa de criação de recorrentes.
- Singleflight, `epoch` seguro em `clearToken` e timeout de 60s na autenticação Google GIS; recuperação automática de `spreadsheetId` órfão (HTTP 404); política estrita de `Content-Security-Policy` em `index.html`.

### Regras de Negócio, Performance e Arquitetura (Etapa 2)
- Proteção reforçada de regras de negócio: verificação real de saldo ao encerrar contas arquivadas, cascata automática ao renomear categorias (Lançamentos, Recorrentes, Orçamento, Metas e Investimentos), sincronização bidirecional entre meta obrigatória de Reserva de Emergência e `Config.reserva_ideal`, e validação rígida de datas reais do calendário e `dia_fechamento`.
- Correção de bugs de domínio e UI: separação de categorias homônimas entre grupos nos gráficos, preservação de previstos históricos anteriores ao `mesCorte`, recuperação de JSON corrompido no `local-adapter` e drag-to-dismiss confiável em bottom sheets (`Modal.tsx`).
- Remoção completa da dependência `zod` em favor de validadores TypeScript puros das 12 abas (~86 kB a menos no bundle principal).
- Otimização de desempenho: cache imutável de snapshot no `data-service` (com proteção contra cache obsoleto), isolamento de `ToastContext` no `AppProvider`, derivação direta de históricos em `PatrimonioView`, algoritmos lineares `O(N)` em `calcularVisaoAnual`, `calcularPatrimonio`, `avaliarOrcamentoMes`, `avisos-domain` e `liberdade-domain`, além de `useDeferredValue` na busca e debounce na persistência do rascunho em lote.

### Enxugamento e Boas Práticas (Etapa 3)
- Remoção de código morto (`legacyState`, `buildConicGradient`, métodos não utilizados) e poda de mais de 200 linhas de CSS morto em `app.css`.
- Unificação de alertas de teto de orçamento (`notificarAlertasTeto`), aritmética de meses (`shiftMes`), ícones SVG em `AvisosPanel` e `useMediaQuery` via `matchMedia`.
- Decomposição modular de `NovoLancamentoView` (`NovoLancamentoPreview`) e `ConfigView` (`SwatchPicker`, `SistemaSection`).
- Deep link direto da tela Liberdade Financeira para categorias em Configurações (`?aba=categorias&grupo=Liberdade%20financeira`).

### Funcionalidades Principais da v1.0.0
- Dashboard mensal e visão anual, painel de avisos do dia, seletor interativo de mês (`MonthPicker`) e alertas proativos de tetos de orçamento (80% e 100%).
- Lançamentos individuais, em lote (com linha-modelo e rascunho local automático), paginação e confirmação via `ConfirmDialog`.
- Recorrentes permanentes e parcelamentos temporários com seletor de mês, aba de encerradas, projeção clicável dos próximos 3 meses, suporte a parcela em andamento e edição completa.
- Orçamento por grupo e categoria, Liberdade Financeira (Reserva de Emergência + carteira de investimentos), Patrimônio (contas, evolução, metas e conquistas) e Gráficos interativos.
