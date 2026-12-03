// @vitest-environment jsdom
import { describe, test, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { MONTH_SCOPED_ROUTES } from '../src/shared/nav.ts';
import {
  calcularParcelaNoMes,
  createRecorrente,
  gerarPrevistosDoMes,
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

  test('RecorrentesView não lista parcelamento futuro no mês atual, projeta nos próximos 3 meses e permite abrir o mês e editar', async () => {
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

    // Item desativado fica na aba Encerradas, sem poluir a aba Ativas no mês
    await data.saveRecorrente({
      descricao: 'Academia antiga',
      tipo: 'saida',
      valor_estimado: 120,
      forma_pagamento: 'pix_dinheiro',
      grupo: 'Conforto',
      categoria: 'Academia',
      dia_vencimento: 10,
      modalidade: 'permanente',
      data_inicio: `${mes}-10`,
      ativa: false,
    });

    render(
      <AppProvider initialData={data} initialMode="test">
        <RecorrentesView />
      </AppProvider>
    );

    await waitFor(() => {
      expect(screen.getByText(/Nenhum parcelamento ativo em/i)).toBeTruthy();
      expect(screen.getByText(/Total de custo recorrente do mês atual/i)).toBeTruthy();
    });

    // Não exibe "Agendadas para próximos meses" nem marca como "Concluído"
    expect(screen.queryByText(/Agendadas para próximos meses/i)).toBeNull();
    expect(screen.queryByText('Concluído')).toBeNull();
    expect(screen.queryByText('Academia antiga')).toBeNull();

    // Aparece na Projeção dos próximos 3 meses; clicar no mês abre o próximo mês
    expect(screen.getByText(/Faculdade \(1\/8\)/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: formatMesLabel(proximoMes) }));

    await waitFor(() => {
      expect(screen.getByText('Parcela 1/8')).toBeTruthy();
    });

    // Clicar em Editar redireciona para #novo?editRec=<id>
    fireEvent.click(screen.getByRole('button', { name: /^Editar$/i }));
    expect(window.location.hash).toBe(`#novo?editRec=${encodeURIComponent(rec.id)}`);

    // Aba Encerradas (1) mostra o item desativado
    fireEvent.click(screen.getByRole('tab', { name: /Encerradas \(1\)/i }));
    await waitFor(() => {
      expect(screen.getByText('Academia antiga')).toBeTruthy();
    });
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

  test('parcela_inicial = 5 de 10 não gera retroativos e lança apenas as 5 parcelas restantes à frente', () => {
    expect(() =>
      createRecorrente(
        {
          descricao: 'Inválida',
          tipo: 'saida',
          valor_estimado: 100,
          forma_pagamento: 'pix_dinheiro',
          grupo: 'Conforto',
          categoria: 'Parcelas',
          dia_vencimento: 5,
          modalidade: 'temporaria',
          total_parcelas: 10,
          parcela_inicial: 11,
          data_inicio: '2026-12-05',
        },
        { id: 'r-bad' }
      )
    ).toThrow(/entre 1 e 10/i);

    const rec = createRecorrente(
      {
        descricao: 'Notebook',
        tipo: 'saida',
        valor_estimado: 100,
        forma_pagamento: 'cartao',
        cartao_id: 'c1',
        grupo: 'Conforto',
        categoria: 'Parcelas',
        dia_vencimento: 10,
        modalidade: 'temporaria',
        total_parcelas: 10,
        parcela_inicial: 5,
        data_inicio: '2026-12-10',
        ativa: true,
      },
      { id: 'r-note-5' }
    );

    // Mês anterior: zero lançamentos retroativos
    expect(calcularParcelaNoMes(rec, '2026-11').estado).toBe('futura');
    expect(gerarPrevistosDoMes('2026-11', [rec], [])).toHaveLength(0);

    // Mês inicial: parcela 5/10, faltam 5
    const dez = calcularParcelaNoMes(rec, '2026-12');
    expect(dez.estado).toBe('ativa');
    expect(dez.labelParcela).toBe('5/10');
    expect(dez.saldoRestante).toBe(500);

    // 5 meses à frente: 6/10 até 10/10
    const mesesFrente = ['2027-01', '2027-02', '2027-03', '2027-04', '2027-05'];
    const labels = mesesFrente.map((m) => gerarPrevistosDoMes(m, [rec], [])[0]?.parcela);
    expect(labels).toEqual(['6/10', '7/10', '8/10', '9/10', '10/10']);

    // 6º mês à frente: concluída, nada gerado
    expect(calcularParcelaNoMes(rec, '2027-06').estado).toBe('concluida');
    expect(gerarPrevistosDoMes('2027-06', [rec], [])).toHaveLength(0);
  });

  test('NovoLancamentoView permite escolher parcela atual via slider, ajusta limite e salva 5/10', async () => {
    const data = makeTestData(true);
    const { container } = render(
      <AppProvider initialData={data} initialMode="test">
        <NovoLancamentoView />
      </AppProvider>
    );

    const valorInput = await waitFor(() => screen.getByLabelText(/Valor/i));
    fireEvent.change(valorInput, { target: { value: '100' } });
    fireEvent.change(screen.getByLabelText(/Descrição/i), { target: { value: 'Celular' } });

    // Liga "Repetir todo mês"
    fireEvent.click(screen.getByRole('switch', { name: /Repetir todo mês/i }));

    // Slider "É a primeira parcela?" começa ligado
    const primeiraSwitch = (await waitFor(() =>
      screen.getByRole('switch', { name: /É a primeira parcela\?/i })
    )) as HTMLInputElement;
    expect(primeiraSwitch.checked).toBe(true);
    expect(screen.queryByLabelText(/Em qual parcela você está\?/i)).toBeNull();

    // Desliga para informar que está na parcela 5 de 10
    fireEvent.click(primeiraSwitch);
    const selectParcela = (await waitFor(() =>
      screen.getByLabelText(/Em qual parcela você está\?/i)
    )) as HTMLSelectElement;
    expect(selectParcela.options).toHaveLength(9); // 2 até 10

    fireEvent.change(selectParcela, { target: { value: '5' } });
    expect(screen.getByText(/Lança 5\/10 em .* \+ 5 restante\(s\)/i)).toBeTruthy();

    // Todos os checkboxes renderizados usam role="switch"
    const checkboxes = container.querySelectorAll('input[type="checkbox"]');
    expect(checkboxes.length).toBeGreaterThan(0);
    for (const cb of checkboxes) {
      expect(cb.getAttribute('role')).toBe('switch');
    }

    fireEvent.click(screen.getByRole('button', { name: /Salvar recorrente/i }));

    await waitFor(async () => {
      const snap = await data.getAllSnapshot();
      const rec = snap.Recorrentes.find((r) => r.descricao === 'Celular')!;
      expect(rec).toBeTruthy();
      expect(rec.total_parcelas).toBe(10);
      expect(rec.parcela_inicial).toBe(5);
      const lanc = snap.Lancamentos.find((l) => l.recorrencia_id === rec.id)!;
      expect(lanc.parcela).toBe('5/10');
      expect(screen.getByText(/Parcela 5\/10/i)).toBeTruthy();
    });
  });

  test('data em mês passado (ex.: Julho) ajusta automaticamente para o mês atual ao marcar parcela em andamento (5/5)', async () => {
    const data = makeTestData(true);
    const mesHoje = currentMesISO();
    const cincoMesesAtras = shiftMes(mesHoje, -5);
    const dataPassada = `${cincoMesesAtras}-05`;

    render(
      <AppProvider initialData={data} initialMode="test">
        <NovoLancamentoView />
      </AppProvider>
    );

    const valorInput = await waitFor(() => screen.getByLabelText(/Valor/i));
    const dataInput = screen.getByLabelText(/Data/i) as HTMLInputElement;

    fireEvent.change(valorInput, { target: { value: '200' } });
    fireEvent.change(dataInput, { target: { value: dataPassada } });
    fireEvent.change(screen.getByLabelText(/Descrição/i), { target: { value: 'Compra antiga' } });

    // Liga recorrência temporária de 5 parcelas
    fireEvent.click(screen.getByRole('switch', { name: /Repetir todo mês/i }));
    const parcelasInput = await waitFor(() => screen.getByLabelText(/Total de parcelas/i));
    fireEvent.change(parcelasInput, { target: { value: '5' } });

    // Desliga "É a primeira parcela?" -> data deve ajustar automaticamente de 5 meses atrás para o mês atual mantendo dia 05
    const primeiraSwitch = await waitFor(() =>
      screen.getByRole('switch', { name: /É a primeira parcela\?/i })
    );
    fireEvent.click(primeiraSwitch);
    expect(dataInput.value).toBe(`${mesHoje}-05`);

    const selectParcela = (await waitFor(() =>
      screen.getByLabelText(/Em qual parcela você está\?/i)
    )) as HTMLSelectElement;
    fireEvent.change(selectParcela, { target: { value: '5' } });
    expect(screen.getByLabelText(/Data desta parcela \(5\/5\)/i)).toBeTruthy();

    // Se o usuário digitar mês passado manualmente depois, aparece aviso + botão "Usar <mês atual>"
    fireEvent.change(dataInput, { target: { value: dataPassada } });
    const usarAtualBtn = await waitFor(() =>
      screen.getByRole('button', { name: new RegExp(`Usar ${formatMesLabel(mesHoje, true)}`, 'i') })
    );
    fireEvent.click(usarAtualBtn);
    expect(dataInput.value).toBe(`${mesHoje}-05`);

    // Salvar lança a parcela 5/5 no mês atual e nada no mês passado
    fireEvent.click(screen.getByRole('button', { name: /Salvar recorrente/i }));
    await waitFor(async () => {
      const snap = await data.getAllSnapshot();
      const rec = snap.Recorrentes.find((r) => r.descricao === 'Compra antiga')!;
      expect(rec).toBeTruthy();
      expect(rec.data_inicio).toBe(`${mesHoje}-05`);
      expect(rec.parcela_inicial).toBe(5);
      const lancsDaRec = snap.Lancamentos.filter((l) => l.recorrencia_id === rec.id);
      expect(lancsDaRec).toHaveLength(1);
      expect(lancsDaRec[0].data).toBe(`${mesHoje}-05`);
      expect(lancsDaRec[0].parcela).toBe('5/5');
    });
  });
});
