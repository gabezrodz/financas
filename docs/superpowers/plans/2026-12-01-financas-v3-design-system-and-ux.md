# Finanças Pessoais v3 — Plano de Implementação (Design System v3, UX/UI e Melhorias)

> **Status:** Planejamento — aguardando aprovação antes de editar código de produto.
> **Base:** Commit `d953dde` (`main`, 77/77 testes passando) + Protótipo/Design System v3 (`prototipo-financas-v3.html`) + 9 melhorias solicitadas.

## Resposta direta — O que significa `1m`?

No lançamento em massa atual (`js/features/lancamentos/lote-view.js`), o selo `1m` abaixo do número da linha significava **"1 campo editado manualmente"** (no print, o campo `Tipo` da linha 3 tinha borda laranja indicando que havia sido alterado manualmente e desvinculado da linha-modelo).

- **Problema:** o texto `1m` parece "1 minuto" ou "1 mês" e ainda desalinha a coluna `#`.
- **Solução (Design System v3):** remover o selo `1m` por completo e adotar o padrão visual do protótipo v3:
  - Célula copiada da linha-modelo → fundo verde suave (`.rep` / `--accent-soft`).
  - Célula editada manualmente → barra lateral roxa (`.own` / `box-shadow: inset 3px 0 0 var(--cel)`).
  - Legenda clara no rodapé explicando as duas marcações.

---

## Mapa de Skills por Etapa

| Etapa | Escopo (Itens) | Skills aplicadas |
| --- | --- | --- |
| **1. Design System v3 à risca + `DESIGN.md` + tela `#design`** | Itens 7 e 9 | `impeccable` (`document`, `extract`, `typeset`, `colorize`, `layout`), `tdd`, `ponytail` |
| **2. Reconexão Google com atualização imediata** | Item 1 | `systematic-debugging`, `tdd` |
| **3. Vários lançamentos como aba + Cache local + Reset + Fim do `1m`** | Itens 2, 3, 4 e 6 | `tdd`, `impeccable` (`layout`, `clarify`), `emil-design-eng`, `mobile-native` |
| **4. Gráficos interativos clicáveis** | Item 8 | `tdd`, `emil-design-eng`, `mobile-native`, `impeccable` |
| **5. Auditoria UX/UI/Layout de todas as telas + Stress-test + Revisão final** | Item 5 + minors da v2 | `impeccable` (`critique`, `audit`, `polish`, `adapt`), `break-ui`, `mobile-native`, `code-review`, `verification-before-completion` |

---

## Etapa 1 — Design System v3 à risca + `DESIGN.md` + Tela `#design` (Itens 7 e 9)

**Objetivo:** Migrar toda a base visual do app para seguir à risca o Design System v3 anexado, preservando zero frameworks/bundler e compatibilidade offline.

### Alterações planejadas
1. **Tokens exatos (`css/tokens.css`):**
   - Aplicar a paleta validada para daltonismo ($\Delta E \ge 8$, diferença visível $\ge 15$, contraste $\ge 3:1$) separadamente para claro (`:root`) e escuro (`[data-theme="dark"]` e `prefers-color-scheme: dark`):
     - Superfícies/tinta: `--page`, `--surface`, `--sunken`, `--line`, `--line-strong`, `--ink`, `--ink-2`.
     - Marca e semântica: `--accent`, `--accent-ink`, `--accent-soft`, `--pos`, `--neg`, `--info`, `--cel`.
     - Séries: `--s-blue`, `--s-teal`, `--s-violet`, `--s-amber`, `--s-magenta`, `--s-green`, `--pix`, `--card`, `--meta`, `--mark`.
     - Escala tipográfica (`--fs-11` a `--fs-36`), espaçamento (`--sp-1` a `--sp-8`), raios (`--r-sm`, `--r-md`, `--r-lg`, `--r-full`), `--sh-pop`, `--touch: 44px`.
   - Mapear aliases legados (se algum módulo interno ainda referenciar) para os novos tokens até concluir a Etapa 5, removendo sobras ao final.
2. **Tipografia (`index.html`, `css/tokens.css`, `sw.js`):**
   - Carregar `Inter` (400/500/600/700) e `Space Grotesk` (500/600/700) com `font-variant-numeric: tabular-nums` em `.num` / `.big-num`, mantendo fallback nativo (`system-ui, -apple-system, "Segoe UI", sans-serif`) offline.
   - Atualizar `meta[name="theme-color"]` dinâmico (`#0E6655` / `#0B0E10` conforme tema).
   - Atualizar `tests/mobile-layout-tokens.test.js` para validar os novos tokens v3 (substituindo intencionalmente a checagem antiga de `-apple-system`-only da v2 F7).
