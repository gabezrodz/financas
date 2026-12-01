import { APP_CONFIG } from './config.js';
import { createDataService } from './core/data-service.js';
import { createLocalAdapter } from './core/adapters/local-adapter.js';
import { createGoogleAuth, AuthExpiredError } from './core/auth.js';
import { createGoogleSheetsAdapter } from './core/adapters/sheets-adapter.js';
import { reconnectGoogleSession } from './core/reconnect.js';
import { apiActivity } from './core/api-activity.js';
import { clearLoteDraft } from './features/lancamentos/lote-storage.js';
import { renderNavigation } from './shared/nav.js';
import { initTooltips } from './shared/tooltip.js';
import { createPwaInstaller, openInstallGuideModal } from './shared/pwa-install.js';
import { currentMesISO, escapeHtml, shiftMes } from './shared/format.js';
import {
  resolveStartupScreen,
  renderWelcomeView,
  discardTestModeStorage,
  RECONNECT_SYNC_MESSAGE,
  TEST_MODE_BANNER_TEXT,
} from './features/welcome/welcome-view.js';

const THEME_KEY = 'financas_app_theme_v1';
const MODE_KEY = 'financas_app_mode_v1';
const VALID_ROUTES = new Set(['dashboard', 'graficos', 'novo', 'lote', 'lancamentos', 'recorrentes', 'orcamento', 'liberdade', 'patrimonio', 'config', 'ajuda', 'design']);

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
const pwaInstaller = createPwaInstaller();
let data = null;

async function handleInstallApp() {
  const result = await pwaInstaller.triggerInstall();
  if (result === 'ios-guide' || result === 'manual-guide') {
    openInstallGuideModal(result);
  }
}

pwaInstaller.onChange(() => renderStatusBanner());

function resetViewUIState() {
  state.configUI = null;
  state.draftNovo = null;
  state.loteUI = null;
  state.lancFiltros = null;
  state.libUI = null;
  state.grafUI = null;
  state.ajudaUI = null;
  state.dashExpandido = null;
  state.avisoInline = null;
  state.avisosVerTodos = false;
}

function selectAdapter() {
  const configured = auth.getState().configured;
  const savedMode = localStorage.getItem(MODE_KEY);
  const useSheets = configured && (auth.getState().signedIn || savedMode === 'sheets');

  if (useSheets) {
    localStorage.setItem(MODE_KEY, 'sheets');
    if (data?.getMode() !== 'sheets') {
      data = createDataService(createGoogleSheetsAdapter({ auth }));
      resetViewUIState();
    }
    if (auth.getState().signedIn) state.authBanner = null;
  } else {
    if (data?.getMode() !== 'local') {
      data = createDataService(localAdapter);
      resetViewUIState();
    }
  }
}

selectAdapter();
let reconnecting = false;
let renderGeneration = 0;
let lastSignedIn = auth.getState().signedIn;
let lastAnimatedKey = '';
let animTimer = null;

function triggerRouteAnimation(rootEl, key) {
  if (!rootEl || lastAnimatedKey === key) return;
  lastAnimatedKey = key;
  clearTimeout(animTimer);
  rootEl.classList.remove('view-enter', 'anim-bars');
  void rootEl.offsetWidth;
  rootEl.classList.add('view-enter', 'anim-bars');
  animTimer = setTimeout(() => {
    rootEl.classList.remove('view-enter', 'anim-bars');
  }, 560);
}

auth.onStateChange((st) => {
  const wasSignedIn = lastSignedIn;
  lastSignedIn = Boolean(st.signedIn);
  if (reconnecting) return;
  if (st.signedIn) {
    // Renovação silenciosa de token com usuário já logado não deve interromper escrita/render em andamento
    if (wasSignedIn) return;
    const wasSheets = localStorage.getItem(MODE_KEY) === 'sheets';
    if (!wasSheets) {
      discardTestModeStorage({ localAdapter, storage: localStorage });
    }
    localStorage.setItem(MODE_KEY, 'sheets');
    state.authBanner = null;
    selectAdapter();
    data.refresh()
      .then(() => {
        resetViewUIState();
        return render();
      })
      .catch((err) => {
        showToast(err?.message || 'Não foi possível atualizar os dados da planilha.');
        render();
      });
    return;
  }
  selectAdapter();
  render();
});

