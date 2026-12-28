// Definições canônicas das 12 abas do Google Sheets e contratos de domínio.

export const SHEET_SCHEMAS = Object.freeze({
  Lancamentos: Object.freeze([
    'id',
    'data',
    'tipo',
    'valor',
    'descricao',
    'forma_pagamento',
    'cartao_id',
    'grupo',
    'categoria',
    'status',
    'recorrencia_id',
    'parcela',
    'conta_id',
    'criado_em',
  ] as const),
  Categorias: Object.freeze(['tipo', 'grupo', 'categoria', 'ordem', 'ativa', 'tipo_investimento', 'obrigatoria'] as const),
  Cartoes: Object.freeze(['id', 'nome', 'cor', 'dia_fechamento', 'ativo'] as const),
  Recorrentes: Object.freeze([
    'id',
    'descricao',
    'tipo',
    'valor_estimado',
    'valor_variavel',
    'forma_pagamento',
    'cartao_id',
    'grupo',
    'categoria',
    'dia_vencimento',
    'modalidade',
    'total_parcelas',
    'parcela_inicial',
    'data_inicio',
    'data_fim',
    'ativa',
  ] as const),
  Orcamento: Object.freeze(['mes', 'escopo', 'nome', 'valor_teto'] as const),
  Metas: Object.freeze(['id', 'nome', 'valor_alvo', 'prazo', 'valor_atual', 'ativa', 'categoria', 'obrigatoria'] as const),
  Contas: Object.freeze(['id', 'nome', 'tipo', 'saldo_inicial', 'data_saldo_inicial', 'ativa'] as const),
  Saldos: Object.freeze(['data', 'conta_id', 'saldo'] as const),
  Config: Object.freeze(['chave', 'valor'] as const),
  Avisos: Object.freeze(['id', 'tipo', 'ref_id', 'chave', 'dispensado_em'] as const),
  Conquistas: Object.freeze(['id', 'tipo', 'ref', 'valor', 'atingido_em', 'visto'] as const),
  ValoresInvestimento: Object.freeze(['data', 'categoria', 'valor'] as const),
});

export type SheetName = keyof typeof SHEET_SCHEMAS;

export const SHEET_NAMES = Object.freeze(Object.keys(SHEET_SCHEMAS) as SheetName[]);

export const TIPOS = Object.freeze(['entrada', 'saida'] as const);
export type TipoLancamento = (typeof TIPOS)[number];

export const FORMAS_PAGAMENTO = Object.freeze(['cartao', 'pix_dinheiro'] as const);
export type FormaPagamento = 'cartao' | 'pix_dinheiro' | (string & {});

export interface MetodoPagamento {
  id: string;
  nome: string;
  cor: string;
  ativo: boolean;
}

export const METODO_PAGAMENTO_PADRAO_ID = 'pix_dinheiro';

export const DEFAULT_METODOS_PAGAMENTO: readonly MetodoPagamento[] = Object.freeze([
  Object.freeze({
    id: METODO_PAGAMENTO_PADRAO_ID,
    nome: 'Pix/dinheiro',
    cor: '#0A8EA0',
    ativo: true,
  }),
]);

export function getDefaultMetodosPagamento(): MetodoPagamento[] {
  return DEFAULT_METODOS_PAGAMENTO.map((m) => ({ ...m }));
}

export function isValidFormaPagamento(v: unknown): v is FormaPagamento {
  if (typeof v !== 'string') return false;
  return /^[a-z0-9][a-z0-9_-]{0,48}$/.test(v);
}

export function slugifyMetodoId(nome: string, existingIds: Iterable<string> = []): string {
  const used = new Set(existingIds);
  const base =
    String(nome || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32) || 'metodo';
  const safeBase = base === 'cartao' ? 'metodo_cartao' : base;
  if (!used.has(safeBase)) return safeBase;
  let n = 2;
  while (used.has(`${safeBase}_${n}`)) n += 1;
  return `${safeBase}_${n}`;
}

