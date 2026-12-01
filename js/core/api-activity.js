// Rastreador global de chamadas de API/persistência para feedback visual de processamento

export function createApiActivityTracker() {
  let pending = 0;
  const listeners = new Set();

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

  async function track(work) {
    pending += 1;
    notify();
    try {
      return typeof work === 'function' ? await work() : await work;
    } finally {
      pending = Math.max(0, pending - 1);
      notify();
    }
  }

  function subscribe(fn) {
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

/**
 * Coloca um botão (e opcionalmente seu card/container) em estado visual de
 * carregamento durante uma ação assíncrona, impedindo cliques duplicados.
 */
export async function runWithBusy(btn, work, { container = null } = {}) {
  if (btn?.dataset?.busy === '1') return;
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
