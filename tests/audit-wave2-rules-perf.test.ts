import { describe, test, expect } from 'vitest';
import { createLocalAdapter } from '../src/core/adapters/local-adapter.ts';
import { createDataService } from '../src/core/data-service.ts';
import { RESERVA_NOME, validateSheetRowObject } from '../src/core/schema.ts';
import { mesDeData } from '../src/features/lancamentos/lancamentos-domain.ts';
import {
  createRecorrente,
  sincronizarPrevistosDaRecorrente,
} from '../src/features/recorrentes/recorrentes-domain.ts';
import { calcularDadosGraficosMes } from '../src/features/graficos/graficos-domain.ts';
import { calcularResumoMes, calcularVisaoAnual } from '../src/features/dashboard/dashboard-domain.ts';
import { calcularPatrimonio, FRASE_CONFIRMACAO_EXCLUSAO_CONTA } from '../src/features/patrimonio/patrimonio-domain.ts';
import { avaliarOrcamentoMes } from '../src/features/orcamento/orcamento-domain.ts';

function makeMemoryStorage() {
  const mem = new Map<string, string>();
  return {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => {
      mem.set(k, v);
    },
    removeItem: (k: string) => {
      mem.delete(k);
    },
  };
}

function makeService(seedDemo = false) {
  const storage = makeMemoryStorage();
  const adapter = createLocalAdapter({ storage, seedDemo });
  return { storage, adapter, data: createDataService(adapter, { cacheStorage: storage }) };
}

