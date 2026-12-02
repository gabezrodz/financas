import { test } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');

test('Polish #1: fatias SVG não exibem borda quadrada preta no clique, mas mantêm foco acessível no teclado', () => {
  const css = fs.readFileSync(path.join(ROOT, 'css/app.css'), 'utf8');
  assert.match(css, /\.donut-slice:focus\s*\{[^}]*outline:\s*none/, 'Clique na fatia SVG não deve desenhar retângulo preto de foco');
  assert.match(css, /\.donut-slice:focus-visible\s*\{[^}]*drop-shadow/, 'Foco por teclado na fatia deve usar destaque curvo via drop-shadow');
});

test('Polish #2: Alocação dos investimentos exibe o valor total investido no cabeçalho', () => {
  const grafSrc = fs.readFileSync(path.join(ROOT, 'js/features/graficos/graficos-view.js'), 'utf8');
  assert.match(grafSrc, /Alocação dos investimentos[\s\S]{0,450}alocacaoInvestimentos\.total/, 'Cabeçalho de Alocação deve exibir o total investido');
});

test('Polish #3: legendas de gráficos têm espaçamento entre quadrado de cor e nome mesmo dentro de .row', () => {
  const css = fs.readFileSync(path.join(ROOT, 'css/app.css'), 'utf8');
  assert.match(css, /\.chart-legend\s+span\s*\{[^}]*gap:\s*8px/, 'Qualquer span dentro de .chart-legend deve ter gap de 8px entre cor e texto');
});

test('Polish #4: Liberdade financeira usa tooltips padrão do sistema (.info-hint + data-tooltip)', () => {
  const libSrc = fs.readFileSync(path.join(ROOT, 'js/features/liberdade/liberdade-view.js'), 'utf8');
  assert.match(libSrc, /class="info-hint"[^>]*data-tooltip=/, 'Liberdade financeira deve usar .info-hint + data-tooltip');
  assert.doesNotMatch(libSrc, /lib-tip-popover|data-lib-tip/, 'Popover clicável customizado deve ser removido');
});

