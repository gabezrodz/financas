import { roundMoney } from '../lancamentos/lancamentos-domain.js';

export function buildAvisoKey(refId, data) {
  return `${String(refId || '').trim()}|${String(data || '').slice(0, 10)}`;
}

export function calcularAvisosDoDia({ hojeISO, lancamentos = [], avisos = [], conquistas = [] } = {}) {
  const hoje = String(hojeISO || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const mesAtual = hoje.slice(0, 7);

  const dispensados = new Set(
    avisos
      .filter((a) => a && a.dispensado_em)
      .map((a) => `${a.tipo}:${a.chave}`)
  );

  // 1. Conquistas novas (visto === false)
  const conquistasNovas = conquistas
    .filter((c) => c && !c.visto)
    .sort((a, b) => String(b.atingido_em || '').localeCompare(String(a.atingido_em || '')))
    .map((c) => ({
      tipo: 'conquista',
      ref_id: c.id,
      chave: c.id,
      data: String(c.atingido_em || hoje).slice(0, 10),
      conquista: c,
    }));

  // 2. Previstos atrasados (data < hoje), mais antigo -> mais novo
  const atrasados = lancamentos
    .filter((l) => l && l.status === 'previsto' && l.data && l.data < hoje)
    .sort((a, b) => a.data.localeCompare(b.data))
    .map((l) => ({
      tipo: 'atrasado',
      ref_id: l.id,
      chave: buildAvisoKey(l.id, l.data),
      data: l.data,
      lancamento: l,
    }))
    .filter((item) => !dispensados.has(`atrasado:${item.chave}`));

  // 3. Previstos de hoje (data === hoje)
  const deHoje = lancamentos
    .filter((l) => l && l.status === 'previsto' && l.data === hoje)
    .map((l) => ({
      tipo: 'hoje',
      ref_id: l.id,
      chave: buildAvisoKey(l.id, l.data),
      data: l.data,
      lancamento: l,
    }))
    .filter((item) => !dispensados.has(`hoje:${item.chave}`));

  // 4. Previstos de hoje já confirmados hoje
  const lancById = new Map(lancamentos.map((l) => [l.id, l]));
  const confirmadosHoje = avisos
    .filter((a) => a && a.tipo === 'confirmado_hoje' && !a.dispensado_em && String(a.chave || '').endsWith(`|${hoje}`))
    .map((a) => {
      const l = lancById.get(a.ref_id);
      if (!l || l.status !== 'realizado') return null;
      const chave = buildAvisoKey(l.id, hoje);
      if (dispensados.has(`confirmado_hoje:${chave}`)) return null;
      return {
        tipo: 'confirmado_hoje',
        ref_id: l.id,
        chave,
        data: hoje,
        lancamento: l,
      };
    })
    .filter(Boolean);

  // Resumo do mês atual: soma dos previstos restantes no mês (saídas e entradas ou saídas? RF-4.8: "Faltam R$ X previstos até o fim de dezembro")
  const restantesValor = roundMoney(
    lancamentos
      .filter((l) => l && l.status === 'previsto' && String(l.data || '').startsWith(mesAtual) && l.tipo === 'saida')
      .reduce((acc, l) => acc + (Number(l.valor) || 0), 0)
  );

  return {
    itens: [...conquistasNovas, ...atrasados, ...deHoje, ...confirmadosHoje],
    resumoMes: { restantesValor, mesISO: mesAtual },
  };
}
