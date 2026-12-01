# Finanças Pessoais v1.0 — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Entregar a v1.0 da PWA estática de controle financeiro pessoal (desktop + celular) com lógica de domínio testada, 7 telas completas seguindo os tokens do protótipo, modo local para desenvolvimento e conexão real com a planilha privada `"Financas App - Backend"` via Google Sheets e Drive APIs no GitHub Pages.

**Architecture:** Front-end estático em HTML, CSS e ES Modules nativos (sem bundler nem framework), dividido em três camadas com seams claros: `js/domain/` (funções puras 100% testáveis via `node --test`), `js/data/` (interface única `createDataService(adapter)` com dois adaptadores reais: `LocalStorageAdapter` e `GoogleSheetsAdapter` + cache local de leitura offline), e `js/ui/` (7 views responsivas consumindo apenas `data` e `domain`).

**Tech Stack:** HTML5, CSS3 (Custom Properties + Grid/Flex), JavaScript ES Modules, Chart.js (carregado sob demanda/leve para gráficos), Google Identity Services (OAuth `drive.file`), Google Sheets API v4, Google Drive API v3, Service Worker + Web App Manifest, Node 24 (`node --test`, 0 dependências npm).

**Spec:**
- [escopo.md](../../escopo.md)
- [GLOSSARY.md](../../GLOSSARY.md)
- [ADR-0001](../adr/0001-google-sheets-direct-client-side-backend.md) · [ADR-0002](../adr/0002-recorrentes-on-demand-and-dispensado-status.md) · [ADR-0003](../adr/0003-patrimonio-via-manual-balance-snapshots.md)
- [Protótipo Finanças App.html](../../Protótipo%20Finanças%20App.html)

## Global Constraints

- Front-end estático em HTML, CSS e JS puro hospedado no GitHub Pages; sem frameworks pesados (bibliotecas leves como Chart.js permitidas).
- Mobile-first e desktop: sidebar no computador, bottom bar com botão `+` central no celular; áreas de toque ≥ `44px`; contraste ≥ `4,5:1`; inputs mobile com `font-size >= 16px` (sem auto-zoom no iOS).
- Tokens exatos do protótipo em `css/tokens.css`: tema claro (`#F4F5F2` / `#FFFFFF` / `#0F6B5F` / `#1D4ED8` / `#B03F0C`) e escuro (`#0F1214` / `#171B1E` / `#4FC2B0` / `#8FB0FF` / `#F2925F`), fontes `Inter` e `Space Grotesk` com `tabular-nums`.
- 6 grupos imutáveis com cores fixas e porcentagens iniciais somando 100%: Custo fixo (`30%`, `#3B6FE0`), Liberdade financeira (`25%`, `#14A090`), Metas (`15%`, `#8B5CF6`), Conforto (`15%`, `#D9922B`), Lazer (`10%`, `#E0559A`), Conhecimento (`5%`, `#7C8A99`).
- Planilha privada `"Financas App - Backend"` com exatamente 9 abas definidas em `js/domain/schema.js`; nunca pública; nenhum segredo no front-end; escopo OAuth exclusivamente `https://www.googleapis.com/auth/drive.file`.
- Assistente 3D (Three.js) fora da v1.0.
- Todos os comandos de teste devem rodar com `npm test` (`node --test tests/*.test.js`) sem dependências externas.

## Review Focus

1. **Entrada prevista apurada sem dupla contagem e mês sem entradas (`0`):** confirmar uma entrada `previsto` alterando o valor real substitui o valor na base dos alvos por grupo; mês com R$ 0 de entradas não produz `NaN`/`Infinity` nas porcentagens (coberto na **Task 3**).
2. **Previsto de recorrente excluído não regenera:** excluir um lançamento `previsto` gerado por recorrente grava `status: "dispensado"`; reabrir o mês (`gerarPrevistos`) não cria duplicata e listagens/totais ignoram `dispensado` (coberto nas **Tasks 1 e 2**).
3. **Vencimento em meses curtos (`dia_vencimento: 31` em fevereiro/abril):** a data gerada é ajustada ao último dia válido do mês (`2026-02-28`, `2026-04-30`), sem transbordar para o mês seguinte (coberto na **Task 2**).
4. **Parsing monetário pt-BR e precisão em centavos:** `"1.234,56"`, `"86,00"`, `0` e negativos são validados corretamente; somas arredondam em centavos sem ruído de ponto flutuante (coberto na **Task 1**).
5. **Token OAuth expirado (`401`) ou offline durante salvamento:** rascunho do formulário permanece intacto, erro/reconexão é exibido sem perda de dados e o último snapshot em cache segue legível offline (coberto nas **Tasks 5 e 7**).

## File Structure

- `js/domain/schema.js` *(já criado)* — 9 abas, grupos imutáveis, validação de porcentagens.
- `js/domain/lancamentos.js` — parsing BRL, validação, filtros, busca, confirmação de previsto.
- `js/domain/recorrentes.js` — geração idempotente (`recorrencia_id + mes`), parcelas `X/N`, projeção futura.
- `js/domain/dashboard.js` — resumo mensal, alvos %, gastos por cartão/forma/categoria, visão anual.
- `js/domain/orcamento.js` — tetos por grupo/categoria e alertas de limite.
- `js/domain/patrimonio.js` — snapshots manuais em `Saldos`/`Contas`, evolução temporal, progresso de `Metas`.
- `js/data/data.js` — interface pública da seção 7 do escopo + cache offline local.
- `js/data/local-adapter.js` — persistência em `localStorage` com seed inicial opcional para validação local.
- `js/data/auth.js` — Google Identity Services OAuth (`drive.file`), renovação silenciosa e estado da sessão.
- `js/data/sheets-adapter.js` — descoberta/criação da planilha no Drive + leitura/gravação nas 9 abas do Sheets.
- `index.html`, `css/app.css`, `sw.js` — shell PWA, layout responsivo desktop/mobile, cache offline.
- `js/ui/format.js`, `js/ui/nav.js`, `js/app.js` — formatação pt-BR, navegação (sidebar/bottom bar), seletor de mês, tema, roteador.
- `js/ui/{dashboard,novo-lancamento,lancamentos,recorrentes,orcamento,patrimonio,config}-view.js` — 7 telas (desktop + mobile).
- `docs/guia-replicacao.md` + `scripts/setup-google-cloud.ps1` — wizard interativo para Google Cloud, OAuth, GitHub Pages e replicação (Fases 1 e 10).

