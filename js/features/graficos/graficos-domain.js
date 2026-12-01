import { GRUPOS, RESERVA_NOME, RESERVA_PADRAO, getDefaultPorcentagens } from '../../core/schema.js';
import { roundMoney, filterLancamentos } from '../lancamentos/lancamentos-domain.js';
import { projetarRecorrentesNoMes } from '../recorrentes/recorrentes-domain.js';
import { calcularPatrimonio } from '../patrimonio/patrimonio-domain.js';
import { avaliarReservaEmergencia, getUltimoValorPorCategoria } from '../liberdade/liberdade-domain.js';

export function calcularSomaCategorias({ categoriasSelecionadas = [], gastosPorCategoria = [] } = {}) {
  const selected = new Set(categoriasSelecionadas);
  let pix = 0;
  let cartao = 0;
  for (const c of gastosPorCategoria) {
    if (!selected.has(c.nome)) continue;
    pix += Number(c.pix) || 0;
    cartao += Number(c.cartao) || 0;
  }
  pix = roundMoney(pix);
  cartao = roundMoney(cartao);
  const total = roundMoney(pix + cartao);
  return {
    total,
    pix,
    cartao,
    pctPix: total > 0 ? roundMoney((pix / total) * 100) : 0,
    pctCartao: total > 0 ? roundMoney((cartao / total) * 100) : 0,
  };
}