export function resolveMetodoPagamento(
  id: string | null | undefined,
  metodos: readonly MetodoPagamento[] = DEFAULT_METODOS_PAGAMENTO
): MetodoPagamento {
  const key = String(id || '').trim() || METODO_PAGAMENTO_PADRAO_ID;
  const found = metodos.find((m) => m.id === key);
  if (found) return found;
  if (key === 'pix_dinheiro') return { id: 'pix_dinheiro', nome: 'Pix/dinheiro', cor: '#0A8EA0', ativo: false };
  if (key === 'pix') return { id: 'pix', nome: 'Pix', cor: '#0A8EA0', ativo: false };
  if (key === 'dinheiro') return { id: 'dinheiro', nome: 'Dinheiro', cor: '#0B7A3E', ativo: false };
  return { id: key, nome: key, cor: '#0A8EA0', ativo: false };
}

export const STATUS_LANCAMENTO = Object.freeze(['previsto', 'realizado', 'dispensado'] as const);
export type StatusLancamento = (typeof STATUS_LANCAMENTO)[number];

export const MODALIDADES_RECORRENTE = Object.freeze(['permanente', 'temporaria'] as const);
export type ModalidadeRecorrente = (typeof MODALIDADES_RECORRENTE)[number];

export const TIPOS_CONTA = Object.freeze(['conta_corrente', 'investimento', 'carteira'] as const);
export type TipoConta = (typeof TIPOS_CONTA)[number];

export const ESCOPOS_ORCAMENTO = Object.freeze(['grupo', 'categoria'] as const);
export type EscopoOrcamento = (typeof ESCOPOS_ORCAMENTO)[number];

export const TIPOS_INVESTIMENTO = Object.freeze([
  'reserva',
  'renda_fixa',
  'renda_variavel',
  'aposentadoria',
  'outros',
] as const);
export type TipoInvestimento = (typeof TIPOS_INVESTIMENTO)[number];

export const TIPO_INVESTIMENTO_LABELS: Readonly<Record<TipoInvestimento, string>> = Object.freeze({
  reserva: 'Reserva',
  renda_fixa: 'Renda fixa',
  renda_variavel: 'Renda variável',
  aposentadoria: 'Aposentadoria',
  outros: 'Outros',
});

export const SUGESTOES_CATEGORIAS_INVESTIMENTO = Object.freeze([
  'CDB / LCI / LCA',
  'Tesouro Direto',
  'Ações / ETFs',
  'Fundos imobiliários',
  'Previdência',
  'Criptomoedas',
  'Negócio próprio',
] as const);

export const SUGESTAO_TIPO_INVESTIMENTO: Readonly<Record<string, TipoInvestimento>> = Object.freeze({
  'CDB / LCI / LCA': 'renda_fixa',
  'Tesouro Direto': 'renda_fixa',
  'Ações / ETFs': 'renda_variavel',
  'Fundos imobiliários': 'renda_variavel',
  'Previdência': 'aposentadoria',
  'Criptomoedas': 'outros',
  'Negócio próprio': 'outros',
});

export const MARCOS_PATRIMONIO_PADRAO = Object.freeze([
  1000, 10000, 15000, 20000, 30000, 40000, 50000, 75000, 100000,
  150000, 200000, 300000, 500000, 750000, 1000000,
] as const);

export const RESERVA_NOME = 'Reserva de emergência';
export const RESERVA_PADRAO = Object.freeze({ minimo: 5000, ideal: 10000 } as const);

export const GRUPOS = Object.freeze([
  Object.freeze({ nome: 'Custo fixo', porcentagemInicial: 30, cor: 'var(--s-blue)' }),
  Object.freeze({ nome: 'Liberdade financeira', porcentagemInicial: 25, cor: 'var(--s-teal)' }),
  Object.freeze({ nome: 'Metas', porcentagemInicial: 15, cor: 'var(--s-violet)' }),
  Object.freeze({ nome: 'Conforto', porcentagemInicial: 15, cor: 'var(--s-amber)' }),
  Object.freeze({ nome: 'Lazer', porcentagemInicial: 10, cor: 'var(--s-magenta)' }),
  Object.freeze({ nome: 'Conhecimento', porcentagemInicial: 5, cor: 'var(--s-green)' }),
] as const);

export type GrupoNome = (typeof GRUPOS)[number]['nome'];

export const GRUPO_NOMES = Object.freeze(GRUPOS.map((g) => g.nome) as GrupoNome[]);

export const SUBCATEGORIAS_ENTRADA_INICIAIS = Object.freeze([
  'Salário',
  'Clientes',
  'Investimentos',
  'Bonificações',
] as const);

