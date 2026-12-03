import { parseValorBRL } from '../features/lancamentos/lancamentos-domain.ts';
import { formatBRLInput } from './format.ts';

/**
 * Sanitiza entrada monetária em BRL enquanto o usuário digita ou cola:
 * - Remove letras e símbolos (ex.: "326m5" -> "3265", "R$ 1.250,90" -> "1.250,90").
 * - Permite apenas dígitos, separadores de milhar "." e uma única vírgula "," com até 2 casas decimais.
 * - Impede formatos mistos inválidos (como ponto depois da vírgula).
 */
export function sanitizeMoneyInput(raw: string): string {
  const onlyAllowed = String(raw || '').replace(/[^0-9.,]/g, '');
  if (!onlyAllowed) return '';

  const commaIdx = onlyAllowed.indexOf(',');
  if (commaIdx >= 0) {
    let intPart = onlyAllowed.slice(0, commaIdx).replace(/\.{2,}/g, '.').replace(/^\.+/, '');
    if (!intPart) intPart = '0';
    const decPart = onlyAllowed.slice(commaIdx + 1).replace(/[.,]/g, '').slice(0, 2);
    return `${intPart},${decPart}`;
  }

  // Sem vírgula: permite dígitos e pontos (milhar ou decimal simples), evitando pontos duplicados ou no início
  return onlyAllowed.replace(/\.{2,}/g, '.').replace(/^\.+/, '');
}

/** Sanitiza entrada inteira positiva (ex.: parcelas, dia do mês). */
export function sanitizeIntInput(raw: string, maxLen = 4): string {
  return String(raw || '').replace(/\D+/g, '').slice(0, maxLen);
}

/** Formata o campo monetário ao perder foco (ex.: "326,5" -> "326,50") quando for um valor válido. */
export function formatMoneyBlur(raw: string, { allowZero = false }: { allowZero?: boolean } = {}): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  try {
    const val = parseValorBRL(trimmed, { allowZero });
    return formatBRLInput(val);
  } catch {
    return trimmed;
  }
}

export function validateMoneyField(
  raw: string,
  { allowZero = false, label = 'Valor' }: { allowZero?: boolean; label?: string } = {}
): string | null {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return `Informe o ${label.toLowerCase()}.`;
  try {
    parseValorBRL(trimmed, { allowZero });
    return null;
  } catch (err) {
    return err instanceof Error ? err.message : `${label} inválido.`;
  }
}

export function validateDateField(raw: string): string | null {
  const str = String(raw || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return 'Informe uma data válida.';
  }
  const [y, m, d] = str.split('-').map(Number);
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) {
    return 'Informe uma data válida.';
  }
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    return 'Data inexistente no calendário.';
  }
  return null;
}

export function validateIntRangeField(
  raw: string,
  { min, max, label }: { min: number; max: number; label: string }
): string | null {
  const trimmed = String(raw || '').trim();
  if (!trimmed || !/^\d+$/.test(trimmed)) {
    return `${label} deve ser um número inteiro entre ${min} e ${max}.`;
  }
  const n = Number(trimmed);
  if (n < min || n > max) {
    return `${label} deve ficar entre ${min} e ${max}.`;
  }
  return null;
}
