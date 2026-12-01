import { useRef } from 'react';
import { useModalFocus } from '../../hooks/useModalFocus.ts';

interface ConfirmDialogProps {
  readonly isOpen: boolean;
  readonly title: string;
  readonly message: string;
  readonly confirmLabel: string;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
}

export function ConfirmDialog({
  isOpen,
  title,
  message,
  confirmLabel,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  useModalFocus(isOpen, panelRef, onCancel);

  if (!isOpen) {
    return null;
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div ref={panelRef} tabIndex={-1} className="surface-card modal-panel">
        <h2 id="confirm-dialog-title" style={{ margin: 0 }}>
          {title}
        </h2>
        <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: 14 }}>{message}</p>
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onCancel}>
            Keep Playing
          </button>
          <button type="button" className="btn btn-danger" onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
