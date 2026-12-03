// @vitest-environment jsdom
import { describe, test, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import {
  formatMoneyBlur,
  sanitizeIntInput,
  sanitizeMoneyInput,
  validateDateField,
  validateIntRangeField,
  validateMoneyField,
} from '../src/shared/validation.ts';
import { AppProvider } from '../src/app/AppProvider.tsx';
import { NovoLancamentoView } from '../src/features/lancamentos/NovoLancamentoView.tsx';
import { createLocalAdapter } from '../src/core/adapters/local-adapter.ts';
import { createDataService } from '../src/core/data-service.ts';

afterEach(() => {
  cleanup();
});

function makeTestData() {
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
  return createDataService(createLocalAdapter({ storage: fakeStorage, seedDemo: true }), {
    cacheStorage: fakeStorage,
  });
}

describe('Validação e sanitização de campos', () => {
  test('sanitizeMoneyInput bloqueia letras, símbolos e formatos inválidos', () => {
    expect(sanitizeMoneyInput('326m5')).toBe('3265');
    expect(sanitizeMoneyInput('abc')).toBe('');
    expect(sanitizeMoneyInput('R$ 1.250,90')).toBe('1.250,90');
    expect(sanitizeMoneyInput('326,509')).toBe('326,50');
    expect(sanitizeMoneyInput('326,,5')).toBe('326,5');
    expect(sanitizeMoneyInput('326,5.9')).toBe('326,59');
    expect(sanitizeMoneyInput(',75')).toBe('0,75');
    expect(sanitizeMoneyInput('..12..34')).toBe('12.34');
  });

  test('sanitizeIntInput mantém apenas dígitos limitados', () => {
    expect(sanitizeIntInput('12a3', 3)).toBe('123');
    expect(sanitizeIntInput('12345', 3)).toBe('123');
  });

  test('formatMoneyBlur formata valores válidos para BRL e preserva vazios', () => {
    expect(formatMoneyBlur('326,5')).toBe('326,50');
    expect(formatMoneyBlur('1400')).toBe('1.400,00');
    expect(formatMoneyBlur('')).toBe('');
  });

  test('validateMoneyField, validateDateField e validateIntRangeField detectam erros', () => {
    expect(validateMoneyField('')).toContain('Informe');
    expect(validateMoneyField('0')).toContain('maior que zero');
    expect(validateMoneyField('0', { allowZero: true })).toBeNull();
    expect(validateMoneyField('326,50')).toBeNull();

    expect(validateDateField('')).toBeTruthy();
    expect(validateDateField('2026-02-31')).toContain('inexistente');
    expect(validateDateField('2026-12-05')).toBeNull();

    expect(validateIntRangeField('1', { min: 2, max: 120, label: 'Total de parcelas' })).toContain('2 e 120');
    expect(validateIntRangeField('10', { min: 2, max: 120, label: 'Total de parcelas' })).toBeNull();
  });

  test('NovoLancamentoView sanitiza Valor (R$), formata ao sair e exibe erros inline ao enviar inválido', async () => {
    const data = makeTestData();
    render(
      <AppProvider initialData={data} initialMode="test">
        <NovoLancamentoView />
      </AppProvider>
    );

    const valorInput = (await waitFor(() => screen.getByLabelText(/Valor \(R\$\)/i))) as HTMLInputElement;

    // 1) Enviar vazio mostra erro inline e marca aria-invalid
    fireEvent.click(screen.getByRole('button', { name: /Salvar lançamento/i }));
    await waitFor(() => {
      expect(valorInput.getAttribute('aria-invalid')).toBe('true');
      expect(screen.getByText(/Informe o valor/i)).toBeTruthy();
    });

    // 2) Digitar "326m5" descarta a letra "m" imediatamente e blur formata
    fireEvent.change(valorInput, { target: { value: '326m5' } });
    expect(valorInput.value).toBe('3265');
    fireEvent.blur(valorInput);
    expect(valorInput.value).toBe('3.265,00');
    expect(valorInput.getAttribute('aria-invalid')).toBeNull();

    // 3) Ativar recorrência temporária com 1 parcela exibe erro inline e bloqueia envio
    const repetirSwitch = screen.getByRole('switch', { name: /Repetir todo mês/i });
    fireEvent.click(repetirSwitch);
    const parcelasInput = (await waitFor(() => screen.getByLabelText(/Total de parcelas/i))) as HTMLInputElement;
    fireEvent.change(parcelasInput, { target: { value: '1a' } });
    expect(parcelasInput.value).toBe('1');

    fireEvent.click(screen.getByRole('button', { name: /Salvar recorrente/i }));
    await waitFor(() => {
      expect(parcelasInput.getAttribute('aria-invalid')).toBe('true');
      expect(screen.getByText(/Total de parcelas deve ficar entre 2 e 120/i)).toBeTruthy();
    });
  });
});
