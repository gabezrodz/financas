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
  ]),
  Categorias: Object.freeze(['tipo', 'grupo', 'categoria', 'ordem', 'ativa', 'tipo_investimento', 'obrigatoria']),
  Cartoes: Object.freeze(['id', 'nome', 'cor', 'dia_fechamento', 'ativo']),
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
  ]),
  Orcamento: Object.freeze(['mes', 'escopo', 'nome', 'valor_teto']),
  Metas: Object.freeze(['id', 'nome', 'valor_alvo', 'prazo', 'valor_atual', 'ativa', 'categoria', 'obrigatoria']),
  Contas: Object.freeze(['id', 'nome', 'tipo', 'saldo_inicial', 'data_saldo_inicial', 'ativa']),
  Saldos: Object.freeze(['data', 'conta_id', 'saldo']),
  Config: Object.freeze(['chave', 'valor']),
  Avisos: Object.freeze(['id', 'tipo', 'ref_id', 'chave', 'dispensado_em']),
  Conquistas: Object.freeze(['id', 'tipo', 'ref', 'valor', 'atingido_em', 'visto']),
  ValoresInvestimento: Object.freeze(['data', 'categoria', 'valor']),
});

export const SHEET_NAMES = Object.freeze(Object.keys(SHEET_SCHEMAS));

export const TIPOS = Object.freeze(['entrada', 'saida']);
export const FORMAS_PAGAMENTO = Object.freeze(['cartao', 'pix_dinheiro']);
export const STATUS_LANCAMENTO = Object.freeze(['previsto', 'realizado', 'dispensado']);
export const MODALIDADES_RECORRENTE = Object.freeze(['permanente', 'temporaria']);
export const TIPOS_CONTA = Object.freeze(['conta_corrente', 'investimento', 'carteira']);
export const ESCOPOS_ORCAMENTO = Object.freeze(['grupo', 'categoria']);
export const TIPOS_INVESTIMENTO = Object.freeze(['reserva', 'renda_fixa', 'renda_variavel', 'aposentadoria', 'outros']);
export const TIPO_INVESTIMENTO_LABELS = Object.freeze({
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
]);
export const SUGESTAO_TIPO_INVESTIMENTO = Object.freeze({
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
]);
export const RESERVA_NOME = 'Reserva de emergência';
export const RESERVA_PADRAO = Object.freeze({ minimo: 5000, ideal: 10000 });

export const GRUPOS = Object.freeze([
  Object.freeze({ nome: 'Custo fixo', porcentagemInicial: 30, cor: 'var(--s-blue)' }),
  Object.freeze({ nome: 'Liberdade financeira', porcentagemInicial: 25, cor: 'var(--s-teal)' }),
  Object.freeze({ nome: 'Metas', porcentagemInicial: 15, cor: 'var(--s-violet)' }),
  Object.freeze({ nome: 'Conforto', porcentagemInicial: 15, cor: 'var(--s-amber)' }),
  Object.freeze({ nome: 'Lazer', porcentagemInicial: 10, cor: 'var(--s-magenta)' }),
  Object.freeze({ nome: 'Conhecimento', porcentagemInicial: 5, cor: 'var(--s-green)' }),
]);

export const GRUPO_NOMES = Object.freeze(GRUPOS.map((g) => g.nome));

export const SUBCATEGORIAS_ENTRADA_INICIAIS = Object.freeze([
  'Salário',
  'Clientes',
  'Investimentos',
  'Bonificações',
]);

export const CORES_CARTOES_SUGERIDAS = Object.freeze([
  Object.freeze({ nome: 'Roxo', hex: '#820AD1' }),
  Object.freeze({ nome: 'Vermelho', hex: '#CC092F' }),
  Object.freeze({ nome: 'Laranja', hex: '#EC7000' }),
  Object.freeze({ nome: 'Azul', hex: '#1F4FD8' }),
  Object.freeze({ nome: 'Verde', hex: '#0B7A3E' }),
  Object.freeze({ nome: 'Grafite', hex: '#2B3036' }),
  Object.freeze({ nome: 'Dourado', hex: '#A97B10' }),
  Object.freeze({ nome: 'Rosa', hex: '#C2366E' }),
]);

export function getDefaultPorcentagens() {
  return Object.fromEntries(GRUPOS.map((g) => [g.nome, g.porcentagemInicial]));
}

export function validatePorcentagens(porcentagens) {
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
    return {
      valido: false,
      soma: arredondada,
      erro,
    };
  }
  return { valido: true, soma: 100, erro: null };
}
