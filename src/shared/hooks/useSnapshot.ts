import { useCallback, useEffect, useRef, useState } from 'react';
import type { DataService } from '../../core/data-service.ts';
import { AuthExpiredError } from '../../core/auth.ts';
import { RECONNECT_SYNC_MESSAGE } from '../../features/welcome/welcome-domain.ts';
import { useApp } from '../../app/AppProvider.tsx';

export type DataSnapshot = Awaited<ReturnType<DataService['getAllSnapshot']>>;

export function useSnapshot() {
  const { data, snapshotVersion, setAuthBanner } = useApp();
  const [snap, setSnap] = useState<DataSnapshot | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [retryTick, setRetryTick] = useState(0);
  const lastDataRef = useRef<DataService>(data);

  const retry = useCallback(() => {
    setError(null);
    setRetryTick((t) => t + 1);
  }, []);

  useEffect(() => {
    let active = true;
    if (lastDataRef.current !== data) {
      lastDataRef.current = data;
      setSnap(null);
    }
    setError(null);
    data
      .getAllSnapshot()
      .then((res) => {
        if (!active) return;
        setSnap(res);
      })
      .catch((err: unknown) => {
        if (!active) return;
        const e = err instanceof Error ? err : new Error(String(err));
        if (err instanceof AuthExpiredError || e.name === 'AuthExpiredError') {
          setAuthBanner(RECONNECT_SYNC_MESSAGE);
        }
        setError(e);
      });
    return () => {
      active = false;
    };
  }, [data, snapshotVersion, retryTick, setAuthBanner]);

  return { snap, error, retry };
}

import type { ToastType } from '../components/ToastViewport.tsx';

export function handleMutationError(
  err: unknown,
  showToast: (msg: string, type?: ToastType) => void,
  setAuthBanner: (msg: string | null) => void
) {
  const e = err as { name?: string; message?: string };
  if (err instanceof AuthExpiredError || e?.name === 'AuthExpiredError') {
    setAuthBanner(RECONNECT_SYNC_MESSAGE);
    return;
  }
  showToast(e?.message || 'Ocorreu um erro ao salvar.', 'error');
}
