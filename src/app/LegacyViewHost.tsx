import { useEffect, useRef, useState } from 'react';
import { AuthExpiredError } from '../core/auth.ts';
import type { RouteId } from '../shared/nav.ts';
import { SkeletonView } from '../shared/components/SkeletonView.tsx';
import { RECONNECT_SYNC_MESSAGE } from '../features/welcome/welcome-domain.ts';
import { useApp } from './AppProvider.tsx';

type LegacyRenderer = (root: HTMLElement, ctx: Record<string, unknown>) => Promise<void> | void;

async function loadLegacyRenderer(route: RouteId): Promise<LegacyRenderer> {
  switch (route) {
    case 'dashboard':
      return (await import('../../js/features/dashboard/dashboard-view.js')).renderDashboardView;
    case 'graficos':
      return (await import('../../js/features/graficos/graficos-view.js')).renderGraficosView;
    case 'novo':
      return (await import('../../js/features/lancamentos/novo-view.js')).renderNovoLancamentoView;
    case 'lancamentos':
      return (await import('../../js/features/lancamentos/lancamentos-view.js')).renderLancamentosView;
    case 'recorrentes':
      return (await import('../../js/features/recorrentes/recorrentes-view.js')).renderRecorrentesView;
    case 'orcamento':
      return (await import('../../js/features/orcamento/orcamento-view.js')).renderOrcamentoView;
    case 'liberdade':
      return (await import('../../js/features/liberdade/liberdade-view.js')).renderLiberdadeView;
    case 'patrimonio':
      return (await import('../../js/features/patrimonio/patrimonio-view.js')).renderPatrimonioView;
    case 'config':
      return (await import('../../js/features/config/config-view.js')).renderConfigView;
    default:
      return (await import('../../js/features/dashboard/dashboard-view.js')).renderDashboardView;
  }
}

export function LegacyViewHost({ route }: { route: RouteId }) {
  const {
    data,
    localAdapter,
    auth,
    mes,
    params,
    navNonce,
    renderTick,
    legacyState,
    navigate,
    bumpRender,
    showToast,
    handleExitTestMode,
    handleReconnect,
    pwaInstaller,
    handleInstallApp,
    setAuthBanner,
  } = useApp();

  const hostRef = useRef<HTMLDivElement | null>(null);
  const renderGenerationRef = useRef(0);
  const lastAnimatedKeyRef = useRef('');
  const [loadingSlow, setLoadingSlow] = useState(false);
  const [errorState, setErrorState] = useState<{ kind: 'auth' | '403' | 'generic'; message: string } | null>(null);

  const paramsKey = params.toString();

  useEffect(() => {
    const myGen = ++renderGenerationRef.current;
    let cancelled = false;
    setErrorState(null);

    const skeletonTimer = setTimeout(() => {
      if (!cancelled && myGen === renderGenerationRef.current) {
        setLoadingSlow(true);
      }
    }, 150);

    async function run() {
      try {
        await data.gerarPrevistos(mes);
        if (cancelled || myGen !== renderGenerationRef.current) return;

        const renderer = await loadLegacyRenderer(route);
        if (cancelled || myGen !== renderGenerationRef.current) return;

        setLoadingSlow(false);
        const container = hostRef.current;
        if (!container) return;

        await renderer(container, {
          data,
          localAdapter,
          auth,
          mes,
          params,
          state: legacyState,
          navigate,
          render: bumpRender,
          showToast,
          onExitTestMode: handleExitTestMode,
          onReconnectGoogle: handleReconnect,
          pwaInstaller,
          onInstallApp: handleInstallApp,
          onAuthExpired: () => {
            setAuthBanner(RECONNECT_SYNC_MESSAGE);
          },
        });

        if (cancelled || myGen !== renderGenerationRef.current) return;

        const animKey = `${route}|${mes}|${params.get('aba') || ''}`;
        if (lastAnimatedKeyRef.current !== animKey && container) {
          lastAnimatedKeyRef.current = animKey;
          container.classList.remove('view-enter', 'anim-bars');
          void container.offsetWidth;
          container.classList.add('view-enter', 'anim-bars');
          setTimeout(() => {
            container.classList.remove('view-enter', 'anim-bars');
          }, 560);
        }
      } catch (err: unknown) {
        if (cancelled || myGen !== renderGenerationRef.current) return;
        setLoadingSlow(false);
        const e = err as { name?: string; status?: number; message?: string };
        if (err instanceof AuthExpiredError || e?.name === 'AuthExpiredError') {
          setAuthBanner(RECONNECT_SYNC_MESSAGE);
          setErrorState({ kind: 'auth', message: RECONNECT_SYNC_MESSAGE });
          return;
        }
        if (e?.name === 'GoogleApiError' && e?.status === 403) {
          setErrorState({ kind: '403', message: e.message || 'Permissão ou API do Google pendente (403).' });
          return;
        }
        setErrorState({ kind: 'generic', message: e?.message || 'Tente novamente.' });
      } finally {
        clearTimeout(skeletonTimer);
      }
    }

    run();

    return () => {
      cancelled = true;
      clearTimeout(skeletonTimer);
    };
  }, [
    route,
    mes,
    paramsKey,
    navNonce,
    renderTick,
    data,
    localAdapter,
    auth,
    legacyState,
    navigate,
    bumpRender,
    showToast,
    handleExitTestMode,
    handleReconnect,
    pwaInstaller,
    handleInstallApp,
    setAuthBanner,
    params,
  ]);

  if (errorState?.kind === 'auth') {
    return (
      <div className="card empty-state">
        <strong>Reconecte sua conta Google</strong>
        <p className="muted">{errorState.message}</p>
        <button type="button" className="btn btn-primary" id="btn-empty-signin" onClick={() => handleReconnect()}>
          Reconectar Google
        </button>
      </div>
    );
  }

  if (errorState) {
    return (
      <div className="card empty-state">
        <strong>
          {errorState.kind === '403' ? 'Permissão ou API do Google pendente (403)' : 'Erro ao carregar esta tela'}
        </strong>
        <p className="muted">{errorState.message}</p>
        <div className="row-actions" style={{ justifyContent: 'center' }}>
          <button type="button" className="btn btn-primary" id="retry-view" onClick={() => bumpRender()}>
            Tentar novamente
          </button>
          {errorState.kind === '403' ? (
            <button type="button" className="btn" id="retry-reconnect" onClick={() => handleReconnect()}>
              Reconectar Google
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <>
      {loadingSlow ? <SkeletonView /> : null}
      <div ref={hostRef} style={loadingSlow ? { display: 'none' } : undefined} />
    </>
  );
}
