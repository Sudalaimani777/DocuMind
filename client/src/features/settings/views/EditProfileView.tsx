import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Image as ImageIcon,
  Loader2,
  Upload,
} from 'lucide-react';
import { useAuthStore } from '../../../core/store/authStore';
import {
  deleteProfile,
  updateProfile,
  uploadProfileMedia,
} from '../../auth/api/auth.api';
import { AccountLifecycleSection } from '../components/AccountLifecycleSection';
import { DeleteAccountModal } from '../components/DeleteAccountModal';

function getInitials(name?: string): string {
  if (!name) return 'DM';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

export default function EditProfileView() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const logout = useAuthStore((s) => s.logout);

  const [name, setName] = useState(user?.name ?? '');
  const [organization, setOrganization] = useState(user?.organization ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [mediaStatus, setMediaStatus] = useState('JPG, PNG, or WebP up to 5 MB');
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [saveStatus, setSaveStatus] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (user) {
      setName(user.name);
      setOrganization(user.organization);
      setEmail(user.email);
    }
  }, [user]);

  const handleCoverSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setUploadingMedia(true);
    setMediaStatus('Uploading cover image...');
    try {
      const updated = await uploadProfileMedia({ cover: file });
      setUser(updated);
      setMediaStatus('Cover image saved.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to upload cover image.');
      setMediaStatus('Cover upload failed.');
    } finally {
      setUploadingMedia(false);
      e.target.value = '';
    }
  };

  const handleAvatarSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setUploadingMedia(true);
    setMediaStatus('Uploading profile photo...');
    try {
      const updated = await uploadProfileMedia({ avatar: file });
      setUser(updated);
      setMediaStatus('Profile photo saved.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to upload profile photo.');
      setMediaStatus('Photo upload failed.');
    } finally {
      setUploadingMedia(false);
      e.target.value = '';
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSaveStatus(null);
    setSaving(true);
    try {
      const updated = await updateProfile({
        name: name.trim(),
        organization: organization.trim(),
        email: email.trim(),
      });
      setUser(updated);
      setSaveStatus('Profile changes saved.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save profile changes.');
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = async () => {
    setSigningOut(true);
    try {
      await logout();
      navigate('/signin', { replace: true });
    } finally {
      setSigningOut(false);
    }
  };

  const handleDeleteProfile = async () => {
    setDeleting(true);
    try {
      await deleteProfile();
      setUser(null);
      navigate('/signin', { replace: true });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to delete account.');
      setDeleteModalOpen(false);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="flex flex-col gap-5 w-full">
      {/* Contextual Back Navigation & Page Header */}
      <section className="flex flex-col gap-15 border-b border-outline pb-15">
        <Link
          to="/settings"
          className="inline-flex items-center gap-1.5 font-t05 text-t05 text-on-surface-variant hover:text-on-surface self-start transition-colors duration-instant ease-instant focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Back to Settings</span>
        </Link>
        <div className="flex flex-col gap-0.5">
          <h1 className="font-t01 text-t01 text-on-surface tracking-tight text-balance">
            Edit Profile
          </h1>
          <p className="font-t04 text-t04 text-on-surface-variant text-pretty">
            Update your name, workspace details, profile photos, and account access.
          </p>
        </div>
      </section>

      {/* Cover Banner & Portrait Media Editor */}
      <section
        aria-label="Cover Banner and Portrait"
        className="bg-surface border border-outline rounded-card overflow-hidden flex flex-col"
      >
        <div
          className="relative h-40 bg-surface-subtle overflow-hidden border-b border-outline"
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
          <div className="absolute top-15 right-20 z-10 flex items-center gap-2">
            <label className="cursor-pointer inline-flex items-center gap-1.5 px-15 py-2 rounded-md bg-surface/95 hover:bg-surface border border-outline text-on-surface font-t05 text-t05 shadow-sm transition-colors duration-instant ease-instant">
              <ImageIcon className="w-3.5 h-3.5 text-on-surface-variant" aria-hidden="true" />
              <span>Replace Cover</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                disabled={uploadingMedia}
                onChange={(e) => void handleCoverSelect(e)}
              />
            </label>
          </div>
        </div>

        <div className="p-20 flex flex-col sm:flex-row sm:items-center justify-between gap-20">
          <div className="flex items-center gap-15">
            {user?.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt={name || 'Profile photo'}
                className="w-16 h-16 rounded-pill object-cover border border-outline shrink-0"
              />
            ) : (
              <div className="w-16 h-16 rounded-pill bg-secondary text-on-secondary font-t02 text-t02 flex items-center justify-center border border-outline shrink-0">
                {getInitials(name || user?.name)}
              </div>
            )}
            <div className="flex flex-col gap-1">
              <span className="font-t04 text-t04-medium text-on-surface">Profile Photo</span>
              <span className="font-t05 text-t05 text-on-surface-variant">{mediaStatus}</span>
            </div>
          </div>

          <div className="flex items-center gap-15 shrink-0">
            <label className="cursor-pointer inline-flex items-center gap-1.5 px-15 py-2 rounded-md bg-surface text-on-surface border border-outline hover:bg-surface-subtle font-t04 text-t04-medium transition-colors duration-instant ease-instant">
              {uploadingMedia ? (
                <Loader2 className="w-4 h-4 animate-spin text-secondary" aria-hidden="true" />
              ) : (
                <Upload className="w-4 h-4 text-on-surface-variant" aria-hidden="true" />
              )}
              <span>Upload Photo</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                disabled={uploadingMedia}
                onChange={(e) => void handleAvatarSelect(e)}
              />
            </label>
          </div>
        </div>
      </section>

      {/* Personal & Workspace Details */}
      <section
        aria-label="Profile Details Form"
        className="bg-surface border border-outline rounded-card p-20 flex flex-col gap-20"
      >
        <header className="border-b border-outline pb-15">
          <h2 className="font-t03 text-t03 text-on-surface">Personal Details</h2>
          <p className="font-t05 text-t05 text-on-surface-variant">
            Your display name and workspace appear across your documents and conversations.
          </p>
        </header>

        <form onSubmit={(e) => void handleSaveProfile(e)} className="flex flex-col gap-20">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-20">
            <div className="flex flex-col gap-2">
              <label
                htmlFor="edit-full-name"
                className="font-t04 text-t04-medium text-on-surface"
              >
                Full Name
              </label>
              <input
                id="edit-full-name"
                type="text"
                required
                minLength={2}
                maxLength={100}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2.5 rounded-md bg-surface border border-outline text-on-surface font-t04 text-t04 focus:outline-none focus:border-outline-focus focus:ring-1 focus:ring-outline-focus"
              />
            </div>

            <div className="flex flex-col gap-2">
              <label
                htmlFor="edit-organization"
                className="font-t04 text-t04-medium text-on-surface"
              >
                Organization / Workspace
              </label>
              <input
                id="edit-organization"
                type="text"
                required
                minLength={1}
                maxLength={150}
                value={organization}
                onChange={(e) => setOrganization(e.target.value)}
                className="w-full px-3 py-2.5 rounded-md bg-surface border border-outline text-on-surface font-t04 text-t04 focus:outline-none focus:border-outline-focus focus:ring-1 focus:ring-outline-focus"
              />
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-15">
              <label htmlFor="edit-email" className="font-t04 text-t04-medium text-on-surface">
                Email Address
              </label>
              <span className="font-t05 text-t05 text-status-ready-text">Verified</span>
            </div>
            <input
              id="edit-email"
              type="email"
              required
              maxLength={255}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2.5 rounded-md bg-surface border border-outline text-on-surface font-t04 text-t04 focus:outline-none focus:border-outline-focus focus:ring-1 focus:ring-outline-focus"
            />
          </div>

          {errorMsg ? (
            <p role="alert" className="font-t05 text-t05 text-status-failed-text">
              {errorMsg}
            </p>
          ) : null}

          <footer className="flex flex-col sm:flex-row sm:items-center justify-between gap-15 pt-15 border-t border-outline">
            <span className="font-t05 text-t05 text-on-surface-variant" aria-live="polite">
              {saveStatus ? (
                <span className="text-status-ready-text">{saveStatus}</span>
              ) : (
                'Changes take effect immediately across your account'
              )}
            </span>
            <div className="flex items-center gap-15">
              <Link
                to="/settings"
                className="px-4 py-2.5 rounded-md bg-surface text-on-surface border border-outline hover:bg-surface-subtle font-t04 text-t04-medium transition-colors duration-instant ease-instant"
              >
                Cancel
              </Link>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-md bg-secondary text-on-secondary font-t04 text-t04-medium hover:bg-primary hover:text-on-primary active:scale-[0.98] transition-colors duration-instant ease-instant focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus shrink-0 disabled:opacity-50"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : null}
                <span>Save Changes</span>
              </button>
            </div>
          </footer>
        </form>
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
        onConfirm={() => void handleDeleteProfile()}
      />
    </div>
  );
}
