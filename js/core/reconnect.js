// Coordenador único para reconexão Google -> refresh imediato -> re-render da rota atual (Item 1)

export async function reconnectGoogleSession({
  signIn,
  storage = globalThis.localStorage,
  modeKey = 'financas_app_mode_v1',
  discardTestMode,
  selectAdapter,
  getData,
  clearBanner,
  render,
}) {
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
  await render();
}
