// @vitest-environment jsdom
import { describe, test, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, within } from '@testing-library/react';
import { AppProvider } from '../src/app/AppProvider.tsx';
import { NovoLancamentoView } from '../src/features/lancamentos/NovoLancamentoView.tsx';
import { LoteView } from '../src/features/lancamentos/LoteView.tsx';
import { calcularTotalSomador } from '../src/features/lancamentos/ValorSomador.tsx';
import {
  calcularValorParcelaLinha,
  criarLinhaVazia,
  resumirLote,
  validarLote,
} from '../src/features/lancamentos/lote-domain.ts';
import { saveLoteDraft, loadLoteDraft, getLoteDraftKey } from '../src/features/lancamentos/lote-storage.ts';
import { createLocalAdapter } from '../src/core/adapters/local-adapter.ts';
import { createDataService } from '../src/core/data-service.ts';

afterEach(() => {
  cleanup();
});

function makeTestData(seedDemo = true) {
  const mem = new Map<string, string>();
  const fakeStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => { mem.set(k, v); },
    removeItem: (k: string) => { mem.delete(k); },
  };
  return createDataService(createLocalAdapter({ storage: fakeStorage, seedDemo }), {
    cacheStorage: fakeStorage,
  });
}

describe('Somador de valores (Formato A) e redesenho de Vários lançamentos', () => {
  test('calcularTotalSomador soma parcelas com precisão monetária e inclui valor pendente válido', () => {
    const s1 = calcularTotalSomador([18.5, 22.1, 14.3], '');
    expect(s1.somaConfirmada).toBe(54.9);
    expect(s1.pendingVal).toBeNull();
    expect(s1.total).toBe(54.9);
    expect(s1.count).toBe(3);

    const s2 = calcularTotalSomador([18.5, 14.3], '10,20');
    expect(s2.somaConfirmada).toBe(32.8);
    expect(s2.pendingVal).toBe(10.2);
    expect(s2.total).toBe(43);
    expect(s2.count).toBe(3);

    const s3 = calcularTotalSomador([10], '0,00');
    expect(s3.pendingVal).toBeNull();
    expect(s3.total).toBe(10);
    expect(s3.count).toBe(1);
  });

  test('NovoLancamentoView soma várias corridas via chips + pendente e salva valor único na planilha', async () => {
    const data = makeTestData(true);
    render(
      <AppProvider initialData={data} initialMode="test">
        <NovoLancamentoView />
      </AppProvider>
    );

    await waitFor(() => {
      expect(screen.getByLabelText(/Valor \(R\$\)/i)).toBeTruthy();
    });

    // Digita um valor inicial e ativa o somador -> semeia como 1º chip
    fireEvent.change(screen.getByLabelText(/Valor \(R\$\)/i), { target: { value: '18,50' } });
    fireEvent.click(screen.getByRole('switch', { name: /Somar itens/i }));

    await waitFor(() => {
      expect(screen.getByLabelText('Valor para adicionar à soma')).toBeTruthy();
    });
    expect(screen.getByRole('listitem', { name: /Remover valor R\$\s*18,50/i })).toBeTruthy();

    // Adiciona 22,00 via botão + Somar
    const somadorInput = screen.getByLabelText('Valor para adicionar à soma');
    fireEvent.change(somadorInput, { target: { value: '22,00' } });
    fireEvent.click(screen.getByRole('button', { name: /^Somar$/i }));

    // Adiciona 14,30 via tecla Enter
    fireEvent.change(somadorInput, { target: { value: '14,30' } });
    fireEvent.keyDown(somadorInput, { key: 'Enter' });

    expect((screen.getByLabelText(/Valor \(R\$\)/i) as HTMLInputElement).value).toBe('54,80');

    // Remove o chip de 22,00 -> fica 32,80
    fireEvent.click(screen.getByRole('listitem', { name: /Remover valor R\$\s*22,00/i }));
    expect((screen.getByLabelText(/Valor \(R\$\)/i) as HTMLInputElement).value).toBe('32,80');

    // Digita 10,20 sem clicar em + Somar e salva direto -> deve incluir o pendente (total 43,00)
    fireEvent.change(somadorInput, { target: { value: '10,20' } });
    expect((screen.getByLabelText(/Valor \(R\$\)/i) as HTMLInputElement).value).toBe('43,00');

    fireEvent.change(screen.getByLabelText(/Descrição/i), { target: { value: 'Uber do dia' } });
    fireEvent.click(screen.getByRole('button', { name: /Salvar lançamento/i }));

    await waitFor(() => {
      expect(screen.getByText('Lançamento salvo!')).toBeTruthy();
    });

    const snap = await data.getAllSnapshot();
    const salvo = snap.Lancamentos.find((l) => l.descricao === 'Uber do dia');
    expect(salvo).toBeTruthy();
    expect(salvo?.valor).toBe(43);
  });

  test('NovoLancamentoView fecha somador mantendo valor somado quando Repetir todo mês é ativado', async () => {
    const data = makeTestData(true);
    render(
      <AppProvider initialData={data} initialMode="test">
        <NovoLancamentoView />
      </AppProvider>
    );

    await waitFor(() => {
      expect(screen.getByRole('switch', { name: /Somar itens/i })).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('switch', { name: /Somar itens/i }));
    const somadorInput = screen.getByLabelText('Valor para adicionar à soma');
    fireEvent.change(somadorInput, { target: { value: '25,00' } });
    fireEvent.click(screen.getByRole('button', { name: /^Somar$/i }));
    fireEvent.change(somadorInput, { target: { value: '15,00' } });
    fireEvent.click(screen.getByRole('button', { name: /^Somar$/i }));

    // Ativar Repetir todo mês oculta o somador e preserva 40,00 no campo principal
    fireEvent.click(screen.getByRole('switch', { name: /Repetir todo mês/i }));

    await waitFor(() => {
      expect(screen.queryByLabelText('Valor para adicionar à soma')).toBeNull();
    });
    expect((screen.getByLabelText(/Valor da parcela \(R\$\)/i) as HTMLInputElement).value).toBe('40,00');
  });

  test('LoteView unificado troca Grupo+Categoria e Pagamento em 1 clique, abre somador direto e guarda Tipo/Status em Mais opções', async () => {
    const data = makeTestData(true);
    localStorage.clear();
    const snapInicial = await data.getAllSnapshot();
    const primeiroCartao = snapInicial.Cartoes.find((c) => c.ativo !== false);
    expect(primeiroCartao).toBeTruthy();

    render(
      <AppProvider initialData={data} initialMode="test">
        <LoteView />
      </AppProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Vários lançamentos')).toBeTruthy();
    });

    // Seleciona Saídas e 2 linhas
    fireEvent.click(screen.getByRole('button', { name: /^Saídas$/i }));
    fireEvent.change(screen.getByLabelText(/Quantos lançamentos/i), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: /Continuar \(2 linhas\)/i }));

    await waitFor(() => {
      expect(screen.getByLabelText('Descrição da linha 1')).toBeTruthy();
    });

    // Todos os campos frequentes já ficam visíveis na linha principal e há tooltip explicando o botão +
    const cat1 = screen.getByLabelText('Categoria da linha 1') as HTMLSelectElement;
    const pay1 = screen.getByLabelText('Pagamento da linha 1') as HTMLSelectElement;
    expect(screen.getByLabelText('Data da linha 1')).toBeTruthy();
    const hints = screen.getAllByRole('button', { name: 'Como usar o botão + para somar valores' });
    expect(hints.length).toBeGreaterThanOrEqual(1);
    expect(hints[0].getAttribute('data-tooltip')).toContain('somar vários valores');

    // Editar padrão sincroniza Categoria (com Grupo) e Pagamento para todas as linhas
    fireEvent.click(screen.getByRole('button', { name: /Editar padrão/i }));
    const catPadrao = screen.getByLabelText(/^Categoria$/i) as HTMLSelectElement;
    const optCustoFixo = [...catPadrao.options].find((o) => o.value.startsWith('Custo fixo::'));
    expect(optCustoFixo).toBeTruthy();
    fireEvent.change(catPadrao, { target: { value: optCustoFixo!.value } });
    expect(cat1.value).toBe(optCustoFixo!.value);

    // 1 clique na Categoria da linha 1 troca Grupo + Categoria diretamente
    const optConforto = [...cat1.options].find((o) => o.value.startsWith('Conforto::'));
    expect(optConforto).toBeTruthy();
    fireEvent.change(cat1, { target: { value: optConforto!.value } });
    expect(cat1.value).toBe(optConforto!.value);

    // 1 clique no Pagamento da linha 1 seleciona Cartão diretamente
    fireEvent.change(pay1, { target: { value: `cartao:${primeiroCartao!.id}` } });
    expect(pay1.value).toBe(`cartao:${primeiroCartao!.id}`);

    // Atalho + abre o somador diretamente abaixo da linha 1 (sem abrir Mais opções)
    const row1 = screen.getByLabelText('Descrição da linha 1').closest('[data-row-idx="0"]') as HTMLElement;
    fireEvent.click(within(row1).getByRole('button', { name: 'Somar valores na linha 1' }));

    const somadorInput1 = within(row1).getByLabelText('Valor para adicionar à soma');
    fireEvent.change(somadorInput1, { target: { value: '15,50' } });
    fireEvent.click(within(row1).getByRole('button', { name: /^Somar$/i }));
    fireEvent.change(somadorInput1, { target: { value: '24,50' } });
    fireEvent.keyDown(somadorInput1, { key: 'Enter' });

    const val1 = screen.getByLabelText('Valor da linha 1') as HTMLInputElement;
    expect(val1.value).toBe('40,00');

    // Fecha o somador e testa Enter no Valor da linha 1 -> foca Descrição da linha 2
    fireEvent.click(within(row1).getByRole('button', { name: 'Fechar somador da linha 1' }));
    fireEvent.change(screen.getByLabelText('Descrição da linha 1'), { target: { value: 'Uber do dia' } });
    fireEvent.keyDown(val1, { key: 'Enter' });
    expect(document.activeElement).toBe(screen.getByLabelText('Descrição da linha 2'));

    // Mais opções (···) controla Tipo e Status; marcar Previsto exibe selo na linha ao fechar
    const moreBtn2 = screen.getByRole('button', { name: 'Mais opções da linha 2' });
    expect(moreBtn2.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(moreBtn2);
    expect(moreBtn2.getAttribute('aria-expanded')).toBe('true');
    fireEvent.change(screen.getByLabelText('Status da linha 2'), { target: { value: 'previsto' } });
    fireEvent.click(moreBtn2);

    const row2 = screen.getByLabelText('Descrição da linha 2').closest('[data-row-idx="1"]') as HTMLElement;
    expect(row2.querySelector('.st-previsto')?.textContent).toBe('Previsto');

    // Preenche linha 2 e confere progresso no rodapé
    fireEvent.change(screen.getByLabelText('Descrição da linha 2'), { target: { value: 'Almoço' } });
    fireEvent.change(screen.getByLabelText('Valor da linha 2'), { target: { value: '35,00' } });
    expect(document.getElementById('lote-footer-summary')?.textContent).toContain('2 de 2 preenchidos');

    // Salva lote e valida persistência exata (grupo, categoria, forma_pagamento, cartao_id e status)
    fireEvent.click(screen.getByRole('button', { name: /Salvar todos/i }));
    await waitFor(async () => {
      const snap = await data.getAllSnapshot();
      const uber = snap.Lancamentos.find((l) => l.descricao === 'Uber do dia');
      const almoco = snap.Lancamentos.find((l) => l.descricao === 'Almoço');
      expect(uber?.valor).toBe(40);
      expect(uber?.grupo).toBe('Conforto');
      expect(uber?.forma_pagamento).toBe('cartao');
      expect(uber?.cartao_id).toBe(primeiroCartao!.id);
      expect(almoco?.valor).toBe(35);
      expect(almoco?.grupo).toBe('Custo fixo');
      expect(almoco?.status).toBe('previsto');
    });
  });

  test('Domínio e storage de parcelamento em lote: calcula Da parcela, Total da compra (com dízima), resumo mensal e persiste no rascunho', () => {
    const lTotal = criarLinhaVazia({
      descricao: 'Sofá',
      valor: '600,00',
      data: '2026-12-10',
      tipo: 'saida',
      grupo: 'Conforto',
      categoria: 'Casa',
      forma_pagamento: 'cartao',
      cartao_id: 'c1',
      status: 'realizado',
      parcelado: true,
      valor_modo: 'total',
      total_parcelas: 6,
      parcela_inicial: 1,
    });
    const calcTotal = calcularValorParcelaLinha(lTotal);
    expect(calcTotal.valorParcela).toBe(100);
    expect(calcTotal.totalEstimado).toBe(600);
    expect(calcTotal.diferencaCentavos).toBe(0);

    const lDizima = criarLinhaVazia({
      ...lTotal,
      descricao: 'Mesa',
      valor: '100,00',
      total_parcelas: 3,
      parcela_inicial: 2,
    });
    const calcDiz = calcularValorParcelaLinha(lDizima);
    expect(calcDiz.valorParcela).toBe(33.33);
    expect(calcDiz.totalEstimado).toBe(99.99);
    expect(calcDiz.diferencaCentavos).toBe(-0.01);

    // Resumo soma o impacto mensal das parcelas (100 + 33.33 = 133.33)
    const resumo = resumirLote([lTotal, lDizima]);
    expect(resumo.totalSaidas).toBe(133.33);

    // validarLote gera Recorrentes + Lancamentos vinculados
    const check = validarLote([lTotal, lDizima], {
      makeId: (i) => `l-${i}`,
      makeRecId: (i) => `r-${i}`,
      now: '2026-12-10T12:00:00.000Z',
    });
    expect(check.valido).toBe(true);
    expect(check.recorrentes).toHaveLength(2);
    expect(check.registros).toHaveLength(2);
    expect(check.recorrentes[0].valor_estimado).toBe(100);
    expect(check.recorrentes[0].total_parcelas).toBe(6);
    expect(check.registros[0].recorrencia_id).toBe('r-0');
    expect(check.registros[0].parcela).toBe('1/6');
    expect(check.registros[0].valor).toBe(100);
    expect(check.registros[1].parcela).toBe('2/3');
    expect(check.registros[1].valor).toBe(33.33);

    // Rascunho salva e restaura metadados de parcelamento
    const mem = new Map<string, string>();
    const storage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => { mem.set(k, v); },
      removeItem: (k: string) => { mem.delete(k); },
    };
    saveLoteDraft({ etapa: 2, qtd: 2, preencher: true, campos: new Set(), modelo: {}, linhas: [lTotal, lDizima] }, { mode: 'local', storage });
    const restored = loadLoteDraft({ mode: 'local', storage });
    expect(restored?.linhas[0].parcelado).toBe(true);
    expect(restored?.linhas[0].valor_modo).toBe('total');
    expect(restored?.linhas[0].total_parcelas).toBe(6);
    expect(restored?.linhas[1].parcela_inicial).toBe(2);
  });

  test('LoteView permite marcar Compra parcelada em Total da compra ou Da parcela e grava Recorrente + Lancamento', async () => {
    const data = makeTestData(true);
    localStorage.clear();
    const snapInicial = await data.getAllSnapshot();
    const cartao = snapInicial.Cartoes.find((c) => c.ativo !== false)!;

    render(
      <AppProvider initialData={data} initialMode="test">
        <LoteView />
      </AppProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Vários lançamentos')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: /^Saídas$/i }));
    fireEvent.change(screen.getByLabelText(/Quantos lançamentos/i), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: /Continuar \(2 linhas\)/i }));

    await waitFor(() => {
      expect(screen.getByLabelText('Descrição da linha 1')).toBeTruthy();
    });

    // Linha 1: compra de R$ 600,00 em 6x (modo Total da compra -> R$ 100,00/mês)
    fireEvent.change(screen.getByLabelText('Descrição da linha 1'), { target: { value: 'Cadeira escritório' } });
    fireEvent.change(screen.getByLabelText('Valor da linha 1'), { target: { value: '600,00' } });
    fireEvent.change(screen.getByLabelText('Pagamento da linha 1'), { target: { value: `cartao:${cartao.id}` } });

    const more1 = screen.getByRole('button', { name: 'Mais opções da linha 1' });
    fireEvent.click(more1);

    const row1 = screen.getByLabelText('Descrição da linha 1').closest('[data-row-idx="0"]') as HTMLElement;
    fireEvent.click(within(row1).getByRole('switch', { name: 'Compra parcelada na linha 1' }));

    // Botão + do somador deve ficar desativado enquanto Parcelado está ligado
    expect((within(row1).getByRole('button', { name: 'Somar valores na linha 1' }) as HTMLButtonElement).disabled).toBe(true);

    // Muda para "Total da compra" e 6 parcelas
    fireEvent.click(within(row1).getByRole('button', { name: 'Total da compra' }));
    fireEvent.change(within(row1).getByLabelText('Total de parcelas da linha 1'), { target: { value: '6' } });

    expect(row1.querySelector('.lote-parc-summary')?.textContent).toContain('100,00');

    // Fecha Mais opções -> selo "1/6 · R$ 100,00/mês" aparece na linha
    fireEvent.click(more1);
    const pill1 = row1.querySelector('.lote-flag-parcela')?.textContent || '';
    expect(pill1).toContain('1/6');
    expect(pill1).toContain('100,00/mês');

    // Linha 2: valor da parcela (R$ 50,00 na parcela 2 de 4)
    fireEvent.change(screen.getByLabelText('Descrição da linha 2'), { target: { value: 'Monitor' } });
    fireEvent.change(screen.getByLabelText('Valor da linha 2'), { target: { value: '50,00' } });
    const more2 = screen.getByRole('button', { name: 'Mais opções da linha 2' });
    fireEvent.click(more2);
    const row2 = screen.getByLabelText('Descrição da linha 2').closest('[data-row-idx="1"]') as HTMLElement;
    fireEvent.click(within(row2).getByRole('switch', { name: 'Compra parcelada na linha 2' }));
    fireEvent.change(within(row2).getByLabelText('Total de parcelas da linha 2'), { target: { value: '4' } });
    fireEvent.change(within(row2).getByLabelText('Parcela atual da linha 2'), { target: { value: '2' } });

    // Rodapé deve refletir o total mensal (100 + 50 = R$ 150,00)
    expect(document.getElementById('lote-footer-summary')?.textContent).toContain('150,00');

    // Salva tudo e verifica Recorrentes + Lancamentos gravados e vinculados
    fireEvent.click(screen.getByRole('button', { name: /Salvar todos/i }));
    await waitFor(async () => {
      const snap = await data.getAllSnapshot();
      const rec1 = snap.Recorrentes.find((r) => r.descricao === 'Cadeira escritório');
      const lanc1 = snap.Lancamentos.find((l) => l.descricao === 'Cadeira escritório');
      const rec2 = snap.Recorrentes.find((r) => r.descricao === 'Monitor');
      const lanc2 = snap.Lancamentos.find((l) => l.descricao === 'Monitor');

      expect(rec1).toBeTruthy();
      expect(rec1?.modalidade).toBe('temporaria');
      expect(rec1?.valor_estimado).toBe(100);
      expect(rec1?.total_parcelas).toBe(6);
      expect(rec1?.parcela_inicial).toBe(1);
      expect(lanc1?.valor).toBe(100);
      expect(lanc1?.parcela).toBe('1/6');
      expect(lanc1?.recorrencia_id).toBe(rec1?.id);

      expect(rec2?.valor_estimado).toBe(50);
      expect(rec2?.total_parcelas).toBe(4);
      expect(rec2?.parcela_inicial).toBe(2);
      expect(lanc2?.valor).toBe(50);
      expect(lanc2?.parcela).toBe('2/4');
      expect(lanc2?.recorrencia_id).toBe(rec2?.id);
    });
  });

  test('Rascunho legado sem camposVersion migra grupo/pagamento e permite alterar Pagamento padrão em todas as linhas não editadas', async () => {
    const data = makeTestData(true);
    const snapInicial = await data.getAllSnapshot();
    const cartoes = snapInicial.Cartoes.filter((c) => c.ativo !== false);
    const cartaoBTG = cartoes[0]!;
    const catConforto = snapInicial.Categorias.find((c) => c.tipo === 'saida' && c.grupo === 'Conforto' && c.ativa !== false)!;

    // Simula rascunho antigo salvo antes da v2 (sem camposVersion e sem grupo/forma_pagamento/cartao_id em campos)
    localStorage.clear();
    localStorage.setItem(
      getLoteDraftKey(data.getMode()),
      JSON.stringify({
        etapa: 2,
        qtd: 2,
        preencher: true,
        campos: ['tipo', 'data', 'categoria', 'status'],
        modelo: {
          tipo: 'saida',
          data: '2026-12-05',
          categoria: catConforto.categoria,
          forma_pagamento: 'pix_dinheiro',
          cartao_id: '',
          grupo: 'Conforto',
          status: 'realizado',
          valor: '',
        },
        linhas: [
          {
            descricao: 'Panvel',
            valor: '48,94',
            data: '2026-12-05',
            tipo: 'saida',
            categoria: catConforto.categoria,
            forma_pagamento: 'cartao',
            cartao_id: cartaoBTG.id,
            grupo: 'Conforto',
            status: 'realizado',
            overrides: ['forma_pagamento', 'cartao_id'],
            collapsed: false,
          },
          {
            descricao: '',
            valor: '',
            data: '2026-12-05',
            tipo: 'saida',
            categoria: catConforto.categoria,
            forma_pagamento: 'pix_dinheiro',
            cartao_id: '',
            // Grupo dessincronizado propositalmente (bug do rascunho antigo)
            grupo: 'Lazer',
            status: 'realizado',
            overrides: [],
            collapsed: false,
          },
        ],
      })
    );

    render(
      <AppProvider initialData={data} initialMode="test">
        <LoteView />
      </AppProvider>
    );

    await waitFor(() => {
      expect(screen.getByLabelText('Descrição da linha 2')).toBeTruthy();
    });

    // Grupo dessincronizado da linha 2 deve ter sido corrigido automaticamente para Conforto
    const cat2 = screen.getByLabelText('Categoria da linha 2') as HTMLSelectElement;
    expect(cat2.value).toBe(`Conforto::${catConforto.categoria}`);

    // Abre Editar padrão e troca Pagamento para o cartão -> linha 2 deve atualizar imediatamente
    fireEvent.click(screen.getByRole('button', { name: /Editar padrão/i }));
    fireEvent.change(screen.getByLabelText(/^Pagamento$/i), { target: { value: `cartao:${cartaoBTG.id}` } });

    const pay2 = screen.getByLabelText('Pagamento da linha 2') as HTMLSelectElement;
    expect(pay2.value).toBe(`cartao:${cartaoBTG.id}`);
  });
});
