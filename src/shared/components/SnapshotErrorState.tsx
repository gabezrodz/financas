import { AuthExpiredError } from '../../core/auth.ts';
import { RECONNECT_SYNC_MESSAGE } from '../../features/welcome/welcome-domain.ts';

export interface SnapshotErrorStateProps {
  error: Error;
  onRetry: () => void;
  onReconnect: () => void;
}

export function SnapshotErrorState({ error, onRetry, onReconnect }: SnapshotErrorStateProps) {
  const e = error as { name?: string; status?: number; message?: string };

  if (error instanceof AuthExpiredError || e?.name === 'AuthExpiredError') {
    return (
      <div className="card empty-state">
        <strong>Reconecte sua conta Google</strong>
        <p className="muted">{RECONNECT_SYNC_MESSAGE}</p>
        <button type="button" className="btn btn-primary" id="btn-empty-signin" onClick={onReconnect}>
          Reconectar Google
        </button>
      </div>
    );
  }

  const is403 = e?.name === 'GoogleApiError' && e?.status === 403;

  return (
    <div className="card empty-state">
      <strong>{is403 ? 'Permissão ou API do Google pendente (403)' : 'Erro ao carregar esta tela'}</strong>
      <p className="muted">{e?.message || 'Tente novamente.'}</p>
      <div className="row-actions" style={{ justifyContent: 'center' }}>
        <button type="button" className="btn btn-primary" id="retry-view" onClick={onRetry}>
          Tentar novamente
        </button>
        {is403 ? (
          <button type="button" className="btn" id="retry-reconnect" onClick={onReconnect}>
            Reconectar Google
          </button>
        ) : null}
      </div>
    </div>
  );
}