function applyTheme() {
  document.documentElement.dataset.theme = state.theme;
  const meta = document.getElementById('meta-theme-color');
  if (meta) meta.setAttribute('content', state.theme === 'dark' ? '#0B0E10' : '#0E6655');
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
  if (name === 'lote') {
    state.route = 'lancamentos';
    const nextParams = new URLSearchParams(qs);
    nextParams.set('aba', 'lote');
    state.params = nextParams;
    return;
  }
  state.route = VALID_ROUTES.has(name) ? name : 'dashboard';
  state.params = new URLSearchParams(qs);
}

export function navigate(route, query = '') {
  const next = `#${route}${query ? `?${query}` : ''}`;
  if (location.hash === next) render();
  else location.hash = next;
}

async function handleReconnect() {
  if (reconnecting) return;
  reconnecting = true;
  try {
    await reconnectGoogleSession({
      signIn: () => auth.signIn(),
      storage: localStorage,
      modeKey: MODE_KEY,
      discardTestMode: () => discardTestModeStorage({ localAdapter, storage: localStorage }),
      selectAdapter,
      getData: () => data,
      clearBanner: () => {
        state.authBanner = null;
        resetViewUIState();
      },
      render,
    });
    showToast('Conectado e sincronizado com o Google Sheets!');
  } catch (err) {
    showToast(err?.message || 'Não foi possível autenticar ou sincronizar.');
    render();
  } finally {
    reconnecting = false;
  }
}

async function handleAuthAction() {
  if (auth.getState().signedIn) {
    localStorage.removeItem(MODE_KEY);
    // Limpa ID de planilha e caches ao trocar explicitamente de conta Google (Minor #4)
    localStorage.removeItem('financas_spreadsheet_id');
    localStorage.removeItem('financas_app_cache_v1');
    localStorage.removeItem('financas_app_cache_sheets_v1');
    clearLoteDraft({ mode: 'sheets', storage: localStorage });
    resetViewUIState();
    auth.signOut();
    showToast('Desconectado do Google.');
    return;
  }
  await handleReconnect();
}

function handleStartTestMode() {
  localStorage.setItem(MODE_KEY, 'test');
  selectAdapter();
  showToast('Modo de teste ativado com dados de exemplo.');
  render();
}

function handleExitTestMode() {
  discardTestModeStorage({ localAdapter, storage: localStorage });
  clearLoteDraft({ mode: 'local', storage: localStorage });
  localStorage.removeItem(MODE_KEY);
  resetViewUIState();
  showToast('Você saiu do modo de teste.');
  render();
}

