// Persistência do rascunho de Vários lançamentos no navegador/celular (Item 3)

export function getLoteDraftKey(mode = 'local') {
  return `financas_lote_draft_${mode || 'local'}_v1`;
}

export function saveLoteDraft(ui, { mode = 'local', storage = globalThis.localStorage } = {}) {
  if (!storage || !ui) return false;
  try {
    const payload = {
      etapa: ui.etapa === 2 ? 2 : 1,
      qtd: Number(ui.qtd) || 5,
      preencher: Boolean(ui.preencher),
      campos: [...(ui.campos instanceof Set ? ui.campos : Array.isArray(ui.campos) ? ui.campos : [])],
      modelo: { ...(ui.modelo || {}) },
      linhas: Array.isArray(ui.linhas)
        ? ui.linhas.map((l) => ({
            ...l,
            overrides: [...(l.overrides instanceof Set ? l.overrides : Array.isArray(l.overrides) ? l.overrides : [])],
          }))
        : [],
      updatedAt: new Date().toISOString(),
    };
    storage.setItem(getLoteDraftKey(mode), JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function loadLoteDraft({ mode = 'local', storage = globalThis.localStorage } = {}) {
  if (!storage) return null;
  try {
    const raw = storage.getItem(getLoteDraftKey(mode));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const linhasLimpas = Array.isArray(parsed.linhas)
      ? parsed.linhas
          .filter((l) => l && typeof l === 'object' && !Array.isArray(l))
          .slice(0, 50)
          .map((l) => ({
            ...l,
            overrides: new Set(Array.isArray(l.overrides) ? l.overrides : []),
          }))
      : [];
    const modeloLimpo = parsed.modelo && typeof parsed.modelo === 'object' && !Array.isArray(parsed.modelo)
      ? { ...parsed.modelo }
      : null;
    return {
      etapa: parsed.etapa === 2 && linhasLimpas.length > 0 ? 2 : 1,
      qtd: Number(parsed.qtd) >= 1 && Number(parsed.qtd) <= 50 ? Math.trunc(Number(parsed.qtd)) : 5,
      preencher: parsed.preencher !== false,
      campos: new Set(Array.isArray(parsed.campos) ? parsed.campos : ['tipo', 'data', 'categoria', 'status']),
      modelo: modeloLimpo,
      linhas: linhasLimpas,
      updatedAt: parsed.updatedAt || null,
    };
  } catch {
    return null;
  }
}

export function clearLoteDraft({ mode = 'local', storage = globalThis.localStorage } = {}) {
  if (!storage) return;
  try {
    storage.removeItem(getLoteDraftKey(mode));
  } catch {
    // ignora erro de storage
  }
}
