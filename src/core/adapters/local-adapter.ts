import {
  SUBCATEGORIAS_ENTRADA_INICIAIS,
  RESERVA_NOME,
  RESERVA_PADRAO,
  getDefaultPorcentagens,
  type AppState,
  type GrupoNome,
  type SheetName,
} from '../schema.ts';
import { migrarEstadoV1ParaV2 } from '../migrations.ts';
import type { StorageAdapter, StorageLike } from '../ports/storage-adapter.ts';

export function createEmptyState(): AppState {
  return {
    Lancamentos: [],
    Categorias: [
      ...SUBCATEGORIAS_ENTRADA_INICIAIS.map((categoria, i) => ({
        tipo: 'entrada' as const,
        grupo: '',
        categoria,
        ordem: i + 1,
        ativa: true,
        tipo_investimento: '' as const,
        obrigatoria: false,
      })),
      {
        tipo: 'saida' as const,
        grupo: 'Liberdade financeira',
        categoria: RESERVA_NOME,
        ordem: SUBCATEGORIAS_ENTRADA_INICIAIS.length + 1,
        ativa: true,
        tipo_investimento: 'reserva' as const,
        obrigatoria: true,
      },
    ],
    Cartoes: [],
    Recorrentes: [],
    Orcamento: [],
    Metas: [
      {
        id: 'meta-reserva-obrigatoria',
        nome: RESERVA_NOME,
        valor_alvo: RESERVA_PADRAO.ideal,
        prazo: '',
        valor_atual: 0,
        ativa: true,
        categoria: RESERVA_NOME,
        obrigatoria: true,
      },
    ],
    Contas: [],
    Saldos: [],
    Config: [
      { chave: 'porcentagens', valor: JSON.stringify(getDefaultPorcentagens()) },
      { chave: 'moeda', valor: 'BRL' },
      { chave: 'nome', valor: '' },
    ],
    Avisos: [],
    Conquistas: [],
    ValoresInvestimento: [],
  };
}

