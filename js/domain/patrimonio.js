import { roundMoney } from './lancamentos.js';

export function calcularPatrimonio({ contas = [], saldos = [] } = {}) {
  const ativas = (contas || []).filter((c) => c.ativa !== false);
  const saldosOrdenados = (saldos || [])
    .slice()
    .sort((a, b) => String(a.data || '').localeCompare(String(b.data || '')));

  const ultimoPorConta = new Map();
  for (const s of saldosOrdenados) {
    ultimoPorConta.set(s.conta_id, s);
  }

  const porConta = ativas.map((c) => {
    const ultimo = ultimoPorConta.get(c.id);
    return {
      ...c,
      saldoAtual: roundMoney(ultimo ? Number(ultimo.saldo) : Number(c.saldo_inicial) || 0),
      dataUltimoSaldo: ultimo ? ultimo.data : c.data_saldo_inicial || '',
    };
  });

  const total = roundMoney(porConta.reduce((acc, c) => acc + c.saldoAtual, 0));

  // Evolução temporal reconstruída nas datas de snapshot + data_saldo_inicial
  const datas = new Set();
  for (const c of ativas) {
    if (c.data_saldo_inicial) datas.add(c.data_saldo_inicial);
  }
  for (const s of saldosOrdenados) {
    if (s.data) datas.add(s.data);
  }
  const datasOrdenadas = [...datas].sort();
  const evolucao = datasOrdenadas.map((data) => {
    let soma = 0;
    for (const c of ativas) {
      let valor = c.data_saldo_inicial && c.data_saldo_inicial <= data ? Number(c.saldo_inicial) || 0 : 0;
      for (const s of saldosOrdenados) {
        if (s.conta_id === c.id && s.data <= data) {
          valor = Number(s.saldo) || 0;
        }
      }
      soma += valor;
    }
    return { data, total: roundMoney(soma) };
  });

  return { total, porConta, evolucao };
}

export function calcularProgressoMetas(metas = []) {
  return (metas || [])
    .filter((m) => m.ativa !== false)
    .map((m) => {
      const alvo = roundMoney(Number(m.valor_alvo) || 0);
      const atual = roundMoney(Number(m.valor_atual) || 0);
      const percentual = alvo > 0 ? roundMoney(Math.min(100, (atual / alvo) * 100)) : 0;
      return {
        ...m,
        valor_alvo: alvo,
        valor_atual: atual,
        percentual,
        restante: roundMoney(Math.max(0, alvo - atual)),
      };
    });
}
