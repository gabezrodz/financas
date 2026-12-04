// @vitest-environment jsdom
import { describe, test, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { WelcomeView, WELCOME_COPY } from '../src/features/welcome/WelcomeView.tsx';
import { DesignView } from '../src/features/design/DesignView.tsx';
import { AjudaView } from '../src/features/ajuda/AjudaView.tsx';
import { AppShell } from '../src/shared/components/AppShell.tsx';
import { ConfirmDeleteBox } from '../src/shared/components/ConfirmDeleteBox.tsx';
import { SaveSuccessPopup } from '../src/shared/components/SaveSuccessPopup.tsx';
import { SnapshotErrorState } from '../src/shared/components/SnapshotErrorState.tsx';
import {
  ToastViewport,
  TOAST_DEFAULT_DURATION,
  inferToastType,
} from '../src/shared/components/ToastViewport.tsx';
import { MonthPicker } from '../src/shared/components/MonthPicker.tsx';
import { AuthExpiredError } from '../src/core/auth.ts';
import { GoogleApiError } from '../src/core/adapters/sheets-adapter.ts';
import { AppProvider } from '../src/app/AppProvider.tsx';
import { createLocalAdapter } from '../src/core/adapters/local-adapter.ts';
import { createDataService } from '../src/core/data-service.ts';

afterEach(() => {
  cleanup();
});

describe('Fase 3 — Shell React, primitivos e 3 telas piloto', () => {
  test('WelcomeView renderiza copy oficial e dispara callbacks', () => {
    const onGoogle = vi.fn();
    const onTest = vi.fn();
    render(<WelcomeView configured={true} onGoogleSignIn={onGoogle} onStartTestMode={onTest} />);

    expect(screen.getByText(WELCOME_COPY)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /entrar com o google/i }));
    fireEvent.click(screen.getByRole('button', { name: /modo de teste/i }));
    expect(onGoogle).toHaveBeenCalledTimes(1);
    expect(onTest).toHaveBeenCalledTimes(1);
  });

  test('DesignView exibe seções do Design System v3 e todos os ícones SVG', () => {
    render(<DesignView />);
    expect(screen.getByText('Cores de superfície e semântica')).toBeTruthy();
    expect(screen.getByText('Cores de dados')).toBeTruthy();
    expect(screen.getByText(/Ícones \(/)).toBeTruthy();
  });

  test('AjudaView renderiza checklist de primeiros passos e alterna acordeão de FAQ', async () => {
    const mem = new Map<string, string>();
    const fakeStorage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => { mem.set(k, v); },
      removeItem: (k: string) => { mem.delete(k); },
    };
    const data = createDataService(createLocalAdapter({ storage: fakeStorage, seedDemo: true }), {
      cacheStorage: fakeStorage,
    });

    render(
      <AppProvider initialData={data} initialMode="test">
        <AjudaView />
      </AppProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Comece por aqui — Primeiros passos')).toBeTruthy();
    });

    const faqBtn = screen.getByRole('button', { name: /Compras no cartão entram/i });
    expect(faqBtn.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(faqBtn);
    expect(faqBtn.getAttribute('aria-expanded')).toBe('true');
  });

  test('AppShell exibe banner de quarentena quando há linhas inválidas na planilha', () => {
    render(
      <AppShell
        route="dashboard"
        mes="2026-04"
        theme="light"
        authState={{ configured: true, signedIn: true }}
        dataMode="sheets"
        authBanner={null}
        authRequired={false}
        offlineReadOnly={false}
        quarantinedWarnings={[{ sheet: 'Lancamentos', rowIndex: 5, reason: 'valor inválido' }]}
        showInstallBanner={false}
        onNavigate={() => {}}
        onChangeMes={() => {}}
        onToggleTheme={() => {}}
        onAuthAction={() => {}}
        onReconnect={() => {}}
        onInstallApp={() => {}}
        onDismissInstallBanner={() => {}}
      >
        <div>Conteúdo</div>
      </AppShell>
    );

    expect(screen.getByText(/1 linha\(s\) inválida\(s\) detectada\(s\)/i)).toBeTruthy();
    expect(screen.getByText(/Lancamentos/)).toBeTruthy();
  });

  test('ConfirmDeleteBox só habilita exclusão ao digitar o texto esperado', () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <ConfirmDeleteBox
        title="Excluir conta"
        description="Ação irreversível."
        expectedText="Nubank"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />
    );

    const confirmBtn = screen.getByRole('button', { name: /Confirmar exclusão/i }) as HTMLButtonElement;
    expect(confirmBtn.disabled).toBe(true);

    const input = screen.getByPlaceholderText('Nubank');
    fireEvent.change(input, { target: { value: 'nubank' } });
    expect(confirmBtn.disabled).toBe(false);

    fireEvent.click(confirmBtn);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  test('SaveSuccessPopup renderiza diálogo centralizado e fecha no botão', () => {
    const onClose = vi.fn();
    render(<SaveSuccessPopup open={true} summary="Saída de R$ 50,00 em Mercado" onClose={onClose} />);
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getByText('Saída de R$ 50,00 em Mercado')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Continuar lançando/i }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test('Regressão Critical #3 e Important #7: SnapshotErrorState cobre AuthExpiredError e 403, e AppShell não oculta Reconectar quando há quarentena', () => {
    const onRetry = vi.fn();
    const onReconnect = vi.fn();

    const { rerender } = render(
      <SnapshotErrorState error={new AuthExpiredError('Expirado')} onRetry={onRetry} onReconnect={onReconnect} />
    );
    expect(screen.getByText('Reconecte sua conta Google')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Reconectar Google' }));
    expect(onReconnect).toHaveBeenCalledTimes(1);

    rerender(
      <SnapshotErrorState
        error={new GoogleApiError('Sheets API disabled', { status: 403 })}
        onRetry={onRetry}
        onReconnect={onReconnect}
      />
    );
    expect(screen.getByText(/API do Google pendente \(403\)/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(onRetry).toHaveBeenCalledTimes(1);

    cleanup();
    render(
      <AppShell
        route="dashboard"
        mes="2026-04"
        theme="light"
        authState={{ configured: true, signedIn: false }}
        dataMode="sheets"
        authBanner={null}
        authRequired={true}
        offlineReadOnly={false}
        quarantinedWarnings={[{ sheet: 'Lancamentos', rowIndex: 4, reason: 'inválido' }]}
        showInstallBanner={false}
        onNavigate={() => {}}
        onChangeMes={() => {}}
        onToggleTheme={() => {}}
        onAuthAction={() => {}}
        onReconnect={() => {}}
        onInstallApp={() => {}}
        onDismissInstallBanner={() => {}}
      >
        <div>Body</div>
      </AppShell>
    );
    expect(screen.getAllByRole('button', { name: /Reconectar Google/i }).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/1 linha\(s\) inválida\(s\) detectada\(s\)/i)).toBeTruthy();
  });

  test('ToastViewport renderiza sucesso/erro/alerta no topo direito com 5s, pausa no hover e botão fechar', () => {
    vi.useFakeTimers();
    try {
      expect(TOAST_DEFAULT_DURATION).toBe(5000);
      expect(inferToastType('Cartão salvo!')).toBe('success');
      expect(inferToastType('Erro ao salvar lançamento.')).toBe('error');
      expect(inferToastType('Recorrente desativada.')).toBe('warning');

      const onDismiss = vi.fn();
      render(
        <ToastViewport
          toasts={[
            { id: 1, message: 'Cartão salvo!', type: 'success', duration: 5000 },
            { id: 2, message: 'Falha na rede', type: 'error', duration: 5000 },
            { id: 3, message: 'Item desativado.', type: 'warning', duration: 5000 },
          ]}
          onDismiss={onDismiss}
        />
      );

      expect(screen.getByText('Sucesso')).toBeTruthy();
      expect(screen.getByText('Erro')).toBeTruthy();
      expect(screen.getByText('Alerta')).toBeTruthy();

      // Fecha manualmente antes dos 5s
      const closeBtns = screen.getAllByRole('button', { name: 'Fechar notificação' });
      fireEvent.click(closeBtns[0]);
      vi.advanceTimersByTime(250);
      expect(onDismiss).toHaveBeenCalledWith(1);

      // Auto-fecha os demais ao completar 5s + saída suave
      vi.advanceTimersByTime(5250);
      expect(onDismiss).toHaveBeenCalledWith(2);
      expect(onDismiss).toHaveBeenCalledWith(3);
    } finally {
      vi.useRealTimers();
    }
  });

  test('MonthPicker abre popover ao clicar no mês, troca ano e seleciona mês diretamente', async () => {
    const onChangeMes = vi.fn();
    const onSelectMes = vi.fn();

    render(
      <MonthPicker
        mes="2026-12"
        onChangeMes={onChangeMes}
        onSelectMes={onSelectMes}
      />
    );

    const trigger = screen.getByRole('button', { name: /Dezembro 2026/i });
    fireEvent.click(trigger);

    await waitFor(() => {
      expect(screen.getByRole('dialog', { name: 'Escolher mês e ano' })).toBeTruthy();
    });

    // Avança para 2027 e escolhe Julho
    fireEvent.click(screen.getByRole('button', { name: 'Próximo ano' }));
    expect(screen.getByText('2027')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Julho de 2027' }));

    expect(onSelectMes).toHaveBeenCalledWith('2027-07');
  });
});
