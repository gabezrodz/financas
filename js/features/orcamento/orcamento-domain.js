import { roundMoney, filterLancamentos } from '../lancamentos/lancamentos-domain.js';

export function avaliarOrcamentoMes(mes, { lancamentos = [], tetos = [] } = {}) {
  const saidas = filterLancamentos(lancamentos, { mes, tipo: 'saida' });
  const tetosDoMes = (tetos || []).filter((t) => t.mes === mes);

  return tetosDoMes.map((teto) => {
    let realizado = 0;
    let previsto = 0;
    for (const s of saidas) {
      const match = teto.escopo === 'grupo' ? s.grupo === teto.nome : s.categoria === teto.nome;
      if (!match) continue;
      if (s.status === 'realizado') realizado += Number(s.valor) || 0;
      else previsto += Number(s.valor) || 0;
    }
    realizado = roundMoney(realizado);
    previsto = roundMoney(previsto);
    const total = roundMoney(realizado + previsto);
    const limite = roundMoney(Number(teto.valor_teto) || 0);
    const percentual = limite > 0 ? roundMoney((total / limite) * 100) : 0;
    let alerta = 'ok';
    if (limite > 0 && total > limite) alerta = 'estourado';
    else if (limite > 0 && percentual >= 80) alerta = 'atencao';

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