3. **Biblioteca única de ícones SVG (`js/shared/icons.js`):**
   - Portar o conjunto de ícones stroke `24×24` (`viewBox="0 0 24 24"`, `stroke-width="2"`) do protótipo v3 + `GLOGO`, eliminando caracteres Unicode (`◔`, `≡`, `⚙`, `△`, `↻`) em navegação, botões, avisos e tags.
4. **Primitivos CSS do Design System v3 (`css/app.css`):**
   - `.panel`, `.band` (faixa de KPIs com divisores de `1px`), `.split` / `.split.w32` / `.split.w23` / `.stk`, `.alert` com borda esquerda de `3px` (`late`, `ok`, `cel`), `.prev` hachurado com contorno interno, `.swatch` + `.swatch.custom` (círculo arco-íris com `+`), `.grows` + `.tag`, `.lgrid` / `.lgrid.ent` + `.rep` / `.own`, `.testbar`, `.sheet`, `.dlg`, micro-interações `ease-out` (`cubic-bezier(0.23, 1, 0.32, 1)` + `:active` sutil) respeitando `prefers-reduced-motion`.
   - Princípio **"Saída não é alarme"**: valores normais de saída usam `--ink` neutro; `--neg` fica reservado a atrasos, estouro de meta/teto e erros.
5. **Documentação e tela viva:**
   - Criar `DESIGN.md` na raiz do repositório documentando tokens, semântica de cores, tipografia, componentes e regras de uso.
   - Adicionar tela `#design` (`js/features/design/design-view.js`, acessível no rodapé da sidebar e no menu "Mais" no mobile) exibindo tokens ao vivo nos dois temas, botões, controles, estados, avisos e galeria de ícones.

### Verificação da Etapa 1
- Testes automatizados validando presença dos tokens exatos claro/escuro em `css/tokens.css`, contraste/estrutura e renderização da tela `#design`.

---

## Etapa 2 — Reconexão Google com atualização imediata (Item 1)

**Objetivo:** Ao clicar em **Reconectar Google** (no banner, na sidebar ou no estado vazio) e concluir o login OAuth, a página atual deve atualizar os dados imediatamente da planilha do Google, remover o banner de reconexão e re-renderizar a tela ativa sem precisar recarregar a página.

### Causa raiz identificada
- Em `js/app.js`, `handleReconnect()` chama `await auth.signIn()` sem aguardar `data.refresh()` nem `render()`.
- O callback `auth.onStateChange()` dispara `data.refresh().catch(() => {}).finally(() => render())` em paralelo, engolindo silenciosamente qualquer erro e podendo correr contra `loadPromise` em andamento ou deixar `offlineReadOnly`/`authBanner` desatualizado.

### Alterações planejadas
1. Extrair/organizar um coordenador testável de reconexão (`js/core/reconnect.js` ou helper exportado em `js/app.js`) que:
   - Executa `await auth.signIn()`.
   - Seleciona o adapter `sheets` e limpa dados do modo teste se aplicável.
   - Executa `await data.refresh()` (forçando recarga mesmo após estado `offlineReadOnly` / `authRequired`, invalidando `state` anterior).
   - Limpa `state.authBanner` e aguarda `await render()` na rota atual.
   - Evita corrida/duplo refresh entre `handleReconnect()` e `auth.onStateChange()`.
   - Se `refresh()` falhar, exibe erro claro ao usuário em vez de engolir silenciosamente.
2. Em `js/core/data-service.js`: garantir que `refresh()` sempre substitua uma recarga anterior ou aguarde e force novo `adapter.loadAll()`, zerando `offlineReadOnly` e `authRequired` ao sucesso.

### Verificação da Etapa 2 (TDD RED → GREEN)
- Criar `tests/reconnect-refresh.test.js` cobrindo:
  1. Reconexão após `AuthExpiredError` / `offlineReadOnly` força novo `loadAll()`, limpa banner e dispara `render()` com dados atualizados.
  2. Reconexão vinda do modo de teste descarta dados de exemplo, muda para `sheets`, carrega dados reais e renderiza.
  3. Falha na recarga após OAuth reporta erro ao usuário (não falha em silêncio).

---

## Etapa 3 — Vários lançamentos como aba + Cache local + Reset + Fim do `1m` (Itens 2, 3, 4 e 6)

**Objetivo:** Integrar o lançamento em massa dentro de **Lançamentos**, persistir rascunho no cache do navegador/celular, adicionar botão **Resetar** e eliminar completamente o `1m` e os selects cortados.

