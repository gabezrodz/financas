import { APP_CONFIG } from '../config.ts';
import type { AuthProvider, AuthState } from './ports/auth-provider.ts';
import type { StorageLike } from './ports/storage-adapter.ts';
import type { GoogleTokenClient, GoogleTokenClientConfig } from '../types/google-accounts.d.ts';

export class AuthExpiredError extends Error {
  constructor(message = 'Sessão do Google expirou. Reconecte para salvar as alterações.') {
    super(message);
    this.name = 'AuthExpiredError';
  }
}

export interface CreateGoogleAuthOptions {
  clientId?: string;
  scope?: string;
  tokenClientFactory?: ((config: GoogleTokenClientConfig) => GoogleTokenClient) | null;
  storage?: StorageLike | null;
}

export function createGoogleAuth({
  clientId = APP_CONFIG.googleClientId,
  scope = APP_CONFIG.googleScopes,
  tokenClientFactory = null,
  storage = globalThis.sessionStorage,
}: CreateGoogleAuthOptions = {}): AuthProvider {
  const TOKEN_KEY = 'financas_google_token_v1';
  let accessToken: string | null = null;
  let expiresAt = 0;
  const listeners = new Set<(state: AuthState) => void>();

  try {
    const saved = storage?.getItem(TOKEN_KEY);
    if (saved) {
      const parsed = JSON.parse(saved) as { accessToken?: string; expiresAt?: number };
      if (parsed.accessToken && parsed.expiresAt && parsed.expiresAt > Date.now() + 30_000) {
        accessToken = parsed.accessToken;
        expiresAt = parsed.expiresAt;
      }
    }
  } catch {
    // ignora storage inválido
  }

  function getState(): AuthState {
    const valid = Boolean(accessToken && expiresAt > Date.now() + 15_000);
    return {
      configured: Boolean(clientId),
      signedIn: valid,
      expiresAt,
    };
  }

  function notify() {
    const st = getState();
    for (const fn of listeners) fn(st);
  }

  function clearToken() {
    const hadSession = accessToken !== null || expiresAt !== 0;
    accessToken = null;
    expiresAt = 0;
    try {
      storage?.removeItem(TOKEN_KEY);
    } catch {
      // ignora
    }
    if (hadSession) notify();
  }

  function requestToken({ prompt }: { prompt: '' | 'consent' }): Promise<string> {
    if (!clientId) {
      return Promise.reject(new AuthExpiredError('Google Client ID não configurado em src/config.ts.'));
    }
    const g = (globalThis as unknown as Window).google;
    const factory = tokenClientFactory || g?.accounts?.oauth2?.initTokenClient;
    if (typeof factory !== 'function') {
      return Promise.reject(new Error('Google Identity Services ainda não carregou.'));
    }

    return new Promise((resolve, reject) => {
      const client = factory({
        client_id: clientId,
        scope,
        callback: (resp) => {
          if (resp?.error || !resp?.access_token) {
            if (prompt === '') clearToken();
            reject(new AuthExpiredError(resp?.error_description || 'Falha ao autenticar no Google.'));
            return;
          }
          accessToken = resp.access_token;
          expiresAt = Date.now() + (Number(resp.expires_in) || 3500) * 1000;
          try {
            storage?.setItem(TOKEN_KEY, JSON.stringify({ accessToken, expiresAt }));
          } catch {
            // ignora erro de storage
          }
          notify();
          resolve(accessToken);
        },
        error_callback: () => {
          if (prompt === '') clearToken();
          reject(new AuthExpiredError());
        },
      });
      client.requestAccessToken({ prompt });
    });
  }

  async function signIn(): Promise<string> {
    return requestToken({ prompt: 'consent' });
  }

  async function refreshSilently(): Promise<string> {
    return requestToken({ prompt: '' });
  }

  async function ensureToken(): Promise<string> {
    if (accessToken && expiresAt > Date.now() + 30_000) return accessToken;
    try {
      return await refreshSilently();
    } catch {
      clearToken();
      throw new AuthExpiredError();
    }
  }

  function signOut() {
    const tok = accessToken;
    clearToken();
    const g = (globalThis as unknown as Window).google;
    if (tok && g?.accounts?.oauth2?.revoke) {
      g.accounts.oauth2.revoke(tok, () => {});
    }
  }

  function onStateChange(fn: (state: AuthState) => void): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  return {
    getState,
    signIn,
    refreshSilently,
    ensureToken,
    signOut,
    onStateChange,
  };
}
