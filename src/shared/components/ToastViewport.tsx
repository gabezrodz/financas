export interface ToastItem {
  id: number;
  message: string;
}

export function ToastViewport({ toasts }: { toasts: readonly ToastItem[] }) {
  return (
    <div id="toast-root" className="toast-root" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className="toast">
          {t.message}
        </div>
      ))}
    </div>
  );
}
