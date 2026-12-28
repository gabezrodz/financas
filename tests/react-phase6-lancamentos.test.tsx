// @vitest-environment jsdom
import { describe, test, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, within } from '@testing-library/react';
import { AppProvider } from '../src/app/AppProvider.tsx';
import { LancamentosView } from '../src/features/lancamentos/LancamentosView.tsx';
import { NovoLancamentoView } from '../src/features/lancamentos/NovoLancamentoView.tsx';
import { LoteView } from '../src/features/lancamentos/LoteView.tsx';
import { createLocalAdapter } from '../src/core/adapters/local-adapter.ts';
import { createDataService } from '../src/core/data-service.ts';

afterEach(() => {
  cleanup();
});

function makeTestData() {
  const mem = new Map<string, string>();
  const fakeStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => { mem.set(k, v); },
    removeItem: (k: string) => { mem.delete(k); },
  };
  return createDataService(createLocalAdapter({ storage: fakeStorage, seedDemo: true }), {
    cacheStorage: fakeStorage,
  });
}

describe('Fase 6 — Lançamentos, Novo Lançamento e Vários Lançamentos em React TSX', () => {
  test('LancamentosView exibe resumo realizado/previsto, filtros rápidos, aviso de Configurações e abas Extrato / Vários lançamentos', async () => {
    const data = makeTestData();
    render(
      <AppProvider initialData={data} initialMode="test">
        <LancamentosView />
      </AppProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Saldo realizado')).toBeTruthy();
    });

    expect(screen.getByRole('tab', { name: /Extrato/i })).toBeTruthy();
    expect(screen.getByRole('tab', { name: /Vários lançamentos/i })).toBeTruthy();
    expect(screen.getByLabelText(/Buscar lançamentos/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Filtros/i })).toBeTruthy();
    expect(screen.getByText(/Categorias de saída e entrada podem ser criadas/i)).toBeTruthy();

    // Filtro sem resultado deve mostrar estado vazio específico com botão Limpar filtros
    fireEvent.change(screen.getByLabelText(/Buscar lançamentos/i), { target: { value: 'termo-inexistente-xyz' } });
    await waitFor(() => {
      expect(screen.getByText(/Nenhum lançamento combina com os filtros atuais/i)).toBeTruthy();
    });
    const limparBtns = screen.getAllByRole('button', { name: /Limpar filtros/i });
    expect(limparBtns.length).toBeGreaterThan(0);
    fireEvent.click(limparBtns[0]);
    await waitFor(() => {
      expect(screen.queryByText(/Nenhum lançamento combina com os filtros atuais/i)).toBeNull();
    });
  });

  test('NovoLancamentoView salva lançamento, permanece na tela e abre popup centralizado de sucesso', async () => {
    const data = makeTestData();
    render(
      <AppProvider initialData={data} initialMode="test">
        <NovoLancamentoView />
      </AppProvider>
    );

    await waitFor(() => {
      expect(screen.getByLabelText(/Valor \(R\$\)/i)).toBeTruthy();
    });

    fireEvent.change(screen.getByLabelText(/Valor \(R\$\)/i), { target: { value: '89,90' } });
    fireEvent.change(screen.getByLabelText(/Descrição/i), { target: { value: 'Jantar teste' } });
    fireEvent.click(screen.getByRole('button', { name: /Salvar lançamento/i }));

    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeTruthy();
      expect(screen.getByText('Lançamento salvo!')).toBeTruthy();
      expect(screen.getByText('Jantar teste')).toBeTruthy();
    });

    // Fecha o popup e continua no formulário com valor limpo
    fireEvent.click(screen.getByRole('button', { name: /Adicionar outro/i }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect((screen.getByLabelText(/Valor \(R\$\)/i) as HTMLInputElement).value).toBe('');
  });

  test('LoteView navega do passo 1 para passo 2 com linhas replicadas e salva lote completo', async () => {
    const data = makeTestData();
    localStorage.clear();
    render(
      <AppProvider initialData={data} initialMode="test">
        <LoteView />
      </AppProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Vários lançamentos')).toBeTruthy();
    });

    const qtdInput = screen.getByLabelText(/Quantos lançamentos/i);
    fireEvent.change(qtdInput, { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: /Continuar \(2 linhas\)/i }));

    await waitFor(() => {
      expect(screen.getByLabelText('Descrição da linha 1')).toBeTruthy();
      expect(screen.getByLabelText('Descrição da linha 2')).toBeTruthy();
    });

    fireEvent.change(screen.getByLabelText('Descrição da linha 1'), { target: { value: 'Cliente 1' } });
    fireEvent.change(screen.getByLabelText('Valor da linha 1'), { target: { value: '100' } });
    fireEvent.change(screen.getByLabelText('Descrição da linha 2'), { target: { value: 'Cliente 2' } });
    fireEvent.change(screen.getByLabelText('Valor da linha 2'), { target: { value: '200' } });

    const beforeLen = (await data.getAllSnapshot()).Lancamentos.length;
    fireEvent.click(screen.getByRole('button', { name: /Salvar todos/i }));

    await waitFor(async () => {
      const snap = await data.getAllSnapshot();
      expect(snap.Lancamentos.length).toBe(beforeLen + 2);
    });
  });

  test('LancamentosView abre ConfirmDialog do design system ao excluir lançamento sem usar window.confirm', async () => {
    const data = makeTestData();
    const mes = new Date();
    const mesISO = `${mes.getFullYear()}-${String(mes.getMonth() + 1).padStart(2, '0')}`;
    const criado = await data.saveLancamento({
      data: `${mesISO}-10`,
      tipo: 'saida',
      status: 'realizado',
      valor: 123.45,
      descricao: 'Compra para excluir',
      forma_pagamento: 'pix_dinheiro',
      cartao_id: '',
      grupo: 'Lazer',
      categoria: 'iFood',
      conta_id: '',
    });

    render(
      <AppProvider initialData={data} initialMode="test">
        <LancamentosView />
      </AppProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Compra para excluir')).toBeTruthy();
    });

    const row = screen.getByText('Compra para excluir').closest('.row-item') as HTMLElement;
    fireEvent.click(within(row).getByRole('button', { name: 'Excluir lançamento' }));

    const dialog = await waitFor(() => screen.getByRole('alertdialog'));
    expect(dialog.textContent).toContain('Excluir lançamento?');
    expect(dialog.textContent).toContain('Compra para excluir');

    // Cancelar mantém o lançamento
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect((await data.getAllSnapshot()).Lancamentos.some((l) => l.id === criado.id)).toBe(true);

    // Abrir novamente e confirmar exclui de fato
    fireEvent.click(within(row).getByRole('button', { name: 'Excluir lançamento' }));
    const dialog2 = await waitFor(() => screen.getByRole('alertdialog'));
    fireEvent.click(within(dialog2).getByRole('button', { name: 'Excluir lançamento' }));

    await waitFor(async () => {
      const snap = await data.getAllSnapshot();
      expect(snap.Lancamentos.some((l) => l.id === criado.id)).toBe(false);
    });
  });

  test('LancamentosView pagina lançamentos com botões Anterior / Próxima e seletor por página', async () => {
    const mem = new Map<string, string>();
    const fakeStorage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => { mem.set(k, v); },
      removeItem: (k: string) => { mem.delete(k); },
    };
    const data = createDataService(createLocalAdapter({ storage: fakeStorage, seedDemo: false }), {
      cacheStorage: fakeStorage,
    });
    const now = new Date();
    const mesISO = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    const lote = Array.from({ length: 13 }, (_, idx) => ({
      data: `${mesISO}-${String(idx + 1).padStart(2, '0')}`,
      tipo: 'saida' as const,
      status: 'realizado' as const,
      valor: '10',
      descricao: `Item ${String(idx + 1).padStart(2, '0')}`,
      forma_pagamento: 'pix_dinheiro' as const,
      cartao_id: '',
      grupo: 'Lazer' as const,
      categoria: 'iFood',
      overrides: new Set<string>(),
      collapsed: false,
    }));
    await data.saveLancamentosBatch(lote);

    const { container } = render(
      <AppProvider initialData={data} initialMode="test">
        <LancamentosView />
      </AppProvider>
    );

    // Padrão agora é 25 por página -> todos os 13 itens cabem na página 1
    await waitFor(() => {
      expect(screen.getByText('Página 1 de 1')).toBeTruthy();
    });
    expect(container.querySelectorAll('#lanc-results .row-item')).toHaveLength(13);

    // Muda para 10 por página -> pagina em 2 páginas
    fireEvent.change(screen.getByLabelText('Itens por página'), { target: { value: '10' } });
    await waitFor(() => {
      expect(screen.getByText('Página 1 de 2')).toBeTruthy();
    });

    expect(container.querySelectorAll('#lanc-results .row-item')).toHaveLength(10);
    const prevBtn = screen.getByRole('button', { name: 'Página anterior' }) as HTMLButtonElement;
    const nextBtn = screen.getByRole('button', { name: 'Próxima página' }) as HTMLButtonElement;
    expect(prevBtn.disabled).toBe(true);
    expect(nextBtn.disabled).toBe(false);

    // Avança para página 2
    fireEvent.click(nextBtn);
    await waitFor(() => {
      expect(screen.getByText('Página 2 de 2')).toBeTruthy();
    });
    expect(container.querySelectorAll('#lanc-results .row-item')).toHaveLength(3);
    expect(prevBtn.disabled).toBe(false);
    expect(nextBtn.disabled).toBe(true);

    // Volta para página 1
    fireEvent.click(prevBtn);
    await waitFor(() => {
      expect(screen.getByText('Página 1 de 2')).toBeTruthy();
    });

    // Muda de volta para 25 por página -> mostra todos os 13 na página 1
    fireEvent.change(screen.getByLabelText('Itens por página'), { target: { value: '25' } });
    await waitFor(() => {
      expect(screen.getByText('Página 1 de 1')).toBeTruthy();
    });
    expect(container.querySelectorAll('#lanc-results .row-item')).toHaveLength(13);
  });

  test('LancamentosView ordena por data (agrupado com subtotal), valor e descrição (visão plana)', async () => {
    const mem = new Map<string, string>();
    const fakeStorage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => { mem.set(k, v); },
      removeItem: (k: string) => { mem.delete(k); },
    };
    const data = createDataService(createLocalAdapter({ storage: fakeStorage, seedDemo: false }), {
      cacheStorage: fakeStorage,
    });
    const now = new Date();
    const mesISO = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    await data.saveLancamentosBatch([
      {
        data: `${mesISO}-03`, tipo: 'saida', status: 'realizado', valor: '1000',
        descricao: 'Aluguel', forma_pagamento: 'pix_dinheiro', cartao_id: '',
        grupo: 'Custo fixo', categoria: 'Aluguel', overrides: new Set(), collapsed: false,
      },
      {
        data: `${mesISO}-05`, tipo: 'saida', status: 'realizado', valor: '40',
        descricao: 'Café', forma_pagamento: 'pix_dinheiro', cartao_id: '',
        grupo: 'Lazer', categoria: 'Cafés', overrides: new Set(), collapsed: false,
      },
      {
        data: `${mesISO}-05`, tipo: 'saida', status: 'realizado', valor: '250',
        descricao: 'Book loja', forma_pagamento: 'pix_dinheiro', cartao_id: '',
        grupo: 'Conhecimento', categoria: 'Livros', overrides: new Set(), collapsed: false,
      },
    ]);

    const { container } = render(
      <AppProvider initialData={data} initialMode="test">
        <LancamentosView />
      </AppProvider>
    );

    // Padrão: data_desc -> agrupado por dia (2 cabeçalhos de dia, com subtotal do dia 05 = R$ 290,00)
    await waitFor(() => {
      expect(container.querySelectorAll('.lanc-day-head')).toHaveLength(2);
    });
    expect(container.querySelector('.lanc-day-head')?.textContent).toContain('290,00');

    // Ordenar por maior valor -> muda para lista plana (sem agrupamento por dia) com Aluguel (1000) em primeiro
    fireEvent.change(screen.getByLabelText('Ordenar lançamentos'), { target: { value: 'valor_desc' } });
    await waitFor(() => {
      expect(container.querySelectorAll('.lanc-day-head')).toHaveLength(0);
    });
    const titulosValorDesc = [...container.querySelectorAll('.lanc-title-text')].map((el) => el.textContent);
    expect(titulosValorDesc).toEqual(['Aluguel', 'Book loja', 'Café']);

    // Clicar no cabeçalho da coluna Valor inverte para menor valor (valor_asc)
    fireEvent.click(screen.getByRole('button', { name: /^Valor$/i }));
    await waitFor(() => {
      const titulosValorAsc = [...container.querySelectorAll('.lanc-title-text')].map((el) => el.textContent);
      expect(titulosValorAsc).toEqual(['Café', 'Book loja', 'Aluguel']);
    });

    // Ordenar por descrição A-Z
    fireEvent.change(screen.getByLabelText('Ordenar lançamentos'), { target: { value: 'descricao_asc' } });
    await waitFor(() => {
      const titulosAZ = [...container.querySelectorAll('.lanc-title-text')].map((el) => el.textContent);
      expect(titulosAZ).toEqual(['Aluguel', 'Book loja', 'Café']);
    });
  });
});
