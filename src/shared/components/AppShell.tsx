import { useEffect, useRef, useState, type ReactNode } from 'react';
import { formatMesLabel } from '../format.ts';
import { MOBILE_BOTTOM_IDS, MONTH_SCOPED_ROUTES, ROUTES, getRouteTitle, type RouteId } from '../nav.ts';
import { GoogleLogo, Icon } from './Icon.tsx';
import { Modal } from './Modal.tsx';
import { RECONNECT_SYNC_MESSAGE, TEST_MODE_BANNER_TEXT } from '../../features/welcome/welcome-domain.ts';
import type { SheetRowWarning } from '../../core/ports/storage-adapter.ts';

export interface AppShellProps {
  route: RouteId;
  mes: string;
  theme: 'light' | 'dark';
  authState: { configured: boolean; signedIn: boolean };
  dataMode: 'local' | 'sheets';
  authBanner: string | null;
  authRequired: boolean;
  offlineReadOnly: boolean;
  quarantinedWarnings: readonly SheetRowWarning[];
  showInstallBanner: boolean;
  onNavigate: (route: string, query?: string) => void;
  onChangeMes: (delta: number) => void;
  onToggleTheme: () => void;
  onAuthAction: () => void;
  onReconnect: () => void;
  onInstallApp: () => void;
  onDismissInstallBanner: () => void;
  children: ReactNode;
}

