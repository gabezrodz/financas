// Coordenador único para reconexão Google -> refresh imediato -> re-render da rota atual
import type { StorageLike } from './ports/storage-adapter.ts';

export interface ReconnectDataHandle {
  refresh(): Promise<unknown>;
  isOfflineReadOnly?(): boolean;
  isAuthRequired?(): boolean;
}

export interface ReconnectGoogleSessionOptions {
  signIn: () => Promise<unknown>;
  storage?: StorageLike | null;
  modeKey?: string;
  discardTestMode?: () => void;
  selectAdapter: () => void;
  getData: () => ReconnectDataHandle;
  clearBanner?: () => void;
  render?: () => Promise<void> | void;
}

export async function reconnectGoogleSession({
  signIn,
  storage = globalThis.localStorage,
  modeKey = 'financas_app_mode_v1',
  discardTestMode,
  selectAdapter,
  getData,
  clearBanner,
  render,
}: ReconnectGoogleSessionOptions): Promise<void> {
  await signIn();

  const wasSheets = storage?.getItem?.(modeKey) === 'sheets';
  if (!wasSheets && typeof discardTestMode === 'function') {
    discardTestMode();
  }

  storage?.setItem?.(modeKey, 'sheets');
  selectAdapter();

  const data = getData();
  await data.refresh();

  if (data.isOfflineReadOnly?.() || data.isAuthRequired?.()) {
    throw new Error('Conectado, mas não foi possível sincronizar agora. Verifique sua conexão e tente novamente.');
  }

  clearBanner?.();
  await render?.();
}
