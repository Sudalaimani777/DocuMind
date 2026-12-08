import { useEffect } from 'react';
import { AlertTriangle, X } from 'lucide-react';

interface DeleteAccountModalProps {
  open: boolean;
  deleting: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

/**
 * Confirmation modal for permanent account deletion.
 */
export function DeleteAccountModal({
  open,
  deleting,
  onClose,
  onConfirm,
}: DeleteAccountModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-pitch/25 p-20"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-surface border border-outline rounded-card p-20 flex flex-col gap-20 shadow-sm"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-start justify-between gap-15">
          <div className="flex items-center gap-15">
            <span className="w-10 h-10 rounded-md bg-surface-accent-subtle text-pdf-text border border-pdf-border flex items-center justify-center shrink-0">
              <AlertTriangle className="w-4 h-4" aria-hidden="true" />
            </span>
            <div>
              <h2 id="delete-modal-title" className="font-t03 text-t03 text-on-surface">
                Delete Account?
              </h2>
              <p className="font-t05 text-t05 text-on-surface-variant">
                This action cannot be undone
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-8 h-8 rounded-pill hover:bg-surface-subtle flex items-center justify-center text-on-surface"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </header>
        <p className="font-t04 text-t04 text-on-surface-variant">
          This will immediately sign you out and permanently delete your profile, uploaded
          documents, and saved conversations.
        </p>
        <footer className="flex items-center justify-end gap-15 pt-15 border-t border-outline">
          <button
            type="button"
            onClick={onClose}
            className="px-15 py-2 rounded-md bg-surface text-on-surface border border-outline hover:bg-surface-subtle font-t04 text-t04-medium"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={deleting}
            className="px-15 py-2 rounded-md bg-secondary text-on-secondary hover:bg-primary hover:text-on-primary font-t04 text-t04-medium disabled:opacity-50"
          >
            {deleting ? 'Deleting...' : 'Confirm Delete'}
          </button>
        </footer>
      </div>
    </div>
  );
}
