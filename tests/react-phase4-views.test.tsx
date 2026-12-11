// @vitest-environment jsdom
import { describe, test, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { AppProvider } from '../src/app/AppProvider.tsx';
import { OrcamentoView } from '../src/features/orcamento/OrcamentoView.tsx';
import { RecorrentesView } from '../src/features/recorrentes/RecorrentesView.tsx';
import { LiberdadeView, LIBERDADE_TOOLTIPS } from '../src/features/liberdade/LiberdadeView.tsx';
import { PatrimonioView } from '../src/features/patrimonio/PatrimonioView.tsx';
import { ConfigView } from '../src/features/config/ConfigView.tsx';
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

describe('Fase 4 — Telas de gestão e planejamento em React TSX', () => {
  test('OrcamentoView permite salvar novo teto por grupo', async () => {
    const data = makeTestData();
    render(
      <AppProvider initialData={data} initialMode="test">
        <OrcamentoView />
      </AppProvider>
    );

    await waitFor(() => {
      expect(screen.getByText(/Definir teto para/i)).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Por grupo' }));
    const valorInput = screen.getByLabelText(/Valor teto/i);
    fireEvent.change(valorInput, { target: { value: '1200' } });
    fireEvent.click(screen.getByRole('button', { name: /Salvar teto/i }));

    await waitFor(async () => {
      const snap = await data.getAllSnapshot();
      expect(snap.Orcamento.some((o) => o.escopo === 'grupo' && o.valor_teto === 1200)).toBe(true);
    });
  });

  test('RecorrentesView exibe permanentes/temporárias e exige confirmação digitada para excluir', async () => {
    const data = makeTestData();
    render(
      <AppProvider initialData={data} initialMode="test">
        <RecorrentesView />
      </AppProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Custos fixos permanentes')).toBeTruthy();
    });

    const delButtons = screen.getAllByRole('button', { name: /Excluir/i });
    expect(delButtons.length).toBeGreaterThan(0);
    fireEvent.click(delButtons[0]);

    const confirmBtn = screen.getByRole('button', { name: /Confirmar exclusão/i }) as HTMLButtonElement;
    expect(confirmBtn.disabled).toBe(true);
  });

  test('LiberdadeView expõe tooltips oficiais e renderiza reserva de emergência obrigatória', async () => {
    expect(Object.keys(LIBERDADE_TOOLTIPS)).toHaveLength(10);
    const data = makeTestData();
    render(
      <AppProvider initialData={data} initialMode="test">
        <LiberdadeView />
      </AppProvider>
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Reserva de emergência' })).toBeTruthy();
      expect(screen.getByRole('heading', { name: 'Investimentos' })).toBeTruthy();
    });
  });

  test('PatrimonioView acompanha saldos e aponta gestão de contas para Configurações; ConfigView exige frase oficial para excluir conta com saldo > 0', async () => {
    const data = makeTestData();
    render(
      <AppProvider initialData={data} initialMode="test">
        <PatrimonioView />
      </AppProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Contas e investimentos')).toBeTruthy();
    });
    expect(screen.getByText(/Cadastrar, arquivar ou consultar histórico de contas fica em/i)).toBeTruthy();
    cleanup();

    render(
      <AppProvider initialData={data} initialMode="test">
        <ConfigView />
      </AppProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Contas bancárias e investimentos')).toBeTruthy();
    });

    const excluirBtns = screen.getAllByRole('button', { name: /^Excluir$/i });
    fireEvent.click(excluirBtns[0]);

    await waitFor(() => {
      expect(screen.getByText('Arquivar ou excluir conta')).toBeTruthy();
    });

    const confirmBtn = screen.getByRole('button', { name: /Confirmar exclusão/i }) as HTMLButtonElement;
    expect(confirmBtn.disabled).toBe(true);
  });
});