function renderStatusBanner() {
  const banner = document.getElementById('status-banner');
  if (!banner) return;

  if (state.authBanner || data.isAuthRequired?.()) {
    const msg = state.authBanner || RECONNECT_SYNC_MESSAGE;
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
    const isSheets = data.getMode() === 'sheets';
    banner.hidden = false;
    banner.className = 'status-banner warn';
    banner.innerHTML = isSheets
      ? `
        <span>${escapeHtml(RECONNECT_SYNC_MESSAGE)}</span>
        <button type="button" class="btn btn-primary btn-sm" id="banner-reconnect">Reconectar Google</button>
      `
      : `<span>Sem conexão — exibindo últimos dados salvos (somente leitura).</span>`;
    document.getElementById('banner-reconnect')?.addEventListener('click', handleReconnect);
    return;
  }

  if (data.getMode() === 'local') {
    banner.hidden = false;
    banner.className = 'status-banner';
    const cta = auth.getState().configured
      ? `<button type="button" class="btn btn-primary btn-sm" id="banner-login">Conectar conta Google</button>`
      : `<span class="muted">Configure o Client ID em <code>js/config.js</code> na Fase 1</span>`;
    banner.innerHTML = `<span>${escapeHtml(TEST_MODE_BANNER_TEXT)}</span>${cta}`;
    document.getElementById('banner-login')?.addEventListener('click', handleReconnect);
    return;
  }

  if (pwaInstaller.shouldShowTopBanner()) {
    banner.hidden = false;
    banner.className = 'status-banner';
    banner.innerHTML = `
      <span>Instale o app na tela inicial do seu celular para abrir em tela cheia.</span>
      <div style="display:inline-flex;gap:8px;align-items:center;">
        <button type="button" class="btn btn-primary btn-sm" id="banner-install">Instalar app</button>
        <button type="button" class="btn btn-sm" id="banner-install-dismiss" aria-label="Dispensar aviso de instalação">Agora não</button>
      </div>
    `;
    document.getElementById('banner-install')?.addEventListener('click', handleInstallApp);
    document.getElementById('banner-install-dismiss')?.addEventListener('click', () => pwaInstaller.dismissBanner());
    return;
  }

  banner.hidden = true;
  banner.innerHTML = '';
}

async function loadViewRenderer(route) {
  const map = {
    dashboard: () => import('./features/dashboard/dashboard-view.js').then((m) => m.renderDashboardView),
    graficos: () => import('./features/graficos/graficos-view.js').then((m) => m.renderGraficosView),
    novo: () => import('./features/lancamentos/novo-view.js').then((m) => m.renderNovoLancamentoView),
    lote: () => import('./features/lancamentos/lote-view.js').then((m) => m.renderLoteView),
    lancamentos: () => import('./features/lancamentos/lancamentos-view.js').then((m) => m.renderLancamentosView),
    recorrentes: () => import('./features/recorrentes/recorrentes-view.js').then((m) => m.renderRecorrentesView),
    orcamento: () => import('./features/orcamento/orcamento-view.js').then((m) => m.renderOrcamentoView),
    liberdade: () => import('./features/liberdade/liberdade-view.js').then((m) => m.renderLiberdadeView),
    patrimonio: () => import('./features/patrimonio/patrimonio-view.js').then((m) => m.renderPatrimonioView),
    config: () => import('./features/config/config-view.js').then((m) => m.renderConfigView),
    ajuda: () => import('./features/ajuda/ajuda-view.js').then((m) => m.renderAjudaView),
    design: () => import('./features/design/design-view.js').then((m) => m.renderDesignView),
  };
  return map[route]();
}

function renderLoadingSkeleton() {
  return `
    <div class="skel-wrap" role="status" aria-label="Carregando dados">
      <div class="skel-band">
        <div class="skel-cell"><span class="skel-line sm"></span><span class="skel-line lg"></span></div>
        <div class="skel-cell"><span class="skel-line sm"></span><span class="skel-line lg"></span></div>
        <div class="skel-cell"><span class="skel-line sm"></span><span class="skel-line lg"></span></div>
        <div class="skel-cell"><span class="skel-line sm"></span><span class="skel-line lg"></span></div>
      </div>
      <div class="split">
        <div class="skel-panel">
          <span class="skel-line md"></span>
          <span class="skel-line full"></span>
          <span class="skel-line full"></span>
          <span class="skel-line lg"></span>
        </div>
        <div class="skel-panel">
          <span class="skel-line md"></span>
          <span class="skel-line full"></span>
          <span class="skel-line full"></span>
          <span class="skel-line lg"></span>
        </div>
      </div>
    </div>
  `;
}

