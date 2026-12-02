import { GoogleLogo } from '../../shared/components/Icon.tsx';
import { WELCOME_COPY } from './welcome-domain.ts';

export {
  WELCOME_COPY,
  TEST_MODE_BANNER_TEXT,
  RECONNECT_SYNC_MESSAGE,
  resolveStartupScreen,
  discardTestModeStorage,
} from './welcome-domain.ts';

export interface WelcomeViewProps {
  configured?: boolean;
  onGoogleSignIn: () => void;
  onStartTestMode: () => void;
}

export function WelcomeView({
  configured = true,
  onGoogleSignIn,
  onStartTestMode,
}: WelcomeViewProps) {
  return (
    <div id="app" className="app-shell" data-welcome="true">
      <div className="main-col">
        <main id="view-root" className="view-root" tabIndex={-1}>
          <div className="welcome-screen">
            <section className="card welcome-card" aria-labelledby="welcome-title">
              <div className="welcome-brand">
                <span className="brand-mark" aria-hidden="true">F</span>
                <span className="welcome-app-name">Finanças Pessoais</span>
              </div>
              <h1 id="welcome-title" className="welcome-title">
                Seu controle financeiro privado e contínuo
              </h1>
              <p className="welcome-copy">{WELCOME_COPY}</p>

              <ul className="welcome-points">
                <li>Seus dados ficam salvos na sua própria planilha privada no Google Drive.</li>
                <li>Acompanhe entradas, saídas, recorrentes, orçamento, liberdade financeira e patrimônio.</li>
                <li>Funciona no computador e instalado no celular.</li>
              </ul>

              <div className="welcome-actions">
                <button
                  type="button"
                  id="welcome-google-btn"
                  className="btn-google"
                  disabled={!configured}
                  onClick={onGoogleSignIn}
                >
                  <GoogleLogo size={20} />
                  <span>Entrar com o Google</span>
                </button>
                <button
                  type="button"
                  id="welcome-test-btn"
                  className="btn welcome-secondary"
                  onClick={onStartTestMode}
                >
                  Experimentar sem conta (modo de teste)
                </button>
                {!configured ? (
                  <p className="muted" style={{ margin: 0, textAlign: 'center' }}>
                    Configure o Client ID em <code>src/config.ts</code> para ativar o login Google.
                  </p>
                ) : null}
              </div>
            </section>
          </div>
        </main>
      </div>
    </div>
  );
}
