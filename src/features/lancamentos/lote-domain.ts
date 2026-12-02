import type { FormaPagamento, Lancamento, StatusLancamento, TipoLancamento } from '../../core/schema.ts';
import { createLancamento, parseValorBRL, roundMoney } from './lancamentos-domain.ts';

export const LOTE_MIN_LINHAS = 1;
export const LOTE_MAX_LINHAS = 50;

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
  overrides: Set<string>;
  collapsed: boolean;
}

export type LoteModelo = Partial<Omit<LoteLinha, 'overrides' | 'collapsed'>>;

export function criarLinhaVazia(modelo: LoteModelo = {}): LoteLinha {
  return {
    descricao: String(modelo.descricao || ''),
    valor: modelo.valor !== undefined && modelo.valor !== null ? String(modelo.valor) : '',
    data: String(modelo.data || new Date().toISOString().slice(0, 10)),
    tipo: modelo.tipo === 'entrada' ? 'entrada' : 'saida',
    categoria: String(modelo.categoria || ''),
    forma_pagamento: modelo.forma_pagamento || 'pix_dinheiro',
    cartao_id: String(modelo.cartao_id || ''),
    grupo: String(modelo.grupo || 'Lazer'),
    status: modelo.status === 'previsto' ? 'previsto' : 'realizado',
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
}

export function validarLote(
  linhas: readonly LoteLinha[] = [],
  {
    makeId = (i: number) => `lote-${Date.now().toString(36)}-${i}`,
    now = new Date().toISOString(),
  }: { makeId?: (idx: number) => string; now?: string } = {}
): ValidarLoteResult {
  const errosPorLinha = new Map<number, string>();
  const registros: Lancamento[] = [];

  if (!Array.isArray(linhas) || linhas.length < LOTE_MIN_LINHAS || linhas.length > LOTE_MAX_LINHAS) {
    throw new Error(`Informe entre ${LOTE_MIN_LINHAS} e ${LOTE_MAX_LINHAS} lançamentos.`);
  }

  linhas.forEach((linha, idx) => {
    try {
      const rec = createLancamento(
        {
          data: linha.data,
          tipo: linha.tipo,
          valor: linha.valor,
          descricao: String(linha.descricao || '').trim() || String(linha.categoria || '').trim(),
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
    let val = 0;
    try {
      val = parseValorBRL(l.valor, { allowZero: true });
    } catch {
      val = 0;
    }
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
