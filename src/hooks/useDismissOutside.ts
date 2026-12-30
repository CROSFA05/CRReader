import { useEffect, useRef, type RefObject } from 'react';

export function useDismissOutside(
  open: boolean,
  onClose: () => void,
  panelRef: RefObject<HTMLElement | null>,
  triggerRef?: RefObject<HTMLElement | null>,
  extraRef?: RefObject<HTMLElement | null>
) {
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: PointerEvent) => {
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
      const target = e.target as Node | null;
      if (
        panelRef.current &&
        (path.includes(panelRef.current) || (target && panelRef.current.contains(target)))
      ) {
        return;
      }
      if (
        triggerRef?.current &&
        (path.includes(triggerRef.current) || (target && triggerRef.current.contains(target)))
      ) {
        return;
      }
      if (
        extraRef?.current &&
        (path.includes(extraRef.current) || (target && extraRef.current.contains(target)))
      ) {
        return;
      }
      onCloseRef.current();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };

    window.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [open, panelRef, triggerRef, extraRef]);
}