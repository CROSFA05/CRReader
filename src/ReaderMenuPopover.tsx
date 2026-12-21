import { useEffect, useRef, type ReactNode, type RefObject } from 'react';

export interface ReaderMenuPopoverProps {
  open: boolean;
  onClose: () => void;
  toggleRef?: RefObject<HTMLElement | null>;
  className?: string;
  children: ReactNode;
}

export function ReaderMenuPopover({
  open,
  onClose,
  toggleRef,
  className = '',
  children,
}: ReaderMenuPopoverProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const backdropRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: PointerEvent) => {
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
      const target = e.target as Node | null;

      if (panelRef.current && (path.includes(panelRef.current) || (target && panelRef.current.contains(target)))) {
        return;
      }
      if (
        toggleRef?.current &&
        (path.includes(toggleRef.current) || (target && toggleRef.current.contains(target)))
      ) {
        return;
      }

      onClose();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };

    window.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [open, onClose, toggleRef]);

  if (!open) return null;

  return (
    <>
      <div
        ref={backdropRef}
        className="fixed inset-0 z-[9990] cursor-default bg-transparent"
        onPointerDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onClose();
        }}
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
        aria-hidden="true"
      />
      <div
        ref={panelRef}
        className={`fixed z-[9991] ${className}`}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </>
  );
}