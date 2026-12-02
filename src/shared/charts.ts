import { escapeHtml } from './format.ts';

export interface ChartPart {
  id?: string | number;
  nome: string;
  cor: string;
  pct: number;
  valor?: number;
}

export function formatPctBR(v: number): string {
  return `${(Number.isFinite(v) ? v : 0).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
}

export function buildConicGradient(parts: readonly ChartPart[] = []): string {
  const nonZero = parts.filter((p) => (Number(p.pct) || 0) > 0);
  if (nonZero.length === 0) return 'var(--sunken)';
  let acc = 0;
  const stops: string[] = [];
  for (const p of nonZero) {
    const next = Math.min(100, acc + p.pct);
    const gap = Math.min(0.6, (next - acc) * 0.2);
    stops.push(`var(--surface) ${acc.toFixed(2)}% ${(acc + gap).toFixed(2)}%`);
    stops.push(`${p.cor} ${(acc + gap).toFixed(2)}% ${next.toFixed(2)}%`);
    acc = next;
  }
  return `conic-gradient(${stops.join(', ')})`;
}

export interface RenderDonutOptions {
  parts?: readonly ChartPart[];
  centerLabel?: string;
  centerValue?: string;
  centerSub?: string;
  ariaLabel?: string;
  donutId?: string;
  selectedKey?: string | number | null;
}

export function renderDonut({
  parts = [],
  centerLabel = '',
  centerValue = '',
  centerSub = '',
  ariaLabel = '',
  donutId = '',
  selectedKey = null,
}: RenderDonutOptions): string {
  const r = 76;
  const C = 2 * Math.PI * r;
  const nonZero = parts.filter((p) => (Number(p.pct) || 0) > 0);
  const gap = nonZero.length > 1 ? 2.4 : 0;
  const hasActiveSelected =
    selectedKey !== null && nonZero.some((p) => String(p.id ?? p.nome ?? '') === String(selectedKey));

  let offset = 0;
  const slices = nonZero
    .map((p) => {
      const key = p.id ?? p.nome ?? '';
      const rawLen = (Math.min(100, Math.max(0, Number(p.pct) || 0)) / 100) * C;
      const segLen = Math.max(1, rawLen - gap);
      const dashOffset = -offset;
      offset += rawLen;

      const isSelected = hasActiveSelected && String(selectedKey) === String(key);
      const isDimmed = hasActiveSelected && String(selectedKey) !== String(key);
      const cls = `donut-slice${isSelected ? ' selected' : isDimmed ? ' dimmed' : ''}`;
      const sliceAria = `${p.nome}: ${formatPctBR(p.pct)}`;

      return `
      <circle
        class="${cls}"
        cx="100"
        cy="100"
        r="${r}"
        fill="none"
        stroke="${escapeHtml(p.cor)}"
        stroke-width="26"
        stroke-dasharray="${segLen.toFixed(2)} ${(C - segLen).toFixed(2)}"
        stroke-dashoffset="${dashOffset.toFixed(2)}"
        data-donut-id="${escapeHtml(donutId)}"
        data-donut-slice="${escapeHtml(String(key))}"
        role="button"
        tabindex="0"
        aria-pressed="${isSelected}"
        aria-label="${escapeHtml(sliceAria)}"
      />
    `;
    })
    .join('');

  return `
    <div class="donut">
      <svg class="donut-svg" viewBox="0 0 200 200" role="group" aria-label="${escapeHtml(ariaLabel)}">
        <circle cx="100" cy="100" r="${r}" fill="none" stroke="var(--sunken)" stroke-width="26" />
        <g transform="rotate(-90 100 100)">
          ${slices}
        </g>
      </svg>
      <div class="donut-hole" style="pointer-events:none;">
        <span class="muted" style="font-size:11.5px;max-width:108px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(centerLabel)}</span>
        <strong class="num" style="font-size:18px;line-height:1.15;">${escapeHtml(centerValue)}</strong>
        ${centerSub ? `<span class="small mut num">${escapeHtml(centerSub)}</span>` : ''}
      </div>
    </div>
  `;
}

export interface RenderStackedBarOptions {
  parts?: readonly ChartPart[];
  summaryLabel?: string;
  summaryValue?: string;
  summarySub?: string;
  ariaLabel?: string;
  barId?: string;
  selectedKey?: string | number | null;
}

export function renderStackedBar({
  parts = [],
  summaryLabel = '',
  summaryValue = '',
  summarySub = '',
  ariaLabel = '',
  barId = '',
  selectedKey = null,
}: RenderStackedBarOptions): string {
  const nonZero = parts.filter((p) => (Number(p.pct) || 0) > 0);
  const hasActiveSelected =
    selectedKey !== null && nonZero.some((p) => String(p.id ?? p.nome ?? '') === String(selectedKey));

  const segments = nonZero
    .map((p) => {
      const key = p.id ?? p.nome ?? '';
      const pct = Math.min(100, Math.max(0, Number(p.pct) || 0));
      const isSelected = hasActiveSelected && String(selectedKey) === String(key);
      const isDimmed = hasActiveSelected && String(selectedKey) !== String(key);
      const cls = `stacked-seg${isSelected ? ' selected' : isDimmed ? ' dimmed' : ''}`;
      const segLabel = `${p.nome}: ${formatPctBR(pct)}`;

      return `
      <button
        type="button"
        class="${cls}"
        style="flex:${pct.toFixed(3)} 0 0;background:${escapeHtml(p.cor)};"
        data-stack-id="${escapeHtml(barId)}"
        data-stack-seg="${escapeHtml(String(key))}"
        aria-pressed="${isSelected}"
        aria-label="${escapeHtml(segLabel)}"
        data-tooltip="${escapeHtml(segLabel)}"
      ></button>
    `;
    })
    .join('');

  return `
    <div class="stacked-dist">
      <div class="stacked-head">
        <span class="muted">${escapeHtml(summaryLabel)}</span>
        <div class="stacked-val-row">
          <strong class="big-num">${escapeHtml(summaryValue)}</strong>
          ${summarySub ? `<span class="badge num">${escapeHtml(summarySub)}</span>` : ''}
        </div>
      </div>
      <div class="stacked-track" role="group" aria-label="${escapeHtml(ariaLabel)}">
        ${segments || '<span class="stacked-empty"></span>'}
      </div>
    </div>
  `;
}
