import {
  MODALIDADES_RECORRENTE,
  TIPOS,
  FORMAS_PAGAMENTO,
  GRUPO_NOMES,
  type FormaPagamento,
  type Lancamento,
  type ModalidadeRecorrente,
  type Recorrente,
  type TipoLancamento,
} from '../../core/schema.ts';
import { parseValorBRL, roundMoney, mesDeData, createLancamento } from '../lancamentos/lancamentos-domain.ts';

function parseMes(mes: string): { ano: number; m: number } {
  if (typeof mes !== 'string' || !/^\d{4}-\d{2}$/.test(mes)) {
    throw new Error(`Mês inválido: "${mes}". Use AAAA-MM.`);
  }
  const [ano, m] = mes.split('-').map(Number);
  if (m < 1 || m > 12) throw new Error(`Mês inválido: "${mes}".`);
  return { ano, m };
}

export function diffMeses(mesA: string, mesB: string): number {
  const a = parseMes(mesA);
  const b = parseMes(mesB);
  return (b.ano - a.ano) * 12 + (b.m - a.m);
}

export function dataNoMes(mes: string, diaVencimento: number | string): string {
  const { ano, m } = parseMes(mes);
  const ultimoDia = new Date(Date.UTC(ano, m, 0)).getUTCDate();
  const dia = Math.max(1, Math.min(Number(diaVencimento) || 1, ultimoDia));
  return `${String(ano).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

export function addMeses(mes: string, delta: number): string {
  const { ano, m } = parseMes(mes);
  const total = ano * 12 + (m - 1) + delta;
  const novoAno = Math.floor(total / 12);
  const novoMes = ((total % 12) + 12) % 12 + 1;
  return `${String(novoAno).padStart(4, '0')}-${String(novoMes).padStart(2, '0')}`;
}

/** Mantém o dia de `dataISO` (com clamp válido no mês) ao mover para `mesAlvo` (AAAA-MM). */
export function ajustarDataParaMes(dataISO: string, mesAlvo: string): string {
  parseMes(mesAlvo);
  const dia = /^\d{4}-\d{2}-\d{2}/.test(String(dataISO || ''))
    ? Number(String(dataISO).slice(8, 10)) || 1
    : 1;
  return dataNoMes(mesAlvo, dia);
}

export interface PeriodoParcelasResumo {
  mesAtual: string;
  mesProxima: string | null;
  mesFinal: string;
  restantesFrente: number;
}

export function descreverPeriodoParcelas({
  dataISO,
  parcelaInicial,
  totalParcelas,
}: {
  dataISO: string;
  parcelaInicial: number;
  totalParcelas: number;
}): PeriodoParcelasResumo | null {
  if (!/^\d{4}-\d{2}-\d{2}/.test(String(dataISO || ''))) return null;
  if (!Number.isInteger(totalParcelas) || totalParcelas < 1) return null;
  const inicial = Math.min(Math.max(1, Math.trunc(parcelaInicial) || 1), totalParcelas);
  const mesAtual = dataISO.slice(0, 7);
  const restantesFrente = Math.max(0, totalParcelas - inicial);
  return {
    mesAtual,
    mesProxima: restantesFrente > 0 ? addMeses(mesAtual, 1) : null,
    mesFinal: addMeses(mesAtual, restantesFrente),
    restantesFrente,
  };
}

export interface RecorrenteInput {
  id?: string;
  descricao?: string;
  tipo?: TipoLancamento | string;
  valor_estimado?: number | string;
  valor?: number | string;
  valor_variavel?: boolean;
  forma_pagamento?: FormaPagamento | '' | string;
  cartao_id?: string;
  grupo?: string;
  categoria?: string;
  dia_vencimento?: number | string;
  modalidade?: ModalidadeRecorrente | string;
  total_parcelas?: number | string | null;
  parcela_inicial?: number | string;
  data_inicio?: string;
  data_fim?: string;
  ativa?: boolean;
}

export function createRecorrente(input: RecorrenteInput | null | undefined, { id }: { id?: string } = {}): Recorrente {
  if (!id) throw new Error('id é obrigatório.');
  const tipo = (input?.tipo || 'saida') as TipoLancamento;
  if (!(TIPOS as readonly string[]).includes(tipo)) throw new Error(`Tipo inválido: "${String(tipo)}".`);

  const valor_estimado = parseValorBRL(input?.valor_estimado ?? input?.valor);
  const descricao = String(input?.descricao || '').trim();
  if (!descricao) throw new Error('Descrição da recorrente é obrigatória.');

  const modalidade = (input?.modalidade || 'permanente') as ModalidadeRecorrente;
  if (!(MODALIDADES_RECORRENTE as readonly string[]).includes(modalidade)) {
    throw new Error(`Modalidade inválida: "${String(modalidade)}".`);
  }

  const data_inicio = String(input?.data_inicio || '').slice(0, 10);
  mesDeData(data_inicio);
  const data_fim = input?.data_fim ? String(input.data_fim).slice(0, 10) : '';
  if (data_fim) mesDeData(data_fim);

  const dia_vencimento = Math.max(1, Math.min(31, Number(input?.dia_vencimento) || Number(data_inicio.slice(8, 10)) || 1));

  let total_parcelas: number | null = null;
  let parcela_inicial = 1;
  if (modalidade === 'temporaria') {
    total_parcelas = Number(input?.total_parcelas);
    if (!Number.isInteger(total_parcelas) || total_parcelas < 1) {
      throw new Error('Informe um número inteiro de parcelas (>= 1).');
    }
    const rawInicial = input?.parcela_inicial === undefined || input?.parcela_inicial === '' ? 1 : Number(input?.parcela_inicial);
    if (!Number.isInteger(rawInicial) || rawInicial < 1 || rawInicial > total_parcelas) {
      throw new Error(`Parcela inicial deve ficar entre 1 e ${total_parcelas}.`);
    }
    parcela_inicial = rawInicial;
  }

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
      if (!cartao_id) throw new Error('Selecione um cartão para recorrente no cartão.');
    }
    grupo = input?.grupo || '';
    if (!(GRUPO_NOMES as readonly string[]).includes(grupo)) throw new Error(`Grupo inválido: "${grupo}".`);
  }

  return {
    id: String(id),
    descricao,
    tipo,
    valor_estimado,
    valor_variavel: Boolean(input?.valor_variavel),
    forma_pagamento,
    cartao_id,
    grupo,
    categoria: String(input?.categoria || '').trim(),
    dia_vencimento,
    modalidade,
    total_parcelas,
    parcela_inicial,
    data_inicio,
    data_fim,
    ativa: input?.ativa !== false,
  };
}

export type EstadoRecorrenteNoMes = 'ativa' | 'futura' | 'concluida' | 'inativa';

export interface ParcelaNoMesInfo {
  ativaNoMes: boolean;
  estado: EstadoRecorrenteNoMes;
  numeroParcela: number | null;
  totalParcelas: number | null;
  labelParcela: string;
  saldoRestante: number;
}

export function calcularParcelaNoMes(recorrente: Recorrente | null | undefined, mes: string): ParcelaNoMesInfo {
  parseMes(mes);
  if (!recorrente?.ativa) {
    return {
      ativaNoMes: false,
      estado: 'inativa',
      numeroParcela: null,
      totalParcelas: null,
      labelParcela: '',
      saldoRestante: 0,
    };
  }
  const mesInicio = mesDeData(recorrente.data_inicio);
  const delta = diffMeses(mesInicio, mes);
  if (delta < 0) {
    const isTemp = recorrente.modalidade === 'temporaria';
    const total = isTemp ? Number(recorrente.total_parcelas) || 0 : null;
    const inicial = isTemp ? Number(recorrente.parcela_inicial) || 1 : 1;
    const qtdRestante = total ? Math.max(0, total - inicial + 1) : 0;
    return {
      ativaNoMes: false,
      estado: 'futura',
      numeroParcela: null,
      totalParcelas: total,
      labelParcela: '',
      saldoRestante: isTemp ? roundMoney(qtdRestante * Number(recorrente.valor_estimado)) : 0,
    };
  }
  if (recorrente.data_fim && diffMeses(mesDeData(recorrente.data_fim), mes) > 0) {
    return {
      ativaNoMes: false,
      estado: 'concluida',
      numeroParcela: null,
      totalParcelas: recorrente.modalidade === 'temporaria' ? Number(recorrente.total_parcelas) || null : null,
      labelParcela: '',
      saldoRestante: 0,
    };
  }

  if (recorrente.modalidade === 'temporaria') {
    const total = Number(recorrente.total_parcelas) || 0;
    const inicial = Number(recorrente.parcela_inicial) || 1;
    const numeroParcela = inicial + delta;
    if (numeroParcela > total) {
      return {
        ativaNoMes: false,
        estado: 'concluida',
        numeroParcela: null,
        totalParcelas: total,
        labelParcela: '',
        saldoRestante: 0,
      };
    }
    const restantes = Math.max(0, total - numeroParcela);
    return {
      ativaNoMes: true,
      estado: 'ativa',
      numeroParcela,
      totalParcelas: total,
      labelParcela: `${numeroParcela}/${total}`,
      saldoRestante: roundMoney(restantes * Number(recorrente.valor_estimado)),
    };
  }

  return {
    ativaNoMes: true,
    estado: 'ativa',
    numeroParcela: null,
    totalParcelas: null,
    labelParcela: '',
    saldoRestante: 0,
  };
}

export function gerarPrevistosDoMes(
  mes: string,
  recorrentes: readonly Recorrente[],
  lancamentosExistentes: readonly Lancamento[],
  { makeId, now = new Date().toISOString() }: { makeId?: () => string; now?: string } = {}
): Lancamento[] {
  parseMes(mes);
  const existentes = new Set(
    (lancamentosExistentes || [])
      .filter((l) => l.recorrencia_id && l.data && l.data.slice(0, 7) === mes)
      .map((l) => `${l.recorrencia_id}::${mes}`)
  );

  const novos: Lancamento[] = [];
  for (const rec of recorrentes || []) {
    const info = calcularParcelaNoMes(rec, mes);
    if (!info.ativaNoMes) continue;
    const key = `${rec.id}::${mes}`;
    if (existentes.has(key)) continue;

    novos.push(
      createLancamento(
        {
          data: dataNoMes(mes, rec.dia_vencimento),
          tipo: rec.tipo,
          valor: rec.valor_estimado,
          descricao: rec.descricao,
          forma_pagamento: rec.forma_pagamento,
          cartao_id: rec.cartao_id,
          grupo: rec.grupo,
          categoria: rec.categoria,
          status: 'previsto',
          recorrencia_id: rec.id,
          parcela: info.labelParcela,
        },
        { id: makeId ? makeId() : `rec-${rec.id}-${mes}`, now }
      )
    );
    existentes.add(key);
  }
  return novos;
}

export interface ProjecaoRecorrenteItem {
  id?: string;
  recorrencia_id: string;
  descricao: string;
  tipo: TipoLancamento;
  modalidade: ModalidadeRecorrente;
  valor: number;
  valor_variavel: boolean;
  forma_pagamento: FormaPagamento | '';
  cartao_id: string;
  grupo: string;
  categoria: string;
  data: string;
  status: Lancamento['status'];
  materializado: boolean;
  lancamento_id: string | null;
  numeroParcela: number | null;
  totalParcelas: number | null;
  labelParcela: string;
  saldoRestante: number;
}

export function projetarRecorrentesNoMes(
  mes: string,
  recorrentes: readonly Recorrente[],
  lancamentosExistentes: readonly Lancamento[] = []
): ProjecaoRecorrenteItem[] {
  parseMes(mes);
  const porRec = new Map<string, Lancamento>();
  for (const l of lancamentosExistentes || []) {
    if (l.recorrencia_id && l.data && l.data.slice(0, 7) === mes) {
      porRec.set(l.recorrencia_id, l);
    }
  }

  const projecao: ProjecaoRecorrenteItem[] = [];
  for (const rec of recorrentes || []) {
    const info = calcularParcelaNoMes(rec, mes);
    if (!info.ativaNoMes) continue;
    const existente = porRec.get(rec.id);
    if (existente?.status === 'dispensado') continue;

    projecao.push({
      recorrencia_id: rec.id,
      descricao: rec.descricao,
      tipo: rec.tipo,
      modalidade: rec.modalidade,
      valor: existente ? Number(existente.valor) : Number(rec.valor_estimado),
      valor_variavel: Boolean(rec.valor_variavel),
      forma_pagamento: rec.forma_pagamento,
      cartao_id: rec.cartao_id,
      grupo: rec.grupo,
      categoria: rec.categoria,
      data: existente ? existente.data : dataNoMes(mes, rec.dia_vencimento),
      status: existente ? existente.status : 'previsto',
      materializado: Boolean(existente),
      lancamento_id: existente ? existente.id : null,
      numeroParcela: info.numeroParcela,
      totalParcelas: info.totalParcelas,
      labelParcela: info.labelParcela,
      saldoRestante: info.saldoRestante,
    });
  }
  return projecao.sort((a, b) => a.data.localeCompare(b.data));
}

export function aplicarEdicaoRecorrenteEmPrevistos(
  recorrenteAtualizada: Partial<Recorrente> & { id: string },
  lancamentosExistentes: readonly Lancamento[],
  mesCorte: string
): Lancamento[] {
  parseMes(mesCorte);
  const atualizados: Lancamento[] = [];
  for (const l of lancamentosExistentes || []) {
    if (l.recorrencia_id !== recorrenteAtualizada.id) continue;
    if (l.status !== 'previsto') continue;
    const mesLanc = l.data?.slice(0, 7);
    if (!mesLanc || mesLanc < mesCorte) continue;

    atualizados.push({
      ...l,
      data: recorrenteAtualizada.dia_vencimento
        ? dataNoMes(mesLanc, recorrenteAtualizada.dia_vencimento)
        : l.data,
      descricao: recorrenteAtualizada.descricao ?? l.descricao,
      valor: recorrenteAtualizada.valor_estimado !== undefined
        ? roundMoney(recorrenteAtualizada.valor_estimado)
        : l.valor,
      forma_pagamento: recorrenteAtualizada.forma_pagamento ?? l.forma_pagamento,
      cartao_id: recorrenteAtualizada.cartao_id ?? l.cartao_id,
      grupo: recorrenteAtualizada.grupo ?? l.grupo,
      categoria: recorrenteAtualizada.categoria ?? l.categoria,
    });
  }
  return atualizados;
}

export function sincronizarPrevistosDaRecorrente(
  recorrenteAtualizada: Recorrente,
  lancamentosExistentes: readonly Lancamento[],
  mesCorte: string
): { lancamentos: Lancamento[]; alterados: number } {
  parseMes(mesCorte);
  const mesInicio = mesDeData(recorrenteAtualizada.data_inicio);
  const corteEfetivo = mesInicio < mesCorte ? mesInicio : mesCorte;
  const next: Lancamento[] = [];
  let alterados = 0;

  for (const l of lancamentosExistentes || []) {
    if (l.recorrencia_id !== recorrenteAtualizada.id || l.status !== 'previsto') {
      next.push(l);
      continue;
    }
    const mesLanc = l.data?.slice(0, 7);
    if (!mesLanc) {
      next.push(l);
      continue;
    }

    const info = calcularParcelaNoMes(recorrenteAtualizada, mesLanc);
    // Remove previstos que ficaram fora da janela ativa (ex.: data_inicio adiada para mês futuro ou parcelas reduzidas)
    if (!info.ativaNoMes) {
      alterados += 1;
      continue;
    }

    if (mesLanc < corteEfetivo) {
      next.push(l);
      continue;
    }

    const atualizado: Lancamento = {
      ...l,
      data: dataNoMes(mesLanc, recorrenteAtualizada.dia_vencimento),
      tipo: recorrenteAtualizada.tipo,
      descricao: recorrenteAtualizada.descricao,
      valor: roundMoney(recorrenteAtualizada.valor_estimado),
      forma_pagamento: recorrenteAtualizada.forma_pagamento,
      cartao_id: recorrenteAtualizada.cartao_id,
      grupo: recorrenteAtualizada.grupo,
      categoria: recorrenteAtualizada.categoria,
      parcela: info.labelParcela,
    };

    const mudou =
      atualizado.data !== l.data ||
      atualizado.tipo !== l.tipo ||
      atualizado.descricao !== l.descricao ||
      atualizado.valor !== l.valor ||
      atualizado.forma_pagamento !== l.forma_pagamento ||
      atualizado.cartao_id !== l.cartao_id ||
      atualizado.grupo !== l.grupo ||
      atualizado.categoria !== l.categoria ||
      atualizado.parcela !== l.parcela;

    if (mudou) alterados += 1;
    next.push(atualizado);
  }

  return { lancamentos: next, alterados };
}

export function removerPrevistosDaRecorrente(
  recorrenciaId: string,
  lancamentosExistentes: readonly Lancamento[] = [],
  { mesCorte = null, incluirDispensados = false }: { mesCorte?: string | null; incluirDispensados?: boolean } = {}
): { lancamentos: Lancamento[]; removidos: number } {
  if (mesCorte) parseMes(mesCorte);
  const next: Lancamento[] = [];
  let removidos = 0;

  for (const l of lancamentosExistentes || []) {
    if (l.recorrencia_id !== recorrenciaId) {
      next.push(l);
      continue;
    }
    const isPrevisto = l.status === 'previsto';
    const isDispensado = incluirDispensados && l.status === 'dispensado';
    if (!isPrevisto && !isDispensado) {
      next.push(l);
      continue;
    }
    const mesLanc = l.data?.slice(0, 7) || '';
    if (mesCorte && mesLanc && mesLanc < mesCorte) {
      next.push(l);
      continue;
    }
    removidos += 1;
  }

  return { lancamentos: next, removidos };
}
