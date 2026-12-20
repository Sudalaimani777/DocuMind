import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { BookmarkDTO } from '@documind/shared';
import { apiClient } from '../src/core/api/client';
import { toast } from '../src/components/ui/toast';
import { useDocumentViewerStore } from '../src/features/documents/stores/useDocumentViewerStore';
import { BookmarkToggleButton } from '../src/features/bookmarks/components/BookmarkToggleButton';
import { SavedBookmarksTab } from '../src/features/bookmarks/components/SavedBookmarksTab';

function renderWithQueryClient(ui: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

const SAMPLE_BOOKMARK: BookmarkDTO = {
  id: '99999999-9999-4999-8999-999999999999',
  userId: 'user-1',
  chunkId: '11111111-1111-4111-8111-111111111111',
  documentId: '22222222-2222-4222-8222-222222222222',
  documentTitle: 'Master Services Agreement',
  originalFilename: 'MSA_2026.pdf',
  fileType: 'pdf',
  coordinates: { pageNumber: 7 },
  content: 'Either party may terminate this Agreement upon thirty (30) days written notice.',
  note: 'Key termination clause',
  createdAt: '2026-12-20T12:00:00.000Z',
};

function paginatedResponse(items: BookmarkDTO[]) {
  return {
    data: {
      success: true,
      data: {
        items,
        pagination: {
          totalItems: items.length,
          totalPages: items.length > 0 ? 1 : 0,
          currentPage: 1,
          limit: 50,
        },
      },
    },
  };
}

describe('BookmarkToggleButton', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(toast, 'success').mockImplementation(() => 'toast-id');
    vi.spyOn(toast, 'error').mockImplementation(() => 'toast-id');
  });

  it('saves an unbookmarked chunk and flips aria-pressed to true', async () => {
    const user = userEvent.setup();
    let savedItems: BookmarkDTO[] = [];

    vi.spyOn(apiClient, 'get').mockImplementation(async () => paginatedResponse(savedItems));
    const postSpy = vi.spyOn(apiClient, 'post').mockImplementation(async () => {
      savedItems = [SAMPLE_BOOKMARK];
      return { data: { success: true, data: SAMPLE_BOOKMARK } };
    });

    renderWithQueryClient(<BookmarkToggleButton chunkId={SAMPLE_BOOKMARK.chunkId} />);

    const button = await screen.findByRole('button', { name: /save/i });
    expect(button).toHaveAttribute('aria-pressed', 'false');

    await user.click(button);

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith('/bookmarks', {
        chunkId: SAMPLE_BOOKMARK.chunkId,
      });
    });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /saved/i })).toHaveAttribute(
        'aria-pressed',
        'true'
      );
    });
    expect(toast.success).toHaveBeenCalledWith('Saved to bookmarks');
  });

  it('unsaves an already-bookmarked chunk and flips aria-pressed to false', async () => {
    const user = userEvent.setup();
    let savedItems: BookmarkDTO[] = [SAMPLE_BOOKMARK];

    vi.spyOn(apiClient, 'get').mockImplementation(async () => paginatedResponse(savedItems));
    const deleteSpy = vi.spyOn(apiClient, 'delete').mockImplementation(async () => {
      savedItems = [];
      return { data: { success: true, data: { deletedId: SAMPLE_BOOKMARK.id } } };
    });

    renderWithQueryClient(<BookmarkToggleButton chunkId={SAMPLE_BOOKMARK.chunkId} compact />);

    const button = await screen.findByRole('button', { name: /saved/i });
    expect(button).toHaveAttribute('aria-pressed', 'true');

    await user.click(button);

    await waitFor(() => {
      expect(deleteSpy).toHaveBeenCalledWith(`/bookmarks/${SAMPLE_BOOKMARK.id}`);
    });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /save/i })).toHaveAttribute(
        'aria-pressed',
        'false'
      );
    });
    expect(toast.success).toHaveBeenCalledWith('Removed from bookmarks');
  });
});

describe('SavedBookmarksTab', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useDocumentViewerStore.getState().closeViewer();
    vi.spyOn(toast, 'success').mockImplementation(() => 'toast-id');
    vi.spyOn(toast, 'error').mockImplementation(() => 'toast-id');
  });

  it('renders saved bookmark cards, opens document viewer, and removes a bookmark', async () => {
    const user = userEvent.setup();
    let savedItems: BookmarkDTO[] = [SAMPLE_BOOKMARK];

    vi.spyOn(apiClient, 'get').mockImplementation(async () => paginatedResponse(savedItems));
    const deleteSpy = vi.spyOn(apiClient, 'delete').mockImplementation(async () => {
      savedItems = [];
      return { data: { success: true, data: { deletedId: SAMPLE_BOOKMARK.id } } };
    });

    renderWithQueryClient(<SavedBookmarksTab />);

    await waitFor(() => {
      expect(screen.getByText('Master Services Agreement')).toBeInTheDocument();
    });
    expect(screen.getByText('PDF')).toBeInTheDocument();
    expect(screen.getByText(/Page 7/)).toBeInTheDocument();
    expect(
      screen.getByText(
        'Either party may terminate this Agreement upon thirty (30) days written notice.'
      )
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /open in viewer/i }));
    const viewerState = useDocumentViewerStore.getState();
    expect(viewerState.isOpen).toBe(true);
    expect(viewerState.documentId).toBe(SAMPLE_BOOKMARK.documentId);
    expect(viewerState.targetChunkId).toBe(SAMPLE_BOOKMARK.chunkId);
    expect(viewerState.targetCoordinates).toEqual({ pageNumber: 7 });

    await user.click(screen.getByRole('button', { name: /remove/i }));
    await waitFor(() => {
      expect(deleteSpy).toHaveBeenCalledWith(`/bookmarks/${SAMPLE_BOOKMARK.id}`);
    });
    await waitFor(() => {
      expect(screen.getByText(/No saved bookmarks yet/i)).toBeInTheDocument();
    });
  });

  it('renders empty state when no bookmarks exist', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValue(paginatedResponse([]));

    renderWithQueryClient(<SavedBookmarksTab />);

    await waitFor(() => {
      expect(screen.getByText(/No saved bookmarks yet/i)).toBeInTheDocument();
    });
  });

  it('renders error state and retries on click', async () => {
    const user = userEvent.setup();
    const getSpy = vi
      .spyOn(apiClient, 'get')
      .mockRejectedValueOnce(new Error('Network error'))
      .mockResolvedValueOnce(paginatedResponse([SAMPLE_BOOKMARK]));

    renderWithQueryClient(<SavedBookmarksTab />);

    await waitFor(() => {
      expect(screen.getByText(/Unable to load saved bookmarks/i)).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /retry/i }));

    await waitFor(() => {
      expect(screen.getByText('Master Services Agreement')).toBeInTheDocument();
    });
    expect(getSpy).toHaveBeenCalledTimes(2);
  });
});
