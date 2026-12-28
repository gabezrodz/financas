import type { FormaPagamento, Lancamento, Recorrente, StatusLancamento, TipoLancamento } from '../../core/schema.ts';
import { createLancamento, parseValorBRL, roundMoney } from './lancamentos-domain.ts';
import { createRecorrente } from '../recorrentes/recorrentes-domain.ts';

export const LOTE_MIN_LINHAS = 1;
export const LOTE_MAX_LINHAS = 50;
export const LOTE_MIN_PARCELAS = 2;
export const LOTE_MAX_PARCELAS = 60;

export type LoteValorModo = 'parcela' | 'total';

export const CAMPOS_REPLICAVEIS_LOTE = Object.freeze([
  Object.freeze({ key: 'tipo', label: 'Tipo' }),
  Object.freeze({ key: 'data', label: 'Data' }),
  Object.freeze({ key: 'categoria', label: 'Categoria' }),
  Object.freeze({ key: 'forma_pagamento', label: 'Forma de pagamento' }),
  Object.freeze({ key: 'cartao_id', label: 'Cartão' }),
  Object.freeze({ key: 'grupo', label: 'Grupo' }),
  Object.freeze({ key: 'status', label: 'Status' }),
  Object.freeze({ key: 'valor', label: 'Valor' }),
] as const);

export type CampoReplicavelKey = (typeof CAMPOS_REPLICAVEIS_LOTE)[number]['key'];

export interface LoteLinha {
  descricao: string;
  valor: string;
  data: string;
  tipo: TipoLancamento;
  categoria: string;
  forma_pagamento: FormaPagamento;
  cartao_id: string;
  grupo: string;
  status: Exclude<StatusLancamento, 'dispensado'>;
  conta_id?: string;
  parcelado?: boolean;
  valor_modo?: LoteValorModo;
  total_parcelas?: number;
  parcela_inicial?: number;
  overrides: Set<string>;
  collapsed: boolean;
}

export type LoteModelo = Partial<Omit<LoteLinha, 'overrides' | 'collapsed'>>;

export interface CalculoParcelaLinha {
  parceladoAtivo: boolean;
  valorModo: LoteValorModo;
  totalParcelas: number;
  parcelaInicial: number;
  valorDigitado: number;
  valorParcela: number;
  totalEstimado: number;
  diferencaCentavos: number;
}

export function calcularValorParcelaLinha(linha: Pick<LoteLinha, 'tipo' | 'valor' | 'parcelado' | 'valor_modo' | 'total_parcelas' | 'parcela_inicial'>): CalculoParcelaLinha {
  const parceladoAtivo = Boolean(linha.parcelado && linha.tipo === 'saida');
  const valorModo: LoteValorModo = linha.valor_modo === 'total' ? 'total' : 'parcela';
  const rawTotal = Number(linha.total_parcelas);
  const totalParcelas = Number.isFinite(rawTotal)
    ? Math.max(LOTE_MIN_PARCELAS, Math.min(LOTE_MAX_PARCELAS, Math.trunc(rawTotal)))
    : LOTE_MIN_PARCELAS;
  const rawInicial = Number(linha.parcela_inicial);
  const parcelaInicial = Number.isFinite(rawInicial)
    ? Math.max(1, Math.min(totalParcelas, Math.trunc(rawInicial)))
    : 1;

  let valorDigitado = 0;
  try {
    valorDigitado = parseValorBRL(linha.valor, { allowZero: true });
  } catch {
    valorDigitado = 0;
  }

  if (!parceladoAtivo) {
    return {
      parceladoAtivo: false,
      valorModo,
      totalParcelas,
      parcelaInicial,
      valorDigitado,
      valorParcela: valorDigitado,
      totalEstimado: valorDigitado,
      diferencaCentavos: 0,
    };
  }

  const valorParcela =
    valorModo === 'total' ? roundMoney(valorDigitado / totalParcelas) : valorDigitado;
  const totalEstimado = roundMoney(valorParcela * totalParcelas);
  const diferencaCentavos =
    valorModo === 'total' ? roundMoney(totalEstimado - valorDigitado) : 0;

  return {
    parceladoAtivo: true,
    valorModo,
    totalParcelas,
    parcelaInicial,
    valorDigitado,
    valorParcela,
    totalEstimado,
    diferencaCentavos,
  };
}

