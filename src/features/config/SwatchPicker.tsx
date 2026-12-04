import { CORES_CARTOES_SUGERIDAS } from '../../core/schema.ts';

export function SwatchPicker({
  value,
  onChange,
  customId,
}: {
  value: string;
  onChange: (hex: string) => void;
  customId?: string;
}) {
  const cur = String(value || '#EC7000').toLowerCase();
  const isPreset = CORES_CARTOES_SUGERIDAS.some((c) => c.hex.toLowerCase() === cur);
  return (
    <div className="swatches" role="group" aria-label="Escolher cor do cartão">
      {CORES_CARTOES_SUGERIDAS.map((cor) => (
        <button
          key={cor.hex}
          type="button"
          className="swatch"
          style={{ background: cor.hex }}
          aria-pressed={cur === cor.hex.toLowerCase()}
          aria-label={cor.nome}
          title={cor.nome}
          onClick={() => onChange(cor.hex)}
        />
      ))}
      <label
        className="swatch custom"
        title="Escolher outra cor"
        aria-label="Escolher cor personalizada"
        style={!isPreset ? { boxShadow: '0 0 0 2px var(--surface),0 0 0 4px var(--ink)' } : undefined}
      >
        <span>+</span>
        <input
          type="color"
          id={customId}
          value={value || '#EC7000'}
          aria-label="Cor personalizada"
          onChange={(e) => onChange(e.target.value)}
        />
      </label>
    </div>
  );
}