export const CORES_CARTOES_SUGERIDAS = Object.freeze([
  Object.freeze({ nome: 'Roxo', hex: '#820AD1' }),
  Object.freeze({ nome: 'Vermelho', hex: '#CC092F' }),
  Object.freeze({ nome: 'Laranja', hex: '#EC7000' }),
  Object.freeze({ nome: 'Azul', hex: '#1F4FD8' }),
  Object.freeze({ nome: 'Verde', hex: '#0B7A3E' }),
  Object.freeze({ nome: 'Grafite', hex: '#2B3036' }),
  Object.freeze({ nome: 'Dourado', hex: '#A97B10' }),
  Object.freeze({ nome: 'Rosa', hex: '#C2366E' }),
] as const);

// =========================================================================
// Contratos de tipo das 12 abas + validador runtime puro (zero dependências)
// =========================================================================

export interface Lancamento {
  id: string;
  data: string;
  tipo: TipoLancamento;
  valor: number;
  descricao: string;
  forma_pagamento: FormaPagamento | '';
  cartao_id: string;
  grupo: string;
  categoria: string;
  status: StatusLancamento;
  recorrencia_id: string;
  parcela: string;
  conta_id: string;
  criado_em: string;
}

export interface Categoria {
  tipo: TipoLancamento;
  grupo: string;
  categoria: string;
  ordem: number;
  ativa: boolean;
  tipo_investimento: TipoInvestimento | '';
  obrigatoria: boolean;
}

export interface Cartao {
  id: string;
  nome: string;
  cor: string;
  dia_fechamento: number | '';
  ativo: boolean;
}

export interface Recorrente {
  id: string;
  descricao: string;
  tipo: TipoLancamento;
  valor_estimado: number;
  valor_variavel: boolean;
  forma_pagamento: FormaPagamento | '';
  cartao_id: string;
  grupo: string;
  categoria: string;
  dia_vencimento: number;
  modalidade: ModalidadeRecorrente;
  total_parcelas: number | null;
  parcela_inicial: number;
  data_inicio: string;
  data_fim: string;
  ativa: boolean;
}

export interface OrcamentoTeto {
  mes: string;
  escopo: EscopoOrcamento;
  nome: string;
  valor_teto: number;
}

export interface Meta {
  id: string;
  nome: string;
  valor_alvo: number;
  prazo: string;
  valor_atual: number;
  ativa: boolean;
  categoria: string;
  obrigatoria: boolean;
}

export interface Conta {
  id: string;
  nome: string;
  tipo: TipoConta | string;
  saldo_inicial: number;
  data_saldo_inicial: string;
  ativa: boolean;
}

export interface Saldo {
  data: string;
  conta_id: string;
  saldo: number;
}

export interface ConfigRow {
  chave: string;
  valor: string;
}

export interface Aviso {
  id: string;
  tipo: string;
  ref_id: string;
  chave: string;
  dispensado_em: string;
}

export interface Conquista {
  id: string;
  tipo: string;
  ref: string;
  valor: number;
  atingido_em: string;
  visto: boolean;
}

export interface ValorInvestimento {
  data: string;
  categoria: string;
  valor: number;
}

function isStr(v: unknown): v is string {
  return typeof v === 'string';
}
function isNonEmptyStr(v: unknown): v is string {
  return typeof v === 'string' && v.length > 0;
}
function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}
function isBool(v: unknown): v is boolean {
  return typeof v === 'boolean';
}
function isOneOf<T extends string>(v: unknown, list: readonly T[]): v is T {
  return typeof v === 'string' && (list as readonly string[]).includes(v);
}
function isIsoDatePrefix(v: unknown): boolean {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v);
}

type RowValidationResult<T> = { ok: true; data: T } | { ok: false; reason: string };

function fail(field: string, msg: string): { ok: false; reason: string } {
  return { ok: false, reason: `${field}: ${msg}` };
}

