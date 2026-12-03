// @vitest-environment jsdom
import { describe, test, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { MONTH_SCOPED_ROUTES } from '../src/shared/nav.ts';
import {
  calcularParcelaNoMes,
  createRecorrente,
  sincronizarPrevistosDaRecorrente,
} from '../src/features/recorrentes/recorrentes-domain.ts';
import { AppProvider } from '../src/app/AppProvider.tsx';
import { RecorrentesView } from '../src/features/recorrentes/RecorrentesView.tsx';
import { NovoLancamentoView } from '../src/features/lancamentos/NovoLancamentoView.tsx';
import { createLocalAdapter } from '../src/core/adapters/local-adapter.ts';
import { createDataService } from '../src/core/data-service.ts';
import { currentMesISO, formatMesLabel, shiftMes } from '../src/shared/format.ts';

afterEach(() => {
  cleanup();
  window.location.hash = '';
  localStorage.clear();
});

function makeTestData(seedDemo = false) {
  const mem = new Map<string, string>();
  const fakeStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => {
      mem.set(k, v);
    },
    removeItem: (k: string) => {
      mem.delete(k);
    },
  };
  return createDataService(createLocalAdapter({ storage: fakeStorage, seedDemo }), {
    cacheStorage: fakeStorage,
  });
}

