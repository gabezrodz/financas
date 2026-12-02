import { z } from 'zod';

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
export type FormaPagamento = (typeof FORMAS_PAGAMENTO)[number];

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
// Schemas Zod canônicos (contratos estáticos + validação runtime na borda)
// =========================================================================

export const LancamentoSchema = z.object({
  id: z.string().min(1),
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}/),
  tipo: z.enum(TIPOS),
  valor: z.number().finite(),
  descricao: z.string(),
  forma_pagamento: z.union([z.enum(FORMAS_PAGAMENTO), z.literal('')]),
  cartao_id: z.string(),
  grupo: z.string(),
  categoria: z.string(),
  status: z.enum(STATUS_LANCAMENTO),
  recorrencia_id: z.string(),
  parcela: z.string(),
  conta_id: z.string(),
  criado_em: z.string(),
});
export type Lancamento = z.infer<typeof LancamentoSchema>;

export const CategoriaSchema = z.object({
  tipo: z.enum(TIPOS),
  grupo: z.string(),
  categoria: z.string().min(1),
  ordem: z.number().finite(),
  ativa: z.boolean(),
  tipo_investimento: z.union([z.enum(TIPOS_INVESTIMENTO), z.literal('')]),
  obrigatoria: z.boolean(),
});
export type Categoria = z.infer<typeof CategoriaSchema>;

export const CartaoSchema = z.object({
  id: z.string().min(1),
  nome: z.string().min(1),
  cor: z.string(),
  dia_fechamento: z.union([z.number().finite(), z.literal('')]),
  ativo: z.boolean(),
});
export type Cartao = z.infer<typeof CartaoSchema>;

export const RecorrenteSchema = z.object({
  id: z.string().min(1),
  descricao: z.string().min(1),
  tipo: z.enum(TIPOS),
  valor_estimado: z.number().finite(),
  valor_variavel: z.boolean(),
  forma_pagamento: z.union([z.enum(FORMAS_PAGAMENTO), z.literal('')]),
  cartao_id: z.string(),
  grupo: z.string(),
  categoria: z.string(),
  dia_vencimento: z.number().finite(),
  modalidade: z.enum(MODALIDADES_RECORRENTE),
  total_parcelas: z.number().finite().nullable(),
  parcela_inicial: z.number().finite(),
  data_inicio: z.string(),
  data_fim: z.string(),
  ativa: z.boolean(),
});
export type Recorrente = z.infer<typeof RecorrenteSchema>;

export const OrcamentoSchema = z.object({
  mes: z.string().regex(/^\d{4}-\d{2}$/),
  escopo: z.enum(ESCOPOS_ORCAMENTO),
  nome: z.string().min(1),
  valor_teto: z.number().finite(),
});
export type OrcamentoTeto = z.infer<typeof OrcamentoSchema>;

export const MetaSchema = z.object({
  id: z.string().min(1),
  nome: z.string().min(1),
  valor_alvo: z.number().finite(),
  prazo: z.string(),
  valor_atual: z.number().finite(),
  ativa: z.boolean(),
  categoria: z.string(),
  obrigatoria: z.boolean(),
});
export type Meta = z.infer<typeof MetaSchema>;

export const ContaSchema = z.object({
  id: z.string().min(1),
  nome: z.string().min(1),
  tipo: z.union([z.enum(TIPOS_CONTA), z.string()]),
  saldo_inicial: z.number().finite(),
  data_saldo_inicial: z.string(),
  ativa: z.boolean(),
});
export type Conta = z.infer<typeof ContaSchema>;

export const SaldoSchema = z.object({
  data: z.string().min(1),
  conta_id: z.string().min(1),
  saldo: z.number().finite(),
});
export type Saldo = z.infer<typeof SaldoSchema>;

export const ConfigRowSchema = z.object({
  chave: z.string().min(1),
  valor: z.string(),
});
export type ConfigRow = z.infer<typeof ConfigRowSchema>;

export const AvisoSchema = z.object({
  id: z.string(),
  tipo: z.string().min(1),
  ref_id: z.string(),
  chave: z.string().min(1),
  dispensado_em: z.string(),
});
export type Aviso = z.infer<typeof AvisoSchema>;

export const ConquistaSchema = z.object({
  id: z.string().min(1),
  tipo: z.string().min(1),
  ref: z.string(),
  valor: z.number().finite(),
  atingido_em: z.string(),
  visto: z.boolean(),
});
export type Conquista = z.infer<typeof ConquistaSchema>;

export const ValorInvestimentoSchema = z.object({
  data: z.string().min(1),
  categoria: z.string().min(1),
  valor: z.number().finite(),
});
export type ValorInvestimento = z.infer<typeof ValorInvestimentoSchema>;

export const SHEET_ROW_SCHEMAS: Record<SheetName, z.ZodTypeAny> = {
  Lancamentos: LancamentoSchema,
  Categorias: CategoriaSchema,
  Cartoes: CartaoSchema,
  Recorrentes: RecorrenteSchema,
  Orcamento: OrcamentoSchema,
  Metas: MetaSchema,
  Contas: ContaSchema,
  Saldos: SaldoSchema,
  Config: ConfigRowSchema,
  Avisos: AvisoSchema,
  Conquistas: ConquistaSchema,
  ValoresInvestimento: ValorInvestimentoSchema,
};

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