export async function render() {
  const myGen = ++renderGeneration;
  parseHash();
  applyTheme();

  const appEl = document.getElementById('app');
  const root = document.getElementById('view-root');
  const startup = resolveStartupScreen({
    savedMode: localStorage.getItem(MODE_KEY),
    signedIn: auth.getState().signedIn,
  });

  if (startup === 'welcome') {
    if (appEl) appEl.dataset.welcome = 'true';
    const banner = document.getElementById('status-banner');
    if (banner) {
      banner.hidden = true;
      banner.innerHTML = '';
    }
    renderWelcomeView(root, {
      configured: auth.getState().configured,
      onGoogleSignIn: handleReconnect,
      onStartTestMode: handleStartTestMode,
    });
    return;
  }
  if (appEl) delete appEl.dataset.welcome;

  renderNavigation({
    route: state.route,
    mes: state.mes,
    theme: state.theme,
    authState: auth.getState(),
    dataMode: data.getMode(),
    onNavigate: (r, q = '') => navigate(r, q),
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

  const skeletonTimer = root
    ? setTimeout(() => {
        if (myGen === renderGeneration) {
          root.innerHTML = renderLoadingSkeleton();
        }
      }, 150)
    : null;

  try {
    await data.gerarPrevistos(state.mes);
    if (myGen !== renderGeneration) return;

    const renderer = await loadViewRenderer(state.route);
    if (myGen !== renderGeneration) return;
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
      onExitTestMode: handleExitTestMode,
      onReconnectGoogle: handleReconnect,
      pwaInstaller,
      onInstallApp: handleInstallApp,
      onAuthExpired: () => {
        state.authBanner = RECONNECT_SYNC_MESSAGE;
        renderStatusBanner();
      },
    });
    if (myGen !== renderGeneration) return;
    triggerRouteAnimation(root, `${state.route}|${state.mes}|${state.params.get('aba') || ''}`);
    renderStatusBanner();
  } catch (err) {
    if (myGen !== renderGeneration) return;
    if (err instanceof AuthExpiredError || err?.name === 'AuthExpiredError') {
      state.authBanner = RECONNECT_SYNC_MESSAGE;
      renderStatusBanner();
      root.innerHTML = `
        <div class="card empty-state">
          <strong>Reconecte sua conta Google</strong>
          <p class="muted">${escapeHtml(RECONNECT_SYNC_MESSAGE)}</p>
          <button type="button" class="btn btn-primary" id="btn-empty-signin">Reconectar Google</button>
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
  } finally {
    clearTimeout(skeletonTimer);
  }
}

window.addEventListener('hashchange', () => render());
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    const modals = document.querySelectorAll('.modal-backdrop');
    if (modals.length > 0) modals[modals.length - 1].remove();
  }
});
window.addEventListener('online', () => {
  data.refresh().then(() => render()).catch(() => {});
});

function initApiActivityIndicator() {
  const bar = document.getElementById('api-progress');
  const pill = document.getElementById('api-sync-pill');
  if (!bar && !pill) return;

  let barShowTimer = null;
  let pillShowTimer = null;
  let hideTimer = null;
  let barVisibleAt = 0;

  apiActivity.subscribe(({ busy }) => {
    if (busy) {
      clearTimeout(hideTimer);
      if (bar && !bar.classList.contains('active') && !barShowTimer) {
        barShowTimer = setTimeout(() => {
          barShowTimer = null;
          barVisibleAt = Date.now();
          bar.classList.add('active');
        }, 80);
      }
      if (pill && pill.hidden && !pillShowTimer) {
        pillShowTimer = setTimeout(() => {
          pillShowTimer = null;
          pill.hidden = false;
          pill.classList.add('active');
        }, 220);
      }
      return;
    }

    clearTimeout(barShowTimer);
    clearTimeout(pillShowTimer);
    barShowTimer = null;
    pillShowTimer = null;

    const elapsed = barVisibleAt ? Date.now() - barVisibleAt : 999;
    const waitMs = Math.max(0, 240 - elapsed);
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      bar?.classList.remove('active');
      barVisibleAt = 0;
      if (pill) {
        pill.classList.remove('active');
        pill.hidden = true;
      }
    }, waitMs);
  });
}

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

initApiActivityIndicator();
initTooltips();
render();
