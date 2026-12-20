import { useEffect, useState } from 'react';
import { Loader2, Plus, Trash2, X } from 'lucide-react';
import {
  createTagSchema,
  updateDocumentSchema,
  type DocumentDTO,
  type DocumentGenre,
  type TagDTO,
} from '@documind/shared';
import { toast } from '../../../components/ui/toast';
import { extractApiErrorMessage } from '../../../core/api/client';
import {
  useAssignDocumentTagsMutation,
  useCreateTagMutation,
  useDeleteTagMutation,
  useTagsQuery,
  useUpdateDocumentMutation,
} from '../hooks/useDocuments';

export const DOCUMENT_GENRES: DocumentGenre[] = [
  'Technology',
  'Science',
  'Finance',
  'Legal',
  'Operations',
  'General',
];

const TAG_COLOR_SWATCHES = [
  '#6A6A6A',
  '#222222',
  '#1D4ED8',
  '#0F766E',
  '#B45309',
  '#B91C1C',
  '#6D28D9',
];

interface DocumentMetadataDrawerProps {
  document: DocumentDTO | null;
  onClose: () => void;
}

/**
 * 480px slide-over drawer to edit a document's title, genre, and custom tags.
 */
export function DocumentMetadataDrawer({ document, onClose }: DocumentMetadataDrawerProps) {
  const tagsQuery = useTagsQuery();
  const createTagMutation = useCreateTagMutation();
  const deleteTagMutation = useDeleteTagMutation();
  const updateDocumentMutation = useUpdateDocumentMutation();
  const assignTagsMutation = useAssignDocumentTagsMutation();

  const [title, setTitle] = useState('');
  const [genre, setGenre] = useState<DocumentGenre>('General');
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([]);
  const [newTagName, setNewTagName] = useState('');
  const [newTagColor, setNewTagColor] = useState<string>(TAG_COLOR_SWATCHES[0]);
  const [formError, setFormError] = useState<string | null>(null);
  const [tagError, setTagError] = useState<string | null>(null);

  useEffect(() => {
    if (!document) return;
    setTitle(document.title);
    setGenre(document.genre ?? 'General');
    setSelectedTagIds((document.tags ?? []).map((t) => t.id));
    setNewTagName('');
    setNewTagColor(TAG_COLOR_SWATCHES[0]);
    setFormError(null);
    setTagError(null);
  }, [document]);

  useEffect(() => {
    if (!document) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [document, onClose]);

  if (!document) {
    return null;
  }

  const availableTags: TagDTO[] = tagsQuery.data ?? [];
  const isSaving = updateDocumentMutation.isPending || assignTagsMutation.isPending;

  const toggleTag = (tagId: string) => {
    setSelectedTagIds((prev) =>
      prev.includes(tagId) ? prev.filter((id) => id !== tagId) : [...prev, tagId]
    );
  };

  const handleCreateTag = async () => {
    setTagError(null);
    const parsed = createTagSchema.safeParse({
      name: newTagName,
      color: newTagColor,
    });
    if (!parsed.success) {
      setTagError(parsed.error.issues[0]?.message ?? 'Invalid tag name.');
      return;
    }

    try {
      const created = await createTagMutation.mutateAsync(parsed.data);
      setNewTagName('');
      setSelectedTagIds((prev) => (prev.includes(created.id) ? prev : [...prev, created.id]));
    } catch (err) {
      setTagError(extractApiErrorMessage(err, 'Failed to create tag.'));
    }
  };

  const handleDeleteTag = async (tagId: string) => {
    setTagError(null);
    try {
      await deleteTagMutation.mutateAsync(tagId);
      setSelectedTagIds((prev) => prev.filter((id) => id !== tagId));
    } catch (err) {
      setTagError(extractApiErrorMessage(err, 'Failed to delete tag.'));
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedTitle = title.trim();
    const initialTitle = document.title;
    const initialGenre = document.genre ?? 'General';
    const titleChanged = trimmedTitle !== initialTitle;
    const genreChanged = genre !== initialGenre;

    const initialTagSet = new Set((document.tags ?? []).map((t) => t.id));
    const tagsChanged =
      selectedTagIds.length !== initialTagSet.size ||
      selectedTagIds.some((id) => !initialTagSet.has(id));

    if (titleChanged || genreChanged) {
      const payload: { title?: string; genre?: DocumentGenre } = {};
      if (titleChanged) payload.title = trimmedTitle;
      if (genreChanged) payload.genre = genre;

      const parsed = updateDocumentSchema.safeParse(payload);
      if (!parsed.success) {
        setFormError(parsed.error.issues[0]?.message ?? 'Invalid document details.');
        return;
      }
    }

    if (!titleChanged && !genreChanged && !tagsChanged) {
      onClose();
      return;
    }

    try {
      if (titleChanged || genreChanged) {
        const payload: { title?: string; genre?: DocumentGenre } = {};
        if (titleChanged) payload.title = trimmedTitle;
        if (genreChanged) payload.genre = genre;
        await updateDocumentMutation.mutateAsync({
          documentId: document.id,
          payload,
        });
      }

      if (tagsChanged) {
        await assignTagsMutation.mutateAsync({
          documentId: document.id,
          tagIds: selectedTagIds,
        });
      }

      toast.success('Document details saved.');
      onClose();
    } catch (err) {
      setFormError(extractApiErrorMessage(err, 'Failed to save document details.'));
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-pitch/20"
      role="dialog"
      aria-modal="true"
      aria-labelledby="metadata-drawer-title"
    >
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <form
        onSubmit={handleSave}
        className="relative z-10 w-full max-w-[480px] bg-surface border-l border-outline h-screen p-6 flex flex-col justify-between gap-5 overflow-y-auto"
      >
        <div className="flex flex-col gap-5">
          <header className="flex items-start justify-between gap-3 border-b border-outline pb-4">
            <div className="min-w-0">
              <span className="font-t05 text-t05 text-on-surface-variant">
                Edit Details &amp; Tags
              </span>
              <h2
                id="metadata-drawer-title"
                className="font-t02 text-t02 text-on-surface mt-1 break-words"
              >
                {document.originalFilename}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close edit details drawer"
              className="w-8 h-8 rounded-pill hover:bg-surface-subtle flex items-center justify-center text-on-surface transition-colors duration-instant ease-instant shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </header>

          {formError ? (
            <div
              role="alert"
              className="rounded-md border border-status-failed-border bg-status-failed-bg px-3 py-2.5 font-t05 text-t05 text-status-failed-text"
            >
              {formError}
            </div>
          ) : null}

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="doc-meta-title"
              className="font-t05 text-t05 text-on-surface-variant"
            >
              Title
            </label>
            <input
              id="doc-meta-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={255}
              required
              className="w-full px-3 py-2 rounded-md bg-surface border border-outline text-on-surface font-t04 text-t04 focus:outline-none focus:border-outline-focus focus:ring-1 focus:ring-outline-focus"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="doc-meta-genre"
              className="font-t05 text-t05 text-on-surface-variant"
            >
              Genre
            </label>
            <select
              id="doc-meta-genre"
              value={genre}
              onChange={(e) => setGenre(e.target.value as DocumentGenre)}
              className="w-full px-3 py-2 rounded-md bg-surface border border-outline text-on-surface font-t04 text-t04 focus:outline-none focus:border-outline-focus focus:ring-1 focus:ring-outline-focus"
            >
              {DOCUMENT_GENRES.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-3 pt-4 border-t border-outline">
            <div className="flex items-center justify-between">
              <span className="font-t05 text-t05 text-on-surface-variant">
                Custom Tags
              </span>
              <span className="font-t05 text-t05 text-on-surface-variant tabular-nums">
                {selectedTagIds.length} selected
              </span>
            </div>

            {tagsQuery.isLoading ? (
              <div className="flex items-center gap-2 font-t05 text-t05 text-on-surface-variant py-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                <span>Loading tags...</span>
              </div>
            ) : availableTags.length === 0 ? (
              <p className="font-t05 text-t05 text-on-surface-variant">
                No custom tags yet. Create one below to organize your library.
              </p>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {availableTags.map((tag) => {
                  const isChecked = selectedTagIds.includes(tag.id);
                  return (
                    <li
                      key={tag.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md border border-outline bg-surface hover:bg-surface-subtle/60"
                    >
                      <label className="flex items-center gap-2.5 flex-1 min-w-0 cursor-pointer font-t04 text-t04 text-on-surface">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleTag(tag.id)}
                          className="w-4 h-4 rounded-xs border-outline accent-secondary focus:ring-outline-focus cursor-pointer shrink-0"
                        />
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/10"
                          style={{ backgroundColor: tag.color }}
                          aria-hidden="true"
                        />
                        <span className="truncate">{tag.name}</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => void handleDeleteTag(tag.id)}
                        disabled={deleteTagMutation.isPending}
                        aria-label={`Delete tag ${tag.name}`}
                        className="p-1 rounded-md text-on-surface-variant hover:text-status-failed-text hover:bg-status-failed-bg transition-colors duration-instant ease-instant focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}

            <div className="flex flex-col gap-2 pt-3 border-t border-outline">
              <label
                htmlFor="new-tag-name"
                className="font-t05 text-t05 text-on-surface-variant"
              >
                Create Tag
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="new-tag-name"
                  type="text"
                  value={newTagName}
                  onChange={(e) => {
                    setNewTagName(e.target.value);
                    if (tagError) setTagError(null);
                  }}
                  placeholder="e.g. Q4 Review"
                  maxLength={50}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleCreateTag();
                    }
                  }}
                  className="flex-1 min-w-0 px-3 py-1.5 rounded-md bg-surface border border-outline text-on-surface placeholder:text-on-surface-variant font-t04 text-t04 focus:outline-none focus:border-outline-focus focus:ring-1 focus:ring-outline-focus"
                />
                <button
                  type="button"
                  onClick={() => void handleCreateTag()}
                  disabled={createTagMutation.isPending || newTagName.trim().length === 0}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-outline bg-surface text-on-surface hover:bg-surface-subtle font-t05 text-t05 disabled:opacity-50 disabled:pointer-events-none shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Add</span>
                </button>
              </div>

              <div
                className="flex items-center gap-2"
                role="radiogroup"
                aria-label="Tag color"
              >
                {TAG_COLOR_SWATCHES.map((hex) => {
                  const active = newTagColor === hex;
                  return (
                    <button
                      key={hex}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      aria-label={`Color ${hex}`}
                      onClick={() => setNewTagColor(hex)}
                      className={`w-5 h-5 rounded-full border transition-transform ${
                        active
                          ? 'border-on-surface ring-2 ring-outline-focus ring-offset-1 scale-110'
                          : 'border-black/15 hover:scale-105'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  );
                })}
              </div>

              {tagError ? (
                <p role="alert" className="font-t05 text-t05 text-status-failed-text">
                  {tagError}
                </p>
              ) : null}
            </div>
          </div>
        </div>

        <footer className="flex items-center justify-end gap-2 pt-4 border-t border-outline">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-md border border-outline bg-surface text-on-surface hover:bg-surface-subtle font-t04 text-t04-medium transition-colors duration-instant ease-instant"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-secondary text-on-secondary hover:bg-primary hover:text-on-primary font-t04 text-t04-medium transition-colors duration-instant ease-instant disabled:opacity-60"
          >
            {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> : null}
            <span>Save Changes</span>
          </button>
        </footer>
      </form>
    </div>
  );
}
