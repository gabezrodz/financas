import { escapeHtml, formatMesLabel } from './format.js';
import { attachSheetDragDismiss } from './modal.js';

export const ROUTES = [
  { id: 'dashboard', label: 'Dashboard', short: 'Início', icon: '◔', tip: 'Resumo do mês, avisos, alvos por grupo, cartões e visão anual' },
  { id: 'graficos', label: 'Gráficos', short: 'Gráficos', icon: '◫', tip: 'Gráficos de fluxo mensal, Meta × real, alocação e soma de categorias' },
  { id: 'lancamentos', label: 'Lançamentos', short: 'Extrato', icon: '≡', tip: 'Lista completa do mês com filtros, busca e confirmação de previstos' },
  { id: 'recorrentes', label: 'Recorrentes', short: 'Fixos', icon: '↻', tip: 'Contas fixas permanentes, parcelamentos e projeção futura' },
  { id: 'orcamento', label: 'Orçamento', short: 'Tetos', icon: '◎', tip: 'Limites mensais por grupo/categoria e gastos planejados' },
  { id: 'liberdade', label: 'Liberdade financeira', short: 'Liberdade', icon: '↗', tip: 'Meta de liberdade, reserva de emergência, investimentos e metas' },
  { id: 'patrimonio', label: 'Patrimônio', short: 'Patrimônio', icon: '△', tip: 'Contas bancárias, saldos manuais, conquistas e histórico auditado' },
  { id: 'config', label: 'Configurações', short: 'Ajustes', icon: '⚙', tip: 'Cartões, porcentagens-alvo, categorias, reserva e instalação' },
];

export const MOBILE_BOTTOM_IDS = ['dashboard', 'lancamentos', 'liberdade', 'config'];

