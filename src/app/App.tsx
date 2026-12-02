import { ApiActivityBar } from '../shared/components/ApiActivityBar.tsx';
import { AppShell } from '../shared/components/AppShell.tsx';
import { ToastViewport } from '../shared/components/ToastViewport.tsx';
import { TooltipPortal } from '../shared/components/TooltipPortal.tsx';
import { WelcomeView } from '../features/welcome/WelcomeView.tsx';
import { AjudaView } from '../features/ajuda/AjudaView.tsx';
import { DesignView } from '../features/design/DesignView.tsx';
import { AppProvider, useApp, type AppProviderProps } from './AppProvider.tsx';
import { LegacyViewHost } from './LegacyViewHost.tsx';

function ActiveRouteView() {
  const { route } = useApp();
  switch (route) {
    case 'ajuda':
      return <AjudaView />;
    case 'design':
      return <DesignView />;
    default:
      return <LegacyViewHost route={route} />;
  }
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
    toasts,
    navigate,
    changeMes,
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
          onToggleTheme={toggleTheme}
          onAuthAction={handleAuthAction}
          onReconnect={handleReconnect}
          onInstallApp={handleInstallApp}
          onDismissInstallBanner={dismissInstallBanner}
        >
          <ActiveRouteView />
        </AppShell>
      )}
      <ToastViewport toasts={toasts} />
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
