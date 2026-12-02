import { test } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { renderDonut, renderStackedBar } from '../js/shared/charts.js';
import { calcularDadosGraficosMes } from '../js/features/graficos/graficos-domain.js';
import { RESERVA_NOME, getDefaultPorcentagens } from '../js/core/schema.js';

const ROOT = path.resolve(import.meta.dirname, '..');

test('Item 8: renderDonut gera SVG com fatias clicáveis acessíveis e estado selecionado', () => {
  const html = renderDonut({
    donutId: 'fluxo',
    selectedKey: 'Custo fixo',
    parts: [
      { id: 'Custo fixo', nome: 'Custo fixo', valor: 3000, pct: 60, cor: 'var(--s-blue)' },
      { id: 'Lazer', nome: 'Lazer', valor: 2000, pct: 40, cor: 'var(--s-magenta)' },
    ],
    centerLabel: 'Custo fixo',
    centerValue: 'R$ 3.000',
    ariaLabel: 'Saídas por grupo',
  });

  assert.match(html, /<svg[^>]*class="donut-svg"/);
  assert.match(html, /data-donut-slice="Custo fixo"/);
  assert.match(html, /data-donut-slice="Lazer"/);
  assert.match(html, /class="donut-slice selected"/);
  assert.match(html, /class="donut-slice dimmed"/);
  assert.match(html, /role="button"/);
});

test('Item 8: calcularDadosGraficosMes expõe valores de drill-down para todos os gráficos', () => {
  const dados = calcularDadosGraficosMes({
    mes: '2026-12',
    hojeISO: '2026-12-05',
    lancamentos: [
      { id: 'e1', data: '2026-12-01', tipo: 'entrada', valor: 10000, descricao: 'Salário', categoria: 'Salário', status: 'realizado' },
      { id: 's1', data: '2026-12-02', tipo: 'saida', valor: 2000, descricao: 'Aluguel', grupo: 'Custo fixo', categoria: 'Aluguel', forma_pagamento: 'pix_dinheiro', status: 'realizado' },
      { id: 's2', data: '2026-12-03', tipo: 'saida', valor: 500, descricao: 'Mercado', grupo: 'Custo fixo', categoria: 'Mercado', forma_pagamento: 'cartao', status: 'realizado' },
      { id: 's3', data: '2026-12-04', tipo: 'saida', valor: 1000, descricao: 'Aporte RF', grupo: 'Liberdade financeira', categoria: 'Renda fixa', forma_pagamento: 'pix_dinheiro', status: 'realizado' },
    ],
    recorrentes: [],
    categorias: [
      { tipo: 'saida', grupo: 'Liberdade financeira', categoria: RESERVA_NOME, ativa: true, obrigatoria: true },
      { tipo: 'saida', grupo: 'Liberdade financeira', categoria: 'Renda fixa', ativa: true },
    ],
    valoresInvestimento: [
      { data: '2026-12-05', categoria: 'Renda fixa', valor: 1150 },
    ],
    contas: [],
    saldos: [],
    config: { porcentagens: getDefaultPorcentagens() },
  });

  // 1. Fluxo por grupo traz categorias do grupo para drill-down
  const cf = dados.fluxoPorGrupo.find((g) => g.nome === 'Custo fixo');
  assert.equal(cf.valor, 2500);
  assert.equal(cf.categorias.length, 2);
  assert.equal(cf.categorias[0].nome, 'Aluguel');

  // 2. Meta x real traz valor real, valor meta e diferença em R$
  const mrCf = dados.metaVsReal.linhas.find((l) => l.nome === 'Custo fixo');
  assert.equal(mrCf.valor, 2500);
  assert.equal(mrCf.metaValor, 3000);
  assert.equal(mrCf.diferenca, -500);

  // 3. Alocação traz aportado e rendimento em cada item da composição
  const libFatia = dados.alocacaoInvestimentos.fatias.find((f) => f.id === 'lib');
  assert.equal(libFatia.itens[0].nome, 'Renda fixa');
  assert.equal(libFatia.itens[0].aportado, 1000);
  assert.equal(libFatia.itens[0].rendimento, 150);

  // 4. Gastos por categoria traz lançamentos individuais
  const alug = dados.gastosPorCategoria.find((c) => c.nome === 'Aluguel');
  assert.equal(alug.itens.length, 1);
  assert.equal(alug.itens[0].descricao, 'Aluguel');
});

test('Item 8: graficos-view usa cores DS v3 e torna todos os blocos clicáveis para inspeção', () => {
  const src = fs.readFileSync(path.join(ROOT, 'js/features/graficos/graficos-view.js'), 'utf8');
  assert.match(src, /data-graf-fluxo/);
  assert.match(src, /data-graf-mr/);
  assert.match(src, /data-graf-cat/);
  assert.match(src, /data-graf-cf/);
  assert.match(src, /data-graf-comp/);
  assert.match(src, /data-graf-soma-det/);
  assert.match(src, /var\(--pix\)/);
  assert.match(src, /var\(--card\)/);
  assert.match(src, /renderStackedBar/);
});

test('Hallmark data-viz: renderStackedBar gera barra horizontal empilhada clicável com estados selecionado e esmaecido', () => {
  const html = renderStackedBar({
    barId: 'fluxo',
    selectedKey: 'Custo fixo',
    parts: [
      { id: 'Custo fixo', nome: 'Custo fixo', valor: 3000, pct: 60, cor: 'var(--s-blue)' },
      { id: 'Lazer', nome: 'Lazer', valor: 2000, pct: 40, cor: 'var(--s-magenta)' },
    ],
    summaryLabel: 'Custo fixo',
    summaryValue: 'R$ 3.000',
    summarySub: '60,0%',
    ariaLabel: 'Saídas por grupo',
  });

  assert.match(html, /class="stacked-track"/);
  assert.match(html, /data-stack-id="fluxo"/);
  assert.match(html, /data-stack-seg="Custo fixo"/);
  assert.match(html, /data-stack-seg="Lazer"/);
  assert.match(html, /class="stacked-seg selected"/);
  assert.match(html, /class="stacked-seg dimmed"/);
  assert.match(html, /aria-pressed="true"/);
});
