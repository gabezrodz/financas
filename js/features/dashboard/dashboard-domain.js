import { GRUPOS, getDefaultPorcentagens } from '../../core/schema.js';
import { roundMoney, filterLancamentos } from '../lancamentos/lancamentos-domain.js';
import { projetarRecorrentesNoMes } from '../recorrentes/recorrentes-domain.js';

function proximoMes(mes) {
  const [ano, m] = mes.split('-').map(Number);
  return m === 12 ? `${ano + 1}-01` : `${ano}-${String(m + 1).padStart(2, '0')}`;
}

export function calcularResumoMes(mes, { lancamentos = [], recorrentes = [], cartoes = [], porcentagens } = {}) {
  const pcts = { ...getDefaultPorcentagens(), ...(porcentagens || {}) };
  const doMes = filterLancamentos(lancamentos, { mes });

  // Recorrentes ainda não materializadas entram como previsão do mês (inclusive meses futuros)
  const projDoMes = projetarRecorrentesNoMes(mes, recorrentes, lancamentos);
  const naoMaterializadas = projDoMes.filter((p) => !p.materializado);

  let entradasRealizadas = 0;
  let entradasPrevistas = 0;
  let saidasRealizadas = 0;
  let saidasPrevistas = 0;
  let totalPixDinheiro = 0;
  let pixRealizado = 0;
  let pixPrevisto = 0;
  const pixItensPrevistos = [];

  const grupoMap = new Map(
    GRUPOS.map((g) => [
      g.nome,
      { nome: g.nome, cor: g.cor, porcentagem: Number(pcts[g.nome] ?? g.porcentagemInicial), realizado: 0, previsto: 0, itensPrevistos: [] },
    ])
  );
  const cartaoById = new Map((cartoes || []).map((c) => [c.id, c]));
  const cartaoAcc = new Map();
  const catTotais = new Map();

  const acumular = (item) => {
    const val = Number(item.valor) || 0;
    const isReal = item.status === 'realizado';
    if (item.tipo === 'entrada') {
      if (isReal) entradasRealizadas += val;
      else entradasPrevistas += val;
      return;
    }

    if (isReal) saidasRealizadas += val;
    else saidasPrevistas += val;

    const g = grupoMap.get(item.grupo);
    if (g) {
      if (isReal) g.realizado += val;
      else {
        g.previsto += val;
        g.itensPrevistos.push(item);
      }
    }

    if (item.forma_pagamento === 'cartao' && item.cartao_id) {
      const prev = cartaoAcc.get(item.cartao_id) || { realizado: 0, previsto: 0, itensPrevistos: [] };
      if (isReal) prev.realizado += val;
      else {
        prev.previsto += val;
        prev.itensPrevistos.push(item);
      }
      cartaoAcc.set(item.cartao_id, prev);
    } else {
      totalPixDinheiro += val;
      if (isReal) pixRealizado += val;
      else {
        pixPrevisto += val;
        pixItensPrevistos.push(item);
      }
    }

    const catKey = `${item.grupo}::${item.categoria || 'Sem categoria'}`;
    const prevCat = catTotais.get(catKey) || { grupo: item.grupo, categoria: item.categoria || 'Sem categoria', total: 0 };
    prevCat.total += val;
    catTotais.set(catKey, prevCat);
  };

  for (const l of doMes) acumular(l);
  for (const p of naoMaterializadas) acumular(p);

  entradasRealizadas = roundMoney(entradasRealizadas);
  entradasPrevistas = roundMoney(entradasPrevistas);
  const entradasBase = roundMoney(entradasRealizadas + entradasPrevistas);
  saidasRealizadas = roundMoney(saidasRealizadas);
  saidasPrevistas = roundMoney(saidasPrevistas);
  const saidasTotal = roundMoney(saidasRealizadas + saidasPrevistas);

  const sortByDate = (a, b) => String(a.data || '').localeCompare(String(b.data || ''));

  const porGrupo = GRUPOS.map((g) => {
    const acc = grupoMap.get(g.nome);
    const realizado = roundMoney(acc.realizado);
    const previsto = roundMoney(acc.previsto);
    const total = roundMoney(realizado + previsto);
    const alvo = roundMoney((entradasBase * acc.porcentagem) / 100);
    const percentualDoAlvo = alvo > 0 ? roundMoney((total / alvo) * 100) : 0;
    const diferenca = roundMoney(total - alvo);
    const excessoComPrevistos = alvo > 0 && realizado <= alvo && total > alvo ? roundMoney(total - alvo) : 0;
    return {
      nome: acc.nome,
      cor: acc.cor,
      porcentagem: acc.porcentagem,
      alvo,
      realizado,
      previsto,
      total,
      percentualDoAlvo,
      acimaDoAlvo: alvo > 0 ? total > alvo : total > 0,
      diferenca,
      excessoComPrevistos,
      itensPrevistos: acc.itensPrevistos.slice().sort(sortByDate),
    };
  });

  const porCartao = [];
  for (const [id, acc] of cartaoAcc.entries()) {
    const card = cartaoById.get(id) || { id, nome: 'Cartão', cor: '#7C8A99' };
    const realizado = roundMoney(acc.realizado);
    const previsto = roundMoney(acc.previsto);
    porCartao.push({
      id: card.id,
      key: card.id,
      nome: card.nome,
      cor: card.cor,
      realizado,
      previsto,
      total: roundMoney(realizado + previsto),
      itensPrevistos: acc.itensPrevistos.slice().sort(sortByDate),
    });
  }
  porCartao.sort((a, b) => b.total - a.total);

  const porFormaPagamento = [
    ...porCartao,
    {
      id: 'pix_dinheiro',
      key: 'pix_dinheiro',
      nome: 'Pix e dinheiro',
      cor: 'var(--pix)',
      realizado: roundMoney(pixRealizado),
      previsto: roundMoney(pixPrevisto),
      total: roundMoney(totalPixDinheiro),
      itensPrevistos: pixItensPrevistos.slice().sort(sortByDate),
    },
  ];

  const porCategoria = [...catTotais.values()]
    .map((c) => ({ ...c, total: roundMoney(c.total) }))
    .sort((a, b) => b.total - a.total);

  const proximasRecorrentes = projetarRecorrentesNoMes(proximoMes(mes), recorrentes, lancamentos);

  return {
    mes,
    entradasRealizadas,
    entradasPrevistas,
    entradasBase,
    saidasRealizadas,
    saidasPrevistas,
    saidasTotal,
    saldoRealizado: roundMoney(entradasRealizadas - saidasRealizadas),
    saldoProjetado: roundMoney(entradasBase - saidasTotal),
    totalPixDinheiro: roundMoney(totalPixDinheiro),
    porGrupo,
    porCartao,
    porFormaPagamento,
    porCategoria,
    proximasRecorrentes,
    lancamentosDoMes: doMes.slice().sort((a, b) => b.data.localeCompare(a.data)),
  };
}

export function calcularVisaoAnual(ano, { lancamentos = [], recorrentes = [] } = {}) {
  const meses = [];
  for (let m = 1; m <= 12; m += 1) {
    const mes = `${ano}-${String(m).padStart(2, '0')}`;
    const res = calcularResumoMes(mes, { lancamentos, recorrentes });
    meses.push({
      mes,
      entradas: res.entradasBase,
      saidas: res.saidasTotal,
      saldo: res.saldoProjetado,
    });
  }
  return meses;
}
