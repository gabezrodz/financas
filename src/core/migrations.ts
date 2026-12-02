import {
  SHEET_NAMES,
  TIPOS_INVESTIMENTO,
  RESERVA_NOME,
  RESERVA_PADRAO,
  type AppState,
  type Categoria,
  type ConfigRow,
  type Meta,
  type SheetName,
  type TipoInvestimento,
} from './schema.ts';

function normName(str: unknown): string {
  return String(str || '').trim().toLowerCase();
}

export function calcularAbasFaltantes(existingTitles: readonly string[] = []): SheetName[] {
  const existing = new Set(existingTitles.map((t) => String(t || '').trim()));
  return SHEET_NAMES.filter((name) => !existing.has(name));
}

function getReservaIdealFromConfig(configRows: readonly ConfigRow[] = []): number {
  const row = configRows.find((r) => r.chave === 'reserva_ideal');
  const val = Number(row?.valor);
  return Number.isFinite(val) && val > 0 ? val : RESERVA_PADRAO.ideal;
}

export interface MigrationResult {
  state: AppState;
  changedSheets: SheetName[];
}

export function migrarEstadoV1ParaV2(inputState: Partial<Record<SheetName, unknown[]>> = {}): MigrationResult {
  const state = {} as Record<SheetName, unknown[]>;
  for (const name of SHEET_NAMES) {
    state[name] = Array.isArray(inputState[name]) ? structuredClone(inputState[name]) : [];
  }
  const typedState = state as unknown as AppState;

  const changedSheets: SheetName[] = [];
  const beforeCats = JSON.stringify(typedState.Categorias);
  const beforeMetas = JSON.stringify(typedState.Metas);

  // Normaliza categorias existentes (colunas aditivas tipo_investimento e obrigatoria)
  typedState.Categorias = typedState.Categorias.map((c): Categoria => {
    const isLib = c.tipo === 'saida' && c.grupo === 'Liberdade financeira';
    const isReserva = isLib && normName(c.categoria) === normName(RESERVA_NOME);
    const tipoInv: TipoInvestimento | '' = isReserva
      ? 'reserva'
      : isLib
        ? ((TIPOS_INVESTIMENTO as readonly string[]).includes(c.tipo_investimento)
            ? (c.tipo_investimento as TipoInvestimento)
            : 'outros')
        : '';
    return {
      ...c,
      ativa: isReserva ? true : c.ativa !== false,
      tipo_investimento: tipoInv,
      obrigatoria: isReserva ? true : Boolean(c.obrigatoria),
    };
  });

  // Garante categoria obrigatória Reserva de emergência em Liberdade financeira
  const hasCatReserva = typedState.Categorias.some(
    (c) => c.tipo === 'saida' && c.grupo === 'Liberdade financeira' && normName(c.categoria) === normName(RESERVA_NOME)
  );
  if (!hasCatReserva) {
    const maxOrdem = typedState.Categorias.reduce((acc, c) => Math.max(acc, Number(c.ordem) || 0), 0);
    typedState.Categorias.push({
      tipo: 'saida',
      grupo: 'Liberdade financeira',
      categoria: RESERVA_NOME,
      ordem: maxOrdem + 1,
      ativa: true,
      tipo_investimento: 'reserva',
      obrigatoria: true,
    });
  }

  // Normaliza metas existentes (colunas aditivas categoria e obrigatoria) preservando valor_alvo existente
  let hasMetaReserva = false;
  typedState.Metas = typedState.Metas.map((m): Meta => {
    const isReserva = normName(m.nome) === normName(RESERVA_NOME);
    if (isReserva) hasMetaReserva = true;
    return {
      ...m,
      ativa: isReserva ? true : m.ativa !== false,
      categoria: isReserva ? RESERVA_NOME : String(m.categoria || ''),
      obrigatoria: isReserva ? true : Boolean(m.obrigatoria),
    };
  });

  if (!hasMetaReserva) {
    const ideal = getReservaIdealFromConfig(typedState.Config);
    typedState.Metas.unshift({
      id: 'meta-reserva-obrigatoria',
      nome: RESERVA_NOME,
      valor_alvo: ideal,
      prazo: '',
      valor_atual: 0,
      ativa: true,
      categoria: RESERVA_NOME,
      obrigatoria: true,
    });
  }

  if (JSON.stringify(typedState.Categorias) !== beforeCats) changedSheets.push('Categorias');
  if (JSON.stringify(typedState.Metas) !== beforeMetas) changedSheets.push('Metas');

  return { state: typedState, changedSheets };
}
