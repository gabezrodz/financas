import { escapeHtml } from './format.js';

export function formatPctBR(v) {
  return `${(Number.isFinite(v) ? v : 0).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
}

export function buildConicGradient(parts = []) {
  const nonZero = parts.filter((p) => (Number(p.pct) || 0) > 0);
  if (nonZero.length === 0) return 'var(--surface2)';
  let acc = 0;
  const stops = [];
  for (const p of nonZero) {
    const next = Math.min(100, acc + p.pct);
    const gap = Math.min(0.6, (next - acc) * 0.2);
    stops.push(`var(--surface) ${acc.toFixed(2)}% ${(acc + gap).toFixed(2)}%`);
    stops.push(`${p.cor} ${(acc + gap).toFixed(2)}% ${next.toFixed(2)}%`);
    acc = next;
  }
  return `conic-gradient(${stops.join(', ')})`;
}

export function renderDonut({ parts = [], centerLabel = '', centerValue = '', ariaLabel = '' }) {
  return `
    <div class="donut" role="img" aria-label="${escapeHtml(ariaLabel)}" style="background:${buildConicGradient(parts)};">
      <div class="donut-hole">
        <span class="muted" style="font-size:12px;">${escapeHtml(centerLabel)}</span>
        <strong class="num" style="font-size:20px;">${escapeHtml(centerValue)}</strong>
      </div>
    </div>
  `;
}
