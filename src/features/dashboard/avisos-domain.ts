import type { Aviso, Conquista, Lancamento } from '../../core/schema.ts';
import { roundMoney } from '../lancamentos/lancamentos-domain.ts';

export function buildAvisoKey(refId: unknown, data: unknown): string {
  return `${String(refId || '').trim()}|${String(data || '').slice(0, 10)}`;
}

export type AvisoItem =
  | {
      tipo: 'conquista';
      ref_id: string;
      chave: string;
      data: string;
      conquista: Conquista;
    }
  | {
      tipo: 'atrasado' | 'hoje' | 'confirmado_hoje';
      ref_id: string;
      chave: string;
      data: string;
      lancamento: Lancamento;
    };

export interface AvisosDoDiaResult {
  itens: AvisoItem[];
  resumoMes: {
    restantesValor: number;
    mesISO: string;
  };
}

export function calcularAvisosDoDia({
  hojeISO,
  lancamentos = [],
  avisos = [],
  conquistas = [],
}: {
  hojeISO?: string;
  lancamentos?: readonly Lancamento[];
  avisos?: readonly Aviso[];
  conquistas?: readonly Conquista[];
} = {}): AvisosDoDiaResult {
  const hoje = String(hojeISO || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const mesAtual = hoje.slice(0, 7);

  const dispensados = new Set(
    avisos
      .filter((a) => a && a.dispensado_em)
      .map((a) => `${a.tipo}:${a.chave}`)
  );

  // 1. Conquistas novas (visto === false)
  const conquistasNovas: AvisoItem[] = conquistas
    .filter((c) => c && !c.visto)
    .sort((a, b) => String(b.atingido_em || '').localeCompare(String(a.atingido_em || '')))
    .map((c) => ({
      tipo: 'conquista' as const,
      ref_id: c.id,
      chave: c.id,
      data: String(c.atingido_em || hoje).slice(0, 10),
      conquista: c,
    }));

  // 2. Previstos atrasados (data < hoje), mais antigo -> mais novo
  const atrasados: AvisoItem[] = lancamentos
    .filter((l) => l && l.status === 'previsto' && l.data && l.data < hoje)
    .sort((a, b) => a.data.localeCompare(b.data))
    .map((l) => ({
      tipo: 'atrasado' as const,
      ref_id: l.id,
      chave: buildAvisoKey(l.id, l.data),
      data: l.data,
      lancamento: l,
    }))
    .filter((item) => !dispensados.has(`atrasado:${item.chave}`));

  // 3. Previstos de hoje (data === hoje)
  const deHoje: AvisoItem[] = lancamentos
    .filter((l) => l && l.status === 'previsto' && l.data === hoje)
    .map((l) => ({
      tipo: 'hoje' as const,
      ref_id: l.id,
      chave: buildAvisoKey(l.id, l.data),
      data: l.data,
      lancamento: l,
    }))
    .filter((item) => !dispensados.has(`hoje:${item.chave}`));

  // 4. Previstos de hoje já confirmados hoje
  const lancById = new Map(lancamentos.map((l) => [l.id, l]));
  const confirmadosHoje: AvisoItem[] = [];
  for (const a of avisos) {
    if (!a || a.tipo !== 'confirmado_hoje' || a.dispensado_em || !String(a.chave || '').endsWith(`|${hoje}`)) continue;
    const l = lancById.get(a.ref_id);
    if (!l || l.status !== 'realizado') continue;
    const chave = buildAvisoKey(l.id, hoje);
    if (dispensados.has(`confirmado_hoje:${chave}`)) continue;
    confirmadosHoje.push({
      tipo: 'confirmado_hoje',
      ref_id: l.id,
      chave,
      data: hoje,
      lancamento: l,
    });
  }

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
