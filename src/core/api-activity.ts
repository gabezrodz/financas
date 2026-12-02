// Rastreador global de chamadas de API/persistência para feedback visual de processamento

export interface ApiActivityEvent {
  pending: number;
  busy: boolean;
}

export type ApiActivityListener = (event: ApiActivityEvent) => void;

export interface ApiActivityTracker {
  track<T>(work: Promise<T> | (() => Promise<T>)): Promise<T>;
  subscribe(fn: ApiActivityListener): () => void;
  getCount(): number;
  isBusy(): boolean;
}

export function createApiActivityTracker(): ApiActivityTracker {
  let pending = 0;
  const listeners = new Set<ApiActivityListener>();

  function notify() {
    const busy = pending > 0;
    for (const fn of listeners) {
      try {
        fn({ pending, busy });
      } catch {
        // listener nunca interrompe a fila de API
      }
    }
  }

  async function track<T>(work: Promise<T> | (() => Promise<T>)): Promise<T> {
    pending += 1;
    notify();
    try {
      return typeof work === 'function' ? await work() : await work;
    } finally {
      pending = Math.max(0, pending - 1);
      notify();
    }
  }

  function subscribe(fn: ApiActivityListener): () => void {
    if (typeof fn !== 'function') return () => {};
    listeners.add(fn);
    fn({ pending, busy: pending > 0 });
    return () => listeners.delete(fn);
  }

  return {
    track,
    subscribe,
    getCount: () => pending,
    isBusy: () => pending > 0,
  };
}

export const apiActivity = createApiActivityTracker();

export interface BusyButtonLike {
  dataset: Record<string, string | undefined>;
  disabled: boolean;
  isConnected: boolean;
  classList: { add(c: string): void; remove(c: string): void };
  setAttribute(k: string, v: string): void;
  removeAttribute(k: string): void;
}

export interface BusyContainerLike {
  isConnected: boolean;
  classList: { add(c: string): void; remove(c: string): void };
  setAttribute(k: string, v: string): void;
  removeAttribute(k: string): void;
}

/**
 * Coloca um botão (e opcionalmente seu card/container) em estado visual de
 * carregamento durante uma ação assíncrona, impedindo cliques duplicados.
 */
export async function runWithBusy<T>(
  btn: BusyButtonLike | null | undefined,
  work: () => Promise<T>,
  { container = null }: { container?: BusyContainerLike | null } = {}
): Promise<T | undefined> {
  if (btn?.dataset?.busy === '1') return undefined;
  const prevDisabled = btn ? btn.disabled : false;
  if (btn) {
    btn.dataset.busy = '1';
    btn.disabled = true;
    btn.classList.add('is-busy');
    btn.setAttribute('aria-busy', 'true');
  }
  if (container) {
    container.classList.add('is-processing');
    container.setAttribute('aria-busy', 'true');
  }
  try {
    return await work();
  } finally {
    if (btn && btn.isConnected) {
      delete btn.dataset.busy;
      btn.disabled = prevDisabled;
      btn.classList.remove('is-busy');
      btn.removeAttribute('aria-busy');
    }
    if (container && container.isConnected) {
      container.classList.remove('is-processing');
      container.removeAttribute('aria-busy');
    }
  }
}
