import { MODALIDADES_RECORRENTE, TIPOS, FORMAS_PAGAMENTO, GRUPO_NOMES } from '../../core/schema.js';
import { parseValorBRL, roundMoney, mesDeData, createLancamento } from '../lancamentos/lancamentos-domain.js';

function parseMes(mes) {
  if (typeof mes !== 'string' || !/^\d{4}-\d{2}$/.test(mes)) {
    throw new Error(`Mês inválido: "${mes}". Use AAAA-MM.`);
  }
  const [ano, m] = mes.split('-').map(Number);
  if (m < 1 || m > 12) throw new Error(`Mês inválido: "${mes}".`);
  return { ano, m };
}

export function diffMeses(mesA, mesB) {
  const a = parseMes(mesA);
  const b = parseMes(mesB);
  return (b.ano - a.ano) * 12 + (b.m - a.m);
}

export function dataNoMes(mes, diaVencimento) {
  const { ano, m } = parseMes(mes);
  const ultimoDia = new Date(Date.UTC(ano, m, 0)).getUTCDate();
  const dia = Math.max(1, Math.min(Number(diaVencimento) || 1, ultimoDia));
  return `${String(ano).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

export function createRecorrente(input, { id } = {}) {
  if (!id) throw new Error('id é obrigatório.');
  const tipo = input?.tipo || 'saida';
  if (!TIPOS.includes(tipo)) throw new Error(`Tipo inválido: "${tipo}".`);

  const valor_estimado = parseValorBRL(input?.valor_estimado ?? input?.valor);
  const descricao = String(input?.descricao || '').trim();
  if (!descricao) throw new Error('Descrição da recorrente é obrigatória.');

  const modalidade = input?.modalidade || 'permanente';
  if (!MODALIDADES_RECORRENTE.includes(modalidade)) {
    throw new Error(`Modalidade inválida: "${modalidade}".`);
  }

  const data_inicio = String(input?.data_inicio || '').slice(0, 10);
  mesDeData(data_inicio);
  const data_fim = input?.data_fim ? String(input.data_fim).slice(0, 10) : '';
  if (data_fim) mesDeData(data_fim);

  const dia_vencimento = Math.max(1, Math.min(31, Number(input?.dia_vencimento) || Number(data_inicio.slice(8, 10)) || 1));

  let total_parcelas = null;
  let parcela_inicial = 1;
  if (modalidade === 'temporaria') {
    total_parcelas = Number(input?.total_parcelas);
    if (!Number.isInteger(total_parcelas) || total_parcelas < 1) {
      throw new Error('Informe um número inteiro de parcelas (>= 1).');
    }
    parcela_inicial = Math.max(1, Number(input?.parcela_inicial) || 1);
  }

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
      if (!cartao_id) throw new Error('Selecione um cartão para recorrente no cartão.');
    }
    grupo = input?.grupo || '';
    if (!GRUPO_NOMES.includes(grupo)) throw new Error(`Grupo inválido: "${grupo}".`);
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

export function calcularParcelaNoMes(recorrente, mes) {
  parseMes(mes);
  if (!recorrente?.ativa) {
    return { ativaNoMes: false, numeroParcela: null, totalParcelas: null, labelParcela: '', saldoRestante: 0 };
  }
  const mesInicio = mesDeData(recorrente.data_inicio);
  const delta = diffMeses(mesInicio, mes);
  if (delta < 0) {
    return { ativaNoMes: false, numeroParcela: null, totalParcelas: null, labelParcela: '', saldoRestante: 0 };
  }
  if (recorrente.data_fim && diffMeses(mesDeData(recorrente.data_fim), mes) > 0) {
    return { ativaNoMes: false, numeroParcela: null, totalParcelas: null, labelParcela: '', saldoRestante: 0 };
  }

  if (recorrente.modalidade === 'temporaria') {
    const total = Number(recorrente.total_parcelas) || 0;
    const inicial = Number(recorrente.parcela_inicial) || 1;
    const numeroParcela = inicial + delta;
    if (numeroParcela > total) {
      return { ativaNoMes: false, numeroParcela: null, totalParcelas: total, labelParcela: '', saldoRestante: 0 };
    }
    const restantes = Math.max(0, total - numeroParcela);
    return {
      ativaNoMes: true,
      numeroParcela,
      totalParcelas: total,
      labelParcela: `${numeroParcela}/${total}`,
      saldoRestante: roundMoney(restantes * Number(recorrente.valor_estimado)),
    };
  }

  return {
    ativaNoMes: true,
    numeroParcela: null,
    totalParcelas: null,
    labelParcela: '',
    saldoRestante: 0,
  };
}

export function gerarPrevistosDoMes(mes, recorrentes, lancamentosExistentes, { makeId, now = new Date().toISOString() } = {}) {
  parseMes(mes);
  const existentes = new Set(
    (lancamentosExistentes || [])
      .filter((l) => l.recorrencia_id && l.data && l.data.slice(0, 7) === mes)
      .map((l) => `${l.recorrencia_id}::${mes}`)
  );

  const novos = [];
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

export function projetarRecorrentesNoMes(mes, recorrentes, lancamentosExistentes = []) {
  parseMes(mes);
  const porRec = new Map();
  for (const l of lancamentosExistentes || []) {
    if (l.recorrencia_id && l.data && l.data.slice(0, 7) === mes) {
      porRec.set(l.recorrencia_id, l);
    }
  }

  const projecao = [];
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

export function aplicarEdicaoRecorrenteEmPrevistos(recorrenteAtualizada, lancamentosExistentes, mesCorte) {
  parseMes(mesCorte);
  const atualizados = [];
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

export function removerPrevistosDaRecorrente(
  recorrenciaId,
  lancamentosExistentes = [],
  { mesCorte = null, incluirDispensados = false } = {}
) {
  if (mesCorte) parseMes(mesCorte);
  const next = [];
  let removidos = 0;

  for (const l of lancamentosExistentes || []) {
    if (l.recorrencia_id !== recorrenciaId) {
      next.push(l);
      continue;
    }
    const isPrevisto = l.status === 'previsto';
    const isDispensado = incluirDispensados && l.status === 'dispensado';
    if (!isPrevisto && !isDispensado) {
      // Nunca remove lançamentos já realizados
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