export function validateSheetRowObject<K extends SheetName>(
  sheetName: K,
  raw: unknown
): RowValidationResult<AppState[K][number]> {
  if (!raw || typeof raw !== 'object') return fail('linha', 'objeto inválido');
  const r = raw as Record<string, unknown>;

  switch (sheetName) {
    case 'Lancamentos': {
      if (!isNonEmptyStr(r.id)) return fail('id', 'obrigatório');
      if (!isIsoDatePrefix(r.data)) return fail('data', 'formato AAAA-MM-DD inválido');
      if (!isOneOf(r.tipo, TIPOS)) return fail('tipo', 'deve ser entrada ou saida');
      if (!isFiniteNum(r.valor)) return fail('valor', 'número inválido');
      if (!isStr(r.descricao)) return fail('descricao', 'texto inválido');
      if (!(r.forma_pagamento === '' || isValidFormaPagamento(r.forma_pagamento))) {
        return fail('forma_pagamento', 'forma de pagamento inválida');
      }
      if (!isStr(r.cartao_id) || !isStr(r.grupo) || !isStr(r.categoria)) return fail('classificacao', 'texto inválido');
      if (!isOneOf(r.status, STATUS_LANCAMENTO)) return fail('status', 'status inválido');
      if (!isStr(r.recorrencia_id) || !isStr(r.parcela) || !isStr(r.conta_id) || !isStr(r.criado_em)) {
        return fail('metadados', 'texto inválido');
      }
      return { ok: true, data: r as unknown as AppState[K][number] };
    }
    case 'Categorias': {
      if (!isOneOf(r.tipo, TIPOS)) return fail('tipo', 'inválido');
      if (!isStr(r.grupo)) return fail('grupo', 'inválido');
      if (!isNonEmptyStr(r.categoria)) return fail('categoria', 'obrigatória');
      if (!isFiniteNum(r.ordem)) return fail('ordem', 'número inválido');
      if (!isBool(r.ativa)) return fail('ativa', 'booleano inválido');
      if (!(r.tipo_investimento === '' || isOneOf(r.tipo_investimento, TIPOS_INVESTIMENTO))) {
        return fail('tipo_investimento', 'tipo de investimento inválido');
      }
      if (!isBool(r.obrigatoria)) return fail('obrigatoria', 'booleano inválido');
      return { ok: true, data: r as unknown as AppState[K][number] };
    }
    case 'Cartoes': {
      if (!isNonEmptyStr(r.id)) return fail('id', 'obrigatório');
      if (!isNonEmptyStr(r.nome)) return fail('nome', 'obrigatório');
      if (!isStr(r.cor)) return fail('cor', 'inválida');
      if (!(r.dia_fechamento === '' || isFiniteNum(r.dia_fechamento))) {
        return fail('dia_fechamento', 'número inválido');
      }
      if (!isBool(r.ativo)) return fail('ativo', 'booleano inválido');
      return { ok: true, data: r as unknown as AppState[K][number] };
    }
    case 'Recorrentes': {
      if (!isNonEmptyStr(r.id)) return fail('id', 'obrigatório');
      if (!isNonEmptyStr(r.descricao)) return fail('descricao', 'obrigatória');
      if (!isOneOf(r.tipo, TIPOS)) return fail('tipo', 'inválido');
      if (!isFiniteNum(r.valor_estimado)) return fail('valor_estimado', 'número inválido');
      if (!isBool(r.valor_variavel)) return fail('valor_variavel', 'booleano inválido');
      if (!(r.forma_pagamento === '' || isValidFormaPagamento(r.forma_pagamento))) {
        return fail('forma_pagamento', 'forma de pagamento inválida');
      }
      if (!isStr(r.cartao_id) || !isStr(r.grupo) || !isStr(r.categoria)) return fail('classificacao', 'inválida');
      if (!isFiniteNum(r.dia_vencimento)) return fail('dia_vencimento', 'número inválido');
      if (!isOneOf(r.modalidade, MODALIDADES_RECORRENTE)) return fail('modalidade', 'inválida');
      if (!(r.total_parcelas === null || isFiniteNum(r.total_parcelas))) {
        return fail('total_parcelas', 'número inválido');
      }
      if (!isFiniteNum(r.parcela_inicial)) return fail('parcela_inicial', 'número inválido');
      if (!isStr(r.data_inicio) || !isStr(r.data_fim)) return fail('data', 'inválida');
      if (!isBool(r.ativa)) return fail('ativa', 'booleano inválido');
      return { ok: true, data: r as unknown as AppState[K][number] };
    }
    case 'Orcamento': {
      if (!isStr(r.mes) || !/^\d{4}-\d{2}$/.test(r.mes)) return fail('mes', 'formato AAAA-MM inválido');
      if (!isOneOf(r.escopo, ESCOPOS_ORCAMENTO)) return fail('escopo', 'inválido');
      if (!isNonEmptyStr(r.nome)) return fail('nome', 'obrigatório');
      if (!isFiniteNum(r.valor_teto)) return fail('valor_teto', 'número inválido');
      return { ok: true, data: r as unknown as AppState[K][number] };
    }
    case 'Metas': {
      if (!isNonEmptyStr(r.id)) return fail('id', 'obrigatório');
      if (!isNonEmptyStr(r.nome)) return fail('nome', 'obrigatório');
      if (!isFiniteNum(r.valor_alvo)) return fail('valor_alvo', 'número inválido');
      if (!isStr(r.prazo)) return fail('prazo', 'inválido');
      if (!isFiniteNum(r.valor_atual)) return fail('valor_atual', 'número inválido');
      if (!isBool(r.ativa)) return fail('ativa', 'booleano inválido');
      if (!isStr(r.categoria)) return fail('categoria', 'inválida');
      if (!isBool(r.obrigatoria)) return fail('obrigatoria', 'booleano inválido');
      return { ok: true, data: r as unknown as AppState[K][number] };
    }
    case 'Contas': {
      if (!isNonEmptyStr(r.id)) return fail('id', 'obrigatório');
      if (!isNonEmptyStr(r.nome)) return fail('nome', 'obrigatório');
      if (!isStr(r.tipo)) return fail('tipo', 'inválido');
      if (!isFiniteNum(r.saldo_inicial)) return fail('saldo_inicial', 'número inválido');
      if (!isStr(r.data_saldo_inicial)) return fail('data_saldo_inicial', 'inválida');
      if (!isBool(r.ativa)) return fail('ativa', 'booleano inválido');
      return { ok: true, data: r as unknown as AppState[K][number] };
    }
    case 'Saldos': {
      if (!isNonEmptyStr(r.data)) return fail('data', 'obrigatória');
      if (!isNonEmptyStr(r.conta_id)) return fail('conta_id', 'obrigatório');
      if (!isFiniteNum(r.saldo)) return fail('saldo', 'número inválido');
      return { ok: true, data: r as unknown as AppState[K][number] };
    }
    case 'Config': {
      if (!isNonEmptyStr(r.chave)) return fail('chave', 'obrigatória');
      if (!isStr(r.valor)) return fail('valor', 'texto inválido');
      return { ok: true, data: r as unknown as AppState[K][number] };
    }
    case 'Avisos': {
      if (!isStr(r.id)) return fail('id', 'inválido');
      if (!isNonEmptyStr(r.tipo)) return fail('tipo', 'obrigatório');
      if (!isStr(r.ref_id)) return fail('ref_id', 'inválido');
      if (!isNonEmptyStr(r.chave)) return fail('chave', 'obrigatória');
      if (!isStr(r.dispensado_em)) return fail('dispensado_em', 'inválido');
      return { ok: true, data: r as unknown as AppState[K][number] };
    }
    case 'Conquistas': {
      if (!isNonEmptyStr(r.id)) return fail('id', 'obrigatório');
      if (!isNonEmptyStr(r.tipo)) return fail('tipo', 'obrigatório');
      if (!isStr(r.ref)) return fail('ref', 'inválido');
      if (!isFiniteNum(r.valor)) return fail('valor', 'número inválido');
      if (!isStr(r.atingido_em)) return fail('atingido_em', 'inválido');
      if (!isBool(r.visto)) return fail('visto', 'booleano inválido');
      return { ok: true, data: r as unknown as AppState[K][number] };
    }
    case 'ValoresInvestimento': {
      if (!isNonEmptyStr(r.data)) return fail('data', 'obrigatória');
      if (!isNonEmptyStr(r.categoria)) return fail('categoria', 'obrigatória');
      if (!isFiniteNum(r.valor)) return fail('valor', 'número inválido');
      return { ok: true, data: r as unknown as AppState[K][number] };
    }
    default:
      return fail('aba', `desconhecida: ${String(sheetName)}`);
  }
}

