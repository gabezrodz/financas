const brlFmt = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const brlShortFmt = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });

const MESES_LONGOS = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
] as const;
const MESES_CURTOS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'] as const;

export function formatBRL(valor: number | string | null | undefined): string {
  return brlFmt.format(Number(valor) || 0);
}

export function formatBRLShort(valor: number | string | null | undefined): string {
  return brlShortFmt.format(Math.round(Number(valor) || 0));
}

export function formatBRLInput(valor: number | string | null | undefined): string {
  return (Number(valor) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function formatDataBR(iso: string | null | undefined): string {
  if (!iso || iso.length < 10) return '';
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}

export function formatDataCompletaBR(iso: string | null | undefined): string {
  if (!iso || iso.length < 10) return '';
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
}

export function formatMesLabel(mes: string | null | undefined, curto = false): string {
  if (!mes || !/^\d{4}-\d{2}$/.test(mes)) return mes || '';
  const [ano, m] = mes.split('-').map(Number);
  const nome = (curto ? MESES_CURTOS : MESES_LONGOS)[m - 1] || '';
  return `${nome} ${ano}`;
}

export function shiftMes(mes: string, delta: number): string {
  const [ano, m] = mes.split('-').map(Number);
  const total = ano * 12 + (m - 1) + delta;
  const novoAno = Math.floor(total / 12);
  const novoMes = ((total % 12) + 12) % 12 + 1;
  return `${novoAno}-${String(novoMes).padStart(2, '0')}`;
}

export function currentMesISO(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function todayISO(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function escapeHtml(str: unknown): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
