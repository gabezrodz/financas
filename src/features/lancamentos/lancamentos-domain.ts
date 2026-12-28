import {
  TIPOS,
  FORMAS_PAGAMENTO,
  STATUS_LANCAMENTO,
  GRUPO_NOMES,
  type Categoria,
  type FormaPagamento,
  type Lancamento,
  type StatusLancamento,
  type TipoLancamento,
} from '../../core/schema.ts';

export function roundMoney(valor: number | string | null | undefined): number {
  return Math.round((Number(valor) + Number.EPSILON) * 100) / 100;
}

export function parseValorBRL(input: unknown, { allowZero = false }: { allowZero?: boolean } = {}): number {
  let num: number;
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

export function mesDeData(isoDate: unknown): string {
  if (typeof isoDate !== 'string') {
    throw new Error(`Data inválida: "${String(isoDate)}". Use AAAA-MM-DD.`);
  }
  const str = isoDate.trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:$|[T\s])/.exec(str);
  if (!m) {
    throw new Error(`Data inválida: "${String(isoDate)}". Use AAAA-MM-DD.`);
  }
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) {
    throw new Error(`Data inválida: "${String(isoDate)}". Use AAAA-MM-DD.`);
  }
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) {
    throw new Error(`Data inexistente no calendário: "${String(isoDate)}".`);
  }
  return `${m[1]}-${m[2]}`;
}

