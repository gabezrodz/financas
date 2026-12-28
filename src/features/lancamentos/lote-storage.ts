// Persistência do rascunho de Vários lançamentos no navegador/celular
import type { StorageLike } from '../../core/ports/storage-adapter.ts';
import type { LoteLinha, LoteModelo } from './lote-domain.ts';

const LOTE_CAMPOS_VERSION = 2;
const DEFAULT_RESTORE_CAMPOS = [
  'tipo',
  'data',
  'grupo',
  'categoria',
  'forma_pagamento',
  'cartao_id',
  'status',
] as const;

export interface LoteDraftState {
  etapa: 1 | 2;
  qtd: number;
  preencher: boolean;
  campos: Set<string>;
  modelo: LoteModelo | null;
  linhas: LoteLinha[];
  updatedAt?: string | null;
  migratedCampos?: boolean;
}

export function getLoteDraftKey(mode = 'local'): string {
  return `financas_lote_draft_${mode || 'local'}_v1`;
}

export function saveLoteDraft(
  ui: Partial<LoteDraftState> | null | undefined,
  { mode = 'local', storage = globalThis.localStorage }: { mode?: string; storage?: StorageLike | null } = {}
): boolean {
  if (!storage || !ui) return false;
  try {
    const payload = {
      camposVersion: LOTE_CAMPOS_VERSION,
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

export function loadLoteDraft({
  mode = 'local',
  storage = globalThis.localStorage,
}: { mode?: string; storage?: StorageLike | null } = {}): LoteDraftState | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(getLoteDraftKey(mode));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return null;
    const linhasLimpas = Array.isArray(parsed.linhas)
      ? parsed.linhas
          .filter((l): l is Record<string, unknown> => Boolean(l && typeof l === 'object' && !Array.isArray(l)))
          .slice(0, 50)
          .map((l) => {
            const rawTotal = Number(l.total_parcelas);
            const total_parcelas =
              Number.isFinite(rawTotal) && rawTotal >= 2 && rawTotal <= 60 ? Math.trunc(rawTotal) : 2;
            const rawIni = Number(l.parcela_inicial);
            const parcela_inicial =
              Number.isFinite(rawIni) && rawIni >= 1 && rawIni <= total_parcelas ? Math.trunc(rawIni) : 1;
            const tipo = l.tipo === 'entrada' ? 'entrada' : 'saida';
            return {
              ...(l as unknown as LoteLinha),
              parcelado: tipo === 'saida' ? Boolean(l.parcelado) : false,
              valor_modo: l.valor_modo === 'total' ? ('total' as const) : ('parcela' as const),
              total_parcelas,
              parcela_inicial,
              overrides: new Set<string>(Array.isArray(l.overrides) ? (l.overrides as string[]) : []),
            };
          })
      : [];
    const modeloLimpo =
      parsed.modelo && typeof parsed.modelo === 'object' && !Array.isArray(parsed.modelo)
        ? ({ ...(parsed.modelo as LoteModelo) })
        : null;
    const isLegacyCampos = Number(parsed.camposVersion) < LOTE_CAMPOS_VERSION || parsed.camposVersion === undefined;
    const campos = new Set<string>(
      Array.isArray(parsed.campos) ? (parsed.campos as string[]) : [...DEFAULT_RESTORE_CAMPOS]
    );
    let migratedCampos = false;
    if (isLegacyCampos && Array.isArray(parsed.campos)) {
      for (const key of ['grupo', 'forma_pagamento', 'cartao_id']) {
        if (!campos.has(key)) {
          campos.add(key);
          migratedCampos = true;
        }
      }
    }
    return {
      etapa: parsed.etapa === 2 && linhasLimpas.length > 0 ? 2 : 1,
      qtd: Number(parsed.qtd) >= 1 && Number(parsed.qtd) <= 50 ? Math.trunc(Number(parsed.qtd)) : 5,
      preencher: parsed.preencher !== false,
      campos,
      modelo: modeloLimpo,
      linhas: linhasLimpas,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null,
      migratedCampos,
    };
  } catch {
    return null;
  }
}

export function clearLoteDraft({
  mode = 'local',
  storage = globalThis.localStorage,
}: { mode?: string; storage?: StorageLike | null } = {}): void {
  if (!storage) return;
  try {
    storage.removeItem(getLoteDraftKey(mode));
  } catch {
    // ignora erro de storage
  }
}