---

### Task 1: Domínio de Lançamentos e Utilitários Monetários

**Files:**
- Create: `js/domain/lancamentos.js`
- Test: `tests/lancamentos.test.js`

**Interfaces:**
- Consumes: `TIPOS`, `FORMAS_PAGAMENTO`, `STATUS_LANCAMENTO`, `GRUPO_NOMES` de `js/domain/schema.js`.
- Produces:
  - `parseValorBRL(input) -> number` (lança erro se inválido ou `<= 0` quando `allowZero = false`)
  - `roundMoney(valor) -> number` (arredonda para 2 casas decimais)
  - `mesDeData(isoDate) -> string` (`"YYYY-MM"`)
  - `createLancamento(input, { id, now }) -> Lancamento` (valida regras imutáveis; exige `cartao_id` só quando `tipo === 'saida' && forma_pagamento === 'cartao'`; limpa campos de saída quando `tipo === 'entrada'`)
  - `confirmarPrevisto(lancamento, valorReal) -> Lancamento` (retorna novo objeto com `status: 'realizado'` e `valor: roundMoney(valorReal)`)
  - `dispensarLancamento(lancamento) -> Lancamento` (se `recorrencia_id` e `status === 'previsto'`, retorna cópia com `status: 'dispensado'`; caso contrário retorna `null` indicando exclusão física)
  - `filterLancamentos(lista, { mes, tipo, grupo, categoria, forma_pagamento, cartao_id, status, busca, incluirDispensados = false }) -> Lancamento[]`

- [ ] **Step 1: Write failing tests in `tests/lancamentos.test.js`**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseValorBRL,
  roundMoney,
  createLancamento,
  confirmarPrevisto,
  dispensarLancamento,
  filterLancamentos,
} from '../js/domain/lancamentos.js';

test('parseValorBRL converte formatos pt-BR e rejeita zero/negativo', () => {
  assert.equal(parseValorBRL('1.234,56'), 1234.56);
  assert.equal(parseValorBRL('86,00'), 86);
  assert.equal(parseValorBRL(42.5), 42.5);
  assert.throws(() => parseValorBRL('0'));
  assert.throws(() => parseValorBRL('-10,00'));
  assert.throws(() => parseValorBRL('abc'));
  assert.equal(roundMoney(0.1 + 0.2), 0.3);
});

test('createLancamento aplica regras imutáveis para saída e entrada', () => {
  const saida = createLancamento({
    data: '2026-11-27', tipo: 'saida', valor: '86,00', descricao: 'iFood',
    forma_pagamento: 'cartao', cartao_id: 'c-nubank', grupo: 'Lazer', categoria: 'iFood', status: 'realizado',
  }, { id: 'l1', now: '2026-11-27T12:00:00Z' });
  assert.equal(saida.valor, 86);
  assert.equal(saida.cartao_id, 'c-nubank');

  assert.throws(() => createLancamento({
    data: '2026-11-27', tipo: 'saida', valor: 50, descricao: 'Sem cartão',
    forma_pagamento: 'cartao', cartao_id: '', grupo: 'Lazer', categoria: 'iFood', status: 'realizado',
  }, { id: 'l2', now: '2026-11-27T12:00:00Z' }));

  const entrada = createLancamento({
    data: '2026-11-28', tipo: 'entrada', valor: '8.500,00', descricao: 'Salário',
    categoria: 'Salário', status: 'previsto', forma_pagamento: 'cartao', grupo: 'Lazer',
  }, { id: 'l3', now: '2026-11-28T08:00:00Z' });
  assert.equal(entrada.forma_pagamento, '');
  assert.equal(entrada.grupo, '');
  assert.equal(entrada.cartao_id, '');
});

test('confirmarPrevisto atualiza status e valor real; dispensarLancamento marca apenas previsto de recorrente', () => {
  const prev = createLancamento({
    data: '2026-12-05', tipo: 'saida', valor: 150, descricao: 'Luz',
    forma_pagamento: 'pix_dinheiro', grupo: 'Custo fixo', categoria: 'Luz',
    status: 'previsto', recorrencia_id: 'r-luz',
  }, { id: 'l4', now: '2026-12-01T00:00:00Z' });

  const real = confirmarPrevisto(prev, '172,40');
  assert.equal(real.status, 'realizado');
  assert.equal(real.valor, 172.4);

  assert.equal(dispensarLancamento(prev).status, 'dispensado');
  assert.equal(dispensarLancamento(real), null);
});

