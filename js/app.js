import { APP_CONFIG } from './config.js';
import { createDataService } from './data/data.js';
import { createLocalAdapter } from './data/local-adapter.js';
import { createGoogleAuth, AuthExpiredError } from './data/auth.js';
import { createGoogleSheetsAdapter } from './data/sheets-adapter.js';
import { renderNavigation } from './ui/nav.js';
import { currentMesISO, shiftMes } from './ui/format.js';

const THEME_KEY = 'financas_app_theme_v1';
const VALID_ROUTES = new Set(['dashboard', 'novo', 'lancamentos', 'recorrentes', 'orcamento', 'patrimonio', 'config']);

const state = {
  route: 'dashboard',
  params: new URLSearchParams(),
  mes: localStorage.getItem('financas_app_mes_v1') || currentMesISO(),
  theme: localStorage.getItem(THEME_KEY) || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'),
  draftNovo: null,
  authBanner: null,
};

const auth = createGoogleAuth({ clientId: APP_CONFIG.googleClientId, scope: APP_CONFIG.googleScopes });
const localAdapter = createLocalAdapter({ seedDemo: true });
let data = createDataService(localAdapter);

function activateGoogleAdapterIfReady() {
  if (auth.getState().signedIn) {
    data = createDataService(createGoogleSheetsAdapter({ auth }));
    state.authBanner = null;
  } else {
    data = createDataService(localAdapter);
  }
}

activateGoogleAdapterIfReady();
auth.onStateChange(() => {
  activateGoogleAdapterIfReady();
  render();
});

function applyTheme() {
  document.documentElement.dataset.theme = state.theme;
  const meta = document.getElementById('meta-theme-color');
  if (meta) meta.setAttribute('content', state.theme === 'dark' ? '#0F1214' : '#F4F5F2');
  localStorage.setItem(THEME_KEY, state.theme);
}

export function showToast(msg) {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  root.appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

function parseHash() {
  const raw = (location.hash || '#dashboard').replace(/^#/, '');
  const [name, qs = ''] = raw.split('?');
  state.route = VALID_ROUTES.has(name) ? name : 'dashboard';
  state.params = new URLSearchParams(qs);
}

export function navigate(route, query = '') {
  const next = `#${route}${query ? `?${query}` : ''}`;
  if (location.hash === next) render();
  else location.hash = next;
}

function renderStatusBanner() {
  const banner = document.getElementById('status-banner');
  if (!banner) return;

  if (state.authBanner) {
    banner.hidden = false;
    banner.className = 'status-banner warn';
    banner.innerHTML = `
      <span>${state.authBanner}</span>
      <button type="button" class="btn btn-primary btn-sm" id="banner-reconnect">Reconectar Google</button>
    `;
    document.getElementById('banner-reconnect')?.addEventListener('click', handleAuthAction);
    return;
  }

  if (data.isOfflineReadOnly()) {
    banner.hidden = false;
    banner.className = 'status-banner warn';
    banner.innerHTML = `<span>Sem conexão — exibindo últimos dados salvos (somente leitura).</span>`;
    return;
  }

  if (data.getMode() === 'local') {
    banner.hidden = false;
    banner.className = 'status-banner';
    const cta = auth.getState().configured
      ? `<button type="button" class="btn btn-primary btn-sm" id="banner-login">Entrar com Google</button>`
      : `<span class="muted">Configure o Client ID em <code>js/config.js</code> na Fase 1</span>`;
    banner.innerHTML = `<span>Modo local (dados salvos neste aparelho)</span>${cta}`;
    document.getElementById('banner-login')?.addEventListener('click', handleAuthAction);
    return;
  }

  banner.hidden = true;
  banner.innerHTML = '';
}

async function handleAuthAction() {
  if (auth.getState().signedIn) {
    auth.signOut();
    showToast('Desconectado do Google.');
    return;
  }
  try {
    await auth.signIn();
    showToast('Conectado ao Google Sheets!');
    await render();
  } catch (err) {
    showToast(err.message || 'Não foi possível autenticar.');
  }
}

async function loadViewRenderer(route) {
  const map = {
    dashboard: () => import('./ui/dashboard-view.js').then((m) => m.renderDashboardView),
    novo: () => import('./ui/novo-lancamento-view.js').then((m) => m.renderNovoLancamentoView),
    lancamentos: () => import('./ui/lancamentos-view.js').then((m) => m.renderLancamentosView),
    recorrentes: () => import('./ui/recorrentes-view.js').then((m) => m.renderRecorrentesView),
    orcamento: () => import('./ui/orcamento-view.js').then((m) => m.renderOrcamentoView),
    patrimonio: () => import('./ui/patrimonio-view.js').then((m) => m.renderPatrimonioView),
    config: () => import('./ui/config-view.js').then((m) => m.renderConfigView),
  };
  return map[route]();
}

export async function render() {
  parseHash();
  applyTheme();

  renderNavigation({
    route: state.route,
    mes: state.mes,
    theme: state.theme,
    authState: auth.getState(),
    dataMode: data.getMode(),
    onNavigate: (r) => navigate(r),
    onChangeMes: (delta) => {
      state.mes = shiftMes(state.mes, delta);
      localStorage.setItem('financas_app_mes_v1', state.mes);
      render();
    },
    onToggleTheme: () => {
      state.theme = state.theme === 'dark' ? 'light' : 'dark';
      applyTheme();
      render();
    },
    onAuthAction: handleAuthAction,
  });

  const root = document.getElementById('view-root');
  try {
    await data.gerarPrevistos(state.mes);
    renderStatusBanner();
    const renderer = await loadViewRenderer(state.route);
    await renderer(root, {
      data,
      localAdapter,
      auth,
      mes: state.mes,
      params: state.params,
      state,
      navigate,
      render,
      showToast,
      onAuthExpired: (err) => {
        state.authBanner = err?.message || 'Sessão do Google expirou. Seu rascunho foi preservado.';
        renderStatusBanner();
      },
    });
  } catch (err) {
    if (err instanceof AuthExpiredError || err?.name === 'AuthExpiredError') {
      state.authBanner = err.message;
      renderStatusBanner();
      return;
    }
    root.innerHTML = `
      <div class="card empty-state">
        <strong>Erro ao carregar esta tela</strong>
        <p class="muted">${err?.message || 'Tente novamente.'}</p>
        <button type="button" class="btn btn-primary" id="retry-view">Tentar novamente</button>
      </div>
    `;
    document.getElementById('retry-view')?.addEventListener('click', () => render());
  }
}

window.addEventListener('hashchange', () => render());
window.addEventListener('online', () => {
  data.refresh().then(() => render()).catch(() => {});
});

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

render();
