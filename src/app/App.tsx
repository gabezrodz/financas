import { Suspense, lazy } from 'react';
import { ApiActivityBar } from '../shared/components/ApiActivityBar.tsx';
import { AppShell } from '../shared/components/AppShell.tsx';
import { SkeletonView } from '../shared/components/SkeletonView.tsx';
import { ToastViewport } from '../shared/components/ToastViewport.tsx';
import { TooltipPortal } from '../shared/components/TooltipPortal.tsx';
import { WelcomeView } from '../features/welcome/WelcomeView.tsx';
import { AppProvider, useApp, useToasts, type AppProviderProps } from './AppProvider.tsx';

const DashboardView = lazy(() =>
  import('../features/dashboard/DashboardView.tsx').then((m) => ({ default: m.DashboardView }))
);
const GraficosView = lazy(() =>
  import('../features/graficos/GraficosView.tsx').then((m) => ({ default: m.GraficosView }))
);
const LancamentosView = lazy(() =>
  import('../features/lancamentos/LancamentosView.tsx').then((m) => ({ default: m.LancamentosView }))
);
const NovoLancamentoView = lazy(() =>
  import('../features/lancamentos/NovoLancamentoView.tsx').then((m) => ({ default: m.NovoLancamentoView }))
);
const RecorrentesView = lazy(() =>
  import('../features/recorrentes/RecorrentesView.tsx').then((m) => ({ default: m.RecorrentesView }))
);
const OrcamentoView = lazy(() =>
  import('../features/orcamento/OrcamentoView.tsx').then((m) => ({ default: m.OrcamentoView }))
);
const LiberdadeView = lazy(() =>
  import('../features/liberdade/LiberdadeView.tsx').then((m) => ({ default: m.LiberdadeView }))
);
const PatrimonioView = lazy(() =>
  import('../features/patrimonio/PatrimonioView.tsx').then((m) => ({ default: m.PatrimonioView }))
);
const ConfigView = lazy(() =>
  import('../features/config/ConfigView.tsx').then((m) => ({ default: m.ConfigView }))
);
const AjudaView = lazy(() =>
  import('../features/ajuda/AjudaView.tsx').then((m) => ({ default: m.AjudaView }))
);
const DesignView = lazy(() =>
  import('../features/design/DesignView.tsx').then((m) => ({ default: m.DesignView }))
);

function ActiveRouteView() {
  const { route } = useApp();
  switch (route) {
    case 'dashboard':
      return <DashboardView />;
    case 'graficos':
      return <GraficosView />;
    case 'lancamentos':
      return <LancamentosView />;
    case 'novo':
      return <NovoLancamentoView />;
    case 'recorrentes':
      return <RecorrentesView />;
    case 'orcamento':
      return <OrcamentoView />;
    case 'liberdade':
      return <LiberdadeView />;
    case 'patrimonio':
      return <PatrimonioView />;
    case 'config':
      return <ConfigView />;
    case 'ajuda':
      return <AjudaView />;
    case 'design':
      return <DesignView />;
    default:
      return <DashboardView />;
  }
}

function ConnectedToastViewport() {
  const { toasts, dismissToast } = useToasts();
  return <ToastViewport toasts={toasts} onDismiss={dismissToast} />;
}

function AppContent() {
  const {
    route,
    mes,
    theme,
    startup,
    authState,
    data,
    authBanner,
    showInstallBanner,
    adapterVersion,
    navigate,
    changeMes,
    selectMes,
    toggleTheme,
    handleAuthAction,
    handleReconnect,
    handleStartTestMode,
    handleInstallApp,
    dismissInstallBanner,
  } = useApp();

  return (
    <>
      <ApiActivityBar />
      <TooltipPortal />
      {startup === 'welcome' ? (
        <WelcomeView
          configured={authState.configured}
          onGoogleSignIn={handleReconnect}
          onStartTestMode={handleStartTestMode}
        />
      ) : (
        <AppShell
          route={route}
          mes={mes}
          theme={theme}
          authState={authState}
          dataMode={data.getMode()}
          authBanner={authBanner}
          authRequired={data.isAuthRequired()}
          offlineReadOnly={data.isOfflineReadOnly()}
          quarantinedWarnings={data.getQuarantinedWarnings()}
          showInstallBanner={showInstallBanner}
          onNavigate={navigate}
          onChangeMes={changeMes}
          onSelectMes={selectMes}
          onToggleTheme={toggleTheme}
          onAuthAction={handleAuthAction}
          onReconnect={handleReconnect}
          onInstallApp={handleInstallApp}
          onDismissInstallBanner={dismissInstallBanner}
        >
          <Suspense fallback={<SkeletonView />}>
            <ActiveRouteView key={adapterVersion} />
          </Suspense>
        </AppShell>
      )}
      <ConnectedToastViewport />
    </>
  );
}

export function App(props: Omit<AppProviderProps, 'children'> = {}) {
  return (
    <AppProvider {...props}>
      <AppContent />
    </AppProvider>
  );
}