export function createEmptyState(): AppState {
  return {
    Lancamentos: [],
    Categorias: [
      ...SUBCATEGORIAS_ENTRADA_INICIAIS.map((categoria, i) => ({
        tipo: 'entrada' as const,
        grupo: '',
        categoria,
        ordem: i + 1,
        ativa: true,
        tipo_investimento: '' as const,
        obrigatoria: false,
      })),
      {
        tipo: 'saida' as const,
        grupo: 'Liberdade financeira',
        categoria: RESERVA_NOME,
        ordem: SUBCATEGORIAS_ENTRADA_INICIAIS.length + 1,
        ativa: true,
        tipo_investimento: 'reserva' as const,
        obrigatoria: true,
      },
    ],
    Cartoes: [],
    Recorrentes: [],
    Orcamento: [],
    Metas: [
      {
        id: 'meta-reserva-obrigatoria',
        nome: RESERVA_NOME,
        valor_alvo: RESERVA_PADRAO.ideal,
        prazo: '',
        valor_atual: 0,
        ativa: true,
        categoria: RESERVA_NOME,
        obrigatoria: true,
      },
    ],
    Contas: [],
    Saldos: [],
    Config: [
      { chave: 'porcentagens', valor: JSON.stringify(getDefaultPorcentagens()) },
      { chave: 'moeda', valor: 'BRL' },
      { chave: 'nome', valor: '' },
    ],
    Avisos: [],
    Conquistas: [],
    ValoresInvestimento: [],
  };
}

