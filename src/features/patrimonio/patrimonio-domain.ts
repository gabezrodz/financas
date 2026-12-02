import type { Conta, HistoricoContaEvento, Meta, Saldo } from '../../core/schema.ts';
import { roundMoney } from '../lancamentos/lancamentos-domain.ts';

export const FRASE_CONFIRMACAO_EXCLUSAO_CONTA = 'confirmo a exclusão com valores';

function normalizePhrase(text: unknown): string {
  return String(text || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export interface ValidarEncerramentoContaParams {
  conta: Conta;
  saldoAtual?: number;
  acao: 'arquivada' | 'excluida' | string;
  motivo: string;
  fraseConfirmacao?: string;
  id?: string | null;
  now?: string;
}

export function validarEncerramentoConta({
  conta,
  saldoAtual = 0,
  acao,
  motivo,
  fraseConfirmacao = '',
  id = null,
  now = new Date().toISOString(),
}: ValidarEncerramentoContaParams): HistoricoContaEvento {
  if (!conta?.id) throw new Error('Conta inválida.');
  if (acao !== 'arquivada' && acao !== 'excluida') {
    throw new Error('Ação deve ser "arquivada" ou "excluida".');
  }
  const motivoLimpo = String(motivo || '').trim();
  if (!motivoLimpo) {
    throw new Error('Informe o motivo para registrar no histórico.');
  }

  const saldo = roundMoney(Number(saldoAtual) || 0);
  const temValores = saldo > 0;

  if (acao === 'excluida' && temValores) {
    if (normalizePhrase(fraseConfirmacao) !== normalizePhrase(FRASE_CONFIRMACAO_EXCLUSAO_CONTA)) {
      throw new Error(
        `Esta conta possui saldo positivo. Para excluir com valores, digite exatamente: "${FRASE_CONFIRMACAO_EXCLUSAO_CONTA}".`
      );
    }
  }

  return {
    id: id || `hc-${Date.now().toString(36)}`,
    conta_id: conta.id,
    nome: conta.nome,
    tipo: conta.tipo || 'conta_corrente',
    acao,
    motivo: motivoLimpo,
    saldo_no_momento: saldo,
    confirmacao_com_valores: acao === 'excluida' && temValores,
    registrado_em: now,
  };
}

export interface ContaComSaldo extends Conta {
  saldoAtual: number;
  dataUltimoSaldo: string;
}

export interface EvolucaoPatrimonioPoint {
  data: string;
  total: number;
}

export interface PatrimonioResumo {
  total: number;
  porConta: ContaComSaldo[];
  evolucao: EvolucaoPatrimonioPoint[];
}

export function calcularPatrimonio({
  contas = [],
  saldos = [],
}: { contas?: readonly Conta[]; saldos?: readonly Saldo[] } = {}): PatrimonioResumo {
  const ativas = (contas || []).filter((c) => c.ativa !== false);
  const saldosOrdenados = (saldos || [])
    .slice()
    .sort((a, b) => String(a.data || '').localeCompare(String(b.data || '')));

  const ultimoPorConta = new Map<string, Saldo>();
  for (const s of saldosOrdenados) {
    ultimoPorConta.set(s.conta_id, s);
  }

  const porConta: ContaComSaldo[] = ativas.map((c) => {
    const ultimo = ultimoPorConta.get(c.id);
    return {
      ...c,
      saldoAtual: roundMoney(ultimo ? Number(ultimo.saldo) : Number(c.saldo_inicial) || 0),
      dataUltimoSaldo: ultimo ? ultimo.data : c.data_saldo_inicial || '',
    };
  });

  const total = roundMoney(porConta.reduce((acc, c) => acc + c.saldoAtual, 0));

  const datas = new Set<string>();
  for (const c of ativas) {
    if (c.data_saldo_inicial) datas.add(c.data_saldo_inicial);
  }
  for (const s of saldosOrdenados) {
    if (s.data) datas.add(s.data);
  }
  const datasOrdenadas = [...datas].sort();
  const evolucao: EvolucaoPatrimonioPoint[] = datasOrdenadas.map((data) => {
    let soma = 0;
    for (const c of ativas) {
      let valor = !c.data_saldo_inicial || c.data_saldo_inicial <= data ? Number(c.saldo_inicial) || 0 : 0;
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

export interface MetaComProgresso extends Meta {
  percentual: number;
  restante: number;
}

export function calcularProgressoMetas(metas: readonly Meta[] = []): MetaComProgresso[] {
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
