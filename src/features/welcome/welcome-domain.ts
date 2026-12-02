import type { StorageLike } from '../../core/ports/storage-adapter.ts';

export const WELCOME_COPY =
  'Boas-vindas! Organize suas finanças mês a mês e veja o que vem pela frente.';

export const TEST_MODE_BANNER_TEXT =
  'Modo de teste: dados só neste aparelho';

export const RECONNECT_SYNC_MESSAGE =
  'Reconecte sua conta Google para sincronizar as informações com sua planilha (exibindo últimos dados salvos).';

export function resolveStartupScreen({
  savedMode,
  signedIn,
}: {
  savedMode?: string | null;
  signedIn?: boolean;
} = {}): 'app' | 'welcome' {
  if (signedIn) return 'app';
  if (savedMode === 'sheets' || savedMode === 'local' || savedMode === 'test') return 'app';
  return 'welcome';
}

export function discardTestModeStorage({
  localAdapter,
  storage = globalThis.localStorage,
}: {
  localAdapter?: { clear?: () => void } | null;
  storage?: StorageLike | null;
} = {}): void {
  localAdapter?.clear?.();
  storage?.removeItem?.('financas_app_local_db_v1');
  storage?.removeItem?.('financas_app_cache_local_v1');
  storage?.removeItem?.('financas_app_cache_v1');
  storage?.removeItem?.('financas_lote_draft_local_v1');
}
