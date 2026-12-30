export type ToastTone = 'info' | 'success' | 'error';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastMessage {
  id: string;
  message: string;
  tone: ToastTone;
  action?: ToastAction;
}

interface ToastViewportProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

const TONE_CLASS: Record<ToastTone, string> = {
  info: 'border-[var(--border)]',
  success: 'border-emerald-500/60',
  error: 'border-rose-500/70',
};

const DOT_CLASS: Record<ToastTone, string> = {
  info: 'bg-[var(--accent)]',
  success: 'bg-emerald-400',
  error: 'bg-rose-400',
};

export function ToastViewport({ toasts, onDismiss }: ToastViewportProps) {
  if (toasts.length === 0) return null;
  return (
    <div
      className="pointer-events-none fixed right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] z-[120] flex w-[min(380px,calc(100vw-2rem))] flex-col gap-2 md:bottom-[max(1rem,env(safe-area-inset-bottom,0px))]"
      aria-live="polite"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role={toast.tone === 'error' ? 'alert' : 'status'}
          className={`app-toast pointer-events-auto flex items-start gap-2.5 rounded-xl border bg-[var(--bg-surface)]/95 p-3 text-xs text-[var(--text-primary)] shadow-2xl backdrop-blur-md ${TONE_CLASS[toast.tone]}`}
        >
          <span className={`mt-1 inline-block h-2 w-2 shrink-0 rounded-full ${DOT_CLASS[toast.tone]}`} />
          <div className="min-w-0 flex-1">
            <div className="leading-snug break-words">{toast.message}</div>
            {toast.action && (
              <button
                type="button"
                onClick={() => {
                  toast.action?.onClick();
                  onDismiss(toast.id);
                }}
                className="mt-1.5 font-semibold text-[var(--accent)] hover:underline"
              >
                {toast.action.label}
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => onDismiss(toast.id)}
            aria-label="Cerrar aviso"
            className="shrink-0 rounded px-1 text-[var(--text-muted)] transition hover:bg-white/10 hover:text-[var(--text-primary)]"
          >
            ✕
          </button>
        </div>
      ))}
    </div>
  );
}
