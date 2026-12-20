import { and, asc, count, desc, eq, inArray, sql } from 'drizzle-orm';
import type {
  DocumentChunkDTO,
  DocumentDTO,
  DocumentFormat,
  DocumentGenre,
  TagDTO,
  UpdateDocumentInput,
} from '@documind/shared';
import { db } from '../../core/db/index.js';
import {
  documentChunks,
  documents,
  documentTags,
  processingJobs,
  tags,
} from '../../core/db/schema.js';
import { BadRequestError } from '../../core/errors/AppError.js';

export interface DocumentRecord extends DocumentDTO {
  storagePublicId: string;
  sha256Hash: string;
}

export interface CreateDocumentWithJobInput {
  userId: string;
  title: string;
  originalFilename: string;
  fileType: DocumentFormat;
  fileSize: number;
  storageUrl: string;
  storagePublicId: string;
  sha256Hash: string;
}

export interface ListDocumentsFilter {
  page: number;
  limit: number;
  fileType?: DocumentFormat;
  status?: 'pending' | 'processing' | 'completed' | 'failed';
  genre?: DocumentGenre;
  tagId?: string;
}

export interface IDocumentRepository {
  createDocumentWithJob(
    input: CreateDocumentWithJobInput
  ): Promise<{ document: DocumentDTO; jobId: string }>;
  listByUser(
    userId: string,
    filter: ListDocumentsFilter
  ): Promise<{ items: DocumentDTO[]; totalItems: number }>;
  findByIdForUser(
    documentId: string,
    userId: string
  ): Promise<{ document: DocumentRecord; chunks: DocumentChunkDTO[] } | null>;
  updateByIdForUser(
    documentId: string,
    userId: string,
    update: UpdateDocumentInput
  ): Promise<DocumentDTO | null>;
  replaceTagsForUser(
    documentId: string,
    userId: string,
    tagIds: string[]
  ): Promise<TagDTO[] | null>;
  deleteByIdForUser(documentId: string, userId: string): Promise<boolean>;
  resetOrCreateJobForReprocess(
    documentId: string,
    userId: string
  ): Promise<{ document: DocumentRecord; jobId: string } | null>;
}

function toDocumentDTO(
  row: typeof documents.$inferSelect,
  docTags: TagDTO[] = []
): DocumentDTO {
  return {
    id: row.id,
    userId: row.userId,
    title: row.title,
    originalFilename: row.originalFilename,
    fileType: row.fileType,
    fileSize: row.fileSize,
    genre: row.genre as DocumentGenre,
    status: row.status,
    chunkCount: row.chunkCount,
    storageUrl: row.storageUrl,
    createdAt: row.createdAt.toISOString(),
    tags: docTags,
    metadata: row.metadata,
  };
}

function toDocumentRecord(
  row: typeof documents.$inferSelect,
  docTags: TagDTO[] = []
): DocumentRecord {
  return {
    ...toDocumentDTO(row, docTags),
    storagePublicId: row.storagePublicId,
    sha256Hash: row.sha256Hash,
  };
}

async function fetchTagsByDocumentIds(documentIds: string[]): Promise<Map<string, TagDTO[]>> {
  const map = new Map<string, TagDTO[]>();
  if (documentIds.length === 0) {
    return map;
  }

  const tagRows = await db
    .select({
      documentId: documentTags.documentId,
      id: tags.id,
      name: tags.name,
      color: tags.color,
      createdAt: tags.createdAt,
    })
    .from(documentTags)
    .innerJoin(tags, eq(documentTags.tagId, tags.id))
    .where(inArray(documentTags.documentId, documentIds))
    .orderBy(asc(tags.name));

  for (const row of tagRows) {
    const existing = map.get(row.documentId) ?? [];
    existing.push({
      id: row.id,
      name: row.name,
      color: row.color,
      createdAt: row.createdAt.toISOString(),
    });
    map.set(row.documentId, existing);
  }

  return map;
}

/**
 * Drizzle PostgreSQL repository for user-scoped documents and chunk previews.
 */