describe('Auditoria Etapa 2 — Regras de Negócio, Performance e Arquitetura (Itens 6-13)', () => {
  test('Item 6a: encerrarConta em conta já arquivada com saldo exige frase de confirmação', async () => {
    const { data } = makeService(false);
    const conta = await data.saveConta({
      nome: 'Conta Poupança',
      tipo: 'conta_corrente',
      saldo_inicial: 1500,
      data_saldo_inicial: '2026-01-01',
    });

    // Primeiro arquiva
    await data.encerrarConta({ conta_id: conta.id, acao: 'arquivada', motivo: 'Pausa' });

    // Tenta excluir definitivamente sem frase -> deve falhar pois ainda tem R$ 1.500
    await expect(
      data.encerrarConta({ conta_id: conta.id, acao: 'excluida', motivo: 'Remover' })
    ).rejects.toThrow(/saldo positivo/i);

    // Com a frase correta -> funciona e registra saldo_no_momento = 1500
    const ev = await data.encerrarConta({
      conta_id: conta.id,
      acao: 'excluida',
      motivo: 'Remover',
      fraseConfirmacao: FRASE_CONFIRMACAO_EXCLUSAO_CONTA,
    });
    expect(ev.saldo_no_momento).toBe(1500);
    expect(ev.confirmacao_com_valores).toBe(true);
  });

  test('Item 6b: renomear categoria propaga em cascata para lançamentos, recorrentes, orçamento, metas e snapshots', async () => {
    const { data } = makeService(false);
    await data.saveCategoria({
      tipo: 'saida',
      grupo: 'Liberdade financeira',
      categoria: 'Tesouro Antigo',
      tipo_investimento: 'renda_fixa',
    });
    await data.saveLancamento({
      data: '2026-04-10',
      tipo: 'saida',
      status: 'realizado',
      valor: 500,
      descricao: 'Aporte',
      forma_pagamento: 'pix_dinheiro',
      grupo: 'Liberdade financeira',
      categoria: 'Tesouro Antigo',
    });
    await data.saveRecorrente({
      descricao: 'Aporte mensal',
      tipo: 'saida',
      valor_estimado: 500,
      forma_pagamento: 'pix_dinheiro',
      grupo: 'Liberdade financeira',
      categoria: 'Tesouro Antigo',
      dia_vencimento: 10,
      modalidade: 'permanente',
      data_inicio: '2026-04-01',
    });
    await data.saveOrcamento({
      mes: '2026-04',
      escopo: 'categoria',
      nome: 'Tesouro Antigo',
      valor_teto: 1000,
    });
    await data.saveMeta({
      nome: 'Meta Tesouro',
      valor_alvo: 10000,
      categoria: 'Tesouro Antigo',
    });
    await data.saveValorInvestimento({
      categoria: 'Tesouro Antigo',
      valor: 550,
      data: '2026-04-15',
    });

    await data.saveCategoria(
      { tipo: 'saida', grupo: 'Liberdade financeira', categoria: 'Tesouro Selic' },
      { tipo: 'saida', grupo: 'Liberdade financeira', categoria: 'Tesouro Antigo' }
    );

    const snap = await data.getAllSnapshot();
    expect(snap.Lancamentos.some((l) => l.categoria === 'Tesouro Selic')).toBe(true);
    expect(snap.Lancamentos.some((l) => l.categoria === 'Tesouro Antigo')).toBe(false);
    expect(snap.Recorrentes.some((r) => r.categoria === 'Tesouro Selic')).toBe(true);
    expect(snap.Orcamento.some((o) => o.escopo === 'categoria' && o.nome === 'Tesouro Selic')).toBe(true);
    expect(snap.Metas.some((m) => m.categoria === 'Tesouro Selic')).toBe(true);
    expect(snap.ValoresInvestimento.some((v) => v.categoria === 'Tesouro Selic')).toBe(true);

    // Impede duplicação no mesmo grupo
    await expect(
      data.saveCategoria(
        { tipo: 'saida', grupo: 'Liberdade financeira', categoria: RESERVA_NOME },
        { tipo: 'saida', grupo: 'Liberdade financeira', categoria: 'Tesouro Selic' }
      )
    ).rejects.toThrow(/já existe/i);
  });

  test('Item 6c/6d: saveMeta sincroniza reserva_ideal, valida mínimo e impede forjar obrigatória; saveConta preserva ativa', async () => {
    const { data } = makeService(false);
    const snap0 = await data.getAllSnapshot();
    const metaReserva = snap0.Metas.find((m) => m.obrigatoria)!;
    expect(metaReserva).toBeTruthy();

    // Abaixo do mínimo -> rejeita
    await expect(
      data.saveMeta({ ...metaReserva, valor_alvo: snap0.config.reserva_minimo - 100 })
    ).rejects.toThrow(/não pode ser menor que o mínimo/i);

    // Acima do mínimo -> atualiza meta e sincroniza Config.reserva_ideal
    await data.saveMeta({ ...metaReserva, valor_alvo: 35000 });
    const snap1 = await data.getAllSnapshot();
    expect(snap1.config.reserva_ideal).toBe(35000);

    // Não permite criar nova meta como obrigatoria=true
    const novaMeta = await data.saveMeta({ nome: 'Viagem', valor_alvo: 5000, obrigatoria: true });
    expect(novaMeta.obrigatoria).toBe(false);

    // saveConta rejeita tipo inválido e preserva ativa=false ao editar conta arquivada
    await expect(
      data.saveConta({ nome: 'X', tipo: 'cripto' as never, saldo_inicial: 0 })
    ).rejects.toThrow(/tipo de conta inválido/i);

    const c = await data.saveConta({ nome: 'Conta A', tipo: 'conta_corrente', saldo_inicial: 0 });
    await data.encerrarConta({ conta_id: c.id, acao: 'arquivada', motivo: 'Teste' });
    const editada = await data.saveConta({ id: c.id, nome: 'Conta A Renomeada', tipo: 'conta_corrente', saldo_inicial: 0 });
    expect(editada.ativa).toBe(false);
  });

  test('Item 7: validações rígidas de datas reais, dia_fechamento e data_fim >= data_inicio', async () => {
    expect(() => mesDeData('2026-02-30')).toThrow(/inexistente|inválida/i);
    expect(() => mesDeData('2026-04-31')).toThrow(/inexistente|inválida/i);
    expect(mesDeData('2024-02-29')).toBe('2024-02');
    expect(() => mesDeData('2026-02-29')).toThrow(/inexistente|inválida/i);

    expect(() =>
      createRecorrente(
        {
          descricao: 'Plano',
          tipo: 'saida',
          valor_estimado: 100,
          grupo: 'Custo fixo',
          dia_vencimento: 10,
          modalidade: 'permanente',
          data_inicio: '2026-06-01',
          data_fim: '2026-05-01',
        },
        { id: 'rec-test' }
      )
    ).toThrow(/anterior/i);

    const { data } = makeService(false);
    await expect(data.saveCartao({ nome: 'Card', dia_fechamento: 32 })).rejects.toThrow(/fechamento/i);
    await expect(data.saveCartao({ nome: 'Card', dia_fechamento: 0 })).rejects.toThrow(/fechamento/i);
    const okCard = await data.saveCartao({ nome: 'Card', dia_fechamento: 15 });
    expect(okCard.dia_fechamento).toBe(15);

    const conta = await data.saveConta({ nome: 'Banco', tipo: 'conta_corrente', saldo_inicial: 100 });
    await expect(data.saveSaldo({ conta_id: conta.id, saldo: 200, data: '2026-02-30' })).rejects.toThrow(/inexistente|inválida/i);
  });

  test('Item 8a: graficos-domain separa categorias de mesmo nome em grupos distintos e soma todas as saídas', () => {
    const dados = calcularDadosGraficosMes({
      mes: '2026-04',
      lancamentos: [
        {
          id: '1', data: '2026-04-05', tipo: 'saida', status: 'realizado', valor: 200,
          descricao: 'Outros fixo', forma_pagamento: 'pix_dinheiro', cartao_id: '',
          grupo: 'Custo fixo', categoria: 'Outros', conta_id: '', recorrencia_id: '', parcela: '', criado_em: '',
        },
        {
          id: '2', data: '2026-04-06', tipo: 'saida', status: 'realizado', valor: 150,
          descricao: 'Outros lazer', forma_pagamento: 'cartao', cartao_id: 'c1',
          grupo: 'Lazer', categoria: 'Outros', conta_id: '', recorrencia_id: '', parcela: '', criado_em: '',
        },
      ],
    });
    expect(dados.kpis.saidas).toBe(350);
    expect(dados.gastosPorCategoria).toHaveLength(2);
    const cf = dados.fluxoPorGrupo.find((g) => g.nome === 'Custo fixo')!;
    const lz = dados.fluxoPorGrupo.find((g) => g.nome === 'Lazer')!;
    expect(cf.categorias).toHaveLength(1);
    expect(cf.categorias[0].valor).toBe(200);
    expect(lz.categorias).toHaveLength(1);
    expect(lz.categorias[0].valor).toBe(150);
  });

  test('Item 8b: sincronizarPrevistosDaRecorrente preserva previstos anteriores ao mesCorte', () => {
    const rec = createRecorrente(
      {
        descricao: 'Academia Nova',
        tipo: 'saida',
        valor_estimado: 180,
        grupo: 'Custo fixo',
        categoria: 'Saúde',
        dia_vencimento: 10,
        modalidade: 'permanente',
        data_inicio: '2026-01-10',
      },
      { id: 'rec-1' }
    );
    const lancs = [
      {
        id: 'l-jan', data: '2026-01-10', tipo: 'saida' as const, status: 'previsto' as const,
        valor: 100, descricao: 'Academia Antiga', forma_pagamento: 'pix_dinheiro' as const, cartao_id: '',
        grupo: 'Custo fixo', categoria: 'Saúde', conta_id: '', recorrencia_id: 'rec-1', parcela: '', criado_em: '',
      },
      {
        id: 'l-abr', data: '2026-04-10', tipo: 'saida' as const, status: 'previsto' as const,
        valor: 100, descricao: 'Academia Antiga', forma_pagamento: 'pix_dinheiro' as const, cartao_id: '',
        grupo: 'Custo fixo', categoria: 'Saúde', conta_id: '', recorrencia_id: 'rec-1', parcela: '', criado_em: '',
      },
    ];
    const res = sincronizarPrevistosDaRecorrente(rec, lancs, '2026-04');
    const jan = res.lancamentos.find((l) => l.id === 'l-jan')!;
    const abr = res.lancamentos.find((l) => l.id === 'l-abr')!;
    expect(jan.valor).toBe(100);
    expect(jan.descricao).toBe('Academia Antiga');
    expect(abr.valor).toBe(180);
    expect(abr.descricao).toBe('Academia Nova');
  });

  test('Item 8c: local-adapter recupera de JSON corrompido sem lançar exceção', async () => {
    const storage = makeMemoryStorage();
    storage.setItem('financas_local_db_v1', '{json-quebrado');
    const adapter = createLocalAdapter({ storage, seedDemo: false });
    const state = await adapter.loadAll();
    expect(Array.isArray(state.Lancamentos)).toBe(true);
    expect(state.Categorias.length).toBeGreaterThan(0);
  });

  test('Item 10: validateSheetRowObject valida linhas das 12 abas sem Zod', () => {
    expect(
      validateSheetRowObject('Cartoes', { id: 'c1', nome: 'Nu', cor: '#820AD1', dia_fechamento: 10, ativo: true }).ok
    ).toBe(true);
    expect(
      validateSheetRowObject('Cartoes', { id: '', nome: 'Nu', cor: '#820AD1', dia_fechamento: 10, ativo: true }).ok
    ).toBe(false);
    expect(
      validateSheetRowObject('Lancamentos', {
        id: 'l1', data: '2026-04-10', tipo: 'saida', status: 'realizado', valor: Number.NaN,
        descricao: '', forma_pagamento: 'pix_dinheiro', cartao_id: '', grupo: '', categoria: '',
        conta_id: '', recorrencia_id: '', parcela: '', criado_em: '',
      }).ok
    ).toBe(false);
  });

  test('Item 11 & 12: cache de snapshot, calcularVisaoAnual 1-pass, calcularPatrimonio linear e avaliarOrcamentoMes', async () => {
    const { data } = makeService(true);
    const snapA = await data.getAllSnapshot();
    const snapB = await data.getAllSnapshot();
    expect(snapA).toBe(snapB); // mesma referência cacheada entre leituras

    // Após mutação, snapshot muda de referência
    await data.saveCartao({ nome: 'Teste Cache', dia_fechamento: 12 });
    const snapC = await data.getAllSnapshot();
    expect(snapC).not.toBe(snapA);

    // Equivalência exata de calcularVisaoAnual vs 12x calcularResumoMes
    const ano = Number(snapC.Lancamentos[0]?.data.slice(0, 4)) || 2026;
    const anual = calcularVisaoAnual(ano, {
      lancamentos: snapC.Lancamentos,
      recorrentes: snapC.Recorrentes,
    });
    expect(anual).toHaveLength(12);
    for (const item of anual) {
      const resumo = calcularResumoMes(item.mes, {
        lancamentos: snapC.Lancamentos,
        recorrentes: snapC.Recorrentes,
      });
      expect(item.entradas).toBe(resumo.entradasBase);
      expect(item.saidas).toBe(resumo.saidasTotal);
      expect(item.saldo).toBe(resumo.saldoProjetado);
    }

    // calcularPatrimonio linear vs incluirEvolucao: false
    const patFull = calcularPatrimonio({
      contas: [
        { id: 'c1', nome: 'A', tipo: 'conta_corrente', saldo_inicial: 1000, data_saldo_inicial: '2026-01-01', ativa: true },
        { id: 'c2', nome: 'B', tipo: 'investimento', saldo_inicial: 2000, data_saldo_inicial: '2026-02-01', ativa: true },
      ],
      saldos: [
        { conta_id: 'c1', data: '2026-02-15', saldo: 1500 },
        { conta_id: 'c2', data: '2026-03-01', saldo: 2500 },
      ],
    });
    expect(patFull.total).toBe(4000);
    expect(patFull.evolucao).toEqual([
      { data: '2026-01-01', total: 1000 },
      { data: '2026-02-01', total: 3000 },
      { data: '2026-02-15', total: 3500 },
      { data: '2026-03-01', total: 4000 },
    ]);
    const patFast = calcularPatrimonio({
      contas: patFull.porConta,
      saldos: [
        { conta_id: 'c1', data: '2026-02-15', saldo: 1500 },
        { conta_id: 'c2', data: '2026-03-01', saldo: 2500 },
      ],
      incluirEvolucao: false,
    });
    expect(patFast.total).toBe(4000);
    expect(patFast.evolucao).toEqual([]);

    // avaliarOrcamentoMes pré-agregado
    const av = avaliarOrcamentoMes('2026-04', {
      lancamentos: [
        {
          id: '1', data: '2026-04-02', tipo: 'saida', status: 'realizado', valor: 400,
          descricao: 'Mercado', forma_pagamento: 'pix_dinheiro', cartao_id: '',
          grupo: 'Custo fixo', categoria: 'Alimentação', conta_id: '', recorrencia_id: '', parcela: '', criado_em: '',
        },
        {
          id: '2', data: '2026-04-12', tipo: 'saida', status: 'previsto', valor: 200,
          descricao: 'Feira', forma_pagamento: 'pix_dinheiro', cartao_id: '',
          grupo: 'Custo fixo', categoria: 'Alimentação', conta_id: '', recorrencia_id: '', parcela: '', criado_em: '',
        },
      ],
      tetos: [
        { mes: '2026-04', escopo: 'grupo', nome: 'Custo fixo', valor_teto: 500 },
        { mes: '2026-04', escopo: 'categoria', nome: 'Alimentação', valor_teto: 700 },
      ],
    });
    expect(av[0].total).toBe(600);
    expect(av[0].alerta).toBe('estourado');
    expect(av[1].alerta).toBe('atencao');
  });
});