test('filterLancamentos exclui dispensado por padrão e combina filtros + busca', () => {
  const itens = [
    { id: '1', data: '2026-11-10', tipo: 'saida', valor: 50, descricao: 'Mercado Extra', forma_pagamento: 'pix_dinheiro', cartao_id: '', grupo: 'Custo fixo', categoria: 'Mercado', status: 'realizado' },
    { id: '2', data: '2026-11-15', tipo: 'saida', valor: 100, descricao: 'Mercado Bairro', forma_pagamento: 'cartao', cartao_id: 'c1', grupo: 'Custo fixo', categoria: 'Mercado', status: 'dispensado' },
    { id: '3', data: '2026-12-05', tipo: 'saida', valor: 80, descricao: 'Mercado Dez', forma_pagamento: 'pix_dinheiro', cartao_id: '', grupo: 'Custo fixo', categoria: 'Mercado', status: 'previsto' },
  ];
  const res = filterLancamentos(itens, { mes: '2026-11', busca: 'mercado' });
  assert.deepEqual(res.map((x) => x.id), ['1']);
});
```

- [ ] **Step 2: Run test to verify failure**
  Run: `npm test`
  Expected: FAIL (`Cannot find module '../js/domain/lancamentos.js'`).

- [ ] **Step 3: Implement `js/domain/lancamentos.js`**
  Implementar exatamente as funções exportadas em **Interfaces**, mantendo retorno imutável (novos objetos) e busca case-insensitive sem acento opcional.

- [ ] **Step 4: Verify tests pass and commit**
  Run: `npm test`
  Expected: PASS (todas as suítes `schema.test.js` e `lancamentos.test.js` verdes).
  ```bash
  git add js/domain/lancamentos.js tests/lancamentos.test.js
  git commit -m "feat(domain): add lancamentos validation, BRL parsing, and filtering"
  ```

---

### Task 2: Domínio de Recorrentes, Geração Idempotente e Projeção Futura

**Files:**
- Create: `js/domain/recorrentes.js`
- Test: `tests/recorrentes.test.js`

**Interfaces:**
- Consumes: `MODALIDADES_RECORRENTE`, `TIPOS`, `FORMAS_PAGAMENTO`, `GRUPO_NOMES` de `js/domain/schema.js`; `parseValorBRL`, `roundMoney`, `mesDeData` de `js/domain/lancamentos.js`.
- Produces:
  - `dataNoMes(mes, diaVencimento) -> string` (clampa dias 29–31 para o último dia real do mês, ex.: `dataNoMes('2026-02', 31) === '2026-02-28'`)
  - `calcularParcelaNoMes(recorrente, mes) -> { ativaNoMes: boolean, numeroParcela: number | null, totalParcelas: number | null, labelParcela: string, saldoRestante: number }`
  - `createRecorrente(input, { id }) -> Recorrente` (valor digitado = valor da parcela; `modalidade: 'permanente' | 'temporaria'`)
  - `gerarPrevistosDoMes(mes, recorrentes, lancamentosExistentes, { makeId, now }) -> Lancamento[]` (retorna apenas os novos `Lancamento` `previsto` a inserir; idempotente pela chave `recorrencia_id + mes`, respeitando registros existentes `previsto`, `realizado` **e** `dispensado`)
  - `projetarRecorrentesNoMes(mes, recorrentes, lancamentosExistentes) -> ProjecaoItem[]` (projeta **permanentes e temporárias** ativas no mês que não estejam `dispensado`, indicando se já existe lançamento materializado, label `parcela X de N`, `valor_variavel` e `saldoRestante`)
  - `aplicarEdicaoRecorrenteEmPrevistos(recorrenteAtualizada, lancamentosExistentes, mesCorte) -> Lancamento[]` (retorna apenas os lançamentos `previsto` em meses `>= mesCorte` atualizados; nunca modifica `realizado`)

- [ ] **Step 1: Write failing tests in `tests/recorrentes.test.js`**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  dataNoMes,
  calcularParcelaNoMes,
  createRecorrente,
  gerarPrevistosDoMes,
  projetarRecorrentesNoMes,
  aplicarEdicaoRecorrenteEmPrevistos,
} from '../js/domain/recorrentes.js';

test('dataNoMes ajusta dia 31 para último dia válido em fevereiro e abril', () => {
  assert.equal(dataNoMes('2026-02', 31), '2026-02-28');
  assert.equal(dataNoMes('2028-02', 31), '2028-02-29');
  assert.equal(dataNoMes('2026-04', 31), '2026-04-30');
});

test('calcularParcelaNoMes acompanha parcela X/N e saldo restante', () => {
  const notebook = createRecorrente({
    descricao: 'Notebook', tipo: 'saida', valor_estimado: 870, valor_variavel: false,
    forma_pagamento: 'cartao', cartao_id: 'c1', grupo: 'Conforto', categoria: 'Parcelas',
    dia_vencimento: 10, modalidade: 'temporaria', total_parcelas: 10, parcela_inicial: 1,
    data_inicio: '2026-09-10', ativa: true,
  }, { id: 'r-note' });

  const dez = calcularParcelaNoMes(notebook, '2026-12');
  assert.equal(dez.ativaNoMes, true);
  assert.equal(dez.numeroParcela, 4);
  assert.equal(dez.labelParcela, '4/10');
  assert.equal(dez.saldoRestante, 870 * 6);

  assert.equal(calcularParcelaNoMes(notebook, '2027-07').ativaNoMes, false);
});

test('gerarPrevistosDoMes é idempotente e respeita status dispensado', () => {
  const aluguel = createRecorrente({
    descricao: 'Aluguel', tipo: 'saida', valor_estimado: 1600, valor_variavel: false,
    forma_pagamento: 'pix_dinheiro', grupo: 'Custo fixo', categoria: 'Aluguel',
    dia_vencimento: 5, modalidade: 'permanente', data_inicio: '2026-11-05', ativa: true,
  }, { id: 'r-alug' });

  let seq = 0;
  const primeira = gerarPrevistosDoMes('2026-12', [aluguel], [], { makeId: () => `id-${++seq}`, now: '2026-12-01T00:00:00Z' });
  assert.equal(primeira.length, 1);
  assert.equal(primeira[0].data, '2026-12-05');

  const segunda = gerarPrevistosDoMes('2026-12', [aluguel], primeira, { makeId: () => `id-${++seq}`, now: '2026-12-01T00:00:00Z' });
  assert.equal(segunda.length, 0);

  const dispensado = [{ ...primeira[0], status: 'dispensado' }];
  const terceira = gerarPrevistosDoMes('2026-12', [aluguel], dispensado, { makeId: () => `id-${++seq}`, now: '2026-12-01T00:00:00Z' });
  assert.equal(terceira.length, 0);
});

test('projetarRecorrentesNoMes inclui permanentes e temporárias na projeção futura', () => {
  const recs = [
    createRecorrente({
      descricao: 'Internet', tipo: 'saida', valor_estimado: 120, valor_variavel: false,
      forma_pagamento: 'pix_dinheiro', grupo: 'Custo fixo', categoria: 'Internet',
      dia_vencimento: 15, modalidade: 'permanente', data_inicio: '2026-11-15', ativa: true,
    }, { id: 'r-net' }),
    createRecorrente({
      descricao: 'Curso', tipo: 'saida', valor_estimado: 390, valor_variavel: false,
      forma_pagamento: 'cartao', cartao_id: 'c1', grupo: 'Conhecimento', categoria: 'Cursos',
      dia_vencimento: 18, modalidade: 'temporaria', total_parcelas: 6, parcela_inicial: 1,
      data_inicio: '2026-11-18', ativa: true,
    }, { id: 'r-curso' }),
  ];

  const proj = projetarRecorrentesNoMes('2027-01', recs, []);
  assert.equal(proj.length, 2);
  assert.equal(proj[0].modalidade, 'permanente');
  assert.equal(proj[1].labelParcela, '3/6');
});

test('aplicarEdicaoRecorrenteEmPrevistos nunca altera lançamentos realizados', () => {
  const rec = { id: 'r1', descricao: 'Luz', valor_estimado: 210, ativa: true };
  const lancs = [
    { id: 'l1', data: '2026-11-10', valor: 180, status: 'realizado', recorrencia_id: 'r1' },
    { id: 'l2', data: '2026-12-10', valor: 180, status: 'previsto', recorrencia_id: 'r1' },
  ];
  const atualizados = aplicarEdicaoRecorrenteEmPrevistos(rec, lancs, '2026-12');
  assert.deepEqual(atualizados.map((l) => [l.id, l.valor]), [['l2', 210]]);
});
```

