import {
  RESERVA_NOME,
  RESERVA_PADRAO,
  TIPO_INVESTIMENTO_LABELS,
} from '../../core/schema.js';
import { roundMoney, filterLancamentos } from '../lancamentos/lancamentos-domain.js';

const INV_PALETTE = ['var(--s-amber)', 'var(--s-blue)', 'var(--s-teal)', 'var(--s-violet)', 'var(--s-green)', 'var(--s-magenta)'];

function formatReaisInteiro(val) {
  return `R$ ${Math.round(Math.abs(Number(val) || 0)).toLocaleString('pt-BR')}`;
}

export function avaliarReservaEmergencia(valorHoje, { minimo = RESERVA_PADRAO.minimo, ideal = RESERVA_PADRAO.ideal } = {}) {
  const atual = roundMoney(Math.max(0, Number(valorHoje) || 0));
  const min = Math.max(1, Number(minimo) || RESERVA_PADRAO.minimo);
  const id = Math.max(min, Number(ideal) || RESERVA_PADRAO.ideal);
  const pctIdeal = Math.min(100, roundMoney((atual / id) * 100));
  const posMinPct = Math.min(100, roundMoney((min / id) * 100));

  if (atual < min) {
    return {
      valorHoje: atual,
      minimo: min,
      ideal: id,
      pctIdeal,
      posMinPct,
      status: 'abaixo_minimo',
      mensagem: `Abaixo do mínimo: faltam ${formatReaisInteiro(min - atual)}.`,
    };
  }
  if (atual < id) {
    return {
      valorHoje: atual,
      minimo: min,
      ideal: id,
      pctIdeal,
      posMinPct,
      status: 'minimo_atingido',
      mensagem: `Mínimo atingido, faltam ${formatReaisInteiro(id - atual)} para o ideal.`,
    };
  }
  return {
    valorHoje: atual,
    minimo: min,
    ideal: id,
    pctIdeal: 100,
    posMinPct,
    status: 'completa',
    mensagem: 'Reserva completa.',
  };
}

export function getUltimoValorPorCategoria(valoresInvestimento = []) {
  const latest = new Map();
  for (const row of valoresInvestimento) {
    if (!row || !row.categoria) continue;
    const prev = latest.get(row.categoria);
    if (!prev || String(row.data || '') >= String(prev.data || '')) {
      latest.set(row.categoria, { data: String(row.data || ''), valor: roundMoney(Number(row.valor) || 0) });
    }
  }
  return latest;
}

