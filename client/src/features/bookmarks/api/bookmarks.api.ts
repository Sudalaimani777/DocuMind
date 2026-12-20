import type { ApiResponse, BookmarkDTO, BookmarksQueryInput, CreateBookmarkInput } from '@documind/shared';
import { apiClient } from '../../../core/api/client';

export interface PaginatedBookmarksResponse {
  items: BookmarkDTO[];
  pagination: {
    totalItems: number;
    totalPages: number;
    currentPage: number;
    limit: number;
  };
}

/**
 * Fetches paginated saved bookmarks for the authenticated user from GET /api/v1/bookmarks.
 */
export async function fetchBookmarks(
  params: Partial<BookmarksQueryInput> = { page: 1, limit: 50 }
): Promise<PaginatedBookmarksResponse> {
  const response = await apiClient.get<ApiResponse<PaginatedBookmarksResponse>>(
    '/bookmarks',
    { params }
  );
  return response.data.data;
}

/**
 * Creates a bookmark for a document chunk via POST /api/v1/bookmarks.
 */
export async function createBookmark(payload: CreateBookmarkInput): Promise<BookmarkDTO> {
  const response = await apiClient.post<ApiResponse<BookmarkDTO>>(
    '/bookmarks',
    payload
  );
  return response.data.data;
}

/**
 * Deletes an owned bookmark via DELETE /api/v1/bookmarks/:id.
 */
export async function deleteBookmark(id: string): Promise<string> {
  const response = await apiClient.delete<ApiResponse<{ deletedId: string }>>(
    `/bookmarks/${id}`
  );
  return response.data.data.deletedId;
}