export function criarLinhaVazia(modelo: LoteModelo = {}): LoteLinha {
  const tipo: TipoLancamento = modelo.tipo === 'entrada' ? 'entrada' : 'saida';
  const totalParcelas =
    Number.isInteger(Number(modelo.total_parcelas)) &&
    Number(modelo.total_parcelas) >= LOTE_MIN_PARCELAS &&
    Number(modelo.total_parcelas) <= LOTE_MAX_PARCELAS
      ? Number(modelo.total_parcelas)
      : LOTE_MIN_PARCELAS;
  const parcelaInicial =
    Number.isInteger(Number(modelo.parcela_inicial)) &&
    Number(modelo.parcela_inicial) >= 1 &&
    Number(modelo.parcela_inicial) <= totalParcelas
      ? Number(modelo.parcela_inicial)
      : 1;
  return {
    descricao: String(modelo.descricao || ''),
    valor: modelo.valor !== undefined && modelo.valor !== null ? String(modelo.valor) : '',
    data: String(modelo.data || new Date().toISOString().slice(0, 10)),
    tipo,
    categoria: String(modelo.categoria || ''),
    forma_pagamento: modelo.forma_pagamento || 'pix_dinheiro',
    cartao_id: String(modelo.cartao_id || ''),
    grupo: String(modelo.grupo || 'Lazer'),
    status: modelo.status === 'previsto' ? 'previsto' : 'realizado',
    parcelado: tipo === 'saida' ? Boolean(modelo.parcelado) : false,
    valor_modo: modelo.valor_modo === 'total' ? 'total' : 'parcela',
    total_parcelas: totalParcelas,
    parcela_inicial: parcelaInicial,
    overrides: new Set<string>(),
    collapsed: false,
  };
}

export function criarLinhasLote(qtd: number | string, modelo: LoteModelo = {}): LoteLinha[] {
  const n = Number(qtd);
  if (!Number.isInteger(n) || n < LOTE_MIN_LINHAS || n > LOTE_MAX_LINHAS) {
    throw new Error(`A quantidade de lançamentos deve ficar entre ${LOTE_MIN_LINHAS} e ${LOTE_MAX_LINHAS}.`);
  }
  return Array.from({ length: n }, () => criarLinhaVazia(modelo));
}

export function aplicarModeloLote(
  linhas: readonly LoteLinha[] = [],
  modelo: Record<string, unknown> = {},
  camposReplicados: Iterable<string> = new Set<string>()
): LoteLinha[] {
  const campos = camposReplicados instanceof Set ? camposReplicados : new Set(camposReplicados);
  return linhas.map((linha) => {
    const next: LoteLinha = { ...linha, overrides: new Set(linha.overrides || []) };
    for (const campo of campos) {
      if (next.overrides.has(campo)) continue;
      if (modelo[campo] !== undefined) {
        (next as unknown as Record<string, unknown>)[campo] = modelo[campo];
      }
    }
    return next;
  });
}

export function editarCampoLinha(
  linha: LoteLinha,
  campo: string,
  valor: unknown,
  camposReplicados: Iterable<string> = new Set<string>()
): LoteLinha {
  const campos = camposReplicados instanceof Set ? camposReplicados : new Set(camposReplicados);
  const overrides = new Set(linha.overrides || []);
  if (campos.has(campo)) overrides.add(campo);
  return { ...linha, [campo]: valor, overrides };
}

export interface ValidarLoteResult {
  valido: boolean;
  errosPorLinha: Map<number, string>;
  registros: Lancamento[];
  recorrentes: Recorrente[];
}