- [ ] **Step 2: Run test to verify failure**
  Run: `npm test`
  Expected: FAIL (`Cannot find module '../js/domain/recorrentes.js'`).

- [ ] **Step 3: Implement `js/domain/recorrentes.js`**
  Calcular diferença de meses por `(anoB - anoA) * 12 + (mesB - mesA)` (evitar aritmética de `Date` suscetível a fuso horário/DST).

- [ ] **Step 4: Verify tests pass and commit**
  Run: `npm test`
  Expected: PASS.
  ```bash
  git add js/domain/recorrentes.js tests/recorrentes.test.js
  git commit -m "feat(domain): add recorrentes scheduling, idempotent generation, and future projection"
  ```

---

### Task 3: Domínio de Dashboard, Orçamento e Patrimônio

**Files:**
- Create: `js/domain/dashboard.js`
- Create: `js/domain/orcamento.js`
- Create: `js/domain/patrimonio.js`
- Test: `tests/dashboard-orcamento-patrimonio.test.js`

**Interfaces:**
- Consumes: `GRUPOS`, `GRUPO_NOMES`, `getDefaultPorcentagens` de `js/domain/schema.js`; `roundMoney`, `filterLancamentos`, `mesDeData` de `js/domain/lancamentos.js`; `projetarRecorrentesNoMes` de `js/domain/recorrentes.js`.
- Produces:
  - `calcularResumoMes(mes, { lancamentos, recorrentes, cartoes, porcentagens }) -> ResumoMes` (inclui `entradasRealizadas`, `entradasPrevistas`, `entradasBase`, `saidasRealizadas`, `saidasPrevistas`, `saidasTotal`, `saldoRealizado`, `saldoProjetado`, `porGrupo[]` com `alvo`, `realizado`, `previsto`, `total`, `acimaDoAlvo`, `porCartao[]`, `totalPixDinheiro`, `porCategoria[]`, `proximasRecorrentes[]`)
  - `calcularVisaoAnual(ano, { lancamentos, recorrentes }) -> Array<{ mes, entradas, saidas, saldo }>` (12 meses, projetando recorrentes em meses sem materialização)
  - `avaliarOrcamentoMes(mes, { lancamentos, tetos }) -> Array<{ escopo, nome, teto, realizado, previsto, total, percentual, alerta: 'ok' | 'atencao' | 'estourado' }>` (`atencao` quando `>= 80%` e `<= 100%`; `estourado` quando `> 100%`)
  - `calcularPatrimonio({ contas, saldos }) -> { total, porConta[], evolucao[] }` (último registro manual em `saldos` por `conta_id`, caindo para `saldo_inicial` da conta)
  - `calcularProgressoMetas(metas) -> Array<{ ...meta, percentual, restante }>`

- [ ] **Step 1: Write failing tests in `tests/dashboard-orcamento-patrimonio.test.js`**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { calcularResumoMes, calcularVisaoAnual } from '../js/domain/dashboard.js';
import { avaliarOrcamentoMes } from '../js/domain/orcamento.js';
import { calcularPatrimonio, calcularProgressoMetas } from '../js/domain/patrimonio.js';
import { getDefaultPorcentagens } from '../js/domain/schema.js';

test('alvos por grupo usam entradas realizadas + previstas e não contam em dobro após apuração', () => {
  const pcts = getDefaultPorcentagens();
  const basePrevista = calcularResumoMes('2026-12', {
    lancamentos: [
      { id: 'e1', data: '2026-12-05', tipo: 'entrada', valor: 10000, status: 'previsto', categoria: 'Salário' },
      { id: 's1', data: '2026-12-06', tipo: 'saida', valor: 1200, status: 'realizado', forma_pagamento: 'cartao', cartao_id: 'c1', grupo: 'Lazer', categoria: 'iFood' },
    ],
    recorrentes: [], cartoes: [{ id: 'c1', nome: 'Nubank', cor: '#8A05BE', ativo: true }], porcentagens: pcts,
  });
  const lazerPrev = basePrevista.porGrupo.find((g) => g.nome === 'Lazer');
  assert.equal(basePrevista.entradasBase, 10000);
  assert.equal(lazerPrev.alvo, 1000);
  assert.equal(lazerPrev.acimaDoAlvo, true);

  // Após apurar a entrada prevista com valor real de 12500:
  const baseApurada = calcularResumoMes('2026-12', {
    lancamentos: [
      { id: 'e1', data: '2026-12-05', tipo: 'entrada', valor: 12500, status: 'realizado', categoria: 'Salário' },
      { id: 's1', data: '2026-12-06', tipo: 'saida', valor: 1200, status: 'realizado', forma_pagamento: 'cartao', cartao_id: 'c1', grupo: 'Lazer', categoria: 'iFood' },
    ],
    recorrentes: [], cartoes: [{ id: 'c1', nome: 'Nubank', cor: '#8A05BE', ativo: true }], porcentagens: pcts,
  });
  const lazerReal = baseApurada.porGrupo.find((g) => g.nome === 'Lazer');
  assert.equal(baseApurada.entradasBase, 12500);
  assert.equal(lazerReal.alvo, 1250);
  assert.equal(lazerReal.acimaDoAlvo, false);
});

test('mês sem entradas não produz NaN ou Infinity', () => {
  const vazio = calcularResumoMes('2026-01', { lancamentos: [], recorrentes: [], cartoes: [], porcentagens: getDefaultPorcentagens() });
  assert.equal(vazio.entradasBase, 0);
  for (const g of vazio.porGrupo) {
    assert.equal(Number.isFinite(g.alvo), true);
    assert.equal(Number.isFinite(g.percentualDoAlvo), true);
  }
});