export class DrizzleDocumentRepository implements IDocumentRepository {
  async createDocumentWithJob(
    input: CreateDocumentWithJobInput
  ): Promise<{ document: DocumentDTO; jobId: string }> {
    return db.transaction(async (tx) => {
      const [docRow] = await tx
        .insert(documents)
        .values({
          userId: input.userId,
          title: input.title,
          originalFilename: input.originalFilename,
          fileType: input.fileType,
          fileSize: input.fileSize,
          storageUrl: input.storageUrl,
          storagePublicId: input.storagePublicId,
          sha256Hash: input.sha256Hash,
          status: 'pending',
          chunkCount: 0,
          metadata: {},
        })
        .returning();

      const [jobRow] = await tx
        .insert(processingJobs)
        .values({
          documentId: docRow.id,
          userId: input.userId,
          status: 'queued',
          stage: 'QUEUED',
          progress: 0,
          attemptCount: 1,
        })
        .returning({ id: processingJobs.id });

      return {
        document: toDocumentDTO(docRow),
        jobId: jobRow.id,
      };
    });
  }

  async listByUser(
    userId: string,
    filter: ListDocumentsFilter
  ): Promise<{ items: DocumentDTO[]; totalItems: number }> {
    const conditions = [eq(documents.userId, userId)];
    if (filter.fileType) {
      conditions.push(eq(documents.fileType, filter.fileType));
    }
    if (filter.status) {
      conditions.push(eq(documents.status, filter.status));
    }
    if (filter.genre) {
      conditions.push(eq(documents.genre, filter.genre));
    }
    if (filter.tagId) {
      conditions.push(
        sql`EXISTS (SELECT 1 FROM document_tags dt WHERE dt.document_id = ${documents.id} AND dt.tag_id = ${filter.tagId})`
      );
    }

    const whereClause = and(...conditions);
    const offset = (filter.page - 1) * filter.limit;

    const [rows, totalRows] = await Promise.all([
      db
        .select()
        .from(documents)
        .where(whereClause)
        .orderBy(desc(documents.createdAt))
        .limit(filter.limit)
        .offset(offset),
      db.select({ total: count() }).from(documents).where(whereClause),
    ]);

    const tagsByDocId = await fetchTagsByDocumentIds(rows.map((r) => r.id));

    return {
      items: rows.map((row) => toDocumentDTO(row, tagsByDocId.get(row.id) ?? [])),
      totalItems: Number(totalRows[0]?.total ?? 0),
    };
  }

  async findByIdForUser(
    documentId: string,
    userId: string
  ): Promise<{ document: DocumentRecord; chunks: DocumentChunkDTO[] } | null> {
    const docRows = await db
      .select()
      .from(documents)
      .where(and(eq(documents.id, documentId), eq(documents.userId, userId)))
      .limit(1);

    if (!docRows[0]) {
      return null;
    }

    const [chunkRows, tagsByDocId] = await Promise.all([
      db
        .select({
          id: documentChunks.id,
          documentId: documentChunks.documentId,
          chunkIndex: documentChunks.chunkIndex,
          content: documentChunks.content,
          coordinates: documentChunks.coordinates,
        })
        .from(documentChunks)
        .where(eq(documentChunks.documentId, documentId))
        .orderBy(asc(documentChunks.chunkIndex))
        .limit(20),
      fetchTagsByDocumentIds([documentId]),
    ]);

    return {
      document: toDocumentRecord(docRows[0], tagsByDocId.get(documentId) ?? []),
      chunks: chunkRows,
    };
  }

  async updateByIdForUser(
    documentId: string,
    userId: string,
    update: UpdateDocumentInput
  ): Promise<DocumentDTO | null> {
    const patch: Partial<typeof documents.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (update.title !== undefined) {
      patch.title = update.title;
    }
    if (update.genre !== undefined) {
      patch.genre = update.genre;
    }

    const [updated] = await db
      .update(documents)
      .set(patch)
      .where(and(eq(documents.id, documentId), eq(documents.userId, userId)))
      .returning();

    if (!updated) {
      return null;
    }

    const tagsByDocId = await fetchTagsByDocumentIds([documentId]);
    return toDocumentDTO(updated, tagsByDocId.get(documentId) ?? []);
  }