export function validarLote(
  linhas: readonly LoteLinha[] = [],
  {
    makeId = (i: number) => `lote-${Date.now().toString(36)}-${i}`,
    makeRecId = (i: number) => `lote-rec-${Date.now().toString(36)}-${i}`,
    now = new Date().toISOString(),
  }: { makeId?: (idx: number) => string; makeRecId?: (idx: number) => string; now?: string } = {}
): ValidarLoteResult {
  const errosPorLinha = new Map<number, string>();
  const registros: Lancamento[] = [];
  const recorrentes: Recorrente[] = [];

  if (!Array.isArray(linhas) || linhas.length < LOTE_MIN_LINHAS || linhas.length > LOTE_MAX_LINHAS) {
    throw new Error(`Informe entre ${LOTE_MIN_LINHAS} e ${LOTE_MAX_LINHAS} lançamentos.`);
  }

  linhas.forEach((linha, idx) => {
    try {
      const descricaoFinal = String(linha.descricao || '').trim() || String(linha.categoria || '').trim();

      if (linha.parcelado && linha.tipo === 'saida') {
        const totalParcelas = Number(linha.total_parcelas);
        if (!Number.isInteger(totalParcelas) || totalParcelas < LOTE_MIN_PARCELAS || totalParcelas > LOTE_MAX_PARCELAS) {
          throw new Error(`Informe entre ${LOTE_MIN_PARCELAS} e ${LOTE_MAX_PARCELAS} parcelas.`);
        }
        const parcelaInicial = Number(linha.parcela_inicial ?? 1);
        if (!Number.isInteger(parcelaInicial) || parcelaInicial < 1 || parcelaInicial > totalParcelas) {
          throw new Error(`A parcela atual deve ficar entre 1 e ${totalParcelas}.`);
        }
        const valorDigitado = parseValorBRL(linha.valor);
        const valorParcela =
          linha.valor_modo === 'total' ? roundMoney(valorDigitado / totalParcelas) : valorDigitado;
        if (valorParcela <= 0) {
          throw new Error('O valor por parcela deve ser maior que zero.');
        }

        const dia = /^\d{4}-\d{2}-\d{2}$/.test(String(linha.data || ''))
          ? Number(String(linha.data).slice(8, 10)) || 1
          : 1;

        const rec = createRecorrente(
          {
            descricao: descricaoFinal,
            tipo: 'saida',
            valor_estimado: valorParcela,
            valor_variavel: false,
            forma_pagamento: linha.forma_pagamento,
            cartao_id: linha.forma_pagamento === 'cartao' ? linha.cartao_id : '',
            grupo: linha.grupo,
            categoria: linha.categoria,
            dia_vencimento: dia,
            modalidade: 'temporaria',
            total_parcelas: totalParcelas,
            parcela_inicial: parcelaInicial,
            data_inicio: linha.data,
            ativa: true,
          },
          { id: makeRecId(idx) }
        );

        const lanc = createLancamento(
          {
            data: linha.data,
            tipo: 'saida',
            valor: valorParcela,
            descricao: rec.descricao,
            forma_pagamento: rec.forma_pagamento,
            cartao_id: rec.cartao_id,
            grupo: rec.grupo,
            categoria: rec.categoria,
            status: linha.status || 'realizado',
            recorrencia_id: rec.id,
            parcela: `${rec.parcela_inicial}/${rec.total_parcelas}`,
            conta_id: linha.conta_id || '',
          },
          { id: makeId(idx), now }
        );

        recorrentes.push(rec);
        registros.push(lanc);
        return;
      }

      const rec = createLancamento(
        {
          data: linha.data,
          tipo: linha.tipo,
          valor: linha.valor,
          descricao: descricaoFinal,
          forma_pagamento: linha.tipo === 'saida' ? linha.forma_pagamento : '',
          cartao_id: linha.tipo === 'saida' && linha.forma_pagamento === 'cartao' ? linha.cartao_id : '',
          grupo: linha.tipo === 'saida' ? linha.grupo : '',
          categoria: linha.categoria,
          status: linha.status || 'realizado',
          conta_id: linha.conta_id || '',
        },
        { id: makeId(idx), now }
      );
      registros.push(rec);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Dados inválidos nesta linha.';
      errosPorLinha.set(idx, msg || 'Dados inválidos nesta linha.');
    }
  });

  return {
    valido: errosPorLinha.size === 0,
    errosPorLinha,
    registros,
    recorrentes,
  };
}

export interface ResumoLote {
  quantidade: number;
  totalEntradas: number;
  totalSaidas: number;
  saldoLiquido: number;
}

export function resumirLote(linhas: readonly LoteLinha[] = []): ResumoLote {
  let totalEntradas = 0;
  let totalSaidas = 0;
  for (const l of linhas) {
    const val = calcularValorParcelaLinha(l).valorParcela;
    if (l.tipo === 'entrada') totalEntradas += val;
    else totalSaidas += val;
  }
  totalEntradas = roundMoney(totalEntradas);
  totalSaidas = roundMoney(totalSaidas);
  return {
    quantidade: linhas.length,
    totalEntradas,
    totalSaidas,
    saldoLiquido: roundMoney(totalEntradas - totalSaidas),
  };
}