test('avaliarOrcamentoMes classifica ok, atencao (>=80%) e estourado (>100%)', () => {
  const res = avaliarOrcamentoMes('2026-12', {
    lancamentos: [
      { id: '1', data: '2026-12-02', tipo: 'saida', valor: 250, status: 'realizado', grupo: 'Conforto', categoria: 'Uber' },
      { id: '2', data: '2026-12-10', tipo: 'saida', valor: 100, status: 'previsto', grupo: 'Conforto', categoria: 'Uber' },
    ],
    tetos: [{ mes: '2026-12', escopo: 'categoria', nome: 'Uber', valor_teto: 300 }],
  });
  assert.equal(res[0].total, 350);
  assert.equal(res[0].alerta, 'estourado');
});

test('calcularPatrimonio usa último snapshot manual em Saldos com fallback para saldo_inicial', () => {
  const contas = [
    { id: 'ct1', nome: 'Nubank', tipo: 'conta_corrente', saldo_inicial: 1000, data_saldo_inicial: '2026-11-01', ativa: true },
    { id: 'ct2', nome: 'Tesouro', tipo: 'investimento', saldo_inicial: 5000, data_saldo_inicial: '2026-11-01', ativa: true },
  ];
  const saldos = [
    { data: '2026-11-15', conta_id: 'ct1', saldo: 1400 },
    { data: '2026-11-30', conta_id: 'ct1', saldo: 1850 },
  ];
  const pat = calcularPatrimonio({ contas, saldos });
  assert.equal(pat.total, 6850);
  assert.equal(pat.porConta.find((c) => c.id === 'ct1').saldoAtual, 1850);
  assert.equal(pat.porConta.find((c) => c.id === 'ct2').saldoAtual, 5000);

  const metas = calcularProgressoMetas([{ id: 'm1', nome: 'Reserva', valor_alvo: 20000, valor_atual: 5000, prazo: '2027-12-31', ativa: true }]);
  assert.equal(metas[0].percentual, 25);
  assert.equal(metas[0].restante, 15000);
});

test('calcularVisaoAnual consolida 12 meses incluindo projeção de recorrentes', () => {
  const ano = calcularVisaoAnual(2026, { lancamentos: [], recorrentes: [] });
  assert.equal(ano.length, 12);
  assert.equal(ano[0].mes, '2026-01');
  assert.equal(ano[11].mes, '2026-12');
});
```

- [ ] **Step 2: Run test to verify failure**
  Run: `npm test`
  Expected: FAIL.

- [ ] **Step 3: Implement `js/domain/dashboard.js`, `js/domain/orcamento.js`, and `js/domain/patrimonio.js`**
  Garantir que todas as agregações excluam `status === 'dispensado'`, usem `roundMoney` e nunca mutem os arrays recebidos.

- [ ] **Step 4: Verify tests pass and commit**
  Run: `npm test`
  Expected: PASS.
  ```bash
  git add js/domain/dashboard.js js/domain/orcamento.js js/domain/patrimonio.js tests/dashboard-orcamento-patrimonio.test.js
  git commit -m "feat(domain): add dashboard aggregations, budget alerts, and patrimonio calculations"
  ```

---

### Task 4: Camada de Dados (`data.js`) e `LocalStorageAdapter` com Seed Local

**Files:**
- Create: `js/data/data.js`
- Create: `js/data/local-adapter.js`
- Test: `tests/data-layer.test.js`

**Interfaces:**
- Consumes: `SHEET_SCHEMAS`, `SUBCATEGORIAS_ENTRADA_INICIAIS`, `getDefaultPorcentagens` de `js/domain/schema.js`; `createLancamento`, `dispensarLancamento`, `filterLancamentos` de `js/domain/lancamentos.js`; `gerarPrevistosDoMes` de `js/domain/recorrentes.js`; `calcularPatrimonio` de `js/domain/patrimonio.js`.
- Produces:
  - `createLocalAdapter({ storage, storageKey, seedDemo }) -> DataAdapter` (aceita objeto `storage` injetado para testes em Node sem browser!)
  - `createDataService(adapter, { cacheStorage }) -> DataService` expondo a interface completa da seção 7 do escopo:
    `listLancamentos(mes, filtros)`, `saveLancamento(input)`, `deleteLancamento(id)`, `listRecorrentes()`, `saveRecorrente(input)`, `gerarPrevistos(mes)`, `getOrcamento(mes)`, `saveOrcamento(item)`, `getConfig()`, `saveConfig(patch)`, `listCategorias()`, `saveCategoria(cat)`, `listCartoes()`, `saveCartao(cartao)`, `listMetas()`, `saveMeta(meta)`, `listContas()`, `saveConta(conta)`, `getPatrimonio()`, `saveSaldo(registro)`, `getAllSnapshot()`.

- [ ] **Step 1: Write failing tests in `tests/data-layer.test.js`**
  Testar com um `MemoryStorage` fake em Node:
  1. Ciclo completo de `saveLancamento` → `listLancamentos('2026-11')` → `deleteLancamento`.
  2. `saveRecorrente` + `gerarPrevistos('2026-12')` chamado 2x gera apenas 1 previsto; `deleteLancamento` desse previsto marca `dispensado` e nova chamada a `gerarPrevistos('2026-12')` mantém 0 ativos.
  3. `saveConfig({ porcentagens })` rejeita soma ≠ 100%.
  4. Leitura do snapshot em cache local quando `adapter` simula erro de rede offline.

- [ ] **Step 2: Run test to verify failure**
  Run: `npm test`
  Expected: FAIL.

- [ ] **Step 3: Implement `js/data/local-adapter.js` e `js/data/data.js`**
  - Em `local-adapter.js`, incluir `createDemoSeed()` opcional com dados de novembro/dezembro inspirados no protótipo (Nubank, Bradesco, lançamentos e recorrentes) para validação visual imediata.
  - Em `data.js`, gravar snapshot consolidado no `cacheStorage` a cada leitura bem-sucedida e cair para o cache em modo somente leitura quando offline.

- [ ] **Step 4: Verify tests pass and commit**
  Run: `npm test`
  Expected: PASS.
  ```bash
  git add js/data/data.js js/data/local-adapter.js tests/data-layer.test.js
  git commit -m "feat(data): add unified data service seam, local adapter, and offline read cache"
  ```

---

### Task 5: Autenticação OAuth (`auth.js`) e `GoogleSheetsAdapter` (Backend v1.0)

**Files:**
- Create: `js/data/auth.js`
- Create: `js/data/sheets-adapter.js`
- Test: `tests/sheets-adapter.test.js`

**Interfaces:**
- Consumes: `SHEET_SCHEMAS`, `SHEET_NAMES` de `js/domain/schema.js`; `APP_CONFIG` de `js/config.js`.
- Produces:
  - `createGoogleAuth({ clientId, scope, tokenClientFactory, storage }) -> { signIn, ensureToken, refreshSilently, signOut, getState, onStateChange }`
  - `rowToObject(sheetName, row)` e `objectToRow(sheetName, obj)` (serialização determinística pelas colunas de `SHEET_SCHEMAS`)
  - `createGoogleSheetsAdapter({ auth, fetchImpl, spreadsheetTitle, storage }) -> DataAdapter` com:
    - `ensureSpreadsheet()`: busca `"Financas App - Backend"` via Drive API (`trashed = false`, escopo `drive.file`); se não existir, cria via Sheets API com as **9 abas** e escreve os cabeçalhos + `Config` inicial + `SUBCATEGORIAS_ENTRADA_INICIAIS` em lote (`batchUpdate`).
    - Tratamento explícito de `401`: tenta `auth.refreshSilently()` uma vez e repete a chamada; se falhar, lança `AuthExpiredError` (sem limpar o estado da tela!).

- [ ] **Step 1: Write failing tests in `tests/sheets-adapter.test.js`**
  Testar com `fetchImpl` mockado em Node:
  1. `rowToObject` / `objectToRow` preserva tipos (`number`, `boolean`, strings vazias) para todas as 9 abas.
  2. `ensureSpreadsheet()` cria a planilha com as 9 abas exatas quando Drive retorna `files: []` e reutiliza o `spreadsheetId` quando já existe.
  3. Em resposta `401`, o adapter chama `refreshSilently()` uma vez e conclui a gravação; se a renovação exigir interação, lança `AuthExpiredError` preservando o payload.

- [ ] **Step 2: Run test to verify failure**
  Run: `npm test`
  Expected: FAIL.

- [ ] **Step 3: Implement `js/data/auth.js` e `js/data/sheets-adapter.js`**
  Seguir rigorosamente a API REST v4 do Sheets (`values:batchGet`, `values:update`, `values:append`, `spreadsheets:create`) e Drive v3 (`files?q=...`), sem Apps Script e sem segredos.

- [ ] **Step 4: Verify tests pass and commit**
  Run: `npm test`
  Expected: PASS.
  ```bash
  git add js/data/auth.js js/data/sheets-adapter.js tests/sheets-adapter.test.js
  git commit -m "feat(data): implement Google OAuth client and Google Sheets/Drive adapter"
  ```

---

### Task 6: Shell da Aplicação, Navegação Desktop/Mobile e Tema

**Files:**
- Create: `index.html`
- Create: `css/app.css`
- Create: `js/ui/format.js`
- Create: `js/ui/nav.js`
- Create: `js/app.js`

**Interfaces:**
- Consumes: `css/tokens.css`, `js/config.js`, `js/data/data.js`, `js/data/local-adapter.js`, `js/data/sheets-adapter.js`, `js/data/auth.js`.
- Produces:
  - Shell navegável com 7 rotas (`#dashboard`, `#novo`, `#lancamentos`, `#recorrentes`, `#orcamento`, `#patrimonio`, `#config`), seletor de mês global (`YYYY-MM`), alternador claro/escuro salvo em `localStorage` atualizando `<meta name="theme-color">`, sidebar fixa no desktop e bottom bar com botão `+` central no celular (`>= 44px`, `env(safe-area-inset-bottom)`), banner de status (`Modo local` / `Google Sheets` / `Offline` / botão `Reconectar Google`).