export function calcularDadosGraficosMes({
  mes,
  hojeISO = new Date().toISOString().slice(0, 10),
  lancamentos = [],
  recorrentes = [],
  categorias = [],
  valoresInvestimento = [],
  contas = [],
  saldos = [],
  config = {},
} = {}) {
  const mesAtual = String(hojeISO).slice(0, 7);
  const ehFuturo = String(mes) > mesAtual;
  const pcts = { ...getDefaultPorcentagens(), ...(config?.porcentagens || {}) };

  const doMes = filterLancamentos(lancamentos, { mes });
  const proj = projetarRecorrentesNoMes(mes, recorrentes, lancamentos).filter((p) => !p.materializado);
  const todosDoMes = [...doMes, ...proj];

  let entradas = 0;
  let temRealizado = false;
  let temPrevisto = false;
  const grupoTotais = new Map(GRUPOS.map((g) => [g.nome, 0]));
  const catMap = new Map();

  for (const item of todosDoMes) {
    const val = Number(item.valor) || 0;
    if (item.status === 'realizado') temRealizado = true;
    else temPrevisto = true;

    if (item.tipo === 'entrada') {
      entradas += val;
      continue;
    }

    if (grupoTotais.has(item.grupo)) {
      grupoTotais.set(item.grupo, grupoTotais.get(item.grupo) + val);
    }

    const catNome = item.categoria || 'Sem categoria';
    const prev = catMap.get(catNome) || { nome: catNome, grupo: item.grupo || '', pix: 0, cartao: 0, total: 0 };
    if (item.forma_pagamento === 'cartao') prev.cartao += val;
    else prev.pix += val;
    prev.total += val;
    catMap.set(catNome, prev);
  }

  entradas = roundMoney(entradas);
  const fluxoPorGrupo = GRUPOS.map((g) => ({
    nome: g.nome,
    cor: g.cor,
    valor: roundMoney(grupoTotais.get(g.nome) || 0),
    pct: 0,
  }));
  const saidas = roundMoney(fluxoPorGrupo.reduce((acc, g) => acc + g.valor, 0));
  for (const g of fluxoPorGrupo) {
    g.pct = saidas > 0 ? roundMoney((g.valor / saidas) * 100) : 0;
  }

  const investidoMes = roundMoney(
    (grupoTotais.get('Liberdade financeira') || 0) + (grupoTotais.get('Metas') || 0)
  );
  const balanco = roundMoney(entradas - saidas);

  // Saldo em conta = soma do último saldo de contas conta_corrente + carteira ativas
  const pat = calcularPatrimonio({ contas, saldos });
  const saldoEmConta = roundMoney(
    pat.porConta
      .filter((c) => c.tipo === 'conta_corrente' || c.tipo === 'carteira')
      .reduce((acc, c) => acc + c.saldoAtual, 0)
  );

  // Meta x real (% da renda)
  const linhasMetaReal = GRUPOS.map((g) => {
    const valor = roundMoney(grupoTotais.get(g.nome) || 0);
    const metaPct = Number(pcts[g.nome] ?? g.porcentagemInicial);
    const realPct = entradas > 0 ? roundMoney((valor / entradas) * 100) : 0;
    return {
      nome: g.nome,
      cor: g.cor,
      metaPct,
      realPct,
      acima: realPct > metaPct,
    };
  });
  const totalRealPct = entradas > 0 ? roundMoney((saidas / entradas) * 100) : 0;
  const maxPct = Math.max(0, totalRealPct, ...linhasMetaReal.map((l) => l.realPct));
  const escalaMax = Math.max(125, Math.ceil((maxPct + 10) / 25) * 25);

  // Alocação dos investimentos (posição de hoje — fixa independente do mês selecionado!)
  const latestInv = getUltimoValorPorCategoria(valoresInvestimento);
  const aportadoHistByCat = new Map();
  for (const l of lancamentos) {
    if (!l || l.tipo !== 'saida' || l.status !== 'realizado') continue;
    if (l.grupo !== 'Liberdade financeira' && l.grupo !== 'Metas') continue;
    aportadoHistByCat.set(l.categoria, roundMoney((aportadoHistByCat.get(l.categoria) || 0) + (Number(l.valor) || 0)));
  }

  const valorCategoriaHoje = (catNome) => {
    if (latestInv.has(catNome)) return latestInv.get(catNome).valor;
    return aportadoHistByCat.get(catNome) || 0;
  };

  const reservaTotal = roundMoney(valorCategoriaHoje(RESERVA_NOME));
  const reservaInfo = avaliarReservaEmergencia(reservaTotal, {
    minimo: config?.reserva_minimo ?? RESERVA_PADRAO.minimo,
    ideal: config?.reserva_ideal ?? RESERVA_PADRAO.ideal,
  });

  const catsLibSemRes = categorias
    .filter((c) => c.tipo === 'saida' && c.grupo === 'Liberdade financeira' && c.ativa !== false && !c.obrigatoria && c.categoria !== RESERVA_NOME)
    .map((c) => ({ nome: c.categoria, valor: roundMoney(valorCategoriaHoje(c.categoria)) }))
    .sort((a, b) => b.valor - a.valor);
  const libTotal = roundMoney(catsLibSemRes.reduce((acc, i) => acc + i.valor, 0));

  const catsMetas = categorias
    .filter((c) => c.tipo === 'saida' && c.grupo === 'Metas' && c.ativa !== false)
    .map((c) => ({ nome: c.categoria, valor: roundMoney(valorCategoriaHoje(c.categoria)) }))
    .sort((a, b) => b.valor - a.valor);
  const metasTotal = roundMoney(catsMetas.reduce((acc, i) => acc + i.valor, 0));

  const totalInvestido = roundMoney(reservaTotal + libTotal + metasTotal);
  const fatias = [
    {
      id: 'res',
      nome: RESERVA_NOME,
      curto: 'Reserva',
      cor: '#C98A1B',
      total: reservaTotal,
      pct: totalInvestido > 0 ? roundMoney((reservaTotal / totalInvestido) * 100) : 0,
      itens: [{ nome: RESERVA_NOME, valor: reservaTotal }],
      reservaInfo,
    },
    {
      id: 'lib',
      nome: 'Liberdade financeira',
      curto: 'Liberdade',
      cor: '#14A090',
      total: libTotal,
      pct: totalInvestido > 0 ? roundMoney((libTotal / totalInvestido) * 100) : 0,
      itens: catsLibSemRes,
    },
    {
      id: 'met',
      nome: 'Metas',
      curto: 'Metas',
      cor: '#8B5CF6',
      total: metasTotal,
      pct: totalInvestido > 0 ? roundMoney((metasTotal / totalInvestido) * 100) : 0,
      itens: catsMetas,
    },
  ];

  const gastosPorCategoria = [...catMap.values()]
    .map((c) => ({
      ...c,
      pix: roundMoney(c.pix),
      cartao: roundMoney(c.cartao),
      total: roundMoney(c.total),
    }))
    .sort((a, b) => b.total - a.total);

  const custosFixosItens = gastosPorCategoria.filter((c) => c.grupo === 'Custo fixo');
  const custosFixosTotal = roundMoney(custosFixosItens.reduce((acc, c) => acc + c.total, 0));
  const custosFixos = {
    total: custosFixosTotal,
    itens: custosFixosItens.map((c) => ({
      nome: c.nome,
      valor: c.total,
      pct: custosFixosTotal > 0 ? roundMoney((c.total / custosFixosTotal) * 100) : 0,
    })),
  };

  return {
    mes,
    ehFuturo,
    seloPeriodo: ehFuturo || (!temRealizado && temPrevisto)
      ? 'Valores previstos'
      : temPrevisto
        ? 'Realizado + previstos'
        : 'Realizado',
    kpis: {
      entradas,
      saidas,
      investidoMes,
      balanco,
      saldoEmConta,
    },
    fluxoPorGrupo,
    metaVsReal: {
      escalaMax,
      linhas: linhasMetaReal,
      total: { nome: 'Total', cor: 'var(--text)', metaPct: 100, realPct: totalRealPct, acima: totalRealPct > 100 },
    },
    alocacaoInvestimentos: {
      total: totalInvestido,
      fatias,
    },
    gastosPorCategoria,
    custosFixos,
  };
}