export function calcularResumoLiberdade({
  mes,
  categorias = [],
  lancamentos = [],
  valoresInvestimento = [],
  metas = [],
  config = {},
} = {}) {
  const catsLib = categorias
    .filter((c) => c.tipo === 'saida' && c.grupo === 'Liberdade financeira' && c.ativa !== false)
    .sort((a, b) => {
      if (a.obrigatoria && !b.obrigatoria) return -1;
      if (!a.obrigatoria && b.obrigatoria) return 1;
      return (Number(a.ordem) || 0) - (Number(b.ordem) || 0);
    });

  const latestByCat = getUltimoValorPorCategoria(valoresInvestimento);
  const aportadoByCat = new Map();
  let aportesMes = 0;

  for (const l of lancamentos) {
    if (!l || l.tipo !== 'saida' || l.grupo !== 'Liberdade financeira') continue;
    if (l.status !== 'realizado') continue;
    const val = Number(l.valor) || 0;
    aportadoByCat.set(l.categoria, roundMoney((aportadoByCat.get(l.categoria) || 0) + val));
    if (mes && String(l.data || '').startsWith(mes)) {
      aportesMes += val;
    }
  }
  aportesMes = roundMoney(aportesMes);

  // Base de entradas do mês (realizadas + previstas) para alvo do grupo
  const entradasMes = mes
    ? roundMoney(
        filterLancamentos(lancamentos, { mes, tipo: 'entrada' }).reduce((acc, l) => acc + (Number(l.valor) || 0), 0)
      )
    : 0;
  const pctGrupo = Number(config?.porcentagens?.['Liberdade financeira'] ?? 25);
  const alvoMes = roundMoney((entradasMes * pctGrupo) / 100);

  const resumoCats = catsLib.map((c, idx) => {
    const totalAportado = roundMoney(aportadoByCat.get(c.categoria) || 0);
    const snap = latestByCat.get(c.categoria);
    const semSnapshot = !snap;
    const valorHoje = semSnapshot ? totalAportado : snap.valor;
    const rendimentoValor = roundMoney(valorHoje - totalAportado);
    const rendimentoPct = totalAportado > 0 ? roundMoney((rendimentoValor / totalAportado) * 100) : 0;
    const tipoKey = c.obrigatoria ? 'reserva' : (c.tipo_investimento || 'outros');
    return {
      categoria: c.categoria,
      tipo_investimento: tipoKey,
      tipoLabel: TIPO_INVESTIMENTO_LABELS[tipoKey] || 'Outros',
      obrigatoria: Boolean(c.obrigatoria),
      cor: c.obrigatoria ? 'var(--s-teal)' : INV_PALETTE[(idx + 1) % INV_PALETTE.length],
      totalAportado,
      valorHoje,
      semSnapshot,
      dataAtualizacao: snap?.data || '',
      rendimentoValor,
      rendimentoPct,
      percentualGrupo: 0,
    };
  });

  const totalAportado = roundMoney(resumoCats.reduce((acc, c) => acc + c.totalAportado, 0));
  const totalInvestidoHoje = roundMoney(resumoCats.reduce((acc, c) => acc + c.valorHoje, 0));
  const rendimentoValor = roundMoney(totalInvestidoHoje - totalAportado);
  const rendimentoPct = totalAportado > 0 ? roundMoney((rendimentoValor / totalAportado) * 100) : 0;

  for (const c of resumoCats) {
    c.percentualGrupo = totalInvestidoHoje > 0 ? roundMoney((c.valorHoje / totalInvestidoHoje) * 100) : 0;
  }

  const catByName = new Map(resumoCats.map((c) => [c.categoria, c]));
  const reservaCat = catByName.get(RESERVA_NOME);
  const reserva = avaliarReservaEmergencia(reservaCat?.valorHoje || 0, {
    minimo: config?.reserva_minimo ?? RESERVA_PADRAO.minimo,
    ideal: config?.reserva_ideal ?? RESERVA_PADRAO.ideal,
  });

  const metaLiberdade = roundMoney(Number(config?.meta_liberdade) || 0);
  const percentualMeta = metaLiberdade > 0 ? roundMoney((totalInvestidoHoje / metaLiberdade) * 100) : 0;
  const faltaMeta = metaLiberdade > 0 ? roundMoney(Math.max(0, metaLiberdade - totalInvestidoHoje)) : 0;

  const metasAtivas = metas
    .filter((m) => m && m.ativa !== false)
    .map((m) => {
      const cat = String(m.categoria || '');
      let valorAtual = 0;
      if (cat === '*') {
        valorAtual = totalInvestidoHoje;
      } else if (cat) {
        valorAtual = catByName.get(cat)?.valorHoje ?? 0;
      } else {
        valorAtual = roundMoney(Number(m.valor_atual) || 0);
      }
      const alvo = roundMoney(Number(m.valor_alvo) || 0);
      const percentual = alvo > 0 ? Math.min(100, roundMoney((valorAtual / alvo) * 100)) : 0;
      const restante = roundMoney(Math.max(0, alvo - valorAtual));
      return {
        ...m,
        valorAtual,
        percentual,
        restante,
        alcancada: alvo > 0 && valorAtual >= alvo,
        cor: cat && cat !== '*' ? (catByName.get(cat)?.cor || '#14A090') : '#14A090',
      };
    });

  const ultimosAportes = lancamentos
    .filter((l) => l && l.tipo === 'saida' && l.grupo === 'Liberdade financeira' && l.status === 'realizado')
    .sort((a, b) => String(b.data || '').localeCompare(String(a.data || '')))
    .slice(0, 8);

  return {
    metaLiberdade,
    totalInvestidoHoje,
    percentualMeta,
    faltaMeta,
    aportesMes,
    alvoMes,
    pctGrupo,
    totalAportado,
    rendimentoValor,
    rendimentoPct,
    reserva,
    categorias: resumoCats,
    metas: metasAtivas,
    ultimosAportes,
  };
}