test('Motion: animações fluidas usam GPU (transform/opacity), disparam só na troca de tela/mês e respeitam reduced-motion', () => {
  const css = fs.readFileSync(path.join(ROOT, 'css/app.css'), 'utf8');
  const appSrc = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');

  assert.match(css, /@keyframes\s+barGrow\s*\{[\s\S]*scaleX\(0\)[\s\S]*scaleX\(1\)/);
  assert.match(css, /@keyframes\s+viewEnter\s*\{[\s\S]*translateY/);
  assert.match(css, /@keyframes\s+detReveal\s*\{[\s\S]*translateY/);
  assert.match(css, /\.anim-bars\s+\.bar-fill/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.match(appSrc, /anim-bars/, 'app.js deve aplicar .anim-bars apenas na entrada de rota/mês');
});

test('Config: porcentagens por grupo permitem digitação direta além de − e +', () => {
  const cfgSrc = fs.readFileSync(path.join(ROOT, 'js/features/config/config-view.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'css/app.css'), 'utf8');
  assert.match(cfgSrc, /data-pct-input=/, 'Cada grupo deve ter input numérico direto');
  assert.match(cfgSrc, /syncPctUI/, 'Digitar porcentagem deve atualizar soma/barra/alerta sem perder o foco');
  assert.match(css, /\.pct-input-wrap\s*\{/);
});

test('Config: excluir categoria remove tag não obrigatória e protege Reserva de emergência', async () => {
  const { createDataService } = await import('../js/core/data-service.js');
  const { createLocalAdapter } = await import('../js/core/adapters/local-adapter.js');
  const { RESERVA_NOME } = await import('../js/core/schema.js');

  const data = createDataService(createLocalAdapter({ seedDemo: false }));
  await data.saveCategoria({ tipo: 'saida', grupo: 'Liberdade financeira', categoria: 'Teste', tipo_investimento: 'outros', ativa: true });
  let cats = await data.listCategorias();
  assert.ok(cats.some((c) => c.categoria === 'Teste'));

  const ok = await data.deleteCategoria({ tipo: 'saida', grupo: 'Liberdade financeira', categoria: 'Teste' });
  assert.equal(ok, true);
  cats = await data.listCategorias();
  assert.equal(cats.some((c) => c.categoria === 'Teste'), false);

  await assert.rejects(
    () => data.deleteCategoria({ tipo: 'saida', grupo: 'Liberdade financeira', categoria: RESERVA_NOME }),
    /obrigatória/i
  );

  const cfgSrc = fs.readFileSync(path.join(ROOT, 'js/features/config/config-view.js'), 'utf8');
  assert.match(cfgSrc, /data-ask-del-cat/);
  assert.match(cfgSrc, /data-del-cat-input/);
  assert.match(cfgSrc, /data-confirm-del-cat/);
  assert.match(cfgSrc, /data-ask-del-card/);
  assert.match(cfgSrc, /data-del-card-input/);
  assert.match(cfgSrc, /data-confirm-del-card/);

  // Também exclui subcategoria de entrada e cartão
  const okEnt = await data.deleteCategoria({ tipo: 'entrada', grupo: '', categoria: 'Bonificações' });
  assert.equal(okEnt, true);
  assert.equal((await data.listCategorias()).some((c) => c.tipo === 'entrada' && c.categoria === 'Bonificações'), false);

  const card = await data.saveCartao({ nome: 'Inter', cor: '#EC7000', ativo: true });
  assert.equal((await data.listCartoes()).some((c) => c.id === card.id), true);
  const okCard = await data.deleteCartao(card.id);
  assert.equal(okCard, true);
  assert.equal((await data.listCartoes()).some((c) => c.id === card.id), false);

  const { nomeConfirmacaoBate } = await import('../js/features/config/config-view.js');
  assert.equal(nomeConfirmacaoBate('Inter', 'Inter'), true);
  assert.equal(nomeConfirmacaoBate('  inter ', 'Inter'), true);
  assert.equal(nomeConfirmacaoBate('Int', 'Inter'), false);
  assert.equal(nomeConfirmacaoBate('', 'Inter'), false);
});

test('Config Liberdade financeira: permite editar tipo_investimento depois, remove sugestões redundantes e traz tooltip explicativo', async () => {
  const { SUGESTOES_CATEGORIAS_INVESTIMENTO, SUGESTAO_TIPO_INVESTIMENTO } = await import('../js/core/schema.js');
  assert.equal(SUGESTOES_CATEGORIAS_INVESTIMENTO.includes('Renda fixa'), false, 'Sugestões não devem repetir o próprio tipo Renda fixa');
  assert.equal(SUGESTOES_CATEGORIAS_INVESTIMENTO.includes('Renda variável'), false, 'Sugestões não devem repetir o próprio tipo Renda variável');
  assert.equal(SUGESTAO_TIPO_INVESTIMENTO['Previdência'], 'aposentadoria');
  assert.equal(SUGESTAO_TIPO_INVESTIMENTO['Fundos imobiliários'], 'renda_variavel');

  const cfgSrc = fs.readFileSync(path.join(ROOT, 'js/features/config/config-view.js'), 'utf8');
  assert.match(cfgSrc, /name="tipo_investimento"/, 'Editor inline de Liberdade financeira deve permitir alterar tipo_investimento');
  assert.match(cfgSrc, /TIPO_INVESTIMENTO_TOOLTIP/, 'Deve existir tooltip/texto explicando Categoria x Tipo de investimento');
});

test('Hallmark polish: contraste dark em .btn-danger-solid, ícones SVG consistentes, sem width transition nem uppercase em tabelas, e skeleton', () => {
  const tokens = fs.readFileSync(path.join(ROOT, 'css/tokens.css'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'css/app.css'), 'utf8');
  const orcSrc = fs.readFileSync(path.join(ROOT, 'js/features/orcamento/orcamento-view.js'), 'utf8');
  const patSrc = fs.readFileSync(path.join(ROOT, 'js/features/patrimonio/patrimonio-view.js'), 'utf8');
  const cfgSrc = fs.readFileSync(path.join(ROOT, 'js/features/config/config-view.js'), 'utf8');
  const appSrc = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');

  assert.match(tokens, /--neg-ink:\s*#FFFFFF/, 'Tema claro deve definir --neg-ink branco');
  assert.match(tokens, /--neg-ink:\s*#1C0D05/, 'Tema escuro deve definir --neg-ink escuro para contraste AA sobre --neg');
  assert.match(css, /\.btn-danger-solid\s*\{[^}]*color:\s*var\(--neg-ink\)/);
  assert.doesNotMatch(css, /transition:\s*width\b/, 'Barras não devem animar width (causa layout thrash)');
  assert.doesNotMatch(css, /\.table-head\s*\{[^}]*text-transform:\s*uppercase/);
  assert.match(tokens, /text-wrap:\s*balance/);
  assert.match(tokens, /::selection/);
  assert.match(tokens, /caret-color:\s*var\(--accent\)/);

  assert.doesNotMatch(orcSrc, /⚙|✕/, 'Orçamento deve usar ícones SVG de icons.js');
  assert.doesNotMatch(patSrc, /✕/, 'Modais de Patrimônio devem usar icon("x") de icons.js');
  assert.doesNotMatch(cfgSrc, />↑<|>↓</, 'Botões de reordenar em Config devem usar ícones SVG');
  assert.match(appSrc, /renderLoadingSkeleton/, 'app.js deve renderizar skeleton estrutural em carregamentos demorados');
  assert.match(css, /\.brand\s*\{[^}]*white-space:\s*nowrap/, 'Marca na sidebar nunca deve quebrar em duas linhas');
  assert.match(css, /\.nav-item\s*\{[^}]*white-space:\s*nowrap/, 'Itens da sidebar nunca devem quebrar em duas linhas');
  assert.match(css, /\.nav-item\s*\{[^}]*text-align:\s*left/, 'Itens da sidebar devem alinhar à esquerda');
});

test('API activity: rastreador conta chamadas concorrentes, runWithBusy bloqueia duplo clique e UI exibe barra + spinner', async () => {
  const { createApiActivityTracker, runWithBusy } = await import('../js/core/api-activity.js');
  const tracker = createApiActivityTracker();
  const events = [];
  tracker.subscribe((ev) => events.push(ev));

  let releaseFirst;
  const p1 = tracker.track(() => new Promise((r) => { releaseFirst = r; }));
  const p2 = tracker.track(async () => 'ok2');
  assert.equal(tracker.isBusy(), true);
  assert.equal(tracker.getCount(), 2);

  await p2;
  assert.equal(tracker.getCount(), 1);
  assert.equal(tracker.isBusy(), true);

  releaseFirst('ok1');
  assert.equal(await p1, 'ok1');
  assert.equal(tracker.getCount(), 0);
  assert.equal(tracker.isBusy(), false);
  assert.equal(events.at(-1).busy, false);

  // Mesmo quando falha, decrementa corretamente
  await assert.rejects(() => tracker.track(async () => { throw new Error('boom'); }), /boom/);
  assert.equal(tracker.getCount(), 0);

  // runWithBusy ativa estado visual e impede duplo clique
  const classes = new Set();
  const attrs = new Map();
  const fakeBtn = {
    dataset: {},
    disabled: false,
    isConnected: true,
    classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c) },
    setAttribute: (k, v) => attrs.set(k, v),
    removeAttribute: (k) => attrs.delete(k),
  };
  let calls = 0;
  let releaseWork;
  const firstRun = runWithBusy(fakeBtn, () => new Promise((r) => { calls += 1; releaseWork = r; }));
  const dupRun = runWithBusy(fakeBtn, async () => { calls += 1; });
  assert.equal(calls, 1, 'Segundo clique enquanto ocupado deve ser ignorado');
  assert.equal(fakeBtn.disabled, true);
  assert.equal(classes.has('is-busy'), true);
  assert.equal(attrs.get('aria-busy'), 'true');
  releaseWork('done');
  await Promise.all([firstRun, dupRun]);
  assert.equal(fakeBtn.disabled, false);
  assert.equal(classes.has('is-busy'), false);

  const apiBarSrc = fs.readFileSync(path.join(ROOT, 'src/shared/components/ApiActivityBar.tsx'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'css/app.css'), 'utf8');
  const avisosSrc = fs.readFileSync(path.join(ROOT, 'js/features/dashboard/avisos-panel.js'), 'utf8');
  assert.match(apiBarSrc, /id="api-progress"/);
  assert.match(apiBarSrc, /id="api-sync-pill"/);
  assert.match(css, /@keyframes\s+apiProgressSlide/);
  assert.match(css, /\.btn\.is-busy::before/);
  assert.match(avisosSrc, /runWithBusy/);
});