export function createDemoSeed(): AppState {
  const base = createEmptyState();
  base.Cartoes = [
    { id: 'card-nubank', nome: 'Nubank', cor: '#820AD1', dia_fechamento: 25, ativo: true },
    { id: 'card-bradesco', nome: 'Bradesco', cor: '#CC092F', dia_fechamento: 10, ativo: true },
  ];
  const saidaCats: Array<[GrupoNome, string[]]> = [
    ['Custo fixo', ['Aluguel', 'Mercado', 'Internet', 'Luz', 'Água', 'Saúde']],
    ['Liberdade financeira', ['Renda fixa', 'Tesouro Direto', 'Renda variável']],
    ['Metas', ['Viagem', 'Carro']],
    ['Conforto', ['Uber', 'Parcelas']],
    ['Lazer', ['iFood', 'Restaurantes', 'Cafés', 'Presentes']],
    ['Conhecimento', ['Cursos', 'Livros']],
  ];
  let ordem = 1;
  for (const [grupo, lista] of saidaCats) {
    for (const categoria of lista) {
      base.Categorias.push({
        tipo: 'saida',
        grupo,
        categoria,
        ordem: ordem++,
        ativa: true,
        tipo_investimento: '',
        obrigatoria: false,
      });
    }
  }
  base.Recorrentes = [
    {
      id: 'rec-aluguel', descricao: 'Aluguel', tipo: 'saida', valor_estimado: 1600, valor_variavel: false,
      forma_pagamento: 'pix_dinheiro', cartao_id: '', grupo: 'Custo fixo', categoria: 'Aluguel',
      dia_vencimento: 5, modalidade: 'permanente', total_parcelas: null, parcela_inicial: 1,
      data_inicio: '2026-11-05', data_fim: '', ativa: true,
    },
    {
      id: 'rec-luz', descricao: 'Conta de luz', tipo: 'saida', valor_estimado: 190, valor_variavel: true,
      forma_pagamento: 'pix_dinheiro', cartao_id: '', grupo: 'Custo fixo', categoria: 'Luz',
      dia_vencimento: 12, modalidade: 'permanente', total_parcelas: null, parcela_inicial: 1,
      data_inicio: '2026-11-12', data_fim: '', ativa: true,
    },
    {
      id: 'rec-notebook', descricao: 'Notebook', tipo: 'saida', valor_estimado: 870, valor_variavel: false,
      forma_pagamento: 'cartao', cartao_id: 'card-nubank', grupo: 'Conforto', categoria: 'Parcelas',
      dia_vencimento: 10, modalidade: 'temporaria', total_parcelas: 10, parcela_inicial: 1,
      data_inicio: '2026-09-10', data_fim: '', ativa: true,
    },
    {
      id: 'rec-curso', descricao: 'Curso de inglês', tipo: 'saida', valor_estimado: 390, valor_variavel: false,
      forma_pagamento: 'cartao', cartao_id: 'card-bradesco', grupo: 'Conhecimento', categoria: 'Cursos',
      dia_vencimento: 18, modalidade: 'temporaria', total_parcelas: 6, parcela_inicial: 1,
      data_inicio: '2026-11-18', data_fim: '', ativa: true,
    },
  ];
  base.Lancamentos = [
    { id: 'l-1', data: '2026-11-28', tipo: 'entrada', valor: 8500, descricao: 'Salário', forma_pagamento: '', cartao_id: '', grupo: '', categoria: 'Salário', status: 'realizado', recorrencia_id: '', parcela: '', conta_id: 'ct-nu', criado_em: '2026-11-28T09:00:00Z' },
    { id: 'l-2', data: '2026-11-20', tipo: 'entrada', valor: 1800, descricao: 'Projeto cliente', forma_pagamento: '', cartao_id: '', grupo: '', categoria: 'Clientes', status: 'realizado', recorrencia_id: '', parcela: '', conta_id: 'ct-nu', criado_em: '2026-11-20T14:00:00Z' },
    { id: 'l-3', data: '2026-11-05', tipo: 'saida', valor: 1600, descricao: 'Aluguel', forma_pagamento: 'pix_dinheiro', cartao_id: '', grupo: 'Custo fixo', categoria: 'Aluguel', status: 'realizado', recorrencia_id: 'rec-aluguel', parcela: '', conta_id: 'ct-nu', criado_em: '2026-11-05T10:00:00Z' },
    { id: 'l-4', data: '2026-11-25', tipo: 'saida', valor: 940, descricao: 'Mercado do mês', forma_pagamento: 'pix_dinheiro', cartao_id: '', grupo: 'Custo fixo', categoria: 'Mercado', status: 'realizado', recorrencia_id: '', parcela: '', conta_id: 'ct-nu', criado_em: '2026-11-25T16:00:00Z' },
    { id: 'l-5', data: '2026-11-12', tipo: 'saida', valor: 185, descricao: 'Conta de luz', forma_pagamento: 'pix_dinheiro', cartao_id: '', grupo: 'Custo fixo', categoria: 'Luz', status: 'realizado', recorrencia_id: 'rec-luz', parcela: '', conta_id: 'ct-nu', criado_em: '2026-11-12T10:00:00Z' },
    { id: 'l-6', data: '2026-11-15', tipo: 'saida', valor: 2500, descricao: 'Aporte Tesouro', forma_pagamento: 'pix_dinheiro', cartao_id: '', grupo: 'Liberdade financeira', categoria: 'Tesouro Direto', status: 'realizado', recorrencia_id: '', parcela: '', conta_id: 'ct-inv', criado_em: '2026-11-15T11:00:00Z' },
    { id: 'l-7', data: '2026-11-16', tipo: 'saida', valor: 1200, descricao: 'Fundo viagem', forma_pagamento: 'pix_dinheiro', cartao_id: '', grupo: 'Metas', categoria: 'Viagem', status: 'realizado', recorrencia_id: '', parcela: '', conta_id: 'ct-inv', criado_em: '2026-11-16T11:00:00Z' },
    { id: 'l-8', data: '2026-11-10', tipo: 'saida', valor: 870, descricao: 'Notebook', forma_pagamento: 'cartao', cartao_id: 'card-nubank', grupo: 'Conforto', categoria: 'Parcelas', status: 'realizado', recorrencia_id: 'rec-notebook', parcela: '3/10', conta_id: '', criado_em: '2026-11-10T10:00:00Z' },
    { id: 'l-9', data: '2026-11-24', tipo: 'saida', valor: 340, descricao: 'Uber mensal', forma_pagamento: 'cartao', cartao_id: 'card-nubank', grupo: 'Conforto', categoria: 'Uber', status: 'realizado', recorrencia_id: '', parcela: '', conta_id: '', criado_em: '2026-11-24T19:00:00Z' },
    { id: 'l-10', data: '2026-11-27', tipo: 'saida', valor: 1180, descricao: 'iFood e restaurantes', forma_pagamento: 'cartao', cartao_id: 'card-nubank', grupo: 'Lazer', categoria: 'iFood', status: 'realizado', recorrencia_id: '', parcela: '', conta_id: '', criado_em: '2026-11-27T21:00:00Z' },
    { id: 'l-11', data: '2026-11-18', tipo: 'saida', valor: 390, descricao: 'Curso de inglês', forma_pagamento: 'cartao', cartao_id: 'card-bradesco', grupo: 'Conhecimento', categoria: 'Cursos', status: 'realizado', recorrencia_id: 'rec-curso', parcela: '1/6', conta_id: '', criado_em: '2026-11-18T10:00:00Z' },
    { id: 'l-12', data: '2026-12-05', tipo: 'entrada', valor: 8500, descricao: 'Salário', forma_pagamento: '', cartao_id: '', grupo: '', categoria: 'Salário', status: 'previsto', recorrencia_id: '', parcela: '', conta_id: 'ct-nu', criado_em: '2026-11-30T10:00:00Z' },
    { id: 'l-13', data: '2026-12-20', tipo: 'saida', valor: 650, descricao: 'Presentes de Natal', forma_pagamento: 'cartao', cartao_id: 'card-nubank', grupo: 'Lazer', categoria: 'Presentes', status: 'previsto', recorrencia_id: '', parcela: '', conta_id: '', criado_em: '2026-11-30T10:00:00Z' },
  ];
  base.Orcamento = [
    { mes: '2026-11', escopo: 'categoria', nome: 'Uber', valor_teto: 300 },
    { mes: '2026-11', escopo: 'grupo', nome: 'Lazer', valor_teto: 1030 },
    { mes: '2026-12', escopo: 'categoria', nome: 'Uber', valor_teto: 300 },
  ];
  base.Contas = [
    { id: 'ct-nu', nome: 'Conta Nubank', tipo: 'conta_corrente', saldo_inicial: 4200, data_saldo_inicial: '2026-10-01', ativa: true },
    { id: 'ct-inv', nome: 'Tesouro & Reserva', tipo: 'investimento', saldo_inicial: 24500, data_saldo_inicial: '2026-10-01', ativa: true },
    { id: 'ct-cart', nome: 'Carteira', tipo: 'carteira', saldo_inicial: 300, data_saldo_inicial: '2026-10-01', ativa: true },
  ];
  base.Saldos = [
    { data: '2026-10-31', conta_id: 'ct-nu', saldo: 4800 },
    { data: '2026-10-31', conta_id: 'ct-inv', saldo: 26800 },
    { data: '2026-11-30', conta_id: 'ct-nu', saldo: 5150 },
    { data: '2026-11-30', conta_id: 'ct-inv', saldo: 29900 },
  ];
  base.Metas = [
    { id: 'm-reserva', nome: RESERVA_NOME, valor_alvo: 10000, prazo: '', valor_atual: 6000, ativa: true, categoria: RESERVA_NOME, obrigatoria: true },
    { id: 'm-viagem', nome: 'Viagem 2027', valor_alvo: 12000, prazo: '2027-10-01', valor_atual: 3600, ativa: true, categoria: '*', obrigatoria: false },
  ];
  base.ValoresInvestimento = [
    { data: '2026-11-30', categoria: RESERVA_NOME, valor: 6000 },
    { data: '2026-11-30', categoria: 'Tesouro Direto', valor: 8650 },
    { data: '2026-11-30', categoria: 'Ações', valor: 9840 },
  ];
  return migrarEstadoV1ParaV2(base).state;
}

