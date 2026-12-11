import type { IconName } from './icons.ts';

export type RouteId =
  | 'dashboard'
  | 'graficos'
  | 'novo'
  | 'lancamentos'
  | 'recorrentes'
  | 'orcamento'
  | 'liberdade'
  | 'patrimonio'
  | 'config'
  | 'ajuda'
  | 'design';

export interface RouteMeta {
  id: Exclude<RouteId, 'novo' | 'design'>;
  label: string;
  short: string;
  icon: IconName;
  tip: string;
}

export const ROUTES: readonly RouteMeta[] = Object.freeze([
  { id: 'dashboard', label: 'Dashboard', short: 'Início', icon: 'home', tip: 'Resumo do mês, avisos, alvos por grupo, cartões e visão anual' },
  { id: 'graficos', label: 'Gráficos', short: 'Gráficos', icon: 'chart', tip: 'Gráficos clicáveis de fluxo mensal, Meta × real, alocação e soma de categorias' },
  { id: 'lancamentos', label: 'Lançamentos', short: 'Extrato', icon: 'list', tip: 'Extrato completo do mês, filtros e aba de Vários lançamentos' },
  { id: 'recorrentes', label: 'Recorrentes', short: 'Fixos', icon: 'repeat', tip: 'Contas fixas permanentes, parcelamentos e projeção futura' },
  { id: 'orcamento', label: 'Orçamento', short: 'Tetos', icon: 'target', tip: 'Limites mensais por grupo/categoria e gastos planejados' },
  { id: 'liberdade', label: 'Liberdade financeira', short: 'Liberdade', icon: 'trend', tip: 'Meta de liberdade, reserva de emergência, investimentos e metas' },
  { id: 'patrimonio', label: 'Patrimônio', short: 'Patrimônio', icon: 'wallet', tip: 'Evolução patrimonial, atualização de saldos, metas e conquistas' },
  { id: 'config', label: 'Configurações', short: 'Ajustes', icon: 'gear', tip: 'Cartões, contas bancárias, porcentagens-alvo, categorias, reserva e instalação' },
  { id: 'ajuda', label: 'Ajuda', short: 'Ajuda', icon: 'info', tip: 'Passo a passo para começar no app, guia das telas e dúvidas frequentes' },
]);

export const MONTH_SCOPED_ROUTES = new Set<RouteId>(['dashboard', 'graficos', 'lancamentos', 'recorrentes', 'orcamento']);
export const MOBILE_BOTTOM_IDS: readonly RouteMeta['id'][] = Object.freeze([
  'dashboard',
  'lancamentos',
  'liberdade',
  'config',
]);
export const VALID_ROUTES = new Set<string>([
  'dashboard',
  'graficos',
  'novo',
  'lote',
  'lancamentos',
  'recorrentes',
  'orcamento',
  'liberdade',
  'patrimonio',
  'config',
  'ajuda',
  'design',
]);

export function getRouteTitle(route: RouteId): string {
  if (route === 'novo') return 'Novo lançamento';
  if (route === 'design') return 'Design system';
  return ROUTES.find((r) => r.id === route)?.label || 'Dashboard';
}
