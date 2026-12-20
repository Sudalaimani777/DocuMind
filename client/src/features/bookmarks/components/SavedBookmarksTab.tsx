import { AlertTriangle, Bookmark, Eye, Trash2 } from 'lucide-react';
import { formatCoordinates } from '../../../core/lib/formatCoordinates';
import { FormatBadge } from '../../documents/components/FormatBadge';
import { useDocumentViewerStore } from '../../documents/stores/useDocumentViewerStore';
import {
  useBookmarksQuery,
  useDeleteBookmarkMutation,
} from '../hooks/useBookmarks';

/**
 * Displays the user's saved document chunk bookmarks with viewer links and removal actions.
 */
export function SavedBookmarksTab() {
  const openViewer = useDocumentViewerStore((s) => s.openViewer);
  const bookmarksQuery = useBookmarksQuery();
  const deleteMutation = useDeleteBookmarkMutation();

  if (bookmarksQuery.isLoading) {
    return (
      <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading saved bookmarks">
        {[1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="bg-surface border border-outline rounded-card p-20 animate-pulse flex flex-col gap-3"
          >
            <div className="h-4 w-48 rounded-sm bg-surface-subtle" />
            <div className="h-3 w-28 rounded-sm bg-surface-subtle" />
            <div className="h-14 w-full rounded-md bg-surface-subtle" />
          </div>
        ))}
      </div>
    );
  }

  if (bookmarksQuery.isError) {
    return (
      <div
        role="alert"
        className="bg-surface border border-outline rounded-card p-32 flex flex-col items-center text-center gap-15"
      >
        <div className="w-10 h-10 rounded-full bg-[#FFF1F2] border border-[#FFCCD3] text-[#FF385C] flex items-center justify-center">
          <AlertTriangle className="w-5 h-5" aria-hidden="true" />
        </div>
        <div className="flex flex-col gap-1 max-w-md">
          <h2 className="font-t02 text-t02 text-on-surface">
            Unable to load saved bookmarks
          </h2>
          <p className="font-t04 text-t04 text-on-surface-variant">
            Something went wrong while fetching your saved clauses. Please try again.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void bookmarksQuery.refetch()}
          className="px-15 py-2 rounded-md border border-outline bg-surface text-on-surface hover:bg-surface-subtle font-t04 text-t04-medium transition-colors duration-instant ease-instant focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
        >
          Retry
        </button>
      </div>
    );
  }

  const items = Array.isArray(bookmarksQuery.data?.items)
    ? bookmarksQuery.data.items
    : [];

  if (items.length === 0) {
    return (
      <div className="bg-surface border border-outline rounded-card p-32 flex flex-col items-center text-center gap-15">
        <div className="w-10 h-10 rounded-full bg-surface-subtle border border-outline text-on-surface-variant flex items-center justify-center">
          <Bookmark className="w-5 h-5" aria-hidden="true" />
        </div>
        <div className="flex flex-col gap-1 max-w-md">
          <h2 className="font-t02 text-t02 text-on-surface">
            No saved bookmarks yet
          </h2>
          <p className="font-t04 text-t04 text-on-surface-variant">
            Save important clauses from Search Results or Chat Citations to keep them handy here.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <p className="font-t05 text-t05 text-on-surface-variant tabular-nums">
          {items.length} {items.length === 1 ? 'saved bookmark' : 'saved bookmarks'}
        </p>
      </div>

      <ul className="flex flex-col gap-3">
        {items.map((bookmark) => {
          const coordinateLabel = formatCoordinates(bookmark.coordinates);
          const isRemoving =
            deleteMutation.isPending && deleteMutation.variables === bookmark.id;

          return (
            <li
              key={bookmark.id}
              className="bg-surface border border-outline rounded-card p-20 flex flex-col gap-15 transition-colors duration-instant ease-instant hover:border-on-surface/30"
            >
              <div className="flex items-start justify-between gap-15">
                <div className="min-w-0 flex flex-col gap-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <FormatBadge fileType={bookmark.fileType} />
                    <span className="font-t05 text-t05 text-on-surface-variant bg-surface-subtle px-2 py-0.5 rounded-full">
                      {coordinateLabel}
                    </span>
                  </div>
                  <h3 className="font-t03 text-t03 text-on-surface break-words">
                    {bookmark.documentTitle}
                  </h3>
                  <p className="font-t05 text-t05 text-on-surface-variant truncate">
                    {bookmark.originalFilename}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
                  <button
                    type="button"
                    onClick={() =>
                      openViewer({
                        documentId: bookmark.documentId,
                        chunkId: bookmark.chunkId,
                        coordinates: bookmark.coordinates,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-outline bg-surface text-on-surface hover:bg-surface-subtle font-t05 text-t05 transition-colors duration-instant ease-instant focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                  >
                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Open in Viewer</span>
                  </button>

                  <button
                    type="button"
                    disabled={isRemoving}
                    onClick={() => deleteMutation.mutate(bookmark.id)}
                    aria-label={`Remove bookmark for ${bookmark.documentTitle}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-outline bg-surface text-on-surface-variant hover:bg-[#FFF1F2] hover:border-[#FF385C] hover:text-[#FF385C] font-t05 text-t05 transition-colors duration-instant ease-instant focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Remove</span>
                  </button>
                </div>
              </div>

              <div className="bg-surface-subtle rounded-md p-15 font-t04 text-t04 text-on-surface leading-relaxed whitespace-pre-wrap">
                {bookmark.content}
              </div>

              {bookmark.note ? (
                <p className="font-t05 text-t05 text-on-surface-variant border-l-2 border-[#FF385C] pl-2.5">
                  {bookmark.note}
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
