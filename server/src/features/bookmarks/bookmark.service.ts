import type { BookmarkDTO, BookmarksQueryInput, CreateBookmarkInput } from '@documind/shared';
import { ConflictError, NotFoundError } from '../../core/errors/AppError.js';
import {
  DrizzleBookmarkRepository,
  type IBookmarkRepository,
  type StoredBookmarkRecord,
} from './bookmark.repository.js';

export interface PaginatedBookmarksResult {
  items: BookmarkDTO[];
  pagination: {
    totalItems: number;
    totalPages: number;
    currentPage: number;
    limit: number;
  };
}

function isPgUniqueViolation(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }
  const directCode = 'code' in error ? (error as { code?: unknown }).code : undefined;
  if (directCode === '23505') {
    return true;
  }
  const cause = 'cause' in error ? (error as { cause?: unknown }).cause : undefined;
  if (typeof cause === 'object' && cause !== null && 'code' in cause) {
    return (cause as { code?: unknown }).code === '23505';
  }
  return false;
}

function toBookmarkDTO(record: StoredBookmarkRecord): BookmarkDTO {
  return {
    id: record.id,
    userId: record.userId,
    chunkId: record.chunkId,
    documentId: record.documentId,
    documentTitle: record.documentTitle,
    originalFilename: record.originalFilename,
    fileType: record.fileType,
    coordinates: record.coordinates,
    content: record.content,
    note: record.note,
    createdAt: record.createdAt.toISOString(),
  };
}

/**
 * Business logic for user-scoped chunk bookmark listing, creation, and deletion.
 */
export class BookmarkService {
  constructor(
    private readonly repository: IBookmarkRepository = new DrizzleBookmarkRepository()
  ) {}

  async listBookmarks(
    userId: string,
    pagination: BookmarksQueryInput = { page: 1, limit: 20 }
  ): Promise<PaginatedBookmarksResult> {
    const { items, totalItems } = await this.repository.listByUserId(userId, pagination);
    const totalPages = Math.max(1, Math.ceil(totalItems / pagination.limit));

    return {
      items: items.map((row) => toBookmarkDTO(row)),
      pagination: {
        totalItems,
        totalPages,
        currentPage: pagination.page,
        limit: pagination.limit,
      },
    };
  }

  async createBookmark(userId: string, input: CreateBookmarkInput): Promise<BookmarkDTO> {
    const chunk = await this.repository.findOwnedChunk(input.chunkId, userId);
    if (!chunk) {
      throw new NotFoundError('Document chunk not found.');
    }

    const existing = await this.repository.findByUserAndChunk(userId, input.chunkId);
    if (existing) {
      throw new ConflictError('This excerpt is already bookmarked.');
    }

    const note = input.note && input.note.trim().length > 0 ? input.note.trim() : null;

    try {
      const created = await this.repository.create({
        userId,
        chunkId: chunk.chunkId,
        documentId: chunk.documentId,
        note,
      });

      return {
        id: created.id,
        userId,
        chunkId: chunk.chunkId,
        documentId: chunk.documentId,
        documentTitle: chunk.documentTitle,
        originalFilename: chunk.originalFilename,
        fileType: chunk.fileType,
        coordinates: chunk.coordinates,
        content: chunk.content,
        note,
        createdAt: created.createdAt.toISOString(),
      };
    } catch (error) {
      if (isPgUniqueViolation(error)) {
        throw new ConflictError('This excerpt is already bookmarked.');
      }
      throw error;
    }
  }

  async deleteBookmark(bookmarkId: string, userId: string): Promise<{ deletedId: string }> {
    const deleted = await this.repository.deleteByIdAndUserId(bookmarkId, userId);
    if (!deleted) {
      throw new NotFoundError('Bookmark not found.');
    }
    return { deletedId: bookmarkId };
  }
}
