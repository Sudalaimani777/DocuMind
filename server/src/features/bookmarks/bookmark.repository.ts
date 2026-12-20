import { and, count, desc, eq } from 'drizzle-orm';
import type { CoordinatesDTO, DocumentFormat } from '@documind/shared';
import { db } from '../../core/db/index.js';
import { bookmarks, documentChunks, documents } from '../../core/db/schema.js';

export interface BookmarkPaginationInput {
  page: number;
  limit: number;
}

export interface OwnedChunkRecord {
  chunkId: string;
  documentId: string;
  documentTitle: string;
  originalFilename: string;
  fileType: DocumentFormat;
  coordinates: CoordinatesDTO;
  content: string;
}

export interface StoredBookmarkRecord {
  id: string;
  userId: string;
  chunkId: string;
  documentId: string;
  documentTitle: string;
  originalFilename: string;
  fileType: DocumentFormat;
  coordinates: CoordinatesDTO;
  content: string;
  note: string | null;
  createdAt: Date;
}

export interface CreateBookmarkRecordInput {
  userId: string;
  chunkId: string;
  documentId: string;
  note: string | null;
}

export interface IBookmarkRepository {
  listByUserId(
    userId: string,
    pagination: BookmarkPaginationInput
  ): Promise<{ items: StoredBookmarkRecord[]; totalItems: number }>;
  findOwnedChunk(chunkId: string, userId: string): Promise<OwnedChunkRecord | null>;
  findByUserAndChunk(userId: string, chunkId: string): Promise<{ id: string } | null>;
  create(input: CreateBookmarkRecordInput): Promise<{ id: string; createdAt: Date }>;
  deleteByIdAndUserId(bookmarkId: string, userId: string): Promise<boolean>;
}

/**
 * Drizzle PostgreSQL repository for user-scoped chunk bookmarks.
 */
export class DrizzleBookmarkRepository implements IBookmarkRepository {
  async listByUserId(
    userId: string,
    pagination: BookmarkPaginationInput
  ): Promise<{ items: StoredBookmarkRecord[]; totalItems: number }> {
    const offset = (pagination.page - 1) * pagination.limit;

    const [rows, totalRows] = await Promise.all([
      db
        .select({
          id: bookmarks.id,
          userId: bookmarks.userId,
          chunkId: bookmarks.chunkId,
          documentId: bookmarks.documentId,
          documentTitle: documents.title,
          originalFilename: documents.originalFilename,
          fileType: documents.fileType,
          coordinates: documentChunks.coordinates,
          content: documentChunks.content,
          note: bookmarks.note,
          createdAt: bookmarks.createdAt,
        })
        .from(bookmarks)
        .innerJoin(documentChunks, eq(bookmarks.chunkId, documentChunks.id))
        .innerJoin(documents, eq(bookmarks.documentId, documents.id))
        .where(eq(bookmarks.userId, userId))
        .orderBy(desc(bookmarks.createdAt))
        .limit(pagination.limit)
        .offset(offset),
      db
        .select({ total: count() })
        .from(bookmarks)
        .where(eq(bookmarks.userId, userId)),
    ]);

    return {
      items: rows.map((row) => ({
        id: row.id,
        userId: row.userId,
        chunkId: row.chunkId,
        documentId: row.documentId,
        documentTitle: row.documentTitle,
        originalFilename: row.originalFilename,
        fileType: row.fileType as DocumentFormat,
        coordinates: row.coordinates,
        content: row.content,
        note: row.note,
        createdAt: row.createdAt,
      })),
      totalItems: Number(totalRows[0]?.total ?? 0),
    };
  }

  async findOwnedChunk(chunkId: string, userId: string): Promise<OwnedChunkRecord | null> {
    const [row] = await db
      .select({
        chunkId: documentChunks.id,
        documentId: documents.id,
        documentTitle: documents.title,
        originalFilename: documents.originalFilename,
        fileType: documents.fileType,
        coordinates: documentChunks.coordinates,
        content: documentChunks.content,
      })
      .from(documentChunks)
      .innerJoin(documents, eq(documentChunks.documentId, documents.id))
      .where(and(eq(documentChunks.id, chunkId), eq(documents.userId, userId)))
      .limit(1);

    if (!row) {
      return null;
    }

    return {
      chunkId: row.chunkId,
      documentId: row.documentId,
      documentTitle: row.documentTitle,
      originalFilename: row.originalFilename,
      fileType: row.fileType as DocumentFormat,
      coordinates: row.coordinates,
      content: row.content,
    };
  }

  async findByUserAndChunk(userId: string, chunkId: string): Promise<{ id: string } | null> {
    const [row] = await db
      .select({ id: bookmarks.id })
      .from(bookmarks)
      .where(and(eq(bookmarks.userId, userId), eq(bookmarks.chunkId, chunkId)))
      .limit(1);

    return row ?? null;
  }

  async create(input: CreateBookmarkRecordInput): Promise<{ id: string; createdAt: Date }> {
    const [row] = await db
      .insert(bookmarks)
      .values({
        userId: input.userId,
        chunkId: input.chunkId,
        documentId: input.documentId,
        note: input.note,
      })
      .returning({
        id: bookmarks.id,
        createdAt: bookmarks.createdAt,
      });

    return row;
  }

  async deleteByIdAndUserId(bookmarkId: string, userId: string): Promise<boolean> {
    const [deleted] = await db
      .delete(bookmarks)
      .where(and(eq(bookmarks.id, bookmarkId), eq(bookmarks.userId, userId)))
      .returning({ id: bookmarks.id });

    return deleted !== undefined;
  }
}
