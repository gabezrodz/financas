// @vitest-environment jsdom
import { describe, test, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, within } from '@testing-library/react';
import { AppProvider } from '../src/app/AppProvider.tsx';
import { NovoLancamentoView } from '../src/features/lancamentos/NovoLancamentoView.tsx';
import { LoteView } from '../src/features/lancamentos/LoteView.tsx';
import { calcularTotalSomador } from '../src/features/lancamentos/ValorSomador.tsx';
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

  test('LoteView redesenhado tem linha compacta, gaveta Ajustar, somador por linha, sync de padrão e Enter para próxima linha', async () => {
    const data = makeTestData(true);
    localStorage.clear();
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

    // Gaveta começa fechada (aria-expanded="false")
    const ajustarBtn1 = screen.getByRole('button', { name: 'Ajustar detalhes da linha 1' });
    expect(ajustarBtn1.getAttribute('aria-expanded')).toBe('false');

    // Editar padrão sincroniza Grupo e Forma para todas as linhas automaticamente
    fireEvent.click(screen.getByRole('button', { name: /Editar padrão/i }));
    const grupoPadrao = screen.getByLabelText(/^Grupo$/i);
    fireEvent.change(grupoPadrao, { target: { value: 'Custo fixo' } });
    expect(ajustarBtn1.textContent).toContain('Custo fixo');

    // Abre gaveta da linha 1 -> exibe campos secundários e somador da linha
    fireEvent.click(ajustarBtn1);
    expect(ajustarBtn1.getAttribute('aria-expanded')).toBe('true');

    const row1 = screen.getByLabelText('Descrição da linha 1').closest('[data-row-idx="0"]') as HTMLElement;
    const somarSwitch = within(row1).getByRole('switch', { name: /Somar valores nesta linha/i });
    fireEvent.click(somarSwitch);

    const somadorInput1 = within(row1).getByLabelText('Valor para adicionar à soma');
    fireEvent.change(somadorInput1, { target: { value: '15,50' } });
    fireEvent.click(within(row1).getByRole('button', { name: /^Somar$/i }));
    fireEvent.change(somadorInput1, { target: { value: '24,50' } });
    fireEvent.keyDown(somadorInput1, { key: 'Enter' });

    const val1 = screen.getByLabelText('Valor da linha 1') as HTMLInputElement;
    expect(val1.value).toBe('40,00');

    // Fecha o somador e testa Enter no Valor da linha 1 -> foca Descrição da linha 2
    fireEvent.click(somarSwitch);
    fireEvent.change(screen.getByLabelText('Descrição da linha 1'), { target: { value: 'Uber do dia' } });
    fireEvent.keyDown(val1, { key: 'Enter' });
    expect(document.activeElement).toBe(screen.getByLabelText('Descrição da linha 2'));

    // Preenche linha 2 e confere progresso no rodapé
    fireEvent.change(screen.getByLabelText('Descrição da linha 2'), { target: { value: 'Almoço' } });
    fireEvent.change(screen.getByLabelText('Valor da linha 2'), { target: { value: '35,00' } });
    expect(document.getElementById('lote-footer-summary')?.textContent).toContain('2 de 2 preenchidos');

    // Salva lote e valida persistência exata
    fireEvent.click(screen.getByRole('button', { name: /Salvar todos/i }));
    await waitFor(async () => {
      const snap = await data.getAllSnapshot();
      const uber = snap.Lancamentos.find((l) => l.descricao === 'Uber do dia');
      const almoco = snap.Lancamentos.find((l) => l.descricao === 'Almoço');
      expect(uber?.valor).toBe(40);
      expect(uber?.grupo).toBe('Custo fixo');
      expect(almoco?.valor).toBe(35);
    });
  });
});
