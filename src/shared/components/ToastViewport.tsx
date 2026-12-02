import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon.tsx';

export type ToastType = 'success' | 'error' | 'warning' | 'info';

export interface ToastItem {
  id: number;
  message: string;
  type: ToastType;
  duration: number;
}

export const TOAST_DEFAULT_DURATION = 5000;

export function inferToastType(message: string): ToastType {
  const txt = message.toLowerCase();
  if (
    /erro|falh|inválid|não foi possível|não encontrado|obrigatóri|negado|quarentena|corrija|exced|acima do/.test(
      txt
    )
  ) {
    return 'error';
  }
  if (
    /atenção|digite "|desativad|removid|excluíd|dispensad|resetad|limp|saiu do modo|desconectad|restaurad/.test(
      txt
    )
  ) {
    return 'warning';
  }
  if (
    /salv|atualizad|criad|cadastrad|confirmad|efetivad|conectado|reativad|ativado|remarcad/.test(
      txt
    )
  ) {
    return 'success';
  }
  return 'info';
}

const TOAST_META: Record<ToastType, { label: string; icon: 'check' | 'x' | 'alert' | 'info' }> = {
  success: { label: 'Sucesso', icon: 'check' },
  error: { label: 'Erro', icon: 'x' },
  warning: { label: 'Alerta', icon: 'alert' },
  info: { label: 'Aviso', icon: 'info' },
};

interface ToastCardProps {
  item: ToastItem;
  onDismiss: (id: number) => void;
}

function ToastCard({ item, onDismiss }: ToastCardProps) {
  const [state, setState] = useState<'entering' | 'open' | 'leaving'>('entering');
  const [paused, setPaused] = useState(false);
  const remainingRef = useRef(item.duration);
  const startedAtRef = useRef(Date.now());
  const dismissedRef = useRef(false);

  const triggerExit = () => {
    if (dismissedRef.current) return;
    dismissedRef.current = true;
    setState('leaving');
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    setTimeout(() => onDismiss(item.id), reduced ? 0 : 230);
  };

  // Transição de entrada suave após montagem (CSS transition, sem keyframes no container)
  useEffect(() => {
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => setState((s) => (s === 'entering' ? 'open' : s)));
    });
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, []);

  // Auto-fechamento sincronizado com pausa no hover/foco
  useEffect(() => {
    if (state === 'leaving' || paused) return;
    startedAtRef.current = Date.now();
    const timer = setTimeout(() => {
      triggerExit();
    }, remainingRef.current);

    return () => {
      clearTimeout(timer);
      const elapsed = Date.now() - startedAtRef.current;
      remainingRef.current = Math.max(0, remainingRef.current - elapsed);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paused, state]);

  const meta = TOAST_META[item.type];
  const isError = item.type === 'error';

  return (
    <div
      className={`toast toast-${item.type}`}
      data-state={state}
      data-paused={paused ? 'true' : 'false'}
      role={isError ? 'alert' : 'status'}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <span className="toast-icon" aria-hidden="true">
        <Icon name={meta.icon} size={18} />
      </span>
      <div className="toast-body">
        <span className="toast-title">{meta.label}</span>
        <span className="toast-msg">{item.message}</span>
      </div>
      <button
        type="button"
        className="toast-close"
        aria-label="Fechar notificação"
        onClick={triggerExit}
      >
        <Icon name="x" size={15} />
      </button>
      <span
        className="toast-progress"
        aria-hidden="true"
        style={{ animationDuration: `${item.duration}ms` }}
      />
    </div>
  );
}

export function ToastViewport({
  toasts,
  onDismiss,
}: {
  toasts: readonly ToastItem[];
  onDismiss: (id: number) => void;
}) {
  return (
    <div id="toast-root" className="toast-root" aria-live="polite" aria-relevant="additions">
      {toasts.map((t) => (
        <ToastCard key={t.id} item={t} onDismiss={onDismiss} />
      ))}
    </div>
  );
}
