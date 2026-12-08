import { LogOut, Trash2 } from 'lucide-react';

interface AccountLifecycleSectionProps {
  signingOut: boolean;
  onLogout: () => void;
  onOpenDeleteModal: () => void;
}

/**
 * Unboxed Account & Session lifecycle rows (Sign Out and Delete Account).
 */
export function AccountLifecycleSection({
  signingOut,
  onLogout,
  onOpenDeleteModal,
}: AccountLifecycleSectionProps) {
  return (
    <section
      aria-label="Account Actions"
      className="border-t border-outline pt-20 flex flex-col gap-20"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-15">
        <div className="flex flex-col gap-1">
          <h2 className="font-t03 text-t03 text-on-surface">Sign Out</h2>
          <p className="font-t05 text-t05 text-on-surface-variant">
            End your current session on this device. You can sign back in anytime.
          </p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          disabled={signingOut}
          className="inline-flex items-center justify-center gap-2 px-15 py-2.5 rounded-md bg-surface text-on-surface border border-outline hover:bg-surface-subtle font-t04 text-t04-medium transition-colors duration-instant ease-instant focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus shrink-0 disabled:opacity-50"
        >
          <LogOut className="w-4 h-4 text-on-surface-variant" aria-hidden="true" />
          <span>{signingOut ? 'Signing out...' : 'Sign Out'}</span>
        </button>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-15 pt-20 border-t border-outline">
        <div className="flex flex-col gap-1">
          <h2 className="font-t03 text-t03 text-on-surface">Delete Account</h2>
          <p className="font-t05 text-t05 text-on-surface-variant">
            Permanently remove your account, uploaded documents, and chat history.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenDeleteModal}
          className="inline-flex items-center justify-center gap-2 px-15 py-2.5 rounded-md bg-surface text-secondary border border-outline hover:bg-surface-accent-subtle hover:border-pdf-border font-t04 text-t04-medium transition-colors duration-instant ease-instant focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus shrink-0"
        >
          <Trash2 className="w-4 h-4" aria-hidden="true" />
          <span>Delete Account</span>
        </button>
      </div>
    </section>
  );
}
