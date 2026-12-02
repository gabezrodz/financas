import { test } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  dataNoMes,
  calcularParcelaNoMes,
  createRecorrente,
  gerarPrevistosDoMes,
  projetarRecorrentesNoMes,
  aplicarEdicaoRecorrenteEmPrevistos,
  removerPrevistosDaRecorrente,
} from '../js/features/recorrentes/recorrentes-domain.js';
import { createDataService } from '../js/core/data-service.js';
import { createLocalAdapter } from '../js/core/adapters/local-adapter.js';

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

test('removerPrevistosDaRecorrente remove previstos futuros sem tocar nos realizados', () => {
  const lancs = [
    { id: 'l1', data: '2026-11-01', valor: 1400, status: 'realizado', recorrencia_id: 'r-ap' },
    { id: 'l2', data: '2026-12-01', valor: 1400, status: 'previsto', recorrencia_id: 'r-ap' },
    { id: 'l3', data: '2027-01-01', valor: 1400, status: 'previsto', recorrencia_id: 'r-ap' },
    { id: 'l4', data: '2026-12-01', valor: 120, status: 'previsto', recorrencia_id: 'r-outra' },
  ];

  const res = removerPrevistosDaRecorrente('r-ap', lancs, { mesCorte: '2026-12' });
  assert.equal(res.removidos, 2);
  assert.deepEqual(res.lancamentos.map((l) => l.id), ['l1', 'l4']);
});

test('desativar recorrente limpa previstos de dezembro/futuros, preserva realizados e permite reativar', async () => {
  const data = createDataService(createLocalAdapter({ seedDemo: false }));
  const rec = await data.saveRecorrente({
    descricao: 'AP',
    tipo: 'saida',
    valor_estimado: 1400,
    valor_variavel: true,
    forma_pagamento: 'pix_dinheiro',
    grupo: 'Custo fixo',
    categoria: 'Aluguel',
    dia_vencimento: 1,
    modalidade: 'permanente',
    data_inicio: '2026-11-01',
    ativa: true,
  });

  // Novembro realizado, Dezembro e Janeiro previstos
  const [nov] = await data.gerarPrevistos('2026-11');
  await data.saveLancamento({ ...nov, status: 'realizado' });
  await data.gerarPrevistos('2026-12');
  await data.gerarPrevistos('2027-01');

  assert.equal((await data.listLancamentos('2026-12')).length, 1);
  assert.equal((await data.listLancamentos('2027-01')).length, 1);

  // Desativa a partir de dezembro -> previstos de dez e jan somem; novembro realizado fica
  await data.saveRecorrente({ ...rec, ativa: false }, { mesCorte: '2026-12' });
  assert.equal((await data.listLancamentos('2026-11')).length, 1);
  assert.equal((await data.listLancamentos('2026-12')).length, 0);
  assert.equal((await data.listLancamentos('2027-01')).length, 0);

  // Reativar volta a gerar normalmente
  await data.saveRecorrente({ ...rec, ativa: true });
  await data.gerarPrevistos('2026-12');
  assert.equal((await data.listLancamentos('2026-12')).length, 1);
});

test('deleteRecorrente exclui cadastro e previstos pendentes preservando histórico realizado', async () => {
  const data = createDataService(createLocalAdapter({ seedDemo: false }));
  const rec = await data.saveRecorrente({
    descricao: 'Academia',
    tipo: 'saida',
    valor_estimado: 150,
    forma_pagamento: 'pix_dinheiro',
    grupo: 'Conforto',
    categoria: 'Academia',
    dia_vencimento: 5,
    modalidade: 'permanente',
    data_inicio: '2026-11-05',
    ativa: true,
  });

  const [nov] = await data.gerarPrevistos('2026-11');
  await data.saveLancamento({ ...nov, status: 'realizado' });
  await data.gerarPrevistos('2026-12');

  const res = await data.deleteRecorrente(rec.id);
  assert.equal(res.deleted, true);
  assert.equal(res.previstosRemovidos, 1);
  assert.equal((await data.listRecorrentes()).some((r) => r.id === rec.id), false);
  assert.equal((await data.listLancamentos('2026-11')).length, 1);
  assert.equal((await data.listLancamentos('2026-12')).length, 0);

  const viewSrc = fs.readFileSync(
    path.resolve(import.meta.dirname, '..', 'js/features/recorrentes/recorrentes-view.js'),
    'utf8'
  );
  assert.match(viewSrc, /data-ask-del-rec/);
  assert.match(viewSrc, /data-del-rec-input/);
  assert.match(viewSrc, /data-confirm-del-rec/);
  assert.match(viewSrc, /deleteRecorrente/);
});

test('novo-view não redireciona para dashboard ao salvar novo lançamento ou recorrente', () => {
  const novoSrc = fs.readFileSync(
    path.resolve(import.meta.dirname, '..', 'js/features/lancamentos/novo-view.js'),
    'utf8'
  );
  assert.doesNotMatch(novoSrc, /navigate\(['"]dashboard['"]\)/, 'Salvar novo lançamento ou recorrente não deve redirecionar ao dashboard');
  assert.match(novoSrc, /await render\(\)/, 'Após salvar deve permanecer na tela atualizando a prévia');
  assert.match(novoSrc, /openSaveSuccessPopup/, 'Após salvar deve abrir popup de confirmação em vez de toast sobre o botão');
});
