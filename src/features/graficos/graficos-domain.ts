import {
  GRUPOS,
  RESERVA_NOME,
  RESERVA_PADRAO,
  getDefaultPorcentagens,
  type Categoria,
  type Conta,
  type Lancamento,
  type ParsedConfig,
  type Recorrente,
  type Saldo,
  type ValorInvestimento,
} from '../../core/schema.ts';
import { roundMoney, filterLancamentos } from '../lancamentos/lancamentos-domain.ts';
import { projetarRecorrentesNoMes } from '../recorrentes/recorrentes-domain.ts';
import { calcularPatrimonio } from '../patrimonio/patrimonio-domain.ts';
import { avaliarReservaEmergencia, getUltimoValorPorCategoria, type ReservaAvaliacao } from '../liberdade/liberdade-domain.ts';

export interface GastoCategoriaItem {
  id: string;
  data: string;
  descricao: string;
  valor: number;
  forma_pagamento: string;
  status: string;
}

export interface GastoPorCategoria {
  nome: string;
  grupo: string;
  pix: number;
  cartao: number;
  total: number;
  itens: GastoCategoriaItem[];
}

export interface SomaCategoriasResult {
  total: number;
  pix: number;
  cartao: number;
  pctPix: number;
  pctCartao: number;
  detalhes: Array<{ nome: string; grupo: string; pix: number; cartao: number; total: number }>;
}

export function calcularSomaCategorias({
  categoriasSelecionadas = [],
  gastosPorCategoria = [],
}: {
  categoriasSelecionadas?: readonly string[];
  gastosPorCategoria?: readonly GastoPorCategoria[];
} = {}): SomaCategoriasResult {
  const selected = new Set(categoriasSelecionadas);
  let pix = 0;
  let cartao = 0;
  const detalhes: Array<{ nome: string; grupo: string; pix: number; cartao: number; total: number }> = [];
  for (const c of gastosPorCategoria) {
    if (!selected.has(c.nome)) continue;
    const cPix = Number(c.pix) || 0;
    const cCard = Number(c.cartao) || 0;
    pix += cPix;
    cartao += cCard;
    detalhes.push({ nome: c.nome, grupo: c.grupo, pix: roundMoney(cPix), cartao: roundMoney(cCard), total: roundMoney(cPix + cCard) });
  }
  pix = roundMoney(pix);
  cartao = roundMoney(cartao);
  const total = roundMoney(pix + cartao);
  detalhes.sort((a, b) => b.total - a.total);
  return {
    total,
    pix,
    cartao,
    pctPix: total > 0 ? roundMoney((pix / total) * 100) : 0,
    pctCartao: total > 0 ? roundMoney((cartao / total) * 100) : 0,
    detalhes,
  };
}

export interface FluxoGrupoItem {
  id: string;
  nome: string;
  cor: string;
  valor: number;
  pct: number;
  categorias: Array<{ nome: string; valor: number; pix: number; cartao: number; pctGrupo: number }>;
}

export interface MetaRealLinha {
  nome: string;
  cor: string;
  valor: number;
  metaValor: number;
  diferenca: number;
  metaPct: number;
  realPct: number;
  acima: boolean;
}

export interface AlocacaoItem {
  nome: string;
  valor: number;
  aportado: number;
  rendimento: number;
  rendimentoPct: number | null;
  temSnapshot: boolean;
}

export interface AlocacaoFatia {
  id: 'res' | 'lib' | 'met';
  nome: string;
  curto: string;
  cor: string;
  total: number;
  pct: number;
  itens: AlocacaoItem[];
  reservaInfo?: ReservaAvaliacao;
}

export interface DadosGraficosMes {
  mes: string;
  ehFuturo: boolean;
  seloPeriodo: string;
  kpis: {
    entradas: number;
    saidas: number;
    investidoMes: number;
    balanco: number;
    saldoEmConta: number;
  };
  fluxoPorGrupo: FluxoGrupoItem[];
  metaVsReal: {
    escalaMax: number;
    linhas: MetaRealLinha[];
    total: MetaRealLinha;
  };
  alocacaoInvestimentos: {
    total: number;
    fatias: AlocacaoFatia[];
  };
  gastosPorCategoria: GastoPorCategoria[];
  custosFixos: {
    total: number;
    itens: Array<{
      nome: string;
      valor: number;
      pix: number;
      cartao: number;
      pct: number;
      pctRenda: number;
      itens: GastoCategoriaItem[];
    }>;
  };
}