describe('Recorrentes — seletor de mês, parcelamentos futuros e edição no layout completo', () => {
  test('Recorrentes habilita o seletor de mês no topo', () => {
    expect(MONTH_SCOPED_ROUTES.has('recorrentes')).toBe(true);
  });

  test('calcularParcelaNoMes distingue futura, ativa e concluida corretamente', () => {
    const faculdade = createRecorrente(
      {
        descricao: 'Faculdade',
        tipo: 'saida',
        valor_estimado: 326.5,
        forma_pagamento: 'pix_dinheiro',
        grupo: 'Custo fixo',
        categoria: 'Faculdade',
        dia_vencimento: 5,
        modalidade: 'temporaria',
        total_parcelas: 8,
        parcela_inicial: 1,
        data_inicio: '2027-01-05',
        ativa: true,
      },
      { id: 'rec-fac' }
    );

    const dez = calcularParcelaNoMes(faculdade, '2026-12');
    expect(dez.estado).toBe('futura');
    expect(dez.ativaNoMes).toBe(false);
    expect(dez.totalParcelas).toBe(8);
    expect(dez.saldoRestante).toBe(2612);

    const jan = calcularParcelaNoMes(faculdade, '2027-01');
    expect(jan.estado).toBe('ativa');
    expect(jan.ativaNoMes).toBe(true);
    expect(jan.labelParcela).toBe('1/8');

    const set = calcularParcelaNoMes(faculdade, '2027-09');
    expect(set.estado).toBe('concluida');
    expect(set.ativaNoMes).toBe(false);
  });

  test('sincronizarPrevistosDaRecorrente remove previstos fora da nova janela e atualiza parcelas', async () => {
    const data = makeTestData(false);
    const rec = await data.saveRecorrente({
      descricao: 'Faculdade',
      tipo: 'saida',
      valor_estimado: 326.5,
      forma_pagamento: 'pix_dinheiro',
      grupo: 'Custo fixo',
      categoria: 'Faculdade',
      dia_vencimento: 5,
      modalidade: 'temporaria',
      total_parcelas: 8,
      parcela_inicial: 1,
      data_inicio: '2026-12-05',
      ativa: true,
    });
    await data.gerarPrevistos('2026-12');
    await data.gerarPrevistos('2027-01');

    expect((await data.listLancamentos('2026-12')).length).toBe(1);
    expect((await data.listLancamentos('2027-01'))[0].parcela).toBe('2/8');

    // Adia o início para janeiro de 2027
    await data.saveRecorrente({ ...rec, data_inicio: '2027-01-05' }, { mesCorte: '2026-12' });

    expect((await data.listLancamentos('2026-12')).length).toBe(0);
    const janLancs = await data.listLancamentos('2027-01');
    expect(janLancs).toHaveLength(1);
    expect(janLancs[0].parcela).toBe('1/8');

    // Sanity check da função pura
    const res = sincronizarPrevistosDaRecorrente(
      { ...rec, data_inicio: '2027-01-05' },
      janLancs,
      '2026-12'
    );
    expect(res.alterados).toBe(0);
  });

  test('RecorrentesView não marca parcelamento futuro como Concluído e abre Editar no layout de lançamentos', async () => {
    const data = makeTestData(false);
    const mes = currentMesISO();
    const proximoMes = shiftMes(mes, 1);

    const rec = await data.saveRecorrente({
      descricao: 'Faculdade',
      tipo: 'saida',
      valor_estimado: 326.5,
      forma_pagamento: 'pix_dinheiro',
      grupo: 'Custo fixo',
      categoria: 'Faculdade',
      dia_vencimento: 5,
      modalidade: 'temporaria',
      total_parcelas: 8,
      parcela_inicial: 1,
      data_inicio: `${proximoMes}-05`,
      ativa: true,
    });

    render(
      <AppProvider initialData={data} initialMode="test">
        <RecorrentesView />
      </AppProvider>
    );

    await waitFor(() => {
      expect(screen.getAllByText('Faculdade').length).toBeGreaterThan(0);
    });

    // Não aparece como Concluído; aparece em Agendadas com selo "Começa em ..."
    expect(screen.queryByText('Concluído')).toBeNull();
    expect(screen.getByText(/Agendadas para próximos meses/i)).toBeTruthy();
    expect(screen.getByText(new RegExp(`Começa em ${formatMesLabel(proximoMes, true)}`, 'i'))).toBeTruthy();

    // Clicar em Editar redireciona para #novo?editRec=<id>
    fireEvent.click(screen.getByRole('button', { name: /^Editar$/i }));
    expect(window.location.hash).toBe(`#novo?editRec=${encodeURIComponent(rec.id)}`);
  });

  test('NovoLancamentoView em modo editRec carrega a recorrente completa e salva alterações', async () => {
    const data = makeTestData(false);
    const mes = currentMesISO();
    const proximoMes = shiftMes(mes, 1);
    await data.saveCategoria({ tipo: 'saida', grupo: 'Custo fixo', categoria: 'Faculdade', ativa: true });
    const rec = await data.saveRecorrente({
      descricao: 'Faculdade',
      tipo: 'saida',
      valor_estimado: 326.5,
      forma_pagamento: 'pix_dinheiro',
      grupo: 'Custo fixo',
      categoria: 'Faculdade',
      dia_vencimento: 5,
      modalidade: 'temporaria',
      total_parcelas: 8,
      parcela_inicial: 1,
      data_inicio: `${proximoMes}-05`,
      ativa: true,
    });

    window.location.hash = `#novo?editRec=${encodeURIComponent(rec.id)}`;

    render(
      <AppProvider initialData={data} initialMode="test">
        <NovoLancamentoView />
      </AppProvider>
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Editar recorrente' })).toBeTruthy();
    });

    const valorInput = screen.getByLabelText(/Valor da parcela \(R\$\)/i) as HTMLInputElement;
    expect(valorInput.value).toBe('326,50');

    const descInput = screen.getByLabelText(/Descrição/i) as HTMLInputElement;
    expect(descInput.value).toBe('Faculdade');

    fireEvent.change(descInput, { target: { value: 'Faculdade Pós' } });
    fireEvent.change(valorInput, { target: { value: '350,00' } });
    fireEvent.click(screen.getByRole('button', { name: /Salvar alterações/i }));

    await waitFor(async () => {
      const recs = await data.listRecorrentes();
      const updated = recs.find((r) => r.id === rec.id)!;
      expect(updated.descricao).toBe('Faculdade Pós');
      expect(updated.valor_estimado).toBe(350);
      expect(window.location.hash).toBe('#recorrentes');
    });
  });
});