- [ ] **Step 1: Implementar `js/ui/format.js`**
  Funções: `formatBRL(valor)`, `formatBRLShort(valor)`, `formatDataBR(iso)`, `formatMesLabel(mes, curto)`, `shiftMes(mes, delta)`, `escapeHtml(str)`.

- [ ] **Step 2: Implementar `index.html`, `css/app.css`, `js/ui/nav.js` e `js/app.js`**
  - Carregar fontes `Inter` e `Space Grotesk` do Google Fonts com `display=swap` e fallback do sistema.
  - Em `app.js`: quando `APP_CONFIG.googleClientId` estiver vazio, iniciar em `LocalStorageAdapter` (com banner claro indicando modo local); quando preenchido, oferecer tela/botão "Entrar com Google" + opção "Testar no modo local".
  - Chamar `data.gerarPrevistos(mesAtual)` automaticamente ao trocar de mês.

- [ ] **Step 3: Verificação visual no navegador**
  Subir servidor estático local (`npx --yes serve .` ou `python -m http.server`) e verificar no browser em `1280x800` (desktop) e `390x844` (celular) que a navegação, tema claro/escuro e seletor de mês funcionam sem erros no console.

- [ ] **Step 4: Commit**
  ```bash
  git add index.html css/app.css js/ui/format.js js/ui/nav.js js/app.js
  git commit -m "feat(ui): add responsive PWA shell, desktop sidebar, mobile bottom bar, and theming"
  ```

---

### Task 7: Telas de Configurações e Novo Lançamento (Fases 3 e 4)

**Files:**
- Create: `js/ui/config-view.js`
- Create: `js/ui/novo-lancamento-view.js`
- Modify: `js/app.js` (conectar rotas `#config` e `#novo`)

**Interfaces:**
- Consumes: `data` (`listCartoes`, `saveCartao`, `listCategorias`, `saveCategoria`, `getConfig`, `saveConfig`, `saveLancamento`, `saveRecorrente`, `gerarPrevistos`), `GRUPOS`, `CORES_CARTOES_SUGERIDAS`, `validatePorcentagens`.
- Produces: `renderConfigView(container, ctx)` e `renderNovoLancamentoView(container, ctx)`.

