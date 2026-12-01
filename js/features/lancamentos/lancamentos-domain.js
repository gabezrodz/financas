import { TIPOS, FORMAS_PAGAMENTO, STATUS_LANCAMENTO, GRUPO_NOMES } from '../../core/schema.js';

export function roundMoney(valor) {
  return Math.round((Number(valor) + Number.EPSILON) * 100) / 100;
}

export function parseValorBRL(input, { allowZero = false } = {}) {
  let num;
  if (typeof input === 'number') {
    num = input;
  } else if (typeof input === 'string') {
    const clean = input.trim().replace(/^R\$\s*/i, '').replace(/\s+/g, '');
    if (!clean) throw new Error('Valor obrigatório.');
    // Rejeita formato misto americano "1,234.56" (ponto após vírgula)
    if (clean.includes(',') && clean.includes('.') && clean.lastIndexOf('.') > clean.lastIndexOf(',')) {
      throw new Error(`Valor inválido: "${input}". Use vírgula para centavos (ex.: 1.234,56).`);
    }
    const normalized = clean.includes(',')
      ? clean.replace(/\./g, '').replace(',', '.')
      : clean.replace(/\.(?=\d{3}(?:\.|$))/g, '');
    if (!/^-?\d+(?:\.\d+)?$/.test(normalized)) {
      throw new Error(`Valor inválido: "${input}".`);
    }
    num = Number(normalized);
  } else {
    throw new Error('Valor inválido.');
  }

  if (!Number.isFinite(num)) throw new Error('Valor inválido.');
  const rounded = roundMoney(num);
  if (allowZero ? rounded < 0 : rounded <= 0) {
    throw new Error(allowZero ? 'Valor não pode ser negativo.' : 'Valor deve ser maior que zero.');
  }
  return rounded;
}

export function mesDeData(isoDate) {
  if (typeof isoDate !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(isoDate)) {
    throw new Error(`Data inválida: "${isoDate}". Use AAAA-MM-DD.`);
  }
  return isoDate.slice(0, 7);
}

function normalizeSearch(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function createLancamento(input, { id, now = new Date().toISOString() } = {}) {
  if (!id) throw new Error('id é obrigatório.');
  const data = String(input?.data || '').slice(0, 10);
  mesDeData(data);

  const tipo = input?.tipo;
  if (!TIPOS.includes(tipo)) throw new Error(`Tipo inválido: "${tipo}".`);

  const valor = parseValorBRL(input?.valor);
  const descricao = String(input?.descricao || '').trim();
  const status = input?.status || 'realizado';
  if (!STATUS_LANCAMENTO.includes(status)) throw new Error(`Status inválido: "${status}".`);

  const isSaida = tipo === 'saida';
  let forma_pagamento = '';
  let cartao_id = '';
  let grupo = '';

  if (isSaida) {
    forma_pagamento = input?.forma_pagamento || 'pix_dinheiro';
    if (!FORMAS_PAGAMENTO.includes(forma_pagamento)) {
      throw new Error(`Forma de pagamento inválida: "${forma_pagamento}".`);
    }
    if (forma_pagamento === 'cartao') {
      cartao_id = String(input?.cartao_id || '').trim();
      if (!cartao_id) throw new Error('Selecione um cartão para pagamento no cartão.');
    }
    grupo = input?.grupo || '';
    if (!GRUPO_NOMES.includes(grupo)) throw new Error(`Grupo inválido: "${grupo}".`);
  }

  return {
    id: String(id),
    data,
    tipo,
    valor,
    descricao,
    forma_pagamento,
    cartao_id,
    grupo,
    categoria: String(input?.categoria || '').trim(),
    status,
    recorrencia_id: String(input?.recorrencia_id || '').trim(),
    parcela: String(input?.parcela || '').trim(),
    conta_id: String(input?.conta_id || '').trim(),
    criado_em: input?.criado_em || now,
  };
}

export function confirmarPrevisto(lancamento, valorReal) {
  const valor = valorReal !== undefined && valorReal !== null && valorReal !== ''
    ? parseValorBRL(valorReal)
    : parseValorBRL(lancamento.valor);
  return { ...lancamento, valor, status: 'realizado' };
}

export function dispensarLancamento(lancamento) {
  if (lancamento?.recorrencia_id && lancamento?.status === 'previsto') {
    return { ...lancamento, status: 'dispensado' };
  }
  return null;
}

export function filterLancamentos(lista, filtros = {}) {
  const {
    mes,
    tipo,
    grupo,
    categoria,
    forma_pagamento,
    cartao_id,
    status,
    busca,
    incluirDispensados = false,
  } = filtros;
  const query = busca ? normalizeSearch(busca.trim()) : '';

  return (lista || []).filter((item) => {
    if (!incluirDispensados && item.status === 'dispensado') return false;
    if (mes && (!item.data || item.data.slice(0, 7) !== mes)) return false;
    if (tipo && item.tipo !== tipo) return false;
    if (grupo && item.grupo !== grupo) return false;
    if (categoria && item.categoria !== categoria) return false;
    if (forma_pagamento && item.forma_pagamento !== forma_pagamento) return false;
    if (cartao_id && item.cartao_id !== cartao_id) return false;
    if (status && item.status !== status) return false;
    if (query) {
      const hay = normalizeSearch(`${item.descricao} ${item.categoria} ${item.grupo}`);
      if (!hay.includes(query)) return false;
    }
    return true;
  });
}

export function getCategoriasParaFiltro(categorias = [], { tipo = '', grupo = '' } = {}) {
  return (categorias || [])
    .filter((c) => {
      if (c.ativa === false) return false;
      if (!c.categoria) return false;
      if (tipo && c.tipo !== tipo) return false;
      if (grupo) {
        if (c.tipo !== 'saida' || c.grupo !== grupo) return false;
      }
      return true;
    })
    .slice()
    .sort((a, b) => (Number(a.ordem) || 0) - (Number(b.ordem) || 0));
}
