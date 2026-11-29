import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

interface ModalDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  closedBy?: 'any' | 'closerequest' | 'none';
  maxWidthClass?: string;
  children: ReactNode;
}

/**
 * Reusable accessible native `<dialog>` modal following modern-web-guidance (`dialog`, `light-dismiss-a-dialog`):
 * - Opens strictly via `dialog.showModal()` (never `open` attribute or manual `role="dialog"` / `aria-modal`).
 * - Declarative light-dismiss via `closedby="any"` with bounding-rect coordinate fallback where `closedBy` is unsupported.
 * - Resets `dialog.returnValue = ''` on close and uses a consistent level-1 heading referenced by `aria-labelledby`.
 */
export function ModalDialog({
  open,
  onClose,
  title,
  subtitle,
  closedBy = 'any',
  maxWidthClass = 'max-w-lg',
  children,
}: ModalDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleNativeClose = () => {
      dialog.returnValue = '';
      onClose();
    };

    dialog.addEventListener('close', handleNativeClose);

    // Coordinate-based light-dismiss fallback for browsers without `closedBy` support (e.g. Safari)
    let cleanupFallback: (() => void) | undefined;
    if (closedBy === 'any' && typeof HTMLDialogElement !== 'undefined' && !('closedBy' in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const isOutside = (e: PointerEvent) => {
        const rect = dialog.getBoundingClientRect();
        return (
          e.clientX < rect.left ||
          e.clientX > rect.right ||
          e.clientY < rect.top ||
          e.clientY > rect.bottom
        );
      };
      const onPointerDown = (e: PointerEvent) => {
        pressedOutside = isOutside(e);
      };
      const onPointerUp = (e: PointerEvent) => {
        if (pressedOutside && isOutside(e)) {
          dialog.close();
        }
        pressedOutside = false;
      };
      dialog.addEventListener('pointerdown', onPointerDown);
      dialog.addEventListener('pointerup', onPointerUp);
      cleanupFallback = () => {
        dialog.removeEventListener('pointerdown', onPointerDown);
        dialog.removeEventListener('pointerup', onPointerUp);
      };
    }

    return () => {
      dialog.removeEventListener('close', handleNativeClose);
      cleanupFallback?.();
    };
  }, [closedBy, onClose]);

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: closedBy } as Record<string, string>)}
      aria-labelledby={titleId}
      className={`m-auto w-[calc(100%-1.5rem)] ${maxWidthClass} rounded-3xl border border-white/14 bg-[#111426] p-0 text-white shadow-[0_28px_80px_rgba(0,0,0,0.92)]`}
    >
      <div className="p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
          <div className="min-w-0">
            <h1 id={titleId} className="font-heading text-lg font-bold text-white sm:text-xl">
              {title}
            </h1>
            {subtitle ? (
              <p className="mt-1 text-xs text-[#A5A9BC]">{subtitle}</p>
            ) : null}
          </div>

          <form method="dialog">
            <button
              type="submit"
              value="cancel"
              aria-label="Close dialog"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#080910]/80 text-[#A5A9BC] hover:border-[#27D9D0]/50 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </form>
        </div>

        <div className="mt-4">{children}</div>
      </div>
    </dialog>
  );
}
