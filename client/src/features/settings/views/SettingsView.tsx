import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Edit3 } from 'lucide-react';
import { useAuthStore } from '../../../core/store/authStore';
import { deleteProfile } from '../../auth/api/auth.api';
import { AccountLifecycleSection } from '../components/AccountLifecycleSection';
import { DeleteAccountModal } from '../components/DeleteAccountModal';

function getInitials(name?: string): string {
  if (!name) return 'DM';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

export default function SettingsView() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const logout = useAuthStore((s) => s.logout);

  const [signingOut, setSigningOut] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [accountError, setAccountError] = useState<string | null>(null);

  const handleLogout = async () => {
    setSigningOut(true);
    try {
      await logout();
      navigate('/signin', { replace: true });
    } finally {
      setSigningOut(false);
    }
  };

  const handleDeleteAccount = async () => {
    setDeleting(true);
    setAccountError(null);
    try {
      await deleteProfile();
      setUser(null);
      navigate('/signin', { replace: true });
    } catch (err) {
      setAccountError(err instanceof Error ? err.message : 'Unable to delete account.');
      setDeleteModalOpen(false);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="flex flex-col gap-5 w-full">
      {/* Page Header */}
      <section className="flex flex-col gap-0.5">
        <h1 className="font-t01 text-t01 text-on-surface tracking-tight text-balance">
          Settings
        </h1>
        <p className="font-t04 text-t04 text-on-surface-variant text-pretty">
          Manage your profile and workspace account.
        </p>
      </section>

      {/* Profile & Account Identity */}
      <section
        aria-label="Account profile"
        className="bg-surface border border-outline rounded-card overflow-hidden flex flex-col"
      >
        <div
          className="relative h-36 shrink-0 bg-surface-subtle overflow-hidden border-b border-outline"
          style={
            user?.coverUrl
              ? undefined
              : {
                  backgroundImage:
                    'linear-gradient(120deg, #EBEBEB 0%, #FFFFFF 55%, #FFF1F2 100%)',
                }
          }
        >
          {user?.coverUrl ? (
            <img
              src={user.coverUrl}
              alt="Profile cover"
              className="w-full h-full object-cover"
            />
          ) : null}
          <div className="absolute top-15 right-20 z-10">
            <Link
              to="/settings/profile"
              className="inline-flex items-center gap-1.5 px-15 py-2 rounded-md bg-surface/95 hover:bg-surface border border-outline text-on-surface font-t05 text-t05 shadow-sm transition-colors duration-instant ease-instant focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
            >
              <Edit3 className="w-3.5 h-3.5 text-on-surface-variant" aria-hidden="true" />
              <span>Edit Profile</span>
            </Link>
          </div>
        </div>

        <div className="p-20 flex flex-col gap-20">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-20">
            <div className="flex items-center gap-15">
              <div className="relative shrink-0">
                {user?.avatarUrl ? (
                  <img
                    src={user.avatarUrl}
                    alt={user.name}
                    className="w-16 h-16 rounded-pill object-cover border border-outline"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-pill bg-secondary text-on-secondary font-t02 text-t02 flex items-center justify-center border border-outline">
                    {getInitials(user?.name)}
                  </div>
                )}
                <span
                  title="Signed in"
                  className="absolute bottom-0 right-0 w-3.5 h-3.5 rounded-pill bg-status-ready-text border-2 border-surface"
                />
              </div>
              <div className="flex flex-col gap-1">
                <h2 className="font-t02 text-t02 text-on-surface leading-tight">
                  {user?.name ?? 'DocMind User'}
                </h2>
                <div className="flex flex-wrap items-center gap-2 font-t04 text-t04 text-on-surface-variant">
                  <span>{user?.organization ?? 'Personal Workspace'}</span>
                  {user?.email ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-on-surface">{user.email}</span>
                    </>
                  ) : null}
                </div>
              </div>
            </div>
          </div>

          {accountError ? (
            <p role="alert" className="font-t05 text-t05 text-status-failed-text">
              {accountError}
            </p>
          ) : null}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-20 pt-15 border-t border-outline">
            <div className="flex flex-col gap-1">
              <span className="font-t05 text-t05 text-on-surface-variant">Account Status</span>
              <span className="font-t04 text-t04-medium text-on-surface">Signed in</span>
            </div>
            <div className="flex flex-col gap-1">
              <span className="font-t05 text-t05 text-on-surface-variant">Workspace</span>
              <span className="font-t04 text-t04-medium text-on-surface">
                {user?.organization ?? 'Personal Workspace'}
              </span>
            </div>
          </div>
        </div>
      </section>

      <AccountLifecycleSection
        signingOut={signingOut}
        onLogout={() => void handleLogout()}
        onOpenDeleteModal={() => setDeleteModalOpen(true)}
      />

      <DeleteAccountModal
        open={deleteModalOpen}
        deleting={deleting}
        onClose={() => setDeleteModalOpen(false)}
        onConfirm={() => void handleDeleteAccount()}
      />
    </div>
  );
}
