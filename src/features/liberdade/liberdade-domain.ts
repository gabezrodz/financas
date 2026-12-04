import {
  RESERVA_NOME,
  RESERVA_PADRAO,
  TIPO_INVESTIMENTO_LABELS,
  type Categoria,
  type Lancamento,
  type Meta,
  type ParsedConfig,
  type TipoInvestimento,
  type ValorInvestimento,
} from '../../core/schema.ts';
import { roundMoney } from '../lancamentos/lancamentos-domain.ts';

const INV_PALETTE = ['var(--s-amber)', 'var(--s-blue)', 'var(--s-teal)', 'var(--s-violet)', 'var(--s-green)', 'var(--s-magenta)'] as const;

function formatReaisInteiro(val: number): string {
  return `R$ ${Math.round(Math.abs(Number(val) || 0)).toLocaleString('pt-BR')}`;
}

export type ReservaStatus = 'abaixo_minimo' | 'minimo_atingido' | 'completa';

export interface ReservaAvaliacao {
  valorHoje: number;
  minimo: number;
  ideal: number;
  pctIdeal: number;
  posMinPct: number;
  status: ReservaStatus;
  mensagem: string;
}

export function avaliarReservaEmergencia(
  valorHoje: number,
  { minimo = RESERVA_PADRAO.minimo, ideal = RESERVA_PADRAO.ideal }: { minimo?: number; ideal?: number } = {}
): ReservaAvaliacao {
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

export function getUltimoValorPorCategoria(
  valoresInvestimento: readonly ValorInvestimento[] = []
): Map<string, { data: string; valor: number }> {
  const latest = new Map<string, { data: string; valor: number }>();
  for (const row of valoresInvestimento) {
    if (!row || !row.categoria) continue;
    const prev = latest.get(row.categoria);
    if (!prev || String(row.data || '') >= String(prev.data || '')) {
      latest.set(row.categoria, { data: String(row.data || ''), valor: roundMoney(Number(row.valor) || 0) });
    }
  }
  return latest;
}

export interface ResumoCategoriaLiberdade {
  categoria: string;
  tipo_investimento: TipoInvestimento;
  tipoLabel: string;
  obrigatoria: boolean;
  cor: string;
  totalAportado: number;
  valorHoje: number;
  semSnapshot: boolean;
  dataAtualizacao: string;
  rendimentoValor: number;
  rendimentoPct: number;
  percentualGrupo: number;
}

export interface MetaLiberdadeResumo extends Meta {
  valorAtual: number;
  percentual: number;
  restante: number;
  alcancada: boolean;
  cor: string;
}

export interface ResumoLiberdade {
  metaLiberdade: number;
  totalInvestidoHoje: number;
  percentualMeta: number;
  faltaMeta: number;
  aportesMes: number;
  alvoMes: number;
  pctGrupo: number;
  totalAportado: number;
  rendimentoValor: number;
  rendimentoPct: number;
  reserva: ReservaAvaliacao;
  categorias: ResumoCategoriaLiberdade[];
  metas: MetaLiberdadeResumo[];
  ultimosAportes: Lancamento[];
}

export function calcularResumoLiberdade({
  mes,
  categorias = [],
  lancamentos = [],
  valoresInvestimento = [],
  metas = [],
  config = {},
}: {
  mes?: string;
  categorias?: readonly Categoria[];
  lancamentos?: readonly Lancamento[];
  valoresInvestimento?: readonly ValorInvestimento[];
  metas?: readonly Meta[];
  config?: Partial<ParsedConfig>;
} = {}): ResumoLiberdade {
  const catsLib = categorias
    .filter((c) => c.tipo === 'saida' && c.grupo === 'Liberdade financeira' && c.ativa !== false)
    .sort((a, b) => {
      if (a.obrigatoria && !b.obrigatoria) return -1;
      if (!a.obrigatoria && b.obrigatoria) return 1;
      return (Number(a.ordem) || 0) - (Number(b.ordem) || 0);
    });

  const latestByCat = getUltimoValorPorCategoria(valoresInvestimento);
  const aportadoByCat = new Map<string, number>();
  const aportesRealizados: Lancamento[] = [];
  let aportesMes = 0;
  let entradasMesSum = 0;

  for (const l of lancamentos) {
    if (!l || l.status === 'dispensado') continue;
    const val = Number(l.valor) || 0;
    const dataStr = String(l.data || '');
    if (mes && l.tipo === 'entrada' && dataStr.startsWith(mes)) {
      entradasMesSum += val;
      continue;
    }
    if (l.tipo === 'saida' && l.grupo === 'Liberdade financeira' && l.status === 'realizado') {
      aportesRealizados.push(l);
      aportadoByCat.set(l.categoria, roundMoney((aportadoByCat.get(l.categoria) || 0) + val));
      if (mes && dataStr.startsWith(mes)) {
        aportesMes += val;
      }
    }
  }
  aportesMes = roundMoney(aportesMes);

  const entradasMes = mes ? roundMoney(entradasMesSum) : 0;
  const pctGrupo = Number(config?.porcentagens?.['Liberdade financeira'] ?? 25);
  const alvoMes = roundMoney((entradasMes * pctGrupo) / 100);

  const resumoCats: ResumoCategoriaLiberdade[] = catsLib.map((c, idx) => {
    const totalAportado = roundMoney(aportadoByCat.get(c.categoria) || 0);
    const snap = latestByCat.get(c.categoria);
    const semSnapshot = !snap;
    const valorHoje = semSnapshot ? totalAportado : snap.valor;
    const rendimentoValor = roundMoney(valorHoje - totalAportado);
    const rendimentoPct = totalAportado > 0 ? roundMoney((rendimentoValor / totalAportado) * 100) : 0;
    const tipoKey: TipoInvestimento = c.obrigatoria ? 'reserva' : ((c.tipo_investimento || 'outros') as TipoInvestimento);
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

  const metasAtivas: MetaLiberdadeResumo[] = metas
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
        cor: cat && cat !== '*' ? (catByName.get(cat)?.cor || 'var(--s-teal)') : 'var(--s-teal)',
      };
    });

  const ultimosAportes = aportesRealizados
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
