// @vitest-environment jsdom
import { describe, test, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, within } from '@testing-library/react';
import { AppProvider } from '../src/app/AppProvider.tsx';
import { ConfigView } from '../src/features/config/ConfigView.tsx';
import { NovoLancamentoView } from '../src/features/lancamentos/NovoLancamentoView.tsx';
import { LancamentosView } from '../src/features/lancamentos/LancamentosView.tsx';
import { LoteView } from '../src/features/lancamentos/LoteView.tsx';
import { calcularResumoMes } from '../src/features/dashboard/dashboard-domain.ts';
import { createLocalAdapter } from '../src/core/adapters/local-adapter.ts';
import { createDataService } from '../src/core/data-service.ts';

afterEach(() => {
  cleanup();
});

function makeTestData(seedDemo = false) {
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

describe('Outros métodos de pagamento (configurável com padrão Pix/dinheiro)', () => {
  test('ConfigView começa com Pix/dinheiro, permite separar Pix e Dinheiro em 1 clique e criar novo método', async () => {
    const data = makeTestData(true);
    const snap0 = await data.getAllSnapshot();
    expect(snap0.config.metodos_pagamento).toHaveLength(1);
    expect(snap0.config.metodos_pagamento[0]).toMatchObject({
      id: 'pix_dinheiro',
      nome: 'Pix/dinheiro',
      ativo: true,
    });

    render(
      <AppProvider initialData={data} initialMode="test">
        <ConfigView />
      </AppProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Outros métodos de pagamento')).toBeTruthy();
    });

    // Atalho de 1 clique separa Pix e Dinheiro mantendo pix_dinheiro no histórico (desativado)
    fireEvent.click(screen.getByRole('button', { name: /Separar Pix e Dinheiro/i }));
    await waitFor(async () => {
      const snap = await data.getAllSnapshot();
      const idsAtivos = snap.config.metodos_pagamento.filter((m) => m.ativo).map((m) => m.id);
      expect(idsAtivos).toEqual(['pix', 'dinheiro']);
      const antigo = snap.config.metodos_pagamento.find((m) => m.id === 'pix_dinheiro');
      expect(antigo?.ativo).toBe(false);
    });

    // Adiciona um método personalizado ("Vale-refeição")
    const sec = document.getElementById('sec-metodos-pagamento') as HTMLElement;
    fireEvent.change(within(sec).getByLabelText(/Nome do método/i), { target: { value: 'Vale-refeição' } });
    fireEvent.click(within(sec).getByRole('button', { name: /Adicionar método/i }));

    await waitFor(async () => {
      const snap = await data.getAllSnapshot();
      const vr = snap.config.metodos_pagamento.find((m) => m.nome === 'Vale-refeição');
      expect(vr).toBeTruthy();
      expect(vr?.ativo).toBe(true);
    });
  });

  test('NovoLancamentoView, LancamentosView, LoteView e Dashboard respeitam métodos separados e preservam histórico Pix/dinheiro', async () => {
    const data = makeTestData(true);
    const now = new Date();
    const mesISO = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    // Lançamento histórico anterior à separação
    await data.saveLancamento({
      data: `${mesISO}-05`,
      tipo: 'saida',
      status: 'realizado',
      valor: 45,
      descricao: 'Padaria antiga',
      forma_pagamento: 'pix_dinheiro',
      cartao_id: '',
      grupo: 'Lazer',
      categoria: 'Cafés',
      conta_id: '',
    });

    // Separa Pix e Dinheiro + adiciona Vale-refeição
    await data.saveConfig({
      metodos_pagamento: [
        { id: 'pix_dinheiro', nome: 'Pix/dinheiro', cor: '#0A8EA0', ativo: false },
        { id: 'pix', nome: 'Pix', cor: '#0A8EA0', ativo: true },
        { id: 'dinheiro', nome: 'Dinheiro', cor: '#0B7A3E', ativo: true },
        { id: 'vale_refeicao', nome: 'Vale-refeição', cor: '#EC7000', ativo: true },
      ],
    });

    // 1. NovoLancamentoView exibe chips Pix, Dinheiro e Vale-refeição e salva em Dinheiro
    const r1 = render(
      <AppProvider initialData={data} initialMode="test">
        <NovoLancamentoView />
      </AppProvider>
    );
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Dinheiro' })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Pix' })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Vale-refeição' })).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Dinheiro' }));
    fireEvent.change(screen.getByLabelText(/Valor \(R\$\)/i), { target: { value: '30,00' } });
    fireEvent.change(screen.getByLabelText(/Descrição/i), { target: { value: 'Feira em espécie' } });
    fireEvent.click(screen.getByRole('button', { name: /Salvar lançamento/i }));

    await waitFor(async () => {
      const snap = await data.getAllSnapshot();
      const feira = snap.Lancamentos.find((l) => l.descricao === 'Feira em espécie');
      expect(feira?.forma_pagamento).toBe('dinheiro');
    });
    r1.unmount();

    // 2. LoteView lista os métodos configurados no seletor unificado de Pagamento
    localStorage.clear();
    const r2 = render(
      <AppProvider initialData={data} initialMode="test">
        <LoteView />
      </AppProvider>
    );
    await waitFor(() => {
      expect(screen.getByText('Vários lançamentos')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: /^Saídas$/i }));
    fireEvent.change(screen.getByLabelText(/Quantos lançamentos/i), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: /Continuar \(1 linha/i }));

    await waitFor(() => {
      expect(screen.getByLabelText('Pagamento da linha 1')).toBeTruthy();
    });
    const pay1 = screen.getByLabelText('Pagamento da linha 1') as HTMLSelectElement;
    const payLabels = [...pay1.options].map((o) => o.textContent);
    expect(payLabels).toContain('Pix');
    expect(payLabels).toContain('Dinheiro');
    expect(payLabels).toContain('Vale-refeição');
    fireEvent.change(pay1, { target: { value: 'vale_refeicao' } });
    fireEvent.change(screen.getByLabelText('Descrição da linha 1'), { target: { value: 'Almoço VR' } });
    fireEvent.change(screen.getByLabelText('Valor da linha 1'), { target: { value: '42,00' } });
    fireEvent.click(screen.getByRole('button', { name: /Salvar todos/i }));

    await waitFor(async () => {
      const snap = await data.getAllSnapshot();
      expect(snap.Lancamentos.find((l) => l.descricao === 'Almoço VR')?.forma_pagamento).toBe('vale_refeicao');
    });
    r2.unmount();

    // 3. LancamentosView renderiza pílulas coloridas para Dinheiro, Vale-refeição e histórico Pix/dinheiro
    const r3 = render(
      <AppProvider initialData={data} initialMode="test">
        <LancamentosView />
      </AppProvider>
    );
    await waitFor(() => {
      expect(screen.getByText('Feira em espécie')).toBeTruthy();
      expect(screen.getByText('Padaria antiga')).toBeTruthy();
      expect(screen.getByText('Almoço VR')).toBeTruthy();
    });

    const rowFeira = screen.getByText('Feira em espécie').closest('.row-item') as HTMLElement;
    const rowAntiga = screen.getByText('Padaria antiga').closest('.row-item') as HTMLElement;
    expect(rowFeira.querySelector('.card-pill')?.textContent).toContain('Dinheiro');
    expect(rowAntiga.querySelector('.card-pill')?.textContent).toContain('Pix/dinheiro');
    r3.unmount();

    // 4. Dashboard separa cada método em porFormaPagamento
    const snapFinal = await data.getAllSnapshot();
    const resumo = calcularResumoMes(mesISO, {
      lancamentos: snapFinal.Lancamentos,
      recorrentes: snapFinal.Recorrentes,
      cartoes: snapFinal.Cartoes,
      porcentagens: snapFinal.config.porcentagens,
      metodosPagamento: snapFinal.config.metodos_pagamento,
    });
    expect(resumo.porFormaPagamento.find((f) => f.key === 'dinheiro')?.total).toBe(30);
    expect(resumo.porFormaPagamento.find((f) => f.key === 'vale_refeicao')?.total).toBe(42);
    expect(resumo.porFormaPagamento.find((f) => f.key === 'pix_dinheiro')?.total).toBeGreaterThanOrEqual(45);
  });
});
