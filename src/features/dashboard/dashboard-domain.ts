import {
  DEFAULT_METODOS_PAGAMENTO,
  GRUPOS,
  getDefaultPorcentagens,
  resolveMetodoPagamento,
  type Cartao,
  type GrupoNome,
  type Lancamento,
  type MetodoPagamento,
  type PorcentagensMap,
  type Recorrente,
} from '../../core/schema.ts';
import { roundMoney, filterLancamentos } from '../lancamentos/lancamentos-domain.ts';
import { projetarRecorrentesNoMes, type ProjecaoRecorrenteItem } from '../recorrentes/recorrentes-domain.ts';
import { shiftMes } from '../../shared/format.ts';

export type ItemFluxoMensal = Lancamento | ProjecaoRecorrenteItem;

export interface GrupoResumoMes {
  nome: GrupoNome;
  cor: string;
  porcentagem: number;
  alvo: number;
  realizado: number;
  previsto: number;
  total: number;
  percentualDoAlvo: number;
  acimaDoAlvo: boolean;
  diferenca: number;
  excessoComPrevistos: number;
  itensPrevistos: ItemFluxoMensal[];
}

export interface FormaPagamentoResumo {
  id: string;
  key: string;
  nome: string;
  cor: string;
  realizado: number;
  previsto: number;
  total: number;
  itensPrevistos: ItemFluxoMensal[];
}

export interface CategoriaTotalMes {
  grupo: string;
  categoria: string;
  total: number;
}

export interface ResumoMes {
  mes: string;
  entradasRealizadas: number;
  entradasPrevistas: number;
  entradasBase: number;
  saidasRealizadas: number;
  saidasPrevistas: number;
  saidasTotal: number;
  saldoRealizado: number;
  saldoProjetado: number;
  totalPixDinheiro: number;
  porGrupo: GrupoResumoMes[];
  porCartao: FormaPagamentoResumo[];
  porFormaPagamento: FormaPagamentoResumo[];
  porCategoria: CategoriaTotalMes[];
  proximasRecorrentes: ProjecaoRecorrenteItem[];
  lancamentosDoMes: Lancamento[];
}