export interface AppState {
  Lancamentos: Lancamento[];
  Categorias: Categoria[];
  Cartoes: Cartao[];
  Recorrentes: Recorrente[];
  Orcamento: OrcamentoTeto[];
  Metas: Meta[];
  Contas: Conta[];
  Saldos: Saldo[];
  Config: ConfigRow[];
  Avisos: Aviso[];
  Conquistas: Conquista[];
  ValoresInvestimento: ValorInvestimento[];
}

export interface HistoricoContaEvento {
  id: string;
  conta_id: string;
  nome: string;
  tipo: string;
  acao: 'arquivada' | 'excluida' | 'reativada';
  motivo: string;
  saldo_no_momento: number;
  confirmacao_com_valores: boolean;
  registrado_em: string;
}

export interface HistoricoMetaEvento {
  id: string;
  meta_id: string;
  nome: string;
  acao: 'arquivada' | 'reativada';
  motivo: string;
  valor_atual: number;
  valor_alvo: number;
  registrado_em: string;
}

export interface SomaSalva {
  id: string;
  nome: string;
  categorias: string[];
}

export type PorcentagensMap = Record<GrupoNome, number>;

export interface ParsedConfig {
  porcentagens: PorcentagensMap;
  moeda: string;
  nome: string;
  historico_contas: HistoricoContaEvento[];
  historico_metas: HistoricoMetaEvento[];
  meta_liberdade: number;
  reserva_minimo: number;
  reserva_ideal: number;
  marcos_patrimonio: number[];
  somas_salvas: SomaSalva[];
  metodos_pagamento: MetodoPagamento[];
}

export interface PorcentagensValidation {
  valido: boolean;
  soma: number;
  erro: string | null;
}

export function getDefaultPorcentagens(): PorcentagensMap {
  return Object.fromEntries(GRUPOS.map((g) => [g.nome, g.porcentagemInicial])) as PorcentagensMap;
}

export function validatePorcentagens(porcentagens: Partial<Record<string, number | string>> | null | undefined): PorcentagensValidation {
  let soma = 0;
  for (const nome of GRUPO_NOMES) {
    const val = Number(porcentagens?.[nome]);
    if (!Number.isFinite(val) || val < 0 || val > 100) {
      return { valido: false, soma: NaN, erro: `Porcentagem inválida para "${nome}".` };
    }
    soma += val;
  }
  const arredondada = Math.round(soma * 100) / 100;
  if (arredondada !== 100) {
    const diff = Math.round(Math.abs(arredondada - 100) * 100) / 100;
    const erro = arredondada > 100
      ? `A soma passou de 100% (${arredondada}%). Ajuste reduzindo ${diff}% entre os grupos para poder salvar.`
      : `A soma está abaixo de 100% (${arredondada}%). Ajuste adicionando ${diff}% entre os grupos para poder salvar.`;
    return { valido: false, soma: arredondada, erro };
  }
  return { valido: true, soma: 100, erro: null };
}
