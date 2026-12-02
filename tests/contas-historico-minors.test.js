import { test } from 'vitest';
import assert from 'node:assert/strict';
import { parseValorBRL } from '../src/features/lancamentos/lancamentos-domain.ts';
import { aplicarEdicaoRecorrenteEmPrevistos } from '../src/features/recorrentes/recorrentes-domain.ts';
import {
  FRASE_CONFIRMACAO_EXCLUSAO_CONTA,
  validarEncerramentoConta,
  calcularPatrimonio,
} from '../src/features/patrimonio/patrimonio-domain.ts';
import { createDataService } from '../src/core/data-service.ts';
import { createLocalAdapter } from '../src/core/adapters/local-adapter.ts';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

test('Item 1: excluir conta com saldo > 0 exige motivo e frase exata "confirmo a exclusão com valores"', () => {
  const conta = { id: 'ct1', nome: 'Tesouro', tipo: 'investimento' };

  // Sem motivo -> falha
  assert.throws(() => validarEncerramentoConta({
    conta, saldoAtual: 0, acao: 'excluida', motivo: '   ', fraseConfirmacao: '',
  }));

  // Com saldo > 0 e sem frase -> falha
  assert.throws(() => validarEncerramentoConta({
    conta, saldoAtual: 1500, acao: 'excluida', motivo: 'Encerrei corretora', fraseConfirmacao: '',
  }));

  // Com saldo > 0 e frase incorreta -> falha
  assert.throws(() => validarEncerramentoConta({
    conta, saldoAtual: 1500, acao: 'excluida', motivo: 'Encerrei corretora', fraseConfirmacao: 'confirmo',
  }));

  // Com saldo > 0 e frase exata -> sucesso + flag registrada
  const ev = validarEncerramentoConta({
    conta, saldoAtual: 1500, acao: 'excluida', motivo: 'Encerrei corretora',
    fraseConfirmacao: FRASE_CONFIRMACAO_EXCLUSAO_CONTA, now: '2026-12-01T10:00:00Z',
  });
  assert.equal(ev.acao, 'excluida');
  assert.equal(ev.motivo, 'Encerrei corretora');
  assert.equal(ev.saldo_no_momento, 1500);
  assert.equal(ev.confirmacao_com_valores, true);

  // Conta zerada não exige frase
  const evZero = validarEncerramentoConta({
    conta, saldoAtual: 0, acao: 'excluida', motivo: 'Não uso mais', fraseConfirmacao: '',
  });
  assert.equal(evZero.confirmacao_com_valores, false);
});

test('Item 1 & 2: data.encerrarConta remove do patrimônio total, persiste histórico e bloqueia reativar excluída', async () => {
  const storage = createMemoryStorage();
  const data = createDataService(createLocalAdapter({ storage, seedDemo: false }), { cacheStorage: storage });

  const c1 = await data.saveConta({ nome: 'Nubank', tipo: 'conta_corrente', saldo_inicial: 2000, data_saldo_inicial: '2026-11-01' });
  const c2 = await data.saveConta({ nome: 'Poupança antiga', tipo: 'investimento', saldo_inicial: 500, data_saldo_inicial: '2026-11-01' });

  // Arquivar c2 com motivo
  await data.encerrarConta({ conta_id: c2.id, acao: 'arquivada', motivo: 'Pausada temporariamente' });
  let pat = await data.getPatrimonio();
  assert.equal(pat.total, 2000);
  assert.equal(pat.porConta.length, 1);

  let hist = await data.listHistoricoContas();
  assert.equal(hist.length, 1);
  assert.equal(hist[0].acao, 'arquivada');
  assert.equal(hist[0].motivo, 'Pausada temporariamente');

  // Reativar conta arquivada funciona
  await data.reativarConta(c2.id, 'Voltei a usar');
  pat = await data.getPatrimonio();
  assert.equal(pat.total, 2500);

  // Excluir c1 com valores exige frase e registra no histórico
  await assert.rejects(() => data.encerrarConta({
    conta_id: c1.id, acao: 'excluida', motivo: 'Conta encerrada no banco', fraseConfirmacao: '',
  }));
  await data.encerrarConta({
    conta_id: c1.id, acao: 'excluida', motivo: 'Conta encerrada no banco',
    fraseConfirmacao: 'confirmo a exclusão com valores',
  });

  pat = await data.getPatrimonio();
  assert.equal(pat.total, 500);
  hist = await data.listHistoricoContas();
  const excl = hist.find((h) => h.conta_id === c1.id && h.acao === 'excluida');
  assert.ok(excl);
  assert.equal(excl.saldo_no_momento, 2000);
  assert.equal(excl.confirmacao_com_valores, true);

  // Conta excluída definitivamente não pode ser reativada
  await assert.rejects(() => data.reativarConta(c1.id));
});

test('Minors #2, #3 e #5: rejeita "1,234.56", atualiza dia_vencimento em previstos e evolução sem data_saldo_inicial', () => {
  assert.throws(() => parseValorBRL('1,234.56'));

  const atualizados = aplicarEdicaoRecorrenteEmPrevistos(
    { id: 'r1', descricao: 'Luz', valor_estimado: 200, dia_vencimento: 20, ativa: true },
    [{ id: 'l1', data: '2026-12-10', valor: 180, status: 'previsto', recorrencia_id: 'r1' }],
    '2026-12'
  );
  assert.equal(atualizados[0].data, '2026-12-20');

  const pat = calcularPatrimonio({
    contas: [{ id: 'c1', nome: 'Carteira', tipo: 'carteira', saldo_inicial: 300, data_saldo_inicial: '', ativa: true }],
    saldos: [{ data: '2026-11-30', conta_id: 'c2', saldo: 1000 }],
  });
  assert.equal(pat.evolucao[0].total, 300);
});