export interface CreateLocalAdapterOptions {
  storage?: StorageLike | null;
  storageKey?: string;
  seedDemo?: boolean;
}

export function createLocalAdapter({
  storage = globalThis.localStorage,
  storageKey = 'financas_app_local_db_v1',
  seedDemo = true,
}: CreateLocalAdapterOptions = {}): StorageAdapter & { resetDemo(): AppState; clear(): void } {
  function readRaw(): AppState {
    const raw = storage?.getItem(storageKey);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Record<SheetName, unknown[]>>;
      const { state, changedSheets } = migrarEstadoV1ParaV2(parsed);
      if (changedSheets.length > 0) {
        storage?.setItem(storageKey, JSON.stringify(state));
      }
      return state;
    }
    const initial = seedDemo ? createDemoSeed() : createEmptyState();
    storage?.setItem(storageKey, JSON.stringify(initial));
    return initial;
  }

  return {
    mode: 'local',
    async loadAll() {
      return structuredClone(readRaw());
    },
    async saveAll(state) {
      storage?.setItem(storageKey, JSON.stringify(state));
    },
    async saveSheet(sheetName, rows) {
      const current = readRaw();
      (current as unknown as Record<string, unknown>)[sheetName] = rows;
      storage?.setItem(storageKey, JSON.stringify(current));
    },
    resetDemo() {
      const demo = createDemoSeed();
      storage?.setItem(storageKey, JSON.stringify(demo));
      return demo;
    },
    clear() {
      storage?.removeItem(storageKey);
    },
  };
}