export function calcularDadosGraficosMes({
  mes = new Date().toISOString().slice(0, 7),
  hojeISO = new Date().toISOString().slice(0, 10),
  lancamentos = [],
  recorrentes = [],
  categorias = [],
  valoresInvestimento = [],
  contas = [],
  saldos = [],
  config = {},
}: {
  mes?: string;
  hojeISO?: string;
  lancamentos?: readonly Lancamento[];
  recorrentes?: readonly Recorrente[];
  categorias?: readonly Categoria[];
  valoresInvestimento?: readonly ValorInvestimento[];
  contas?: readonly Conta[];
  saldos?: readonly Saldo[];
  config?: Partial<ParsedConfig>;
} = {}): DadosGraficosMes {
  const mesAtual = String(hojeISO).slice(0, 7);
  const ehFuturo = String(mes) > mesAtual;
  const pcts = { ...getDefaultPorcentagens(), ...(config?.porcentagens || {}) };

  const doMes = filterLancamentos(lancamentos, { mes });
  const proj = projetarRecorrentesNoMes(mes, recorrentes, lancamentos).filter((p) => !p.materializado);
  const todosDoMes = [...doMes, ...proj];

  let entradas = 0;
  let saidasTotal = 0;
  let temRealizado = false;
  let temPrevisto = false;
  const grupoTotais = new Map<string, number>(GRUPOS.map((g) => [g.nome, 0]));
  const catMap = new Map<string, GastoPorCategoria>();

  for (const item of todosDoMes) {
    const val = Number(item.valor) || 0;
    if (item.status === 'realizado') temRealizado = true;
    else temPrevisto = true;

    if (item.tipo === 'entrada') {
      entradas += val;
      continue;
    }

    saidasTotal += val;
    if (grupoTotais.has(item.grupo)) {
      grupoTotais.set(item.grupo, (grupoTotais.get(item.grupo) || 0) + val);
    }

    const catNome = item.categoria || 'Sem categoria';
    const grupoKey = item.grupo || '';
    const catKey = `${grupoKey}::${catNome}`;
    const prev = catMap.get(catKey) || { nome: catNome, grupo: grupoKey, pix: 0, cartao: 0, total: 0, itens: [] };
    if (item.forma_pagamento === 'cartao') prev.cartao += val;
    else prev.pix += val;
    prev.total += val;
    prev.itens.push({
      id: ('id' in item ? item.id : '') || '',
      data: item.data || `${mes}-01`,
      descricao: item.descricao || catNome,
      valor: roundMoney(val),
      forma_pagamento: item.forma_pagamento || 'pix_dinheiro',
      status: item.status || 'realizado',
    });
    catMap.set(catKey, prev);
  }

  entradas = roundMoney(entradas);

  const gastosPorCategoria = [...catMap.values()]
    .map((c) => ({
      ...c,
      pix: roundMoney(c.pix),
      cartao: roundMoney(c.cartao),
      total: roundMoney(c.total),
      itens: c.itens.slice().sort((a, b) => b.valor - a.valor),
    }))
    .sort((a, b) => b.total - a.total);

  const fluxoPorGrupo: FluxoGrupoItem[] = GRUPOS.map((g) => {
    const valor = roundMoney(grupoTotais.get(g.nome) || 0);
    const catsDoGrupo = gastosPorCategoria
      .filter((c) => c.grupo === g.nome)
      .map((c) => ({
        nome: c.nome,
        valor: c.total,
        pix: c.pix,
        cartao: c.cartao,
        pctGrupo: valor > 0 ? roundMoney((c.total / valor) * 100) : 0,
      }));
    return {
      id: g.nome,
      nome: g.nome,
      cor: g.cor,
      valor,
      pct: 0,
      categorias: catsDoGrupo,
    };
  });
  const saidas = roundMoney(saidasTotal);
  for (const g of fluxoPorGrupo) {
    g.pct = saidas > 0 ? roundMoney((g.valor / saidas) * 100) : 0;
  }

  const investidoMes = roundMoney(
    (grupoTotais.get('Liberdade financeira') || 0) + (grupoTotais.get('Metas') || 0)
  );
  const balanco = roundMoney(entradas - saidas);

  const pat = calcularPatrimonio({ contas, saldos, incluirEvolucao: false });
  const saldoEmConta = roundMoney(
    pat.porConta
      .filter((c) => c.tipo === 'conta_corrente' || c.tipo === 'carteira')
      .reduce((acc, c) => acc + c.saldoAtual, 0)
  );

  const linhasMetaReal: MetaRealLinha[] = GRUPOS.map((g) => {
    const valor = roundMoney(grupoTotais.get(g.nome) || 0);
    const metaPct = Number(pcts[g.nome] ?? g.porcentagemInicial);
    const metaValor = roundMoney((entradas * metaPct) / 100);
    const realPct = entradas > 0 ? roundMoney((valor / entradas) * 100) : 0;
    return {
      nome: g.nome,
      cor: g.cor,
      valor,
      metaValor,
      diferenca: roundMoney(valor - metaValor),
      metaPct,
      realPct,
      acima: realPct > metaPct,
    };
  });
  const totalRealPct = entradas > 0 ? roundMoney((saidas / entradas) * 100) : 0;
  const maxPct = Math.max(0, totalRealPct, ...linhasMetaReal.map((l) => l.realPct));
  const escalaMax = Math.max(125, Math.ceil((maxPct + 10) / 25) * 25);

  const latestInv = getUltimoValorPorCategoria(valoresInvestimento);
  const aportadoHistByCat = new Map<string, number>();
  for (const l of lancamentos) {
    if (!l || l.tipo !== 'saida' || l.status !== 'realizado') continue;
    if (l.grupo !== 'Liberdade financeira' && l.grupo !== 'Metas') continue;
    aportadoHistByCat.set(l.categoria, roundMoney((aportadoHistByCat.get(l.categoria) || 0) + (Number(l.valor) || 0)));
  }

  const valorCategoriaHoje = (catNome: string): number => {
    const found = latestInv.get(catNome);
    if (found) return found.valor;
    return aportadoHistByCat.get(catNome) || 0;
  };

  const mapItemInvest = (catNome: string): AlocacaoItem => {
    const valor = roundMoney(valorCategoriaHoje(catNome));
    const aportado = roundMoney(aportadoHistByCat.get(catNome) || 0);
    const temSnapshot = latestInv.has(catNome);
    const rendimento = temSnapshot ? roundMoney(valor - aportado) : 0;
    const rendimentoPct = temSnapshot && aportado > 0 ? roundMoney((rendimento / aportado) * 100) : null;
    return { nome: catNome, valor, aportado, rendimento, rendimentoPct, temSnapshot };
  };

  const reservaItem = mapItemInvest(RESERVA_NOME);
  const reservaTotal = reservaItem.valor;
  const reservaInfo = avaliarReservaEmergencia(reservaTotal, {
    minimo: config?.reserva_minimo ?? RESERVA_PADRAO.minimo,
    ideal: config?.reserva_ideal ?? RESERVA_PADRAO.ideal,
  });

  const catsLibSemRes = categorias
    .filter((c) => c.tipo === 'saida' && c.grupo === 'Liberdade financeira' && c.ativa !== false && !c.obrigatoria && c.categoria !== RESERVA_NOME)
    .map((c) => mapItemInvest(c.categoria))
    .sort((a, b) => b.valor - a.valor);
  const libTotal = roundMoney(catsLibSemRes.reduce((acc, i) => acc + i.valor, 0));

  const catsMetas = categorias
    .filter((c) => c.tipo === 'saida' && c.grupo === 'Metas' && c.ativa !== false)
    .map((c) => mapItemInvest(c.categoria))
    .sort((a, b) => b.valor - a.valor);
  const metasTotal = roundMoney(catsMetas.reduce((acc, i) => acc + i.valor, 0));

  const totalInvestido = roundMoney(reservaTotal + libTotal + metasTotal);
  const fatias: AlocacaoFatia[] = [
    {
      id: 'res',
      nome: RESERVA_NOME,
      curto: 'Reserva',
      cor: 'var(--s-amber)',
      total: reservaTotal,
      pct: totalInvestido > 0 ? roundMoney((reservaTotal / totalInvestido) * 100) : 0,
      itens: [reservaItem],
      reservaInfo,
    },
    {
      id: 'lib',
      nome: 'Liberdade financeira',
      curto: 'Liberdade',
      cor: 'var(--s-teal)',
      total: libTotal,
      pct: totalInvestido > 0 ? roundMoney((libTotal / totalInvestido) * 100) : 0,
      itens: catsLibSemRes,
    },
    {
      id: 'met',
      nome: 'Metas',
      curto: 'Metas',
      cor: 'var(--s-violet)',
      total: metasTotal,
      pct: totalInvestido > 0 ? roundMoney((metasTotal / totalInvestido) * 100) : 0,
      itens: catsMetas,
    },
  ];

  const custosFixosItens = gastosPorCategoria.filter((c) => c.grupo === 'Custo fixo');
  const custosFixosTotal = roundMoney(custosFixosItens.reduce((acc, c) => acc + c.total, 0));
  const custosFixos = {
    total: custosFixosTotal,
    itens: custosFixosItens.map((c) => ({
      nome: c.nome,
      valor: c.total,
      pix: c.pix,
      cartao: c.cartao,
      pct: custosFixosTotal > 0 ? roundMoney((c.total / custosFixosTotal) * 100) : 0,
      pctRenda: entradas > 0 ? roundMoney((c.total / entradas) * 100) : 0,
      itens: c.itens,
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
      total: {
        nome: 'Total',
        cor: 'var(--ink)',
        valor: saidas,
        metaValor: entradas,
        diferenca: roundMoney(saidas - entradas),
        metaPct: 100,
        realPct: totalRealPct,
        acima: totalRealPct > 100,
      },
    },
    alocacaoInvestimentos: {
      total: totalInvestido,
      fatias,
    },
    gastosPorCategoria,
    custosFixos,
  };
}
