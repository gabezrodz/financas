import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { APP_CONFIG } from '../config.ts';
import { createDataService, type DataService } from '../core/data-service.ts';
import { createLocalAdapter } from '../core/adapters/local-adapter.ts';
import { createGoogleAuth } from '../core/auth.ts';

type LocalAdapter = ReturnType<typeof createLocalAdapter>;
type GoogleAuth = ReturnType<typeof createGoogleAuth>;
import { createGoogleSheetsAdapter } from '../core/adapters/sheets-adapter.ts';
import { reconnectGoogleSession } from '../core/reconnect.ts';
import { clearLoteDraft } from '../features/lancamentos/lote-storage.ts';
import { createPwaInstaller, openInstallGuideModal, type PwaInstaller } from '../shared/pwa-install.ts';
import { currentMesISO, shiftMes } from '../shared/format.ts';
import type { RouteId } from '../shared/nav.ts';
import {
  TOAST_DEFAULT_DURATION,
  inferToastType,
  type ToastItem,
  type ToastType,
} from '../shared/components/ToastViewport.tsx';
import {
  discardTestModeStorage,
  RECONNECT_SYNC_MESSAGE,
  resolveStartupScreen,
} from '../features/welcome/welcome-domain.ts';
import { useHashRoute } from './useHashRoute.ts';

const THEME_KEY = 'financas_app_theme_v1';
const MODE_KEY = 'financas_app_mode_v1';
const MES_KEY = 'financas_app_mes_v1';

export interface AppContextValue {
  route: RouteId;
  params: URLSearchParams;
  navNonce: number;
  mes: string;
  theme: 'light' | 'dark';
  startup: 'app' | 'welcome';
  auth: GoogleAuth;
  authState: { configured: boolean; signedIn: boolean };
  localAdapter: LocalAdapter;
  data: DataService;
  pwaInstaller: PwaInstaller;
  showInstallBanner: boolean;
  authBanner: string | null;
  toasts: readonly ToastItem[];
  snapshotVersion: number;
  adapterVersion: number;
  renderTick: number;
  legacyState: Record<string, unknown>;
  navigate: (route: string, query?: string) => void;
  changeMes: (delta: number) => void;
  selectMes: (nextMes: string) => void;
  toggleTheme: () => void;
  showToast: (msg: string, type?: ToastType, duration?: number) => void;
  dismissToast: (id: number) => void;
  bumpRender: () => void;
  setAuthBanner: (msg: string | null) => void;
  handleReconnect: () => Promise<void>;
  handleAuthAction: () => Promise<void>;
  handleStartTestMode: () => void;
  handleExitTestMode: () => void;
  handleInstallApp: () => Promise<void>;
  dismissInstallBanner: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp deve ser usado dentro de <AppProvider>.');
  return ctx;
}

export interface AppProviderProps {
  children: ReactNode;
  initialData?: DataService;
  initialMode?: 'local' | 'sheets' | 'test' | null;
}

