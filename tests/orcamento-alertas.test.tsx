// @vitest-environment jsdom
import { describe, test, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { AppProvider, useToasts } from '../src/app/AppProvider.tsx';
import { ToastViewport } from '../src/shared/components/ToastViewport.tsx';
import { NovoLancamentoView } from '../src/features/lancamentos/NovoLancamentoView.tsx';
import { LoteView } from '../src/features/lancamentos/LoteView.tsx';
import { LancamentosView } from '../src/features/lancamentos/LancamentosView.tsx';
import { OrcamentoView } from '../src/features/orcamento/OrcamentoView.tsx';
import {
  detectarAlertasTetoAposMudanca,
  selecionarTetosParaCopiar,
  simularImpactoTetos,
} from '../src/features/orcamento/orcamento-domain.ts';
import { createLocalAdapter } from '../src/core/adapters/local-adapter.ts';
import { createDataService } from '../src/core/data-service.ts';
import { currentMesISO, shiftMes } from '../src/shared/format.ts';
import { GRUPOS, type Lancamento, type OrcamentoTeto } from '../src/core/schema.ts';

afterEach(() => {
  cleanup();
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

function WithToasts({ children }: { children: ReactNode }) {
  const { toasts, dismissToast } = useToasts();
  return (
    <>
      {children}
      <ToastViewport toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}

function makeLanc(overrides: Partial<Lancamento>): Lancamento {
  return {
    id: 'l-1',
    data: '2026-04-10',
    tipo: 'saida',
    status: 'realizado',
    valor: 100,
    descricao: 'Despesa',
    forma_pagamento: 'pix_dinheiro',
    cartao_id: '',
    grupo: 'Conforto',
    categoria: 'Assinaturas',
    conta_id: '',
    recorrencia_id: '',
    parcela: '',
    criado_em: '2026-04-10T12:00:00Z',
    ...overrides,
  };
}

describe('Orçamento — domínio de simulação, alertas proativos e cópia de mês', () => {
  test('simularImpactoTetos calcula impacto simultâneo em teto de categoria e de grupo, respeitando excluirId', () => {
    const tetos: OrcamentoTeto[] = [
      { mes: '2026-04', escopo: 'categoria', nome: 'Assinaturas', valor_teto: 150 },
      { mes: '2026-04', escopo: 'grupo', nome: 'Conforto', valor_teto: 400 },
      { mes: '2026-04', escopo: 'categoria', nome: 'Uber', valor_teto: 200 },
    ];
    const lancamentos: Lancamento[] = [
      makeLanc({ id: 'l-1', valor: 100, categoria: 'Assinaturas', grupo: 'Conforto' }),
      makeLanc({ id: 'l-2', valor: 240, categoria: 'Delivery', grupo: 'Conforto' }),
    ];

    const impactos = simularImpactoTetos({
      mes: '2026-04',
      grupo: 'Conforto',
      categoria: 'Assinaturas',
      valor: 80,
      lancamentos,
      tetos,
    });

    expect(impactos).toHaveLength(2);
    const cat = impactos.find((i) => i.escopo === 'categoria')!;
    const grp = impactos.find((i) => i.escopo === 'grupo')!;

    expect(cat.nome).toBe('Assinaturas');
    expect(cat.antes).toBe(100);
    expect(cat.depois).toBe(180);
    expect(cat.restanteDepois).toBe(-30);
    expect(cat.alertaDepois).toBe('estourado');

    expect(grp.nome).toBe('Conforto');
    expect(grp.antes).toBe(340);
    expect(grp.depois).toBe(420);
    expect(grp.alertaDepois).toBe('estourado');

    // Ao editar l-1 (excluirId), o valor anterior de 100 não é somado em duplicidade
    const editando = simularImpactoTetos({
      mes: '2026-04',
      grupo: 'Conforto',
      categoria: 'Assinaturas',
      valor: 120,
      excluirId: 'l-1',
      lancamentos,
      tetos,
    });
    const catEdit = editando.find((i) => i.escopo === 'categoria')!;
    expect(catEdit.antes).toBe(0);
    expect(catEdit.depois).toBe(120);
    expect(catEdit.alertaDepois).toBe('atencao');
  });

  test('detectarAlertasTetoAposMudanca dispara warning >= 80%, error > 100% e silencia tetos inalterados', () => {
    const tetos: OrcamentoTeto[] = [
      { mes: '2026-04', escopo: 'categoria', nome: 'Assinaturas', valor_teto: 100 },
      { mes: '2026-04', escopo: 'categoria', nome: 'Uber', valor_teto: 200 },
      { mes: '2026-04', escopo: 'categoria', nome: 'Lazer', valor_teto: 50 },
    ];
    // Lazer já estava estourado antes — não deve disparar novamente se não aumentou
    const antes: Lancamento[] = [
      makeLanc({ id: 'l-1', categoria: 'Assinaturas', valor: 70 }),
      makeLanc({ id: 'l-2', categoria: 'Lazer', grupo: 'Prazeres', valor: 80 }),
    ];

    // 1) Atingiu 85% em Assinaturas -> warning; Uber foi para 50% -> silencioso; Lazer inalterado -> silencioso
    const depoisAviso: Lancamento[] = [
      ...antes,
      makeLanc({ id: 'l-3', categoria: 'Assinaturas', valor: 15 }),
      makeLanc({ id: 'l-4', categoria: 'Uber', valor: 100 }),
    ];
    const alertasAviso = detectarAlertasTetoAposMudanca({
      mes: '2026-04',
      antesLancamentos: antes,
      depoisLancamentos: depoisAviso,
      tetos,
    });
    expect(alertasAviso).toHaveLength(1);
    expect(alertasAviso[0].severity).toBe('warning');
    expect(alertasAviso[0].avaliacao.nome).toBe('Assinaturas');
    expect(alertasAviso[0].mensagem).toContain('85%');

    // 2) Estourou Assinaturas (120 de 100) -> error
    const depoisEstouro: Lancamento[] = [
      ...depoisAviso,
      makeLanc({ id: 'l-5', categoria: 'Assinaturas', valor: 35 }),
    ];
    const alertasEstouro = detectarAlertasTetoAposMudanca({
      mes: '2026-04',
      antesLancamentos: depoisAviso,
      depoisLancamentos: depoisEstouro,
      tetos,
    });
    expect(alertasEstouro).toHaveLength(1);
    expect(alertasEstouro[0].severity).toBe('error');
    expect(alertasEstouro[0].mensagem).toContain('Teto de Assinaturas furado!');
    expect(alertasEstouro[0].mensagem).toContain('20,00');
  });

  test('selecionarTetosParaCopiar e data.copiarTetosDeMes copiam apenas tetos ausentes no mês destino', async () => {
    const tetos: OrcamentoTeto[] = [
      { mes: '2026-03', escopo: 'categoria', nome: 'Assinaturas', valor_teto: 150 },
      { mes: '2026-03', escopo: 'grupo', nome: 'Conforto', valor_teto: 800 },
      { mes: '2026-04', escopo: 'categoria', nome: 'Assinaturas', valor_teto: 200 },
    ];
    const selecionados = selecionarTetosParaCopiar('2026-03', '2026-04', tetos);
    expect(selecionados).toEqual([
      { mes: '2026-04', escopo: 'grupo', nome: 'Conforto', valor_teto: 800 },
    ]);

    const data = makeTestData(false);
    await data.saveOrcamento({ mes: '2026-03', escopo: 'categoria', nome: 'Assinaturas', valor_teto: 150 });
    await data.saveOrcamento({ mes: '2026-03', escopo: 'grupo', nome: 'Conforto', valor_teto: 800 });
    await data.saveOrcamento({ mes: '2026-04', escopo: 'categoria', nome: 'Assinaturas', valor_teto: 200 });

    const copiados = await data.copiarTetosDeMes('2026-03', '2026-04');
    expect(copiados).toBe(1);

    const snap = await data.getAllSnapshot();
    const tetoAssinAbril = snap.Orcamento.find((o) => o.mes === '2026-04' && o.nome === 'Assinaturas');
    const tetoConfAbril = snap.Orcamento.find((o) => o.mes === '2026-04' && o.nome === 'Conforto');
    expect(tetoAssinAbril?.valor_teto).toBe(200); // preservado
    expect(tetoConfAbril?.valor_teto).toBe(800); // copiado

    // Chamar de novo não duplica
    expect(await data.copiarTetosDeMes('2026-03', '2026-04')).toBe(0);
  });
});

describe('Orçamento — alertas proativos na UI e cópia do mês anterior', () => {
  test('NovoLancamentoView exibe impacto nos tetos em tempo real e dispara toast de erro ao estourar', async () => {
    const data = makeTestData(true);
    const mes = currentMesISO();
    const snapInicial = await data.getAllSnapshot();
    const catSaida = snapInicial.Categorias.find(
      (c) => c.tipo === 'saida' && c.ativa !== false && c.grupo === GRUPOS[0].nome
    )!;
    // Define um teto baixo para a categoria inicial selecionada
    await data.saveOrcamento({
      mes,
      escopo: 'categoria',
      nome: catSaida.categoria,
      valor_teto: 100,
    });

    render(
      <AppProvider initialData={data} initialMode="test">
        <WithToasts>
          <NovoLancamentoView />
        </WithToasts>
      </AppProvider>
    );

    await waitFor(() => {
      expect(screen.getByLabelText(/Valor \(R\$\)/i)).toBeTruthy();
    });

    fireEvent.change(screen.getByLabelText(/Valor \(R\$\)/i), { target: { value: '500' } });
    fireEvent.change(screen.getByLabelText(/Descrição/i), { target: { value: 'Gasto acima do teto' } });

    await waitFor(() => {
      expect(screen.getByText('Impacto nos tetos do mês')).toBeTruthy();
      expect(screen.getByText(/Estoura o teto em/i)).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: /Salvar lançamento/i }));

    await waitFor(() => {
      const alerts = screen.getAllByRole('alert');
      expect(alerts.some((el) => el.textContent?.includes(`Teto de ${catSaida.categoria} furado!`))).toBe(true);
    });
  });

  test('LoteView dispara toast de erro quando o lote salvo fura um teto definido', async () => {
    const data = makeTestData(true);
    const mes = currentMesISO();
    const grupoPadraoLote = GRUPOS[4].nome;
    await data.saveOrcamento({
      mes,
      escopo: 'grupo',
      nome: grupoPadraoLote,
      valor_teto: 50,
    });

    render(
      <AppProvider initialData={data} initialMode="test">
        <WithToasts>
          <LoteView />
        </WithToasts>
      </AppProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Vários lançamentos')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: /^Saídas$/i }));
    fireEvent.change(screen.getByLabelText(/Quantos lançamentos/i), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: /Continuar \(1 linha/i }));

    await waitFor(() => {
      expect(screen.getByLabelText('Descrição da linha 1')).toBeTruthy();
    });

    fireEvent.change(screen.getByLabelText('Descrição da linha 1'), { target: { value: 'Compra lote' } });
    fireEvent.change(screen.getByLabelText('Valor da linha 1'), { target: { value: '120' } });
    fireEvent.click(screen.getByRole('button', { name: /Salvar todos/i }));

    await waitFor(() => {
      const alerts = screen.getAllByRole('alert');
      expect(alerts.some((el) => el.textContent?.includes(`Teto de ${grupoPadraoLote} furado!`))).toBe(true);
    });
  });

  test('LancamentosView dispara toast de erro ao confirmar previsto com valor maior que estoura teto', async () => {
    const data = makeTestData(false);
    const mes = currentMesISO();
    await data.saveCategoria({ tipo: 'saida', grupo: 'Conforto', categoria: 'Assinaturas', ativa: true });
    await data.saveOrcamento({ mes, escopo: 'categoria', nome: 'Assinaturas', valor_teto: 100 });
    await data.saveLancamento({
      data: `${mes}-10`,
      tipo: 'saida',
      status: 'previsto',
      valor: 60,
      descricao: 'Streaming combo',
      forma_pagamento: 'pix_dinheiro',
      cartao_id: '',
      grupo: 'Conforto',
      categoria: 'Assinaturas',
      conta_id: '',
    });

    const { container } = render(
      <AppProvider initialData={data} initialMode="test">
        <WithToasts>
          <LancamentosView />
        </WithToasts>
      </AppProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Streaming combo')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: /^Confirmar$/i }));
    const inputConfirm = container.querySelector('.confirm-inline input') as HTMLInputElement;
    expect(inputConfirm).toBeTruthy();
    fireEvent.change(inputConfirm, { target: { value: '140' } });
    fireEvent.click(screen.getByRole('button', { name: /^Confirmar valor$/i }));

    await waitFor(() => {
      const alerts = screen.getAllByRole('alert');
      expect(alerts.some((el) => el.textContent?.includes('Teto de Assinaturas furado!'))).toBe(true);
    });
  });

  test('OrcamentoView oferece botão para copiar tetos do mês anterior e persiste no mês atual', async () => {
    const data = makeTestData(false);
    const mes = currentMesISO();
    const mesAnterior = shiftMes(mes, -1);
    await data.saveCategoria({ tipo: 'saida', grupo: 'Conforto', categoria: 'Assinaturas', ativa: true });
    await data.saveOrcamento({
      mes: mesAnterior,
      escopo: 'categoria',
      nome: 'Assinaturas',
      valor_teto: 180,
    });

    render(
      <AppProvider initialData={data} initialMode="test">
        <WithToasts>
          <OrcamentoView />
        </WithToasts>
      </AppProvider>
    );

    const btnCopiar = await waitFor(() => screen.getByRole('button', { name: /Copiar de/i }));
    expect(btnCopiar.textContent).toContain('(1)');

    fireEvent.click(btnCopiar);

    await waitFor(async () => {
      const snap = await data.getAllSnapshot();
      expect(snap.Orcamento.some((o) => o.mes === mes && o.nome === 'Assinaturas' && o.valor_teto === 180)).toBe(true);
      expect(screen.queryByRole('button', { name: /Copiar de/i })).toBeNull();
    });
  });
});