### Alterações planejadas
1. **Aba dentro de Lançamentos (Item 2):**
   - Em `js/features/lancamentos/lancamentos-view.js`, adicionar controle segmentado `.seg` no topo: **Extrato** | **Vários lançamentos** (controlado via `?aba=lote`).
   - Remover o item avulso *Vários lançamentos* da sidebar (`js/shared/nav.js`); manter `#lote` redirecionando para `#lancamentos?aba=lote` por compatibilidade.
   - Atualizar o bottom sheet `+` no mobile para abrir `#lancamentos?aba=lote`.
2. **Persistência em cache local (Item 3):**
   - Criar módulo puro de persistência `js/features/lancamentos/lote-storage.js` salvando/restaurando em `localStorage` com chave isolada por modo (`financas_lote_draft_${mode}_v1`):
     - `etapa`, `qtd`, `tipo`, `preencher`, `campos` (serializado como array), `modelo`, `linhas` (com `overrides` serializados como array) e `updatedAt`.
   - Salvar a cada edição (linha-modelo, checkboxes de replicação, linhas individuais, adicionar/duplicar/remover linha).
   - Restaurar automaticamente ao recarregar a página/app (exibindo sutil indicação "Rascunho restaurado" ou contador).
   - Limpar o rascunho ao: (a) salvar todos com sucesso, (b) clicar em **Resetar**, (c) sair da conta / alternar modo teste ↔ Google.
3. **Botão Resetar (Item 4):**
   - Adicionar botão **Resetar** visível na barra de ações de **Vários lançamentos**.
   - Se houver conteúdo digitado/modificado, pedir confirmação inline (alerta `.alert.late` no estilo v3, sem `window.confirm` feio) antes de limpar linhas, modelo e cache `localStorage`.
4. **Layout v3 e remoção do `1m` (Itens 6 e 7):**
   - Migrar a tabela de linhas para `.lgrid` (saída) e `.lgrid.ent` (entrada — sem coluna inútil de Forma/Grupo), com larguras folgadas para que nenhum select corte `"Ent..."` ou `"Real..."`.
   - Usar linha-modelo inline `.lrow.model` (com badge `M` e dropdown `Campos copiados (N)` ou chips claros) + `.rep` (verde suave) e `.own` (borda interna roxa) no lugar do `1m`.
   - No mobile (`< 900px`), renderizar cada linha como card `.lrow` em grid de 2 colunas com `input, select { font-size: 16px }` (zero zoom no iOS).

### Verificação da Etapa 3 (TDD RED → GREEN)
- Criar `tests/lote-storage-and-tabs.test.js` cobrindo serialização/restauração de rascunho (incluindo `Set` de `campos` e `overrides`), isolamento por modo (`local` vs `sheets`), comportamento do `Resetar`, limpeza pós-salvamento e ausência do selo `1m`.

---

## Etapa 4 — Gráficos interativos clicáveis (Item 8)

**Objetivo:** Tornar todos os 6 gráficos da tela **Gráficos** clicáveis/tocáveis (desktop, mobile e teclado), revelando valores exatos e detalhamento contextual.

### Alterações planejadas
1. **Donut SVG interativo (`js/shared/charts.js`):**
   - Evoluir `renderDonut()` de `conic-gradient` estático para SVG `<circle>`/`<path>` com segmentos clicáveis (`data-donut-slice`, `role="button"`, `tabindex="0"`, estado ativo com leve destaque/escala e `aria-pressed`), mantendo a mesma estética limpa e separação visual entre fatias.
2. **Interatividade em todos os 6 blocos (`js/features/graficos/graficos-view.js` + `graficos-domain.js`):**
   - **1. Para onde foi o dinheiro:** clicar em uma fatia do donut ou linha da legenda seleciona o grupo, atualiza o centro do donut com grupo + `R$` + `%` e abre painel `.det` abaixo com as categorias daquele grupo ordenadas por valor. Clicar novamente volta ao total geral.
   - **2. Meta × real (% da renda):** clicar em qualquer grupo (ou Total) abre painel `.det` com: Real (`R$` e `%`), Meta (`R$` e `%`), Diferença (`dentro` / `passou R$ X`) e link rápido para ver no Extrato.
   - **3. Alocação dos investimentos + Composição:** clicar diretamente nas fatias da rosca SVG (além dos botões `.abtn`) alterna o bucket na Composição; clicar em qualquer barra da Composição mostra valor hoje, total aportado e rendimento (`R$` e `%`).
   - **4. Gastos por categoria:** clicar em qualquer linha `.catr` abre painel `.det` mostrando divisão Pix/dinheiro vs Cartão (`R$` e `%`) e lista dos lançamentos daquela categoria no mês.
   - **5. Custos fixos detalhados:** clicar em qualquer barra abre `.det` com valor exato (`R$`), `%` dos custos fixos, `%` da renda e os lançamentos correspondentes.
   - **6. Soma de categorias:** clicar na barra/resumo expande a quebra item a item das categorias selecionadas (Pix vs Cartão e participação percentual).
