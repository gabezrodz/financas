import { formatPctBR, type ChartPart } from '../charts.ts';

export interface StackedBarProps {
  parts: readonly ChartPart[];
  summaryLabel?: string;
  summaryValue?: string;
  summarySub?: string;
  ariaLabel?: string;
  barId?: string;
  selectedKey?: string | number | null;
  onSelect?: (key: string) => void;
}

export function StackedBar({
  parts,
  summaryLabel = '',
  summaryValue = '',
  summarySub = '',
  ariaLabel = '',
  barId = '',
  selectedKey = null,
  onSelect,
}: StackedBarProps) {
  const nonZero = parts.filter((p) => (Number(p.pct) || 0) > 0);
  const hasActiveSelected =
    selectedKey !== null && nonZero.some((p) => String(p.id ?? p.nome ?? '') === String(selectedKey));

  return (
    <div className="stacked-dist">
      <div className="stacked-head">
        <span className="muted">{summaryLabel}</span>
        <div className="stacked-val-row">
          <strong className="big-num">{summaryValue}</strong>
          {summarySub ? <span className="badge num">{summarySub}</span> : null}
        </div>
      </div>
      <div className="stacked-track" role="group" aria-label={ariaLabel}>
        {nonZero.length === 0 ? (
          <span className="stacked-empty" />
        ) : (
          nonZero.map((p) => {
            const key = String(p.id ?? p.nome ?? '');
            const pct = Math.min(100, Math.max(0, Number(p.pct) || 0));
            const isSelected = hasActiveSelected && String(selectedKey) === key;
            const isDimmed = hasActiveSelected && String(selectedKey) !== key;
            const cls = `stacked-seg${isSelected ? ' selected' : isDimmed ? ' dimmed' : ''}`;
            const segLabel = `${p.nome}: ${formatPctBR(pct)}`;

            return (
              <button
                key={key}
                type="button"
                className={cls}
                style={{ flex: `${pct.toFixed(3)} 0 0`, background: p.cor }}
                data-stack-id={barId}
                data-stack-seg={key}
                aria-pressed={isSelected}
                aria-label={segLabel}
                data-tooltip={segLabel}
                onClick={() => onSelect?.(key)}
              />
            );
          })
        )}
      </div>
    </div>
  );
}
