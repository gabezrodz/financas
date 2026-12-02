// @vitest-environment jsdom
import { describe, test, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { AppProvider } from '../src/app/AppProvider.tsx';
import { DashboardView } from '../src/features/dashboard/DashboardView.tsx';
import { GraficosView } from '../src/features/graficos/GraficosView.tsx';
import { ConfigView, TIPO_INVESTIMENTO_TOOLTIP } from '../src/features/config/ConfigView.tsx';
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

describe('Fase 5 — Dashboard, Gráficos e Config em React TSX', () => {
  test('DashboardView renderiza resumo mensal e alterna para visão anual', async () => {
    const data = makeTestData();
    render(
      <AppProvider initialData={data} initialMode="test">
        <DashboardView />
      </AppProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Gastos por grupo × alvo')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: /Anual \d{4}/i }));
    await waitFor(() => {
      expect(screen.getByText(/Consolidado anual/i)).toBeTruthy();
    });
  });

  test('GraficosView renderiza barras empilhadas interativas e soma de categorias', async () => {
    const data = makeTestData();
    render(
      <AppProvider initialData={data} initialMode="test">
        <GraficosView />
      </AppProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Para onde foi o dinheiro')).toBeTruthy();
      expect(screen.getByText('Alocação dos investimentos')).toBeTruthy();
      expect(screen.getByText('Soma de categorias')).toBeTruthy();
    });
  });

  test('ConfigView permite editar porcentagens diretamente e valida soma 100%', async () => {
    expect(TIPO_INVESTIMENTO_TOOLTIP).toContain('Renda fixa');
    const data = makeTestData();
    render(
      <AppProvider initialData={data} initialMode="test">
        <ConfigView />
      </AppProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Porcentagem da renda por grupo')).toBeTruthy();
    });

    const custoFixoInput = screen.getByLabelText('Porcentagem de Custo fixo') as HTMLInputElement;
    fireEvent.change(custoFixoInput, { target: { value: '40' } });

    expect(screen.getByText(/Atenção: a soma passou de 100%/i)).toBeTruthy();
    const saveBtn = screen.getByRole('button', { name: 'Salvar porcentagens' }) as HTMLButtonElement;
    expect(saveBtn.disabled).toBe(true);
  });
});