export function calcularResumoMes(
  mes: string,
  {
    lancamentos = [],
    recorrentes = [],
    cartoes = [],
    porcentagens,
    metodosPagamento = DEFAULT_METODOS_PAGAMENTO,
  }: {
    lancamentos?: readonly Lancamento[];
    recorrentes?: readonly Recorrente[];
    cartoes?: readonly Cartao[];
    porcentagens?: Partial<PorcentagensMap>;
    metodosPagamento?: readonly MetodoPagamento[];
  } = {}
): ResumoMes {
  const pcts = { ...getDefaultPorcentagens(), ...(porcentagens || {}) };
  const doMes = filterLancamentos(lancamentos, { mes });

  const projDoMes = projetarRecorrentesNoMes(mes, recorrentes, lancamentos);
  const naoMaterializadas = projDoMes.filter((p) => !p.materializado);

  let entradasRealizadas = 0;
  let entradasPrevistas = 0;
  let saidasRealizadas = 0;
  let saidasPrevistas = 0;
  let totalPixDinheiro = 0;
  const outrosAcc = new Map<string, { realizado: number; previsto: number; itensPrevistos: ItemFluxoMensal[] }>();

  const grupoMap = new Map(
    GRUPOS.map((g) => [
      g.nome,
      {
        nome: g.nome,
        cor: g.cor,
        porcentagem: Number(pcts[g.nome] ?? g.porcentagemInicial),
        realizado: 0,
        previsto: 0,
        itensPrevistos: [] as ItemFluxoMensal[],
      },
    ])
  );
  const cartaoById = new Map((cartoes || []).map((c) => [c.id, c]));
  const cartaoAcc = new Map<string, { realizado: number; previsto: number; itensPrevistos: ItemFluxoMensal[] }>();
  const catTotais = new Map<string, CategoriaTotalMes>();

  const acumular = (item: ItemFluxoMensal) => {
    const val = Number(item.valor) || 0;
    const isReal = item.status === 'realizado';
    if (item.tipo === 'entrada') {
      if (isReal) entradasRealizadas += val;
      else entradasPrevistas += val;
      return;
    }

    if (isReal) saidasRealizadas += val;
    else saidasPrevistas += val;

    const g = grupoMap.get(item.grupo as GrupoNome);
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
      const formaKey = item.forma_pagamento && item.forma_pagamento !== 'cartao' ? item.forma_pagamento : 'pix_dinheiro';
      totalPixDinheiro += val;
      const prev = outrosAcc.get(formaKey) || { realizado: 0, previsto: 0, itensPrevistos: [] };
      if (isReal) prev.realizado += val;
      else {
        prev.previsto += val;
        prev.itensPrevistos.push(item);
      }
      outrosAcc.set(formaKey, prev);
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

  const sortByDate = (a: ItemFluxoMensal, b: ItemFluxoMensal) => String(a.data || '').localeCompare(String(b.data || ''));

  const porGrupo: GrupoResumoMes[] = GRUPOS.map((g) => {
    const acc = grupoMap.get(g.nome)!;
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

  const porCartao: FormaPagamentoResumo[] = [];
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

  const metodosList = metodosPagamento.length > 0 ? metodosPagamento : DEFAULT_METODOS_PAGAMENTO;
  const chavesOutros = new Set<string>(outrosAcc.keys());
  if (chavesOutros.size === 0) {
    const primeiroAtivo = metodosList.find((m) => m.ativo) || metodosList[0];
    if (primeiroAtivo) chavesOutros.add(primeiroAtivo.id);
  }
  const porOutros: FormaPagamentoResumo[] = [];
  for (const key of chavesOutros) {
    const acc = outrosAcc.get(key) || { realizado: 0, previsto: 0, itensPrevistos: [] };
    const meta = resolveMetodoPagamento(key, metodosList);
    const realizado = roundMoney(acc.realizado);
    const previsto = roundMoney(acc.previsto);
    porOutros.push({
      id: meta.id,
      key: meta.id,
      nome: meta.nome,
      cor: meta.cor,
      realizado,
      previsto,
      total: roundMoney(realizado + previsto),
      itensPrevistos: acc.itensPrevistos.slice().sort(sortByDate),
    });
  }
  porOutros.sort((a, b) => b.total - a.total);

  const porFormaPagamento: FormaPagamentoResumo[] = [...porCartao, ...porOutros];

  const porCategoria = [...catTotais.values()]
    .map((c) => ({ ...c, total: roundMoney(c.total) }))
    .sort((a, b) => b.total - a.total);

  const proximasRecorrentes = projetarRecorrentesNoMes(shiftMes(mes, 1), recorrentes, lancamentos);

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

export interface VisaoAnualMes {
  mes: string;
  entradas: number;
  saidas: number;
  saldo: number;
}

export function calcularVisaoAnual(
  ano: number | string,
  { lancamentos = [], recorrentes = [] }: { lancamentos?: readonly Lancamento[]; recorrentes?: readonly Recorrente[] } = {}
): VisaoAnualMes[] {
  const prefix = `${ano}-`;
  const porMes = new Map<string, Lancamento[]>();
  for (const l of lancamentos || []) {
    if (!l || !l.data || !l.data.startsWith(prefix)) continue;
    const mes = l.data.slice(0, 7);
    const bucket = porMes.get(mes);
    if (bucket) bucket.push(l);
    else porMes.set(mes, [l]);
  }

  const meses: VisaoAnualMes[] = [];
  for (let m = 1; m <= 12; m += 1) {
    const mes = `${ano}-${String(m).padStart(2, '0')}`;
    const rawMes = porMes.get(mes) || [];
    const projNaoMat = projetarRecorrentesNoMes(mes, recorrentes, rawMes).filter((p) => !p.materializado);

    let entradasRealizadas = 0;
    let entradasPrevistas = 0;
    let saidasRealizadas = 0;
    let saidasPrevistas = 0;

    for (const l of rawMes) {
      if (l.status === 'dispensado') continue;
      const val = Number(l.valor) || 0;
      if (l.tipo === 'entrada') {
        if (l.status === 'realizado') entradasRealizadas += val;
        else entradasPrevistas += val;
      } else {
        if (l.status === 'realizado') saidasRealizadas += val;
        else saidasPrevistas += val;
      }
    }
    for (const p of projNaoMat) {
      const val = Number(p.valor) || 0;
      if (p.tipo === 'entrada') {
        if (p.status === 'realizado') entradasRealizadas += val;
        else entradasPrevistas += val;
      } else {
        if (p.status === 'realizado') saidasRealizadas += val;
        else saidasPrevistas += val;
      }
    }

    const entradas = roundMoney(roundMoney(entradasRealizadas) + roundMoney(entradasPrevistas));
    const saidas = roundMoney(roundMoney(saidasRealizadas) + roundMoney(saidasPrevistas));
    meses.push({
      mes,
      entradas,
      saidas,
      saldo: roundMoney(entradas - saidas),
    });
  }
  return meses;
}