- [ ] **Step 1: Implementar `js/ui/config-view.js` fiel ao protótipo (desktop + abas no celular)**
  - Cartões: cadastrar (nome, cor da paleta + picker, dia de fechamento opcional), editar e desativar (item desativado some de novos formulários, mantém histórico).
  - Porcentagens por grupo: botões `−` e `+`, total em tempo real, alerta bloqueando salvar quando soma ≠ 100%.
  - Categorias detalhadas de saída por grupo (app nasce sem nenhuma em conta nova; criar, editar, desativar).
  - Subcategorias de entrada (criar, renomear, reordenar ↑/↓, desativar).
  - Botão para alternar tema + informações da conexão (planilha vinculada / exportar backup JSON local).

- [ ] **Step 2: Implementar `js/ui/novo-lancamento-view.js` fiel ao protótipo (desktop + celular)**
  - Formulário encadeado: `Tipo (Saída/Entrada)` → `Status (Realizado/Previsto)` → `Forma de pagamento` → `Cartão` → `Grupo` → `Categoria`.
  - Toggle **"Repetir todo mês"** com `Permanente` / `Temporária`, campo `Total de parcelas` (mostrando resumo `"N parcelas de R$ X · total R$ Y"`) e `Valor variável`.
  - No desktop: painel lateral com prévia em tempo real do lançamento e barra de impacto no alvo do grupo (`Fica acima do alvo em ...` / `Ainda sobram ...`).
  - Suporte a modo edição (`#novo?edit=<id>`) e **preservação do rascunho em memória** caso `saveLancamento` falhe com `AuthExpiredError` ou erro de rede.

- [ ] **Step 3: Verificação no navegador (desktop + 390px)**
  Testar cadastro de cartão, ajuste de porcentagens com erro ≠ 100%, criação de categoria, criação de lançamento simples e lançamento parcelado 10x verificando gravação em `Recorrentes` + `Lancamentos`.

- [ ] **Step 4: Commit**
  ```bash
  git add js/ui/config-view.js js/ui/novo-lancamento-view.js js/app.js
  git commit -m "feat(ui): implement configuracoes and novo lancamento views"
  ```

---

### Task 8: Telas de Lançamentos e Recorrentes (Fases 4 e 5 — novas telas)

**Files:**
- Create: `js/ui/lancamentos-view.js`
- Create: `js/ui/recorrentes-view.js`
- Modify: `js/app.js` (conectar `#lancamentos` e `#recorrentes`)

**Interfaces:**
- Consumes: `data` (`listLancamentos`, `saveLancamento`, `deleteLancamento`, `listRecorrentes`, `saveRecorrente`, `gerarPrevistos`), `confirmarPrevisto`, `projetarRecorrentesNoMes`, `GRUPOS`.
- Produces: `renderLancamentosView(container, ctx)` e `renderRecorrentesView(container, ctx)`.

- [ ] **Step 1: Implementar `js/ui/lancamentos-view.js` (desktop + celular)**
  - Barra de filtros combinados (tipo, grupo, categoria, forma de pagamento, cartão, status) + busca por descrição.
  - Resumo compacto do filtro ativo (entradas, saídas, saldo filtrado).
  - Ação direta em lançamentos `previsto`: **"Confirmar"** abrindo modal/inline para confirmar ou ajustar o valor real (converte para `realizado`).
  - Ações de editar (`#novo?edit=<id>`) e excluir (com aviso claro quando é previsto de recorrente: *"Remover apenas deste mês"* → `dispensado`).
  - Empty state útil quando o mês ou filtro não retorna registros.

- [ ] **Step 2: Implementar `js/ui/recorrentes-view.js` (desktop + celular)**
  - Separação visual clara em duas seções: **Custos fixos permanentes** e **Parcelamentos e temporárias** (exibindo badge `"Parcela X de N"`, barra de progresso e saldo restante).
  - Indicação visual para itens com `valor_variavel` (ex.: luz, água).
  - Projeção dos próximos 3 meses combinando permanentes + temporárias.
  - Formulário/modal para criar, editar valor estimado/dia ou desativar uma recorrente (respeitando ADR-0002: nunca reescreve `realizado`).

- [ ] **Step 3: Verificação no navegador (desktop + 390px)**
  Aplicar filtros, confirmar um previsto alterando valor, excluir um previsto recorrente e navegar para outro mês e voltar provando que não regenera.

- [ ] **Step 4: Commit**
  ```bash
  git add js/ui/lancamentos-view.js js/ui/recorrentes-view.js js/app.js
  git commit -m "feat(ui): implement lancamentos and recorrentes views"
  ```

---

### Task 9: Telas de Orçamento e Patrimônio & Metas (Fases 6 e 8 — novas telas)

**Files:**
- Create: `js/ui/orcamento-view.js`
- Create: `js/ui/patrimonio-view.js`
- Modify: `js/app.js` (conectar `#orcamento` e `#patrimonio`)

**Interfaces:**
- Consumes: `data` (`getOrcamento`, `saveOrcamento`, `listLancamentos`, `listCategorias`, `getPatrimonio`, `listContas`, `saveConta`, `saveSaldo`, `listMetas`, `saveMeta`), `avaliarOrcamentoMes`, `calcularProgressoMetas`.
- Produces: `renderOrcamentoView(container, ctx)` e `renderPatrimonioView(container, ctx)`.

- [ ] **Step 1: Implementar `js/ui/orcamento-view.js` (desktop + celular)**
  - Cadastro de teto mensal por **Grupo** ou por **Categoria** para o mês selecionado (ex.: Uber em dezembro: R$ 300).
  - Barras empilhadas `realizado + previsto` vs `valor_teto`, com badges de status (`Dentro do teto`, `Próximo do limite`, `Acima do teto`).
  - Lista de gastos planejados pontuais (`previsto` sem `recorrencia_id`) do mês com atalho `"+ Planejar gasto"` (abre `#novo?status=previsto&mes=<mes>`).

- [ ] **Step 2: Implementar `js/ui/patrimonio-view.js` (desktop + celular)**
  - Card de **Patrimônio Total** + gráfico leve de evolução temporal (Chart.js ou SVG limpo responsivo sem peso extra).
  - Lista de **Contas** (`conta_corrente`, `investimento`, `carteira`) com último saldo registrado, data do último registro e botão rápido **"Atualizar saldo"** (grava snapshot em `Saldos`).
  - Seção de **Metas** com barra de progresso, valor restante, prazo e ação rápida para atualizar `valor_atual` ou criar/desativar meta.

