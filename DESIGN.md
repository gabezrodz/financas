# Design System v3 — Minhas Finanças

Sistema visual canônico do aplicativo **Minhas Finanças**, seguido à risca em `src/styles/tokens.css`, `src/styles/app.css`, `src/shared/icons.ts` e demonstrado ao vivo na tela `#design`.

## 1. Princípios

1. **Saída não é alarme:** gastos normais usam a tinta principal (`--ink`). A cor `--neg` fica reservada para atrasos, estouro de teto/alvo e erros de validação.
2. **Contraste e daltonismo validados:** a paleta de dados foi validada separadamente nos temas claro (`#FFFFFF`) e escuro (`#161B1F`) com separação para daltonismo $\Delta E \ge 8$, diferença visível $\ge 15$ entre vizinhas e contraste $\ge 3:1$ sobre o painel. A ordem dos 6 grupos faz parte da validação.
3. **Alvos de toque e legibilidade móvel:** altura mínima de toque `44px` (`--touch`), `font-size: 16px` em inputs/selects no mobile (evita zoom no iOS), `viewport-fit=cover` + `env(safe-area-inset-*)` e zero rolagem horizontal na página.
4. **Um botão primário por área:** hierarquia clara entre `.btn-primary`, `.btn`, `.btn-ghost` e `.btn-danger`.

## 2. Tokens de Cor

| Papel | Token | Claro (`:root`) | Escuro (`[data-theme="dark"]`) |
| --- | --- | --- | --- |
| Fundo da página | `--page` | `#EDF0EC` | `#0B0E10` |
| Painel / superfície | `--surface` | `#FFFFFF` | `#161B1F` |
| Superfície rebaixada | `--sunken` | `#F3F5F2` | `#1F262B` |
| Borda sutil / forte | `--line` / `--line-strong` | `#DCE1DB` / `#C2C9C1` | `#2C353C` / `#3F4A53` |
| Tinta principal / apoio | `--ink` / `--ink-2` | `#15191C` / `#55606A` | `#ECEFF1` / `#A3ADB6` |
| Marca / texto / suave | `--accent` / `--accent-ink` / `--accent-soft` | `#0E6655` / `#FFFFFF` / `#E1EFEA` | `#4CC3AE` / `#06231D` / `#12352F` |
| Positivo / Entradas | `--pos` | `#1B7A4B` | `#5CC98A` |
| Alerta / Atraso / Erro | `--neg` | `#B14A1B` | `#F08A55` |
| Informação | `--info` | `#2F6FD0` | `#7FAEF2` |
| Conquista / Edição manual | `--cel` | `#6A4CE2` | `#A898F2` |
| Séries (6 grupos) | `--s-blue`, `--s-teal`, `--s-violet`, `--s-amber`, `--s-magenta`, `--s-green` | `#2F6FD0`, `#0E9E85`, `#6A4CE2`, `#C98500`, `#D9578F`, `#3A8F2E` | `#4A8DEB`, `#1FA88D`, `#9887EF`, `#C9921E`, `#E26A9C`, `#4FAE45` |
| Pix / Cartão / Meta / Marca | `--pix`, `--card`, `--meta`, `--mark` | `#0A8EA0`, `#6A4CE2`, `#B9C0C6`, `#15191C` | `#1FA3B5`, `#9887EF`, `#4A545D`, `#ECEFF1` |

## 3. Tipografia

- **UI:** `Inter, system-ui, -apple-system, "Segoe UI", sans-serif` (`--font-ui`).
- **Números e valores:** `'Space Grotesk', Inter, system-ui, sans-serif` (`--font-num`) com `font-variant-numeric: tabular-nums` nas classes `.num` e `.big-num`.
- **Escala:** `--fs-11` (`11px`), `--fs-12` (`12px`), `--fs-13` (`13px`), `--fs-14` (`14px`), `--fs-16` (`16px`), `--fs-18` (`18px`), `--fs-22` (`22px`), `--fs-28` (`28px`), `--fs-36` (`36px`).

## 4. Espaçamento e Raios

- **Espaçamento:** `--sp-1: 4px`, `--sp-2: 8px`, `--sp-3: 12px`, `--sp-4: 16px`, `--sp-5: 20px`, `--sp-6: 24px`, `--sp-8: 32px`.
- **Raios:** `--r-sm: 8px`, `--r-md: 10px`, `--r-lg: 16px`, `--r-full: 999px`.

## 5. Primitivos Principais

- **Layout:** `.band` (faixa de KPIs com divisores de 1px), `.panel` / `.card` (raio `16px`), `.split` / `.split.w32` / `.stk`.
- **Avisos:** `.alert` com borda lateral de `3px` (`.late`, `.ok`, `.cel`, ou padrão `--info`).
- **Barras de dados:** `.bar` com realizado sólido, `.prev` hachurado (`box-shadow: inset 0 0 0 1px var(--c)`) e `.mark` vertical para alvo/teto.
- **Lançamento em massa:** `.lgrid` / `.lgrid.ent`, `.lrow.model`, `.rep` (copiado da linha-modelo) e `.own` (editado manualmente, barra roxa).
- **Seleção de cor e categorias:** `.swatch` circulares + `.swatch.custom` (círculo arco-íris com `+`), `.grows` + `.tag` com editor inline.
- **Ícones:** conjunto único SVG `24×24` stroke `2px` em `js/shared/icons.js`.
