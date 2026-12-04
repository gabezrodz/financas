import type { EscopoOrcamento, Lancamento, OrcamentoTeto } from '../../core/schema.ts';
import { roundMoney, filterLancamentos } from '../lancamentos/lancamentos-domain.ts';
import { formatBRL } from '../../shared/format.ts';

export type AlertaOrcamento = 'ok' | 'atencao' | 'estourado';

export interface AvaliacaoOrcamento {
  mes: string;
  escopo: EscopoOrcamento;
  nome: string;
  teto: number;
  realizado: number;
  previsto: number;
  total: number;
  restante: number;
  percentual: number;
  alerta: AlertaOrcamento;
}

export interface ImpactoTetoSimulado {
  escopo: EscopoOrcamento;
  nome: string;
  teto: number;
  antes: number;
  depois: number;
  restanteDepois: number;
  percentualAntes: number;
  percentualDepois: number;
  alertaAntes: AlertaOrcamento;
  alertaDepois: AlertaOrcamento;
}

export interface NotificacaoTeto {
  severity: 'warning' | 'error';
  avaliacao: AvaliacaoOrcamento;
  mensagem: string;
}

function classificarAlerta(total: number, limite: number): { percentual: number; alerta: AlertaOrcamento } {
  const percentual = limite > 0 ? roundMoney((total / limite) * 100) : 0;
  let alerta: AlertaOrcamento = 'ok';
  if (limite > 0 && total > limite) alerta = 'estourado';
  else if (limite > 0 && percentual >= 80) alerta = 'atencao';
  return { percentual, alerta };
}

export function avaliarOrcamentoMes(
  mes: string,
  { lancamentos = [], tetos = [] }: { lancamentos?: readonly Lancamento[]; tetos?: readonly OrcamentoTeto[] } = {}
): AvaliacaoOrcamento[] {
  const tetosDoMes = (tetos || []).filter((t) => t.mes === mes);
  if (!tetosDoMes.length) return [];

  const byGrupo = new Map<string, { realizado: number; previsto: number }>();
  const byCategoria = new Map<string, { realizado: number; previsto: number }>();

  for (const s of filterLancamentos(lancamentos, { mes, tipo: 'saida' })) {
    const val = Number(s.valor) || 0;
    const isReal = s.status === 'realizado';
    if (s.grupo) {
      const acc = byGrupo.get(s.grupo) || { realizado: 0, previsto: 0 };
      if (isReal) acc.realizado += val;
      else acc.previsto += val;
      byGrupo.set(s.grupo, acc);
    }
    if (s.categoria) {
      const acc = byCategoria.get(s.categoria) || { realizado: 0, previsto: 0 };
      if (isReal) acc.realizado += val;
      else acc.previsto += val;
      byCategoria.set(s.categoria, acc);
    }
  }

  return tetosDoMes.map((teto) => {
    const acc = (teto.escopo === 'grupo' ? byGrupo.get(teto.nome) : byCategoria.get(teto.nome)) || {
      realizado: 0,
      previsto: 0,
    };
    const realizado = roundMoney(acc.realizado);
    const previsto = roundMoney(acc.previsto);
    const total = roundMoney(realizado + previsto);
    const limite = roundMoney(Number(teto.valor_teto) || 0);
    const { percentual, alerta } = classificarAlerta(total, limite);

    return {
      mes: teto.mes,
      escopo: teto.escopo,
      nome: teto.nome,
      teto: limite,
      realizado,
      previsto,
      total,
      restante: roundMoney(limite - total),
      percentual,
      alerta,
    };
  });
}

export function simularImpactoTetos({
  mes,
  grupo,
  categoria,
  valor,
  excluirId,
  lancamentos = [],
  tetos = [],
}: {
  mes: string;
  grupo: string;
  categoria: string;
  valor: number;
  excluirId?: string;
  lancamentos?: readonly Lancamento[];
  tetos?: readonly OrcamentoTeto[];
}): ImpactoTetoSimulado[] {
  if (!/^\d{4}-\d{2}$/.test(String(mes || ''))) return [];
  const tetosRelevantes = (tetos || []).filter(
    (t) =>
      t.mes === mes &&
      ((t.escopo === 'categoria' && categoria && t.nome === categoria) ||
        (t.escopo === 'grupo' && grupo && t.nome === grupo))
  );
  if (tetosRelevantes.length === 0) return [];

  const baseLancamentos = excluirId
    ? lancamentos.filter((l) => l.id !== excluirId)
    : lancamentos;
  const avaliacoesBase = avaliarOrcamentoMes(mes, {
    lancamentos: baseLancamentos,
    tetos: tetosRelevantes,
  });

  const delta = Math.max(0, roundMoney(Number(valor) || 0));

  return avaliacoesBase.map((av) => {
    const antes = av.total;
    const depois = roundMoney(antes + delta);
    const { percentual: percentualDepois, alerta: alertaDepois } = classificarAlerta(depois, av.teto);
    return {
      escopo: av.escopo,
      nome: av.nome,
      teto: av.teto,
      antes,
      depois,
      restanteDepois: roundMoney(av.teto - depois),
      percentualAntes: av.percentual,
      percentualDepois,
      alertaAntes: av.alerta,
      alertaDepois,
    };
  });
}

export function detectarAlertasTetoAposMudanca({
  mes,
  antesLancamentos,
  depoisLancamentos,
  tetos,
}: {
  mes: string;
  antesLancamentos: readonly Lancamento[];
  depoisLancamentos: readonly Lancamento[];
  tetos: readonly OrcamentoTeto[];
}): NotificacaoTeto[] {
  if (!/^\d{4}-\d{2}$/.test(String(mes || ''))) return [];
  const antesList = avaliarOrcamentoMes(mes, { lancamentos: antesLancamentos, tetos });
  const depoisList = avaliarOrcamentoMes(mes, { lancamentos: depoisLancamentos, tetos });
  const antesByKey = new Map(antesList.map((a) => [`${a.escopo}:${a.nome}`, a]));

  const alertas: NotificacaoTeto[] = [];
  for (const d of depoisList) {
    if (d.alerta === 'ok') continue;
    const prev = antesByKey.get(`${d.escopo}:${d.nome}`);
    const aumentou = !prev || d.total > prev.total;
    if (!aumentou) continue;

    if (d.alerta === 'estourado') {
      alertas.push({
        severity: 'error',
        avaliacao: d,
        mensagem: `Teto de ${d.nome} furado! ${formatBRL(d.total)} de ${formatBRL(d.teto)} (estourou em ${formatBRL(Math.abs(d.restante))}).`,
      });
    } else if (d.alerta === 'atencao') {
      alertas.push({
        severity: 'warning',
        avaliacao: d,
        mensagem: `Atenção: ${d.nome} atingiu ${d.percentual.toFixed(0)}% do teto (restam ${formatBRL(d.restante)} de ${formatBRL(d.teto)}).`,
      });
    }
  }

  return alertas;
}

export function selecionarTetosParaCopiar(
  mesOrigem: string,
  mesDestino: string,
  tetos: readonly OrcamentoTeto[] = []
): OrcamentoTeto[] {
  const existentes = new Set(
    tetos.filter((t) => t.mes === mesDestino).map((t) => `${t.escopo}:${t.nome}`)
  );
  return tetos
    .filter((t) => t.mes === mesOrigem && !existentes.has(`${t.escopo}:${t.nome}`))
    .map((t) => ({ ...t, mes: mesDestino }));
}
