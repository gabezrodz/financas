import {
  SHEET_NAMES,
  TIPOS_INVESTIMENTO,
  RESERVA_NOME,
  RESERVA_PADRAO,
} from './schema.js';

function normName(str) {
  return String(str || '').trim().toLowerCase();
}

export function calcularAbasFaltantes(existingTitles = []) {
  const existing = new Set(existingTitles.map((t) => String(t || '').trim()));
  return SHEET_NAMES.filter((name) => !existing.has(name));
}

function getReservaIdealFromConfig(configRows = []) {
  const row = configRows.find((r) => r.chave === 'reserva_ideal');
  const val = Number(row?.valor);
  return Number.isFinite(val) && val > 0 ? val : RESERVA_PADRAO.ideal;
}

export function migrarEstadoV1ParaV2(inputState = {}) {
  const state = {};
  for (const name of SHEET_NAMES) {
    state[name] = Array.isArray(inputState[name]) ? structuredClone(inputState[name]) : [];
  }

  const changedSheets = [];
  const beforeCats = JSON.stringify(state.Categorias);
  const beforeMetas = JSON.stringify(state.Metas);

  // Normaliza categorias existentes (colunas aditivas tipo_investimento e obrigatoria)
  state.Categorias = state.Categorias.map((c) => {
    const isLib = c.tipo === 'saida' && c.grupo === 'Liberdade financeira';
    const isReserva = isLib && normName(c.categoria) === normName(RESERVA_NOME);
    const tipoInv = isReserva
      ? 'reserva'
      : isLib
        ? (TIPOS_INVESTIMENTO.includes(c.tipo_investimento) ? c.tipo_investimento : 'outros')
        : '';
    return {
      ...c,
      ativa: isReserva ? true : c.ativa !== false,
      tipo_investimento: tipoInv,
      obrigatoria: isReserva ? true : Boolean(c.obrigatoria),
    };
  });

  // Garante categoria obrigatória Reserva de emergência em Liberdade financeira
  const hasCatReserva = state.Categorias.some(
    (c) => c.tipo === 'saida' && c.grupo === 'Liberdade financeira' && normName(c.categoria) === normName(RESERVA_NOME)
  );
  if (!hasCatReserva) {
    const maxOrdem = state.Categorias.reduce((acc, c) => Math.max(acc, Number(c.ordem) || 0), 0);
    state.Categorias.push({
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
  state.Metas = state.Metas.map((m) => {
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
    const ideal = getReservaIdealFromConfig(state.Config);
    state.Metas.unshift({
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

  if (JSON.stringify(state.Categorias) !== beforeCats) changedSheets.push('Categorias');
  if (JSON.stringify(state.Metas) !== beforeMetas) changedSheets.push('Metas');

  return { state, changedSheets };
}
