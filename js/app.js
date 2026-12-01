import { APP_CONFIG } from './config.js';
import { createDataService } from './core/data-service.js';
import { createLocalAdapter } from './core/adapters/local-adapter.js';
import { createGoogleAuth, AuthExpiredError } from './core/auth.js';
import { createGoogleSheetsAdapter } from './core/adapters/sheets-adapter.js';
import { renderNavigation } from './shared/nav.js';
import { initTooltips } from './shared/tooltip.js';
import { currentMesISO, escapeHtml, shiftMes } from './shared/format.js';

const THEME_KEY = 'financas_app_theme_v1';
const MODE_KEY = 'financas_app_mode_v1';
const VALID_ROUTES = new Set(['dashboard', 'novo', 'lancamentos', 'recorrentes', 'orcamento', 'patrimonio', 'config']);

const state = {
  route: 'dashboard',
  params: new URLSearchParams(),
  mes: localStorage.getItem('financas_app_mes_v1') || currentMesISO(),
  theme: localStorage.getItem(THEME_KEY) || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'),
  draftNovo: null,
  configUI: null,
  authBanner: null,
};

const auth = createGoogleAuth({ clientId: APP_CONFIG.googleClientId, scope: APP_CONFIG.googleScopes });
const localAdapter = createLocalAdapter({ seedDemo: true });
let data = null;

function selectAdapter() {
  const configured = auth.getState().configured;
  const savedMode = localStorage.getItem(MODE_KEY);
  const useSheets = configured && (auth.getState().signedIn || savedMode === 'sheets');

  if (useSheets) {
    localStorage.setItem(MODE_KEY, 'sheets');
    if (data?.getMode() !== 'sheets') {
      data = createDataService(createGoogleSheetsAdapter({ auth }));
      state.configUI = null;
    }
    if (auth.getState().signedIn) state.authBanner = null;
  } else {
    if (data?.getMode() !== 'local') {
      data = createDataService(localAdapter);
      state.configUI = null;
    }
  }
}

selectAdapter();
auth.onStateChange((st) => {
  if (st.signedIn) {
    localStorage.setItem(MODE_KEY, 'sheets');
    state.authBanner = null;
  }
  selectAdapter();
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

async function handleReconnect() {
  try {
    await auth.signIn();
    showToast('Conectado ao Google Sheets!');
  } catch (err) {
    showToast(err.message || 'Não foi possível autenticar.');
  }
}

async function handleAuthAction() {
  if (auth.getState().signedIn) {
    localStorage.setItem(MODE_KEY, 'local');
    // Limpa ID de planilha e caches ao trocar explicitamente de conta Google (Minor #4)
    localStorage.removeItem('financas_spreadsheet_id');
    localStorage.removeItem('financas_app_cache_v1');
    localStorage.removeItem('financas_app_cache_sheets_v1');
    auth.signOut();
    showToast('Desconectado do Google.');
    return;
  }
  await handleReconnect();
}

function renderStatusBanner() {
  const banner = document.getElementById('status-banner');
  if (!banner) return;

  if (state.authBanner || data.isAuthRequired?.()) {
    const msg = state.authBanner || 'Sessão do Google expirou — exibindo último snapshot salvo (somente leitura).';
    banner.hidden = false;
    banner.className = 'status-banner warn';
    banner.innerHTML = `
      <span>${escapeHtml(msg)}</span>
      <button type="button" class="btn btn-primary btn-sm" id="banner-reconnect">Reconectar Google</button>
    `;
    document.getElementById('banner-reconnect')?.addEventListener('click', handleReconnect);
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
    document.getElementById('banner-login')?.addEventListener('click', handleReconnect);
    return;
  }

  banner.hidden = true;
  banner.innerHTML = '';
}

async function loadViewRenderer(route) {
  const map = {
    dashboard: () => import('./features/dashboard/dashboard-view.js').then((m) => m.renderDashboardView),
    novo: () => import('./features/lancamentos/novo-view.js').then((m) => m.renderNovoLancamentoView),
    lancamentos: () => import('./features/lancamentos/lancamentos-view.js').then((m) => m.renderLancamentosView),
    recorrentes: () => import('./features/recorrentes/recorrentes-view.js').then((m) => m.renderRecorrentesView),
    orcamento: () => import('./features/orcamento/orcamento-view.js').then((m) => m.renderOrcamentoView),
    patrimonio: () => import('./features/patrimonio/patrimonio-view.js').then((m) => m.renderPatrimonioView),
    config: () => import('./features/config/config-view.js').then((m) => m.renderConfigView),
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
    try {
      await data.gerarPrevistos(state.mes);
    } catch (genErr) {
      if (genErr instanceof AuthExpiredError || genErr?.name === 'AuthExpiredError') {
        state.authBanner = genErr.message;
      } else {
        throw genErr;
      }
    }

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
    renderStatusBanner();
  } catch (err) {
    if (err instanceof AuthExpiredError || err?.name === 'AuthExpiredError') {
      state.authBanner = err.message;
      renderStatusBanner();
      root.innerHTML = `
        <div class="card empty-state">
          <strong>Conecte sua conta Google</strong>
          <p class="muted">Faça login para carregar sua planilha privada "Financas App - Backend".</p>
          <button type="button" class="btn btn-primary" id="btn-empty-signin">Entrar com Google</button>
        </div>
      `;
      document.getElementById('btn-empty-signin')?.addEventListener('click', handleReconnect);
      return;
    }
    renderStatusBanner();
    const is403 = err?.name === 'GoogleApiError' && err?.status === 403;
    root.innerHTML = `
      <div class="card empty-state">
        <strong>${is403 ? 'Permissão ou API do Google pendente (403)' : 'Erro ao carregar esta tela'}</strong>
        <p class="muted">${escapeHtml(err?.message || 'Tente novamente.')}</p>
        <div class="row-actions" style="justify-content:center">
          <button type="button" class="btn btn-primary" id="retry-view">Tentar novamente</button>
          ${is403 ? '<button type="button" class="btn" id="retry-reconnect">Reconectar Google</button>' : ''}
        </div>
      </div>
    `;
    document.getElementById('retry-view')?.addEventListener('click', () => render());
    document.getElementById('retry-reconnect')?.addEventListener('click', handleReconnect);
  }
}

window.addEventListener('hashchange', () => render());
window.addEventListener('online', () => {
  data.refresh().then(() => render()).catch(() => {});
});

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

initTooltips();
render();