3. Usar as cores validadas v3 (`--pix`, `--card`, `--meta`, `--s-blue..--s-green`) em todos os gráficos.

### Verificação da Etapa 4 (TDD RED → GREEN)
- Criar `tests/graficos-interativo.test.js` validando geração de fatias SVG clicáveis, cálculo de drill-down por grupo/categoria/investimento e estado selecionado/desselecionado.

---

## Etapa 5 — Auditoria UX/UI/Layout de todas as telas + Stress-test + Revisão Final (Item 5 + minors v2)

**Objetivo:** Alinhar 100% das telas restantes ao Design System v3, corrigir desalinhamentos, cortes e sobras, stress-testar casos extremos e validar no navegador real.

### Alterações planejadas por tela
1. **Navegação e Chrome (`js/shared/nav.js`, `js/app.js`):**
   - Exibir o seletor de mês `< Dezembro 2026 >` **apenas** nas telas dependentes de mês (`Dashboard`, `Lançamentos`, `Orçamento`, `Gráficos`) — ocultando em `Configurações`, `Liberdade`, `Patrimônio`, `Recorrentes`, `Novo` e `Design`.
   - Bottom nav mobile com 5 itens (Início, Extrato, `+`, Liberdade, Mais/Ajustes) + `padding-bottom: calc(100px + env(safe-area-inset-bottom))` no `main` para nunca cortar botões no fim da tela (como `Adicionar cartão`).
   - Fechar modais/sheets/popovers com `Escape` em todas as telas.
2. **Configurações (`js/features/config/config-view.js`):**
   - **Cartões:** substituir a barra laranja gigante `<input type="color">` por `.swatch` circulares + `.swatch.custom` (círculo arco-íris com `+` sobre input oculto), lista com `.cardmini` (`44×28px`) e edição inline `.editor`.
   - **Porcentagens por grupo:** manter todos os 7 tooltips educativos e a trava exata de 100%, adicionando a barra empilhada `.stack` abaixo dos steppers (igual ao protótipo v3).
   - **Categorias de saída e entrada:** layout `.grows` exibindo todos os grupos com `.tag` clicáveis e editor inline para renomear/desativar/reativar (sem precisar alternar grupo por grupo).
   - **Marcos, Instalar app e Conta Google:** alinhados ao visual `.panel` / `.tag` / `.gbtn`.
3. **Dashboard (`js/features/dashboard/dashboard-view.js`):**
   - Faixa de KPIs `.band`, layout `.split.w32` com duas colunas `.stk` independentes (sem vãos vazios), avisos `.alert` com borda esquerda de `3px`, barras `.bar` com `.prev` hachurado + `.mark` vertical, saídas em tinta neutra `--ink`.
4. **Demais telas (`Welcome`, `Novo`, `Recorrentes`, `Orçamento`, `Liberdade`, `Patrimônio`):**
   - Aplicar `.panel`, `.band`, `.split`, `.seg`, `.opts`, `.big` (input de valor grande com `Space Grotesk`), ícones SVG unificados e correções dos minors herdados da v2:
     - Remover duplicata de `'Reserva'` no seed demo (`local-adapter.js`).
     - Remover código morto de Metas em `patrimonio-view.js`.
     - Garantir que o tooltip de `valor_hoje` em `liberdade-view.js` não seja cortado por `.scroll-x`.
     - Uniformizar formatação monetária (`formatBRL` / `formatBRLShort`).
5. **Stress-test (`break-ui`) & validação real em navegador (`impeccable` + `mobile-native`):**
   - Verificar todas as telas em `320px`, `360px`, `390px`, `425px` e `1280px` (claro e escuro), sem overflow horizontal (`scrollWidth <= clientWidth`), sem textos cortados, alvos de toque $\ge 44\text{px}$, e casos extremos (nomes longos, 0 lançamentos, valores na casa dos milhões, muitas categorias/cartões).
6. **Service Worker + Revisão Independente + Verificação final:**
   - Atualizar lista de cache e versão em `sw.js` (`financas-app-v11`), incluindo `js/shared/icons.js`, `js/features/design/design-view.js` e `js/features/lancamentos/lote-storage.js`.
   - Rodar `npm test` + `node --check` em todos os arquivos JS + revisão de código independente (`code-review`) antes de concluir.
