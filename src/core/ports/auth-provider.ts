export interface AuthState {
  configured: boolean;
  signedIn: boolean;
  expiresAt: number;
}

export interface AuthProvider {
  getState(): AuthState;
  signIn(): Promise<string>;
  refreshSilently(): Promise<string>;
  ensureToken(): Promise<string>;
  signOut(): void;
  onStateChange(fn: (state: AuthState) => void): () => void;
}
