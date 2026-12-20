import { Bookmark } from 'lucide-react';
import { cn } from '../../../core/lib/utils';
import {
  useBookmarksQuery,
  useCreateBookmarkMutation,
  useDeleteBookmarkMutation,
} from '../hooks/useBookmarks';

interface BookmarkToggleButtonProps {
  chunkId: string;
  compact?: boolean;
}

/**
 * Accessible toggle button that saves or removes a document chunk from bookmarks.
 * Syncs against the shared bookmarks TanStack Query cache.
 */
export function BookmarkToggleButton({
  chunkId,
  compact = false,
}: BookmarkToggleButtonProps) {
  const bookmarksQuery = useBookmarksQuery();
  const createMutation = useCreateBookmarkMutation();
  const deleteMutation = useDeleteBookmarkMutation();

  const existingBookmark = bookmarksQuery.data?.items?.find(
    (item) => item.chunkId === chunkId
  );
  const isSaved = Boolean(existingBookmark);
  const isPending = createMutation.isPending || deleteMutation.isPending;

  const handleToggle = () => {
    if (isPending) return;
    if (existingBookmark) {
      deleteMutation.mutate(existingBookmark.id);
    } else {
      createMutation.mutate({ chunkId });
    }
  };

  return (
    <button
      type="button"
      onClick={handleToggle}
      disabled={isPending}
      aria-pressed={isSaved}
      aria-label={isSaved ? 'Saved' : 'Save'}
      className={cn(
        'inline-flex items-center justify-center gap-1.5 rounded-md border font-t04 text-t04-medium transition-colors duration-instant ease-instant focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus disabled:opacity-60 disabled:cursor-not-allowed shrink-0',
        compact ? 'px-2.5 py-1.5 text-t05' : 'px-15 py-2.5',
        isSaved
          ? 'bg-[#FFF1F2] border-[#FF385C] text-[#FF385C] hover:bg-[#FFE4E6]'
          : 'bg-surface border-outline text-on-surface hover:bg-surface-subtle'
      )}
    >
      <Bookmark
        className={cn('w-4 h-4 shrink-0', compact && 'w-3.5 h-3.5', isSaved && 'fill-current')}
        aria-hidden="true"
      />
      <span>{isSaved ? 'Saved' : 'Save'}</span>
    </button>
  );
}
