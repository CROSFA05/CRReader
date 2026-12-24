import { useCallback, useEffect, useRef, useState } from 'react';
import type { ToastAction, ToastMessage, ToastTone } from '../components/Toast';

export function useToasts() {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const toastTimersRef = useRef<Map<string, number>>(new Map());
  const toastSeqRef = useRef(0);

  const dismissToast = useCallback((id: string) => {
    const timer = toastTimersRef.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (message: string, tone: ToastTone = 'info', action?: ToastAction, durationMs = 6000) => {
      const id = `toast-${++toastSeqRef.current}`;
      setToasts((prev) => [...prev.slice(-3), { id, message, tone, action }]);
      if (durationMs > 0) {
        const timer = window.setTimeout(() => {
          toastTimersRef.current.delete(id);
          setToasts((prev) => prev.filter((t) => t.id !== id));
        }, durationMs);
        toastTimersRef.current.set(id, timer);
      }
      return id;
    },
    []
  );

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      for (const timer of timers.values()) window.clearTimeout(timer);
      timers.clear();
    };
  }, []);

  return { toasts, pushToast, dismissToast };
}
