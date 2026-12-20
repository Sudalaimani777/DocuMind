import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { BookmarksQueryInput, CreateBookmarkInput } from '@documind/shared';
import { toast } from '../../../components/ui/toast';
import { extractApiErrorMessage } from '../../../core/api/client';
import {
  createBookmark,
  deleteBookmark,
  fetchBookmarks,
} from '../api/bookmarks.api';

export const bookmarkQueryKeys = {
  all: ['bookmarks'] as const,
  list: (params: Partial<BookmarksQueryInput> = {}) =>
    [...bookmarkQueryKeys.all, 'list', params] as const,
};

export function useBookmarksQuery(
  params: Partial<BookmarksQueryInput> = { page: 1, limit: 50 }
) {
  return useQuery({
    queryKey: bookmarkQueryKeys.list(params),
    queryFn: () => fetchBookmarks(params),
    staleTime: 30_000,
  });
}

export function useCreateBookmarkMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CreateBookmarkInput) => createBookmark(payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: bookmarkQueryKeys.all });
      toast.success('Saved to bookmarks');
    },
    onError: (err) => {
      toast.error(extractApiErrorMessage(err, 'Failed to save bookmark.'));
    },
  });
}

export function useDeleteBookmarkMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => deleteBookmark(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: bookmarkQueryKeys.all });
      toast.success('Removed from bookmarks');
    },
    onError: (err) => {
      toast.error(extractApiErrorMessage(err, 'Failed to remove bookmark.'));
    },
  });
}