export function renderNavigation({ route, mes, theme, authState, dataMode, onNavigate, onChangeMes, onToggleTheme, onAuthAction }) {
  const sidebar = document.getElementById('sidebar');
  const topbar = document.getElementById('topbar');
  const bottomNav = document.getElementById('bottom-nav');

  const activeRoute = ROUTES.find((r) => r.id === route);
  const pageTitle = route === 'novo'
    ? 'Novo lançamento'
    : route === 'lote'
      ? 'Vários lançamentos'
      : activeRoute?.label || 'Dashboard';

  sidebar.innerHTML = `
    <div class="brand">
      <span class="brand-mark">F</span>
      <span>Finanças</span>
    </div>
    <button type="button" class="nav-item nav-cta" data-go="novo" data-tooltip="Registrar nova entrada, saída ou compra parcelada">+ Novo lançamento</button>
    <button type="button" class="nav-item ${route === 'lote' ? 'active' : ''}" data-go="lote" data-tooltip="Registrar de 1 a 50 lançamentos de uma vez">⊞ Vários lançamentos</button>
    ${ROUTES.map((r) => `
      <button type="button" class="nav-item ${route === r.id ? 'active' : ''}" data-go="${r.id}" data-tooltip="${escapeHtml(r.tip)}">
        <span aria-hidden="true">${r.icon}</span>
        <span>${escapeHtml(r.label)}</span>
      </button>
    `).join('')}
    <div class="sidebar-footer">
      <button type="button" class="icon-btn" id="sb-theme-btn" data-tooltip="Alternar entre tema claro e tema escuro (salvo neste aparelho)">
        ${theme === 'dark' ? '☀ Tema claro' : '☾ Tema escuro'}
      </button>
      ${authState.configured ? `
        <button type="button" class="icon-btn" id="sb-auth-btn" data-tooltip="${authState.signedIn ? 'Desconectar da conta Google atual' : 'Conectar ou reconectar para sincronizar com sua planilha no Google Sheets'}">
          ${authState.signedIn ? '✓ Google conectado (Sair)' : dataMode === 'sheets' ? 'Reconectar Google' : 'Entrar com Google'}
        </button>
      ` : `
        <div class="muted" style="font-size:13px;padding:4px 6px;">Modo local (demo)</div>
      `}
    </div>
  `;

  topbar.innerHTML = `
    <h1 class="topbar-title">${escapeHtml(pageTitle)}</h1>
    <div class="topbar-actions">
      <div class="month-picker" role="group" aria-label="Selecionar mês">
        <button type="button" class="month-btn" id="mes-prev" aria-label="Mês anterior" data-tooltip="Ir para o mês anterior">‹</button>
        <span class="month-label" data-tooltip="Período exibido em todo o aplicativo">${escapeHtml(formatMesLabel(mes, window.innerWidth < 520))}</span>
        <button type="button" class="month-btn" id="mes-next" aria-label="Próximo mês" data-tooltip="Ir para o próximo mês (projeta recorrentes)">›</button>
      </div>
      <button type="button" class="icon-btn mobile-only" id="tb-theme-btn" aria-label="Alternar tema" data-tooltip="Alternar tema claro/escuro">
        ${theme === 'dark' ? '☀' : '☾'}
      </button>
    </div>
  `;

  const routeById = new Map(ROUTES.map((r) => [r.id, r]));
  const mobileLeft = [routeById.get(MOBILE_BOTTOM_IDS[0]), routeById.get(MOBILE_BOTTOM_IDS[1])];
  const mobileRight = [routeById.get(MOBILE_BOTTOM_IDS[2]), routeById.get(MOBILE_BOTTOM_IDS[3])];

  bottomNav.innerHTML = `
    ${mobileLeft.map((r) => `
      <button type="button" class="bnav-item ${route === r.id ? 'active' : ''}" data-go="${r.id}">
        <span aria-hidden="true" style="font-size:18px">${r.icon}</span>
        <span>${escapeHtml(r.short)}</span>
      </button>
    `).join('')}
    <button type="button" class="bnav-item bnav-plus" id="bnav-plus-btn" aria-label="Novo lançamento" aria-haspopup="menu">+</button>
    ${mobileRight.map((r) => `
      <button type="button" class="bnav-item ${route === r.id ? 'active' : ''}" data-go="${r.id}">
        <span aria-hidden="true" style="font-size:18px">${r.icon}</span>
        <span>${escapeHtml(r.short)}</span>
      </button>
    `).join('')}
  `;

  sidebar.querySelectorAll('[data-go]').forEach((el) =>
    el.addEventListener('click', () => onNavigate(el.dataset.go))
  );
  bottomNav.querySelectorAll('[data-go]').forEach((el) =>
    el.addEventListener('click', () => onNavigate(el.dataset.go))
  );
  document.getElementById('bnav-plus-btn')?.addEventListener('click', () => {
    document.getElementById('bnav-plus-menu')?.remove();
    const sheet = document.createElement('div');
    sheet.id = 'bnav-plus-menu';
    sheet.className = 'modal-backdrop sheet-backdrop';
    sheet.innerHTML = `
      <div class="modal-panel sheet-panel" role="menu" aria-label="Tipo de lançamento">
        <div class="sheet-handle" aria-hidden="true"></div>
        <button type="button" class="btn btn-primary" data-pick="novo" role="menuitem">Um lançamento</button>
        <button type="button" class="btn" data-pick="lote" role="menuitem">Vários lançamentos</button>
        <button type="button" class="btn" data-close>Cancelar</button>
      </div>
    `;
    const close = () => sheet.remove();
    attachSheetDragDismiss(sheet.querySelector('.sheet-panel'), close);
    sheet.addEventListener('click', (e) => { if (e.target === sheet) close(); });
    sheet.querySelector('[data-close]')?.addEventListener('click', close);
    sheet.querySelectorAll('[data-pick]').forEach((b) =>
      b.addEventListener('click', () => {
        const dest = b.dataset.pick;
        close();
        onNavigate(dest);
      })
    );
    document.body.appendChild(sheet);
  });
  document.getElementById('mes-prev')?.addEventListener('click', () => onChangeMes(-1));
  document.getElementById('mes-next')?.addEventListener('click', () => onChangeMes(1));
  document.getElementById('tb-theme-btn')?.addEventListener('click', onToggleTheme);
  document.getElementById('sb-theme-btn')?.addEventListener('click', onToggleTheme);
  document.getElementById('sb-auth-btn')?.addEventListener('click', onAuthAction);
}