export function AppShell({
  route,
  mes,
  theme,
  authState,
  dataMode,
  authBanner,
  authRequired,
  offlineReadOnly,
  quarantinedWarnings,
  showInstallBanner,
  onNavigate,
  onChangeMes,
  onToggleTheme,
  onAuthAction,
  onReconnect,
  onInstallApp,
  onDismissInstallBanner,
  children,
}: AppShellProps) {
  const [plusMenuOpen, setPlusMenuOpen] = useState(false);
  const [compactMonth, setCompactMonth] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 520 : false
  );
  const mainRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const el = mainRef.current;
    if (!el) return;
    el.classList.remove('view-enter', 'anim-bars');
    void el.offsetWidth;
    el.classList.add('view-enter', 'anim-bars');
    const t = setTimeout(() => {
      el.classList.remove('view-enter', 'anim-bars');
    }, 560);
    return () => clearTimeout(t);
  }, [route, mes]);

  useEffect(() => {
    const onResize = () => setCompactMonth(window.innerWidth < 520);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const pageTitle = getRouteTitle(route);
  const showMonthPicker = MONTH_SCOPED_ROUTES.has(route);
  const routeById = new Map(ROUTES.map((r) => [r.id, r]));
  const mobileLeft = [routeById.get(MOBILE_BOTTOM_IDS[0])!, routeById.get(MOBILE_BOTTOM_IDS[1])!];
  const mobileRight = [routeById.get(MOBILE_BOTTOM_IDS[2])!, routeById.get(MOBILE_BOTTOM_IDS[3])!];

  function renderStatusBanner() {
    const quarantineBanner =
      quarantinedWarnings.length > 0 ? (
        <div className="status-banner warn" role="status" aria-live="polite">
          <span>
            {quarantinedWarnings.length} linha(s) inválida(s) detectada(s) na planilha (
            {[...new Set(quarantinedWarnings.map((w) => w.sheet))].join(', ')}). Elas foram isoladas com segurança — corrija no Google Planilhas para liberar salvamento nessas abas.
          </span>
        </div>
      ) : null;

    if (authBanner || authRequired) {
      return (
        <>
          <div id="status-banner" className="status-banner warn" role="status" aria-live="polite">
            <span>{authBanner || RECONNECT_SYNC_MESSAGE}</span>
            <button type="button" className="btn btn-primary btn-sm" id="banner-reconnect" onClick={onReconnect}>
              Reconectar Google
            </button>
          </div>
          {quarantineBanner}
        </>
      );
    }

    if (offlineReadOnly) {
      return (
        <>
          <div id="status-banner" className="status-banner warn" role="status" aria-live="polite">
            {dataMode === 'sheets' ? (
              <>
                <span>{RECONNECT_SYNC_MESSAGE}</span>
                <button type="button" className="btn btn-primary btn-sm" id="banner-reconnect" onClick={onReconnect}>
                  Reconectar Google
                </button>
              </>
            ) : (
              <span>Sem conexão — exibindo últimos dados salvos (somente leitura).</span>
            )}
          </div>
          {quarantineBanner}
        </>
      );
    }

    if (quarantineBanner) {
      return quarantineBanner;
    }

    if (dataMode === 'local') {
      return (
        <div id="status-banner" className="status-banner" role="status" aria-live="polite">
          <span>{TEST_MODE_BANNER_TEXT}</span>
          {authState.configured ? (
            <button type="button" className="btn btn-primary btn-sm" id="banner-login" onClick={onReconnect}>
              Conectar conta Google
            </button>
          ) : (
            <span className="muted">Configure o Client ID em <code>src/config.ts</code></span>
          )}
        </div>
      );
    }

    if (showInstallBanner) {
      return (
        <div id="status-banner" className="status-banner" role="status" aria-live="polite">
          <span>Instale o app na tela inicial do seu celular para abrir em tela cheia.</span>
          <div style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
            <button type="button" className="btn btn-primary btn-sm" id="banner-install" onClick={onInstallApp}>
              Instalar app
            </button>
            <button
              type="button"
              className="btn btn-sm"
              id="banner-install-dismiss"
              aria-label="Dispensar aviso de instalação"
              onClick={onDismissInstallBanner}
            >
              Agora não
            </button>
          </div>
        </div>
      );
    }

    return <div id="status-banner" className="status-banner" role="status" aria-live="polite" hidden />;
  }

  return (
    <div id="app" className="app-shell">
      <aside id="sidebar" className="sidebar" aria-label="Navegação principal">
        <div className="brand">
          <span className="brand-mark">
            <Icon name="wallet" size={16} />
          </span>
          <span>Minhas Finanças</span>
        </div>
        <button
          type="button"
          className="nav-item nav-cta"
          data-go="novo"
          data-tooltip="Registrar nova entrada, saída ou compra parcelada"
          onClick={() => onNavigate('novo')}
        >
          <Icon name="plus" size={17} />
          <span>Novo lançamento</span>
        </button>
        {ROUTES.map((r) => (
          <button
            key={r.id}
            type="button"
            className={`nav-item${route === r.id ? ' active' : ''}`}
            data-go={r.id}
            data-tooltip={r.tip}
            onClick={() => onNavigate(r.id)}
          >
            <Icon name={r.icon} size={18} />
            <span>{r.label}</span>
          </button>
        ))}
        <div className="sidebar-footer">
          <button
            type="button"
            className="icon-btn"
            id="sb-theme-btn"
            data-tooltip="Alternar entre tema claro e tema escuro (salvo neste aparelho)"
            onClick={onToggleTheme}
          >
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={16} />
            <span>{theme === 'dark' ? 'Tema claro' : 'Tema escuro'}</span>
          </button>
          {authState.configured ? (
            <button
              type="button"
              className="icon-btn"
              id="sb-auth-btn"
              data-tooltip={
                authState.signedIn
                  ? 'Desconectar da conta Google atual'
                  : 'Conectar ou reconectar para sincronizar com o Google Planilhas no seu drive pessoal'
              }
              onClick={onAuthAction}
            >
              {authState.signedIn ? <Icon name="logout" size={16} /> : <GoogleLogo size={16} />}
              <span>
                {authState.signedIn
                  ? 'Google conectado (Sair)'
                  : dataMode === 'sheets'
                    ? 'Reconectar Google'
                    : 'Entrar com Google'}
              </span>
            </button>
          ) : (
            <div className="muted" style={{ fontSize: 13, padding: '4px 6px' }}>
              Modo local (demo)
            </div>
          )}
        </div>
      </aside>

      <div className="main-col">
        <header id="topbar" className="topbar">
          <h1 className="topbar-title">{pageTitle}</h1>
          <div className="topbar-actions">
            {showMonthPicker ? (
              <div className="month-picker" role="group" aria-label="Selecionar mês">
                <button
                  type="button"
                  className="month-btn"
                  id="mes-prev"
                  aria-label="Mês anterior"
                  data-tooltip="Ir para o mês anterior"
                  onClick={() => onChangeMes(-1)}
                >
                  <Icon name="left" size={18} />
                </button>
                <span className="month-label" data-tooltip="Período exibido nesta tela">
                  {formatMesLabel(mes, compactMonth)}
                </span>
                <button
                  type="button"
                  className="month-btn"
                  id="mes-next"
                  aria-label="Próximo mês"
                  data-tooltip="Ir para o próximo mês (projeta recorrentes)"
                  onClick={() => onChangeMes(1)}
                >
                  <Icon name="right" size={18} />
                </button>
              </div>
            ) : null}
            <button
              type="button"
              className="icon-btn mobile-only"
              id="tb-theme-btn"
              aria-label="Alternar tema"
              data-tooltip="Alternar tema claro/escuro"
              onClick={onToggleTheme}
            >
              <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={18} />
            </button>
          </div>
        </header>

        {renderStatusBanner()}

        <main ref={mainRef} id="view-root" className="view-root" tabIndex={-1}>
          {children}
        </main>
      </div>

      <nav id="bottom-nav" className="bottom-nav" aria-label="Navegação móvel">
        {mobileLeft.map((r) => (
          <button
            key={r.id}
            type="button"
            className={`bnav-item${route === r.id ? ' active' : ''}`}
            data-go={r.id}
            onClick={() => onNavigate(r.id)}
          >
            <Icon name={r.icon} size={20} />
            <span>{r.short}</span>
          </button>
        ))}
        <button
          type="button"
          className="bnav-item bnav-plus"
          id="bnav-plus-btn"
          aria-label="Adicionar lançamento"
          aria-haspopup="menu"
          onClick={() => setPlusMenuOpen(true)}
        >
          <Icon name="plus" size={24} />
        </button>
        {mobileRight.map((r) => (
          <button
            key={r.id}
            type="button"
            className={`bnav-item${route === r.id ? ' active' : ''}`}
            data-go={r.id}
            onClick={() => onNavigate(r.id)}
          >
            <Icon name={r.icon} size={20} />
            <span>{r.short}</span>
          </button>
        ))}
      </nav>

      <Modal
        open={plusMenuOpen}
        onClose={() => setPlusMenuOpen(false)}
        id="bnav-plus-menu"
        role="menu"
        ariaLabel="Tipo de lançamento"
        sheet
      >
        <button
          type="button"
          className="btn btn-primary"
          role="menuitem"
          onClick={() => {
            setPlusMenuOpen(false);
            onNavigate('novo');
          }}
        >
          <Icon name="plus" size={17} />
          Um lançamento
        </button>
        <button
          type="button"
          className="btn"
          role="menuitem"
          onClick={() => {
            setPlusMenuOpen(false);
            onNavigate('lancamentos', 'aba=lote');
          }}
        >
          <Icon name="rows" size={17} />
          Vários lançamentos
        </button>
        <button type="button" className="btn btn-ghost" onClick={() => setPlusMenuOpen(false)}>
          Cancelar
        </button>
      </Modal>
    </div>
  );
}
