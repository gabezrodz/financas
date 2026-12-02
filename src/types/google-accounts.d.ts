// Tipagem global do Google Identity Services (GIS) carregado em index.html

export interface GoogleTokenResponse {
  access_token?: string;
  expires_in?: number | string;
  error?: string;
  error_description?: string;
}

export interface GoogleTokenClient {
  requestAccessToken(overrideConfig?: { prompt?: '' | 'none' | 'consent' | 'select_account' }): void;
}

export interface GoogleTokenClientConfig {
  client_id: string;
  scope: string;
  callback: (resp: GoogleTokenResponse) => void;
  error_callback?: (err?: { type?: string; message?: string }) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient(config: GoogleTokenClientConfig): GoogleTokenClient;
          revoke(token: string, done?: () => void): void;
        };
      };
    };
  }
}