export function AppProvider({ children, initialData, initialMode }: AppProviderProps) {
  const { route, params, navNonce, navigate } = useHashRoute();

  const authRef = useRef<GoogleAuth | null>(null);
  if (!authRef.current) {
    authRef.current = createGoogleAuth({
      clientId: APP_CONFIG.googleClientId,
      scope: APP_CONFIG.googleScopes,
    });
  }
  const auth = authRef.current;

  const localAdapterRef = useRef<LocalAdapter | null>(null);
  if (!localAdapterRef.current) {
    localAdapterRef.current = createLocalAdapter({ seedDemo: true });
  }
  const localAdapter = localAdapterRef.current;

  const pwaRef = useRef<PwaInstaller | null>(null);
  if (!pwaRef.current) {
    pwaRef.current = createPwaInstaller();
  }
  const pwaInstaller = pwaRef.current;

  const legacyStateRef = useRef<Record<string, unknown>>({});

  const resetViewUIState = useCallback(() => {
    legacyStateRef.current = {};
  }, []);

  const [savedMode, setSavedMode] = useState<string | null>(() => {
    if (initialMode !== undefined) return initialMode;
    try {
      return localStorage.getItem(MODE_KEY);
    } catch {
      return null;
    }
  });

  const [authState, setAuthState] = useState(() => auth.getState());
  const [authBanner, setAuthBanner] = useState<string | null>(null);
  const [showInstallBanner, setShowInstallBanner] = useState(() => pwaInstaller.shouldShowTopBanner());
  const [snapshotVersion, setSnapshotVersion] = useState(0);
  const [renderTick, setRenderTick] = useState(0);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastIdRef = useRef(0);
  const reconnectingRef = useRef(false);
  const lastSignedInRef = useRef(auth.getState().signedIn);

  const [mes, setMes] = useState<string>(() => {
    try {
      return localStorage.getItem(MES_KEY) || currentMesISO();
    } catch {
      return currentMesISO();
    }
  });

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {
      // ignora
    }
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)')?.matches) {
      return 'dark';
    }
    return 'light';
  });

  const dataRef = useRef<DataService | null>(initialData || null);
  const [adapterVersion, setDataSwapCounter] = useState(0);

  const selectAdapter = useCallback(() => {
    if (initialData) {
      dataRef.current = initialData;
      return;
    }
    const st = auth.getState();
    let modeInStorage: string | null = null;
    try {
      modeInStorage = localStorage.getItem(MODE_KEY);
    } catch {
      modeInStorage = null;
    }
    const useSheets = st.configured && (st.signedIn || modeInStorage === 'sheets');

    if (useSheets) {
      try {
        localStorage.setItem(MODE_KEY, 'sheets');
      } catch {
        // ignora
      }
      setSavedMode('sheets');
      if (dataRef.current?.getMode() !== 'sheets') {
        dataRef.current = createDataService(createGoogleSheetsAdapter({ auth }));
        resetViewUIState();
        setDataSwapCounter((c) => c + 1);
      }
      if (st.signedIn) setAuthBanner(null);
    } else {
      if (dataRef.current?.getMode() !== 'local') {
        dataRef.current = createDataService(localAdapter);
        resetViewUIState();
        setDataSwapCounter((c) => c + 1);
      }
    }
  }, [auth, initialData, localAdapter, resetViewUIState]);

  if (!dataRef.current) {
    const st = auth.getState();
    const useSheets = st.configured && (st.signedIn || savedMode === 'sheets');
    dataRef.current = useSheets
      ? createDataService(createGoogleSheetsAdapter({ auth }))
      : createDataService(localAdapter);
  }
  const data = dataRef.current;

  const bumpRender = useCallback(() => {
    setRenderTick((t) => t + 1);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback((message: string, type?: ToastType, duration = TOAST_DEFAULT_DURATION) => {
    const id = ++toastIdRef.current;
    const resolvedType = type || inferToastType(message);
    setToasts((prev) => [...prev.slice(-3), { id, message, type: resolvedType, duration }]);
  }, []);

  // Aplica tema no documento
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    const meta = document.getElementById('meta-theme-color');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#0B0E10' : '#0E6655');
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // ignora
    }
  }, [theme]);

  // Subscreve ao DataService atual
  useEffect(() => {
    const unsub = data.subscribe(() => {
      setSnapshotVersion((v) => v + 1);
    });
    return unsub;
  }, [data]);

  // Subscreve ao PWA installer
  useEffect(() => {
    return pwaInstaller.onChange(() => {
      setShowInstallBanner(pwaInstaller.shouldShowTopBanner());
    });
  }, [pwaInstaller]);

  // Subscreve ao Google Auth
  useEffect(() => {
    return auth.onStateChange((st) => {
      const wasSignedIn = lastSignedInRef.current;
      lastSignedInRef.current = Boolean(st.signedIn);
      setAuthState(st);
      if (reconnectingRef.current) return;

      if (st.signedIn) {
        if (wasSignedIn) return;
        const wasSheets = localStorage.getItem(MODE_KEY) === 'sheets';
        if (!wasSheets) {
          discardTestModeStorage({ localAdapter, storage: localStorage });
        }
        localStorage.setItem(MODE_KEY, 'sheets');
        setSavedMode('sheets');
        setAuthBanner(null);
        selectAdapter();
        dataRef.current
          ?.refresh()
          .then(() => {
            resetViewUIState();
            setSnapshotVersion((v) => v + 1);
            bumpRender();
          })
          .catch((err: unknown) => {
            const msg = err instanceof Error ? err.message : 'Não foi possível atualizar os dados da planilha.';
            showToast(msg, 'error');
            bumpRender();
          });
        return;
      }

      selectAdapter();
      bumpRender();
    });
  }, [auth, bumpRender, localAdapter, resetViewUIState, selectAdapter, showToast]);

  // Re-sincroniza ao voltar online
  useEffect(() => {
    const onOnline = () => {
      dataRef.current
        ?.refresh()
        .then(() => {
          setSnapshotVersion((v) => v + 1);
          bumpRender();
        })
        .catch(() => {});
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [bumpRender]);

  // Escape global para modais legados montados fora do React
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        const modals = document.querySelectorAll('.modal-backdrop');
        if (modals.length > 0) {
          const top = modals[modals.length - 1];
          if (top.parentElement === document.body) {
            top.remove();
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleReconnect = useCallback(async () => {
    if (reconnectingRef.current) return;
    reconnectingRef.current = true;
    try {
      await reconnectGoogleSession({
        signIn: () => auth.signIn(),
        storage: localStorage,
        modeKey: MODE_KEY,
        discardTestMode: () => discardTestModeStorage({ localAdapter, storage: localStorage }),
        selectAdapter,
        getData: () => dataRef.current!,
        clearBanner: () => {
          setAuthBanner(null);
          resetViewUIState();
        },
        render: () => {
          setAuthState(auth.getState());
          setSavedMode(localStorage.getItem(MODE_KEY));
          setSnapshotVersion((v) => v + 1);
          bumpRender();
        },
      });
      showToast('Conectado e sincronizado com o Google Planilhas no seu drive pessoal!', 'success');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Não foi possível autenticar ou sincronizar.';
      showToast(msg, 'error');
      bumpRender();
    } finally {
      reconnectingRef.current = false;
    }
  }, [auth, bumpRender, localAdapter, resetViewUIState, selectAdapter, showToast]);

  const handleAuthAction = useCallback(async () => {
    if (auth.getState().signedIn) {
      localStorage.removeItem(MODE_KEY);
      localStorage.removeItem('financas_spreadsheet_id');
      localStorage.removeItem('financas_app_cache_v1');
      localStorage.removeItem('financas_app_cache_sheets_v1');
      clearLoteDraft({ mode: 'sheets', storage: localStorage });
      resetViewUIState();
      setSavedMode(null);
      auth.signOut();
      showToast('Desconectado do Google.');
      return;
    }
    await handleReconnect();
  }, [auth, handleReconnect, resetViewUIState, showToast]);

  const handleStartTestMode = useCallback(() => {
    localStorage.setItem(MODE_KEY, 'test');
    setSavedMode('test');
    selectAdapter();
    showToast('Modo de teste ativado com dados de exemplo.');
    bumpRender();
  }, [bumpRender, selectAdapter, showToast]);

  const handleExitTestMode = useCallback(() => {
    discardTestModeStorage({ localAdapter, storage: localStorage });
    clearLoteDraft({ mode: 'local', storage: localStorage });
    localStorage.removeItem(MODE_KEY);
    setSavedMode(null);
    resetViewUIState();
    showToast('Você saiu do modo de teste.');
    bumpRender();
  }, [bumpRender, localAdapter, resetViewUIState, showToast]);

  const handleInstallApp = useCallback(async () => {
    const result = await pwaInstaller.triggerInstall();
    if (result === 'ios-guide' || result === 'manual-guide') {
      openInstallGuideModal(result);
    }
  }, [pwaInstaller]);

  const dismissInstallBanner = useCallback(() => {
    pwaInstaller.dismissBanner();
    setShowInstallBanner(false);
  }, [pwaInstaller]);

  const changeMes = useCallback((delta: number) => {
    setMes((prev) => {
      const next = shiftMes(prev, delta);
      try {
        localStorage.setItem(MES_KEY, next);
      } catch {
        // ignora
      }
      return next;
    });
  }, []);

  const selectMes = useCallback((nextMes: string) => {
    if (!/^\d{4}-\d{2}$/.test(nextMes)) return;
    setMes(nextMes);
    try {
      localStorage.setItem(MES_KEY, nextMes);
    } catch {
      // ignora
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((t) => (t === 'dark' ? 'light' : 'dark'));
  }, []);

  const startup = resolveStartupScreen({
    savedMode,
    signedIn: authState.signedIn,
  });

  // Sincroniza legacyState.mes e gera previstos do mês quando logado no app
  legacyStateRef.current.mes = mes;
  legacyStateRef.current.theme = theme;
  legacyStateRef.current.route = route;
  legacyStateRef.current.params = params;
  legacyStateRef.current.authBanner = authBanner;

  useEffect(() => {
    if (startup !== 'app') return;
    data.gerarPrevistos(mes).catch(() => {});
  }, [data, mes, startup]);

  const value = useMemo<AppContextValue>(
    () => ({
      route,
      params,
      navNonce,
      mes,
      theme,
      startup,
      auth,
      authState,
      localAdapter,
      data,
      pwaInstaller,
      showInstallBanner,
      authBanner,
      toasts,
      snapshotVersion,
      adapterVersion,
      renderTick,
      legacyState: legacyStateRef.current,
      navigate,
      changeMes,
      selectMes,
      toggleTheme,
      showToast,
      dismissToast,
      bumpRender,
      setAuthBanner,
      handleReconnect,
      handleAuthAction,
      handleStartTestMode,
      handleExitTestMode,
      handleInstallApp,
      dismissInstallBanner,
    }),
    [
      route,
      params,
      navNonce,
      mes,
      theme,
      startup,
      auth,
      authState,
      localAdapter,
      data,
      pwaInstaller,
      showInstallBanner,
      authBanner,
      toasts,
      snapshotVersion,
      adapterVersion,
      renderTick,
      navigate,
      changeMes,
      selectMes,
      toggleTheme,
      showToast,
      dismissToast,
      bumpRender,
      handleReconnect,
      handleAuthAction,
      handleStartTestMode,
      handleExitTestMode,
      handleInstallApp,
      dismissInstallBanner,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export { RECONNECT_SYNC_MESSAGE };