- [ ] **Step 3: Verificação no navegador (desktop + 390px)**
  Criar teto estourado, registrar snapshot de saldo e conferir atualização imediata do patrimônio total e progresso de metas.

- [ ] **Step 4: Commit**
  ```bash
  git add js/ui/orcamento-view.js js/ui/patrimonio-view.js js/app.js
  git commit -m "feat(ui): implement orcamento and patrimonio/metas views"
  ```

---

### Task 10: Tela de Dashboard + Visão Anual (Fase 7)

**Files:**
- Create: `js/ui/dashboard-view.js`
- Modify: `js/app.js` (conectar `#dashboard` como rota padrão)

**Interfaces:**
- Consumes: `data`, `calcularResumoMes`, `calcularVisaoAnual`, `avaliarOrcamentoMes`, `GRUPOS`.
- Produces: `renderDashboardView(container, ctx)`.

- [ ] **Step 1: Implementar `js/ui/dashboard-view.js` fiel ao protótipo (desktop + celular)**
  - Cabeçalho com seletor de mês e toggle `Mensal` / `Visão anual`.
  - **Modo Mensal:**
    - Cards de resumo: Entradas, Saídas, Saldo e Realizado × Previsto (com selo de status do mês).
    - Barras por grupo com marca vertical do alvo (%) e aviso destacado quando acima do alvo.
    - Total por cartão (na cor configurada de cada cartão) + Pix e dinheiro (sempre pela data da compra).
    - Últimos lançamentos do mês com selo `"Previsto"` e link para a lista completa.
    - Compromissos futuros (recorrentes permanentes e parcelamentos do mês seguinte com progresso `X/N`).
    - Card resumo de Patrimônio com link para `#patrimonio`.
  - **Modo Visão Anual:** consolidado dos 12 meses (tabela responsiva + gráfico de barras Entradas × Saídas com Chart.js carregado de forma leve).

- [ ] **Step 2: Verificação no navegador (desktop + 390px)**
  Conferir paridade visual com [Protótipo Finanças App.html](../../Protótipo%20Finanças%20App.html) nos temas claro e escuro, navegação para meses futuros (projeção de recorrentes) e visão anual.

- [ ] **Step 3: Commit**
  ```bash
  git add js/ui/dashboard-view.js js/app.js
  git commit -m "feat(ui): implement dashboard and annual overview views"
  ```

---

### Task 11: PWA, Service Worker, Polimento `mobile-native` e Stress Test `break-ui` (Fase 9)

**Files:**
- Create: `sw.js`
- Modify: `index.html` (registro do `sw.js`, meta tags iOS/Android PWA, `viewport-fit=cover`)
- Modify: `css/app.css` (ajustes finais de responsividade, safe-area, micro-interações com `prefers-reduced-motion`)

**Interfaces:**
- Consumes: lista explícita de assets estáticos do app (`index.html`, `manifest.json`, `css/*`, `js/**/*`, `assets/icons/icon.svg`).
- Produces: Service Worker com cache versionado (`financas-v1`) e limpeza de caches antigos no evento `activate`.

- [ ] **Step 1: Implementar `sw.js` e registrar em `index.html`**
  - Cache-first para assets locais do shell; network-only para chamadas `googleapis.com` (nunca cachear respostas OAuth/Sheets no SW — o snapshot de leitura offline já é gerenciado por `js/data/data.js`).

- [ ] **Step 2: Rodar auditoria `mobile-native`, `impeccable` e `break-ui` no navegador**
  - Testar em `360x740`, `390x844` e `1440x900` nos temas claro e escuro com dados de estresse: descrição com 80 caracteres, valor `R$ 125.430,90`, mês vazio, 8 cartões, 15 categorias num grupo, orçamento 240% estourado.
  - Corrigir qualquer overflow horizontal, texto truncado ilegível, contraste < 4,5:1 ou alvo de toque < 44px.
  - Simular modo offline no DevTools e confirmar que a PWA abre e mostra o último snapshot salvo, bloqueando gravação com mensagem clara.

- [ ] **Step 3: Rodar todos os testes e commit**
  Run: `npm test`
  Expected: PASS.
  ```bash
  git add sw.js index.html css/app.css
  git commit -m "feat(pwa): add service worker offline shell and mobile-native polish"
  ```

---

### Task 12: Wizard Google Cloud / GitHub Pages + Guia de Replicação (Fases 1 e 10)

**Files:**
- Create: `scripts/setup-google-cloud.ps1` (wizard interativo usando skill `wizard` para orientar o setup humano no Google Cloud + GitHub Pages e gravar o `googleClientId` em `js/config.js`)
- Create: `docs/guia-replicacao.md` (guia completo de replicação para novas contas / segunda instância e migração manual dos lançamentos de novembro)

**Interfaces:**
- Consumes: `js/config.js`, `js/data/auth.js`, `js/data/sheets-adapter.js`.
- Produces: aplicativo conectado ponta a ponta ao Google Cloud + GitHub Pages + guia replicável.

- [ ] **Step 1: Criar `scripts/setup-google-cloud.ps1` e `docs/guia-replicacao.md`**
  Cobrir exatamente os passos da seção 7 e Fase 1/10 do escopo:
  1. Criar projeto no Google Cloud Console.
  2. Ativar **Google Sheets API** e **Google Drive API**.
  3. Configurar **OAuth consent screen** em modo **Teste** e adicionar apenas as duas contas Google autorizadas.
  4. Criar **OAuth Client ID (Web application)** com Authorized JavaScript Origins do GitHub Pages (e `http://localhost:8080` para testes locais).
  5. Inserir o `googleClientId` público em `js/config.js` (nunca commitar `client_secret`) e publicar no GitHub Pages.
  6. Checklist de validação v1.0: login Google → criação automática de `"Financas App - Backend"` com as 9 abas → salvar e recarregar 1 lançamento real no desktop e na PWA instalada no celular → migração inicial de novembro.

- [ ] **Step 2: Revisão final (`code-review` + `ponytail-review` + `verification-before-completion`)**
  Run: `npm test`
  Verificar: nenhum segredo no repo, todas as 10 fases do `escopo.md` cobertas, testes 100% passando.

- [ ] **Step 3: Commit**
  ```bash
  git add scripts/setup-google-cloud.ps1 docs/guia-replicacao.md
  git commit -m "docs: add Google Cloud OAuth setup wizard and replication guide"
  ```
