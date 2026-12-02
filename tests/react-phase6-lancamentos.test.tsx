// @vitest-environment jsdom
import { describe, test, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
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
  test('LancamentosView exibe filtros, resumo e abas Extrato / Vários lançamentos', async () => {
    const data = makeTestData();
    render(
      <AppProvider initialData={data} initialMode="test">
        <LancamentosView />
      </AppProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Filtros e resumo do mês')).toBeTruthy();
    });

    expect(screen.getByRole('tab', { name: /Extrato/i })).toBeTruthy();
    expect(screen.getByRole('tab', { name: /Vários lançamentos/i })).toBeTruthy();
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
});
