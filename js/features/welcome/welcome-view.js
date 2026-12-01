import { escapeHtml } from '../../shared/format.js';

export const WELCOME_COPY =
  'Boas-vindas! Organize suas finanças mês a mês e veja o que vem pela frente.';

export const TEST_MODE_BANNER_TEXT =
  'Modo de teste: dados só neste aparelho';

export const RECONNECT_SYNC_MESSAGE =
  'Reconecte sua conta Google para sincronizar as informações com sua planilha (exibindo últimos dados salvos).';

export function resolveStartupScreen({ savedMode, signedIn } = {}) {
  if (signedIn) return 'app';
  if (savedMode === 'sheets' || savedMode === 'local' || savedMode === 'test') return 'app';
  return 'welcome';
}

export function discardTestModeStorage({ localAdapter, storage = globalThis.localStorage } = {}) {
  localAdapter?.clear?.();
  storage?.removeItem?.('financas_app_local_db_v1');
  storage?.removeItem?.('financas_app_cache_local_v1');
  storage?.removeItem?.('financas_app_cache_v1');
  storage?.removeItem?.('financas_lote_draft_local_v1');
}

const GOOGLE_G_SVG = `
  <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
  </svg>
`;

export function renderWelcomeView(root, { onGoogleSignIn, onStartTestMode, configured = true } = {}) {
  root.innerHTML = `
    <div class="welcome-screen">
      <section class="card welcome-card" aria-labelledby="welcome-title">
        <div class="welcome-brand">
          <span class="brand-mark" aria-hidden="true">F</span>
          <span class="welcome-app-name">Finanças Pessoais</span>
        </div>
        <h1 id="welcome-title" class="welcome-title">Seu controle financeiro privado e contínuo</h1>
        <p class="welcome-copy">${escapeHtml(WELCOME_COPY)}</p>

        <ul class="welcome-points">
          <li>Seus dados ficam salvos na sua própria planilha privada no Google Drive.</li>
          <li>Acompanhe entradas, saídas, recorrentes, orçamento, liberdade financeira e patrimônio.</li>
          <li>Funciona no computador e instalado no celular.</li>
        </ul>

        <div class="welcome-actions">
          <button type="button" id="welcome-google-btn" class="btn-google" ${configured ? '' : 'disabled'}>
            ${GOOGLE_G_SVG}
            <span>Entrar com o Google</span>
          </button>
          <button type="button" id="welcome-test-btn" class="btn welcome-secondary">
            Experimentar sem conta (modo de teste)
          </button>
          ${configured ? '' : '<p class="muted" style="margin:0;text-align:center;">Configure o Client ID em <code>js/config.js</code> para ativar o login Google.</p>'}
        </div>
      </section>
    </div>
  `;

  document.getElementById('welcome-google-btn')?.addEventListener('click', () => onGoogleSignIn?.());
  document.getElementById('welcome-test-btn')?.addEventListener('click', () => onStartTestMode?.());
}