function normalizeSearch(text: unknown): string {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export interface LancamentoInput {
  id?: string;
  data?: string;
  tipo?: TipoLancamento | string;
  valor?: number | string;
  descricao?: string;
  forma_pagamento?: FormaPagamento | '' | string;
  cartao_id?: string;
  grupo?: string;
  categoria?: string;
  status?: StatusLancamento | string;
  recorrencia_id?: string;
  parcela?: string;
  conta_id?: string;
  criado_em?: string;
}

export function createLancamento(
  input: LancamentoInput | null | undefined,
  { id, now = new Date().toISOString() }: { id?: string; now?: string } = {}
): Lancamento {
  if (!id) throw new Error('id é obrigatório.');
  const data = String(input?.data || '').slice(0, 10);
  mesDeData(data);

  const tipo = input?.tipo as TipoLancamento;
  if (!(TIPOS as readonly string[]).includes(tipo)) throw new Error(`Tipo inválido: "${String(tipo)}".`);

  const valor = parseValorBRL(input?.valor);
  const descricao = String(input?.descricao || '').trim();
  const status = (input?.status || 'realizado') as StatusLancamento;
  if (!(STATUS_LANCAMENTO as readonly string[]).includes(status)) throw new Error(`Status inválido: "${String(status)}".`);

  const isSaida = tipo === 'saida';
  let forma_pagamento: FormaPagamento | '' = '';
  let cartao_id = '';
  let grupo = '';

  if (isSaida) {
    const rawForma = (input?.forma_pagamento || 'pix_dinheiro') as FormaPagamento;
    if (!(FORMAS_PAGAMENTO as readonly string[]).includes(rawForma)) {
      throw new Error(`Forma de pagamento inválida: "${String(rawForma)}".`);
    }
    forma_pagamento = rawForma;
    if (forma_pagamento === 'cartao') {
      cartao_id = String(input?.cartao_id || '').trim();
      if (!cartao_id) throw new Error('Selecione um cartão para pagamento no cartão.');
    }
    grupo = input?.grupo || '';
    if (!(GRUPO_NOMES as readonly string[]).includes(grupo)) throw new Error(`Grupo inválido: "${grupo}".`);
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

export function confirmarPrevisto(lancamento: Lancamento, valorReal?: number | string | null): Lancamento {
  const valor = valorReal !== undefined && valorReal !== null && valorReal !== ''
    ? parseValorBRL(valorReal)
    : parseValorBRL(lancamento.valor);
  return { ...lancamento, valor, status: 'realizado' };
}

export function dispensarLancamento(lancamento: Lancamento | null | undefined): Lancamento | null {
  if (lancamento?.recorrencia_id && lancamento?.status === 'previsto') {
    return { ...lancamento, status: 'dispensado' };
  }
  return null;
}

export interface LancamentoFiltros {
  mes?: string;
  tipo?: string;
  grupo?: string;
  categoria?: string;
  forma_pagamento?: string;
  cartao_id?: string;
  status?: string;
  busca?: string;
  incluirDispensados?: boolean;
}

export function filterLancamentos(lista: readonly Lancamento[] | null | undefined, filtros: LancamentoFiltros = {}): Lancamento[] {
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

export type LancamentoSortKey =
  | 'data_desc'
  | 'data_asc'
  | 'valor_desc'
  | 'valor_asc'
  | 'descricao_asc'
  | 'descricao_desc'
  | 'categoria_asc'
  | 'categoria_desc';

export function sortLancamentos(
  lista: readonly Lancamento[] | null | undefined,
  sortBy: LancamentoSortKey = 'data_desc'
): Lancamento[] {
  const items = (lista || []).slice();
  return items.sort((a, b) => {
    switch (sortBy) {
      case 'data_asc': {
        const d = String(a.data || '').localeCompare(String(b.data || ''));
        if (d !== 0) return d;
        const c = String(a.criado_em || '').localeCompare(String(b.criado_em || ''));
        if (c !== 0) return c;
        return (Number(b.valor) || 0) - (Number(a.valor) || 0) || String(a.id).localeCompare(String(b.id));
      }
      case 'valor_desc': {
        const v = (Number(b.valor) || 0) - (Number(a.valor) || 0);
        if (v !== 0) return v;
        return String(b.data || '').localeCompare(String(a.data || '')) || String(a.descricao || '').localeCompare(String(b.descricao || ''), 'pt-BR', { sensitivity: 'base' });
      }
      case 'valor_asc': {
        const v = (Number(a.valor) || 0) - (Number(b.valor) || 0);
        if (v !== 0) return v;
        return String(b.data || '').localeCompare(String(a.data || '')) || String(a.descricao || '').localeCompare(String(b.descricao || ''), 'pt-BR', { sensitivity: 'base' });
      }
      case 'descricao_asc': {
        const na = String(a.descricao || a.categoria || '');
        const nb = String(b.descricao || b.categoria || '');
        const cmp = na.localeCompare(nb, 'pt-BR', { sensitivity: 'base' });
        if (cmp !== 0) return cmp;
        return String(b.data || '').localeCompare(String(a.data || ''));
      }
      case 'descricao_desc': {
        const na = String(a.descricao || a.categoria || '');
        const nb = String(b.descricao || b.categoria || '');
        const cmp = nb.localeCompare(na, 'pt-BR', { sensitivity: 'base' });
        if (cmp !== 0) return cmp;
        return String(b.data || '').localeCompare(String(a.data || ''));
      }
      case 'categoria_asc': {
        const ca = String(a.categoria || a.grupo || '');
        const cb = String(b.categoria || b.grupo || '');
        const cmp = ca.localeCompare(cb, 'pt-BR', { sensitivity: 'base' });
        if (cmp !== 0) return cmp;
        const ga = String(a.grupo || '').localeCompare(String(b.grupo || ''), 'pt-BR', { sensitivity: 'base' });
        if (ga !== 0) return ga;
        return String(b.data || '').localeCompare(String(a.data || ''));
      }
      case 'categoria_desc': {
        const ca = String(a.categoria || a.grupo || '');
        const cb = String(b.categoria || b.grupo || '');
        const cmp = cb.localeCompare(ca, 'pt-BR', { sensitivity: 'base' });
        if (cmp !== 0) return cmp;
        const ga = String(b.grupo || '').localeCompare(String(a.grupo || ''), 'pt-BR', { sensitivity: 'base' });
        if (ga !== 0) return ga;
        return String(b.data || '').localeCompare(String(a.data || ''));
      }
      case 'data_desc':
      default: {
        const d = String(b.data || '').localeCompare(String(a.data || ''));
        if (d !== 0) return d;
        const c = String(b.criado_em || '').localeCompare(String(a.criado_em || ''));
        if (c !== 0) return c;
        return (Number(b.valor) || 0) - (Number(a.valor) || 0) || String(a.id).localeCompare(String(b.id));
      }
    }
  });
}

export function getCategoriasParaFiltro(
  categorias: readonly Categoria[] = [],
  { tipo = '', grupo = '' }: { tipo?: string; grupo?: string } = {}
): Categoria[] {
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
