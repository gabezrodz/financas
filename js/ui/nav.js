import { escapeHtml, formatMesLabel } from './format.js';

export const ROUTES = [
  { id: 'dashboard', label: 'Dashboard', short: 'Início', icon: '◔' },
  { id: 'lancamentos', label: 'Lançamentos', short: 'Extrato', icon: '≡' },
  { id: 'recorrentes', label: 'Recorrentes', short: 'Fixos', icon: '↻' },
  { id: 'orcamento', label: 'Orçamento', short: 'Tetos', icon: '◎' },
  { id: 'patrimonio', label: 'Patrimônio e metas', short: 'Patrimônio', icon: '△' },
  { id: 'config', label: 'Configurações', short: 'Config', icon: '⚙' },
];

export function renderNavigation({ route, mes, theme, authState, dataMode, onNavigate, onChangeMes, onToggleTheme, onAuthAction }) {
  const sidebar = document.getElementById('sidebar');
  const topbar = document.getElementById('topbar');
  const bottomNav = document.getElementById('bottom-nav');

  const activeRoute = ROUTES.find((r) => r.id === route);
  const pageTitle = route === 'novo' ? 'Novo lançamento' : activeRoute?.label || 'Dashboard';

  sidebar.innerHTML = `
    <div class="brand">
      <span class="brand-mark">F</span>
      <span>Finanças</span>
    </div>
    <button type="button" class="nav-item nav-cta" data-go="novo">+ Novo lançamento</button>
    ${ROUTES.map((r) => `
      <button type="button" class="nav-item ${route === r.id ? 'active' : ''}" data-go="${r.id}">
        <span aria-hidden="true">${r.icon}</span>
        <span>${escapeHtml(r.label)}</span>
      </button>
    `).join('')}
    <div class="sidebar-footer">
      <button type="button" class="icon-btn" id="sb-theme-btn">
        ${theme === 'dark' ? '☀ Tema claro' : '☾ Tema escuro'}
      </button>
      ${authState.configured ? `
        <button type="button" class="icon-btn" id="sb-auth-btn">
          ${authState.signedIn ? '✓ Google conectado (Sair)' : 'Entrar com Google'}
        </button>
      ` : `
        <div class="muted" style="font-size:12px;padding:4px 6px;">Modo local (demo)</div>
      `}
    </div>
  `;

  topbar.innerHTML = `
    <h1 class="topbar-title">${escapeHtml(pageTitle)}</h1>
    <div class="topbar-actions">
      <div class="month-picker" role="group" aria-label="Selecionar mês">
        <button type="button" class="month-btn" id="mes-prev" aria-label="Mês anterior">‹</button>
        <span class="month-label">${escapeHtml(formatMesLabel(mes, window.innerWidth < 520))}</span>
        <button type="button" class="month-btn" id="mes-next" aria-label="Próximo mês">›</button>
      </div>
      <button type="button" class="icon-btn" id="tb-theme-btn" aria-label="Alternar tema">
        ${theme === 'dark' ? '☀' : '☾'}
      </button>
    </div>
  `;

  // Mobile bottom bar: 4 destinos + botão '+' central (acesso a Recorrentes/Orçamento também no topo/dashboard)
  const mobileLeft = [ROUTES[0], ROUTES[1]];
  const mobileRight = [ROUTES[4], ROUTES[5]];
  bottomNav.innerHTML = `
    ${mobileLeft.map((r) => `
      <button type="button" class="bnav-item ${route === r.id ? 'active' : ''}" data-go="${r.id}">
        <span aria-hidden="true" style="font-size:17px">${r.icon}</span>
        <span>${escapeHtml(r.short)}</span>
      </button>
    `).join('')}
    <button type="button" class="bnav-item bnav-plus" data-go="novo" aria-label="Novo lançamento">+</button>
    ${mobileRight.map((r) => `
      <button type="button" class="bnav-item ${route === r.id ? 'active' : ''}" data-go="${r.id}">
        <span aria-hidden="true" style="font-size:17px">${r.icon}</span>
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
  document.getElementById('mes-prev')?.addEventListener('click', () => onChangeMes(-1));
  document.getElementById('mes-next')?.addEventListener('click', () => onChangeMes(1));
  document.getElementById('tb-theme-btn')?.addEventListener('click', onToggleTheme);
  document.getElementById('sb-theme-btn')?.addEventListener('click', onToggleTheme);
  document.getElementById('sb-auth-btn')?.addEventListener('click', onAuthAction);
}