  async replaceTagsForUser(
    documentId: string,
    userId: string,
    tagIds: string[]
  ): Promise<TagDTO[] | null> {
    const uniqueTagIds = [...new Set(tagIds)];

    return db.transaction(async (tx) => {
      const [doc] = await tx
        .select({ id: documents.id })
        .from(documents)
        .where(and(eq(documents.id, documentId), eq(documents.userId, userId)))
        .limit(1);

      if (!doc) {
        return null;
      }

      let ownedTags: Array<{ id: string; name: string; color: string; createdAt: Date }> = [];
      if (uniqueTagIds.length > 0) {
        ownedTags = await tx
          .select({
            id: tags.id,
            name: tags.name,
            color: tags.color,
            createdAt: tags.createdAt,
          })
          .from(tags)
          .where(and(eq(tags.userId, userId), inArray(tags.id, uniqueTagIds)))
          .orderBy(asc(tags.name));

        if (ownedTags.length !== uniqueTagIds.length) {
          throw new BadRequestError('One or more tags do not exist or do not belong to you.');
        }
      }

      await tx.delete(documentTags).where(eq(documentTags.documentId, documentId));

      if (uniqueTagIds.length > 0) {
        await tx.insert(documentTags).values(
          uniqueTagIds.map((tagId) => ({
            documentId,
            tagId,
          }))
        );
      }

      return ownedTags.map((row) => ({
        id: row.id,
        name: row.name,
        color: row.color,
        createdAt: row.createdAt.toISOString(),
      }));
    });
  }

  async deleteByIdForUser(documentId: string, userId: string): Promise<boolean> {
    const deleted = await db
      .delete(documents)
      .where(and(eq(documents.id, documentId), eq(documents.userId, userId)))
      .returning({ id: documents.id });

    return deleted.length > 0;
  }

  async resetOrCreateJobForReprocess(
    documentId: string,
    userId: string
  ): Promise<{ document: DocumentRecord; jobId: string } | null> {
    return db.transaction(async (tx) => {
      const [existingDoc] = await tx
        .select({ id: documents.id })
        .from(documents)
        .where(and(eq(documents.id, documentId), eq(documents.userId, userId)))
        .limit(1);

      if (!existingDoc) {
        return null;
      }

      const [updatedDoc] = await tx
        .update(documents)
        .set({
          status: 'pending',
          updatedAt: new Date(),
        })
        .where(and(eq(documents.id, documentId), eq(documents.userId, userId)))
        .returning();

      const [latestJob] = await tx
        .select({ id: processingJobs.id })
        .from(processingJobs)
        .where(
          and(
            eq(processingJobs.documentId, documentId),
            eq(processingJobs.userId, userId)
          )
        )
        .orderBy(desc(processingJobs.createdAt))
        .limit(1);

      let jobId: string;
      if (latestJob) {
        const [resetJob] = await tx
          .update(processingJobs)
          .set({
            status: 'queued',
            stage: 'QUEUED',
            progress: 0,
            errorLog: null,
            startedAt: null,
            completedAt: null,
            attemptCount: sql`${processingJobs.attemptCount} + 1`,
          })
          .where(eq(processingJobs.id, latestJob.id))
          .returning({ id: processingJobs.id });
        jobId = resetJob.id;
      } else {
        const [createdJob] = await tx
          .insert(processingJobs)
          .values({
            documentId,
            userId,
            status: 'queued',
            stage: 'QUEUED',
            progress: 0,
            attemptCount: 1,
          })
          .returning({ id: processingJobs.id });
        jobId = createdJob.id;
      }

      return {
        document: toDocumentRecord(updatedDoc),
        jobId,
      };
    });
  }
}
