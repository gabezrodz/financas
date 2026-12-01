# ADR-0004: Estrutura feature-first e migrações aditivas no Google Sheets

- **Status:** Aceito
- **Data:** 2026-12-01

## Contexto

Com a evolução v2 (`F1`–`F10`), o app passa de 7 para 10 telas, ganha novos domínios (avisos, conquistas, liberdade financeira, gráficos analíticos, lançamento em lote) e precisa evoluir o schema de planilhas **já em produção** (`Financas App - Backend` v1 com 9 abas) sem perder dados dos usuários. Manter todas as telas numa pasta plana `js/ui/` e toda a persistência num único `js/data/data.js` levaria o código a mais de 20 arquivos sem coesão e um monolito de 1.200+ linhas.

## Decisão

1. **Arquitetura feature-first com módulos profundos (`js/core/`, `js/shared/`, `js/features/`):**
   - `js/core/` concentra infraestrutura transversal e o seam único de persistência (`LocalAdapter` e `SheetsAdapter`), além de `auth.js`, `schema.js`, `migrations.js` e a fachada modular `data-service.js` composta por repositórios de domínio.
   - `js/shared/` concentra utilitários e primitivas de UI reutilizadas em múltiplas telas (`format.js`, `tooltip.js`, `nav.js`, `charts.js`, `modal.js`, `pwa-install.js`).
   - `js/features/<feature>/` agrupa o domínio puro + views daquela funcionalidade (`welcome`, `dashboard`, `lancamentos`, `recorrentes`, `orcamento`, `liberdade`, `graficos`, `patrimonio`, `config`).
   - Zero frameworks e zero build step: 100% ES Modules nativos compatíveis com GitHub Pages e `sw.js`.

2. **Migrações aditivas e idempotentes no Google Sheets (`js/core/migrations.js`):**
   - Planilhas v1 existentes nunca têm abas recriadas nem colunas reordenadas.
   - Ao carregar a planilha, o `SheetsAdapter` inspeciona os títulos de abas existentes (`spreadsheets.get?fields=sheets.properties.title`) e:
     - cria apenas abas ausentes (`Avisos`, `Conquistas`, `ValoresInvestimento`) via `spreadsheets:batchUpdate` (`addSheet`) e grava seus cabeçalhos em `A1`;
     - para abas existentes (`Categorias`, `Metas`), **novas colunas são sempre anexadas ao final** (`tipo_investimento, obrigatoria` em `Categorias`; `categoria, obrigatoria` em `Metas`), garantindo alinhamento posicional 100% preservado para linhas antigas;
     - garante a existência da categoria/meta obrigatória `Reserva de emergência` de forma idempotente (sem duplicar).

## Alternativas consideradas

- **Manter camadas horizontais (`js/domain/`, `js/data/`, `js/ui/views/`, `js/ui/components/`):** menor diff imediato, mas toda nova feature obrigaria abrir 4 diretórios diferentes e aumentaria o acoplamento mental conforme o projeto cresce.
- **Inserir novas colunas no meio de `Metas` (`id, nome, valor_alvo, categoria, obrigatoria, prazo, ativa`):** corromperia linhas v1 já gravadas na planilha real dos usuários ou exigiria reescrita arriscada de dados em produção.

## Consequências

- **Positivas:** cada marco (`M1`–`M4`) trabalha isolado em sua pasta de feature; zero risco de perda de dados para planilhas v1 em uso; testes unitários continuam rodando em <300ms com `node --test`.
- **Negativas / Cuidados:** exige 1 commit de refatoração segura (`safe-refactor`) antes do Marco 1 e manter `PRECACHE_ASSETS` em `sw.js` sincronizado (já protegido por teste automatizado em `tests/pwa-assets.test.js`).
