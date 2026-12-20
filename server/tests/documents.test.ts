import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import crypto from 'node:crypto';
import { Writable } from 'node:stream';
import type {
  DocumentChunkDTO,
  DocumentDTO,
  DocumentGenre,
  TagDTO,
  UpdateDocumentInput,
} from '@documind/shared';
import { createApp } from '../src/app.js';
import { BadRequestError } from '../src/core/errors/AppError.js';
import { signAccessToken, ACCESS_TOKEN_COOKIE } from '../src/core/utils/jwt.js';
import {
  CloudinaryService,
  type CloudinaryUploader,
} from '../src/features/storage/cloudinary.service.js';
import {
  DeduplicationService,
  type ExistingDocumentRef,
  type IDocumentDeduplicationRepository,
} from '../src/features/storage/deduplication.service.js';
import {
  DocumentProcessingQueue,
  type BullQueueLike,
  type DocumentProcessingJobData,
} from '../src/features/processing/queue.js';
import { SseService, type ProcessingProgressEvent } from '../src/features/processing/sse.service.js';
import type {
  CreateDocumentWithJobInput,
  DocumentRecord,
  IDocumentRepository,
  ListDocumentsFilter,
} from '../src/features/documents/document.repository.js';
import { DocumentService } from '../src/features/documents/document.service.js';

class InMemoryDocumentRepository
  implements IDocumentRepository, IDocumentDeduplicationRepository
{
  public readonly docs = new Map<string, DocumentRecord>();
  public readonly chunksByDocId = new Map<string, DocumentChunkDTO[]>();
  public readonly jobsByDocId = new Map<
    string,
    { id: string; userId: string; attemptCount: number }
  >();
  public readonly tagsById = new Map<string, { userId: string; tag: TagDTO }>();
  public readonly docTagIds = new Map<string, string[]>();

  async findByUserAndHash(
    userId: string,
    sha256Hash: string
  ): Promise<ExistingDocumentRef | null> {
    for (const doc of this.docs.values()) {
      if (doc.userId === userId && doc.sha256Hash === sha256Hash) {
        return {
          id: doc.id,
          title: doc.title,
          originalFilename: doc.originalFilename,
        };
      }
    }
    return null;
  }

  async createDocumentWithJob(
    input: CreateDocumentWithJobInput
  ): Promise<{ document: DocumentDTO; jobId: string }> {
    const id = crypto.randomUUID();
    const jobId = crypto.randomUUID();
    const now = new Date().toISOString();

    const record: DocumentRecord = {
      id,
      userId: input.userId,
      title: input.title,
      originalFilename: input.originalFilename,
      fileType: input.fileType,
      fileSize: input.fileSize,
      genre: 'General',
      storageUrl: input.storageUrl,
      storagePublicId: input.storagePublicId,
      sha256Hash: input.sha256Hash,
      status: 'pending',
      chunkCount: 0,
      createdAt: now,
      tags: [],
      metadata: {},
    };

    this.docs.set(id, record);
    this.jobsByDocId.set(id, { id: jobId, userId: input.userId, attemptCount: 1 });

    return {
      document: this.toDTO(record),
      jobId,
    };
  }

  async resetOrCreateJobForReprocess(
    documentId: string,
    userId: string
  ): Promise<{ document: DocumentRecord; jobId: string } | null> {
    const doc = this.docs.get(documentId);
    if (!doc || doc.userId !== userId) {
      return null;
    }

    const updated: DocumentRecord = {
      ...doc,
      status: 'pending',
    };
    this.docs.set(documentId, updated);

    const existingJob = this.jobsByDocId.get(documentId);
    if (existingJob && existingJob.userId === userId) {
      existingJob.attemptCount += 1;
      return {
        document: { ...updated, tags: this.hydrateTags(documentId) },
        jobId: existingJob.id,
      };
    }

    const jobId = crypto.randomUUID();
    this.jobsByDocId.set(documentId, { id: jobId, userId, attemptCount: 1 });
    return {
      document: { ...updated, tags: this.hydrateTags(documentId) },
      jobId,
    };
  }

  async listByUser(
    userId: string,
    filter: ListDocumentsFilter
  ): Promise<{ items: DocumentDTO[]; totalItems: number }> {
    let items = Array.from(this.docs.values()).filter((d) => d.userId === userId);
    if (filter.fileType) {
      items = items.filter((d) => d.fileType === filter.fileType);
    }
    if (filter.status) {
      items = items.filter((d) => d.status === filter.status);
    }
    if (filter.genre) {
      items = items.filter((d) => d.genre === filter.genre);
    }
    if (filter.tagId) {
      const targetTagId = filter.tagId;
      items = items.filter((d) => (this.docTagIds.get(d.id) ?? []).includes(targetTagId));
    }

    const totalItems = items.length;
    const start = (filter.page - 1) * filter.limit;
    const sliced = items.slice(start, start + filter.limit).map((d) => this.toDTO(d));
    return { items: sliced, totalItems };
  }

  async findByIdForUser(
    documentId: string,
    userId: string
  ): Promise<{ document: DocumentRecord; chunks: DocumentChunkDTO[] } | null> {
    const doc = this.docs.get(documentId);
    if (!doc || doc.userId !== userId) {
      return null;
    }
    return {
      document: { ...doc, tags: this.hydrateTags(documentId) },
      chunks: [...(this.chunksByDocId.get(documentId) ?? [])],
    };
  }

  async updateByIdForUser(
    documentId: string,
    userId: string,
    update: UpdateDocumentInput
  ): Promise<DocumentDTO | null> {
    const doc = this.docs.get(documentId);
    if (!doc || doc.userId !== userId) {
      return null;
    }
    if (update.title !== undefined) {
      doc.title = update.title;
    }
    if (update.genre !== undefined) {
      doc.genre = update.genre;
    }
    this.docs.set(documentId, doc);
    return this.toDTO(doc);
  }

  async replaceTagsForUser(
    documentId: string,
    userId: string,
    tagIds: string[]
  ): Promise<TagDTO[] | null> {
    const doc = this.docs.get(documentId);
    if (!doc || doc.userId !== userId) {
      return null;
    }
    const uniqueIds = [...new Set(tagIds)];
    for (const id of uniqueIds) {
      const entry = this.tagsById.get(id);
      if (!entry || entry.userId !== userId) {
        throw new BadRequestError('One or more tags do not exist or do not belong to you.');
      }
    }
    this.docTagIds.set(documentId, uniqueIds);
    return this.hydrateTags(documentId);
  }

  async deleteByIdForUser(documentId: string, userId: string): Promise<boolean> {
    const doc = this.docs.get(documentId);
    if (!doc || doc.userId !== userId) {
      return false;
    }
    this.docs.delete(documentId);
    this.chunksByDocId.delete(documentId);
    this.jobsByDocId.delete(documentId);
    this.docTagIds.delete(documentId);
    return true;
  }

  private hydrateTags(documentId: string): TagDTO[] {
    const ids = this.docTagIds.get(documentId) ?? [];
    return ids
      .map((id) => this.tagsById.get(id)?.tag)
      .filter((t): t is TagDTO => t !== undefined)
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  private toDTO(record: DocumentRecord): DocumentDTO {
    return {
      id: record.id,
      userId: record.userId,
      title: record.title,
      originalFilename: record.originalFilename,
      fileType: record.fileType,
      fileSize: record.fileSize,
      genre: (record.genre ?? 'General') as DocumentGenre,
      status: record.status,
      chunkCount: record.chunkCount,
      storageUrl: record.storageUrl,
      createdAt: record.createdAt,
      tags: this.hydrateTags(record.id),
      metadata: record.metadata,
    };
  }
}

class FakeBullQueue implements BullQueueLike {
  public readonly enqueued: DocumentProcessingJobData[] = [];

  async add(
    _name: string,
    data: DocumentProcessingJobData,
    _opts: Record<string, unknown>
  ): Promise<{ id?: string }> {
    this.enqueued.push(data);
    return { id: `bull-${this.enqueued.length}` };
  }

  async close(): Promise<void> {}
}

function makeAuthCookie(userId: string, email = 'user@example.com'): string {
  const token = signAccessToken({
    id: userId,
    email,
    name: 'Test User',
    organization: 'Acme Corp',
  });
  return `${ACCESS_TOKEN_COOKIE}=${token}`;
}

describe('Milestone 1.8.1: Document Management APIs (/api/v1/documents)', () => {
  const user1Id = '11111111-1111-4111-8111-111111111111';
  const user2Id = '22222222-2222-4222-8222-222222222222';
  const validPdfBuffer = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF');

  let repo: InMemoryDocumentRepository;
  let fakeQueue: FakeBullQueue;
  let sseService: SseService;
  let deletedPublicIds: string[];
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    repo = new InMemoryDocumentRepository();
    fakeQueue = new FakeBullQueue();
    sseService = new SseService();
    deletedPublicIds = [];

    const fakeUploader: CloudinaryUploader = {
      upload_stream(options, callback) {
        const chunks: Buffer[] = [];
        return new Writable({
          write(chunk, _enc, next) {
            chunks.push(Buffer.from(chunk));
            next();
          },
          final(next) {
            const publicId = `${options.folder}/${options.public_id}`;
            callback(undefined, {
              public_id: publicId,
              secure_url: `https://res.cloudinary.com/demo/raw/upload/${publicId}`,
              bytes: Buffer.concat(chunks).length,
            });
            next();
          },
        });
      },
      async destroy(publicId) {
        deletedPublicIds.push(publicId);
        return { result: 'ok' };
      },
    };

    const cloudinaryService = new CloudinaryService(fakeUploader);
    const dedupService = new DeduplicationService(repo);
    const processingQueue = new DocumentProcessingQueue(fakeQueue);
    const documentService = new DocumentService(
      repo,
      dedupService,
      cloudinaryService,
      processingQueue,
      sseService
    );

    app = createApp({ documentService, sseService });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('POST /api/v1/documents/upload', () => {
    it('requires authentication (401 without cookie)', async () => {
      const res = await request(app)
        .post('/api/v1/documents/upload')
        .attach('files', validPdfBuffer, {
          filename: 'report.pdf',
          contentType: 'application/pdf',
        });

      expect(res.status).toBe(401);
    });

    it('streams valid file to Cloudinary, persists document+job, enqueues BullMQ, emits SSE, and returns 202', async () => {
      const events: ProcessingProgressEvent[] = [];
      const unsub = sseService.subscribe(user1Id, (e) => events.push(e));

      const res = await request(app)
        .post('/api/v1/documents/upload?title=Q3%20Report')
        .set('Cookie', makeAuthCookie(user1Id))
        .attach('files', validPdfBuffer, {
          filename: 'q3_report.pdf',
          contentType: 'application/pdf',
        });

      unsub();

      expect(res.status).toBe(202);
      expect(res.body.success).toBe(true);
      expect(res.body.data.items).toHaveLength(1);
      expect(res.body.data.documentId).toBeDefined();
      expect(res.body.data.jobId).toBeDefined();
      expect(res.body.data.fileType).toBe('pdf');
      expect(res.body.data.status).toBe('pending');
      expect(fakeQueue.enqueued).toHaveLength(1);
      expect(fakeQueue.enqueued[0].userId).toBe(user1Id);
      expect(events).toHaveLength(1);
      expect(events[0].stage).toBe('QUEUED');
    });

    it('rejects duplicate upload for the same user with 409 Conflict, while allowing a different user', async () => {
      const first = await request(app)
        .post('/api/v1/documents/upload')
        .set('Cookie', makeAuthCookie(user1Id))
        .attach('files', validPdfBuffer, {
          filename: 'report.pdf',
          contentType: 'application/pdf',
        });
      expect(first.status).toBe(202);

      const duplicate = await request(app)
        .post('/api/v1/documents/upload')
        .set('Cookie', makeAuthCookie(user1Id))
        .attach('files', validPdfBuffer, {
          filename: 'renamed-copy.pdf',
          contentType: 'application/pdf',
        });
      expect(duplicate.status).toBe(409);
      expect(duplicate.body.success).toBe(false);
      expect(duplicate.body.error.code).toBe('CONFLICT');

      const otherUser = await request(app)
        .post('/api/v1/documents/upload')
        .set('Cookie', makeAuthCookie(user2Id))
        .attach('files', validPdfBuffer, {
          filename: 'report.pdf',
          contentType: 'application/pdf',
        });
      expect(otherUser.status).toBe(202);
    });
  });

  describe('GET /api/v1/documents', () => {
    it('returns paginated user-scoped documents with fileType/status filtering', async () => {
      await request(app)
        .post('/api/v1/documents/upload')
        .set('Cookie', makeAuthCookie(user1Id))
        .attach('files', validPdfBuffer, {
          filename: 'user1.pdf',
          contentType: 'application/pdf',
        });

      await request(app)
        .post('/api/v1/documents/upload')
        .set('Cookie', makeAuthCookie(user2Id))
        .attach('files', validPdfBuffer, {
          filename: 'user2.pdf',
          contentType: 'application/pdf',
        });

      const res = await request(app)
        .get('/api/v1/documents?page=1&limit=10&fileType=pdf')
        .set('Cookie', makeAuthCookie(user1Id));

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.items).toHaveLength(1);
      expect(res.body.data.items[0].userId).toBe(user1Id);
      expect(res.body.data.items[0].originalFilename).toBe('user1.pdf');
      expect(res.body.data.pagination.totalItems).toBe(1);
    });
  });

  describe('GET /api/v1/documents/:id and DELETE /api/v1/documents/:id', () => {
    it('fetches owner document details + chunks, isolates other users (404), and deletes Cloudinary + DB records', async () => {
      const uploadRes = await request(app)
        .post('/api/v1/documents/upload')
        .set('Cookie', makeAuthCookie(user1Id))
        .attach('files', validPdfBuffer, {
          filename: 'owned.pdf',
          contentType: 'application/pdf',
        });

      const docId = uploadRes.body.data.documentId as string;
      repo.chunksByDocId.set(docId, [
        {
          id: crypto.randomUUID(),
          documentId: docId,
          chunkIndex: 0,
          content: 'Preview chunk text',
          coordinates: { pageNumber: 1 },
        },
      ]);

      const badUuid = await request(app)
        .get('/api/v1/documents/not-a-uuid')
        .set('Cookie', makeAuthCookie(user1Id));
      expect(badUuid.status).toBe(400);

      const otherUserGet = await request(app)
        .get(`/api/v1/documents/${docId}`)
        .set('Cookie', makeAuthCookie(user2Id));
      expect(otherUserGet.status).toBe(404);

      const ownerGet = await request(app)
        .get(`/api/v1/documents/${docId}`)
        .set('Cookie', makeAuthCookie(user1Id));
      expect(ownerGet.status).toBe(200);
      expect(ownerGet.body.data.document.id).toBe(docId);
      expect(ownerGet.body.data.chunks).toHaveLength(1);

      const otherUserDel = await request(app)
        .delete(`/api/v1/documents/${docId}`)
        .set('Cookie', makeAuthCookie(user2Id));
      expect(otherUserDel.status).toBe(404);

      const ownerDel = await request(app)
        .delete(`/api/v1/documents/${docId}`)
        .set('Cookie', makeAuthCookie(user1Id));
      expect(ownerDel.status).toBe(200);
      expect(ownerDel.body.data.deletedId).toBe(docId);
      expect(deletedPublicIds).toHaveLength(1);
      expect(repo.docs.has(docId)).toBe(false);
    });
  });

  describe('GET /api/v1/documents/:id/raw', () => {
    it('returns 200 with inline Content-Disposition, strict MIME, nosniff, and Cache-Control for an owned document', async () => {
      const uploadRes = await request(app)
        .post('/api/v1/documents/upload')
        .set('Cookie', makeAuthCookie(user1Id))
        .attach('files', validPdfBuffer, {
          filename: 'report.pdf',
          contentType: 'application/pdf',
        });
      const docId = uploadRes.body.data.documentId as string;

      const fetchSpy = vi
        .spyOn(globalThis, 'fetch')
        .mockResolvedValue(new Response(validPdfBuffer, { status: 200 }));

      const res = await request(app)
        .get(`/api/v1/documents/${docId}/raw`)
        .set('Cookie', makeAuthCookie(user1Id));

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('application/pdf');
      expect(res.headers['content-disposition']).toBe('inline; filename="report.pdf"');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['cache-control']).toBe('private, max-age=300');
      expect(Buffer.from(res.body)).toEqual(validPdfBuffer);
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });

    it('returns Content-Disposition: attachment when ?download=true', async () => {
      const uploadRes = await request(app)
        .post('/api/v1/documents/upload')
        .set('Cookie', makeAuthCookie(user1Id))
        .attach('files', validPdfBuffer, {
          filename: 'report.pdf',
          contentType: 'application/pdf',
        });
      const docId = uploadRes.body.data.documentId as string;

      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response(validPdfBuffer, { status: 200 })
      );

      const res = await request(app)
        .get(`/api/v1/documents/${docId}/raw?download=true`)
        .set('Cookie', makeAuthCookie(user1Id));

      expect(res.status).toBe(200);
      expect(res.headers['content-disposition']).toBe('attachment; filename="report.pdf"');
    });

    it('returns 404 when document is missing or owned by another user', async () => {
      const uploadRes = await request(app)
        .post('/api/v1/documents/upload')
        .set('Cookie', makeAuthCookie(user1Id))
        .attach('files', validPdfBuffer, {
          filename: 'private.pdf',
          contentType: 'application/pdf',
        });
      const docId = uploadRes.body.data.documentId as string;

      const otherUserRes = await request(app)
        .get(`/api/v1/documents/${docId}/raw`)
        .set('Cookie', makeAuthCookie(user2Id));
      expect(otherUserRes.status).toBe(404);

      const missingRes = await request(app)
        .get(`/api/v1/documents/${crypto.randomUUID()}/raw`)
        .set('Cookie', makeAuthCookie(user1Id));
      expect(missingRes.status).toBe(404);
    });

    it('returns 502 (STORAGE_FETCH_FAILED) when upstream Cloudinary fetch fails or returns non-OK', async () => {
      const uploadRes = await request(app)
        .post('/api/v1/documents/upload')
        .set('Cookie', makeAuthCookie(user1Id))
        .attach('files', validPdfBuffer, {
          filename: 'report.pdf',
          contentType: 'application/pdf',
        });
      const docId = uploadRes.body.data.documentId as string;

      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response('Bad Gateway', { status: 500 })
      );

      const nonOkRes = await request(app)
        .get(`/api/v1/documents/${docId}/raw`)
        .set('Cookie', makeAuthCookie(user1Id));
      expect(nonOkRes.status).toBe(502);
      expect(nonOkRes.body.success).toBe(false);
      expect(nonOkRes.body.error.code).toBe('STORAGE_FETCH_FAILED');

      vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('Network timeout'));

      const networkErrRes = await request(app)
        .get(`/api/v1/documents/${docId}/raw`)
        .set('Cookie', makeAuthCookie(user1Id));
      expect(networkErrRes.status).toBe(502);
      expect(networkErrRes.body.success).toBe(false);
      expect(networkErrRes.body.error.code).toBe('STORAGE_FETCH_FAILED');
    });
  });

  describe('PATCH /api/v1/documents/:id and PUT /api/v1/documents/:id/tags', () => {
    it('updates document title and genre, validates input, and isolates other users (404)', async () => {
      const uploadRes = await request(app)
        .post('/api/v1/documents/upload')
        .set('Cookie', makeAuthCookie(user1Id))
        .attach('files', validPdfBuffer, {
          filename: 'finance.pdf',
          contentType: 'application/pdf',
        });
      const docId = uploadRes.body.data.documentId as string;

      const badRes = await request(app)
        .patch(`/api/v1/documents/${docId}`)
        .set('Cookie', makeAuthCookie(user1Id))
        .send({});
      expect(badRes.status).toBe(400);

      const otherUserRes = await request(app)
        .patch(`/api/v1/documents/${docId}`)
        .set('Cookie', makeAuthCookie(user2Id))
        .send({ title: 'Hijacked', genre: 'Legal' });
      expect(otherUserRes.status).toBe(404);

      const updateRes = await request(app)
        .patch(`/api/v1/documents/${docId}`)
        .set('Cookie', makeAuthCookie(user1Id))
        .send({ title: 'Q4 Forecast', genre: 'Finance' });

      expect(updateRes.status).toBe(200);
      expect(updateRes.body.success).toBe(true);
      expect(updateRes.body.data.title).toBe('Q4 Forecast');
      expect(updateRes.body.data.genre).toBe('Finance');
    });

    it('replaces document tags, rejects unowned tags (400), isolates docs (404), and filters GET list by genre & tagId', async () => {
      const tagAId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
      const tagBId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
      const otherTagId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
      const now = new Date().toISOString();

      repo.tagsById.set(tagAId, {
        userId: user1Id,
        tag: { id: tagAId, name: 'Board', color: '#111111', createdAt: now },
      });
      repo.tagsById.set(tagBId, {
        userId: user1Id,
        tag: { id: tagBId, name: 'Audit', color: '#222222', createdAt: now },
      });
      repo.tagsById.set(otherTagId, {
        userId: user2Id,
        tag: { id: otherTagId, name: 'Private', color: '#333333', createdAt: now },
      });

      const doc1Res = await request(app)
        .post('/api/v1/documents/upload')
        .set('Cookie', makeAuthCookie(user1Id))
        .attach('files', validPdfBuffer, {
          filename: 'doc1.pdf',
          contentType: 'application/pdf',
        });
      const doc1Id = doc1Res.body.data.documentId as string;

      const doc2Res = await request(app)
        .post('/api/v1/documents/upload')
        .set('Cookie', makeAuthCookie(user1Id))
        .attach('files', Buffer.from('%PDF-1.4\n2 0 obj\n<<>>\nendobj\n%%EOF'), {
          filename: 'doc2.pdf',
          contentType: 'application/pdf',
        });
      const doc2Id = doc2Res.body.data.documentId as string;

      await request(app)
        .patch(`/api/v1/documents/${doc1Id}`)
        .set('Cookie', makeAuthCookie(user1Id))
        .send({ genre: 'Finance' });

      await request(app)
        .patch(`/api/v1/documents/${doc2Id}`)
        .set('Cookie', makeAuthCookie(user1Id))
        .send({ genre: 'Legal' });

      const unownedDocRes = await request(app)
        .put(`/api/v1/documents/${doc1Id}/tags`)
        .set('Cookie', makeAuthCookie(user2Id))
        .send({ tagIds: [otherTagId] });
      expect(unownedDocRes.status).toBe(404);

      const unownedTagRes = await request(app)
        .put(`/api/v1/documents/${doc1Id}/tags`)
        .set('Cookie', makeAuthCookie(user1Id))
        .send({ tagIds: [tagAId, otherTagId] });
      expect(unownedTagRes.status).toBe(400);

      const assignRes = await request(app)
        .put(`/api/v1/documents/${doc1Id}/tags`)
        .set('Cookie', makeAuthCookie(user1Id))
        .send({ tagIds: [tagAId, tagBId] });

      expect(assignRes.status).toBe(200);
      expect(assignRes.body.data.documentId).toBe(doc1Id);
      expect(assignRes.body.data.tags.map((t: TagDTO) => t.name)).toEqual(['Audit', 'Board']);

      const filterByGenre = await request(app)
        .get('/api/v1/documents?genre=Finance')
        .set('Cookie', makeAuthCookie(user1Id));
      expect(filterByGenre.status).toBe(200);
      expect(filterByGenre.body.data.items).toHaveLength(1);
      expect(filterByGenre.body.data.items[0].id).toBe(doc1Id);
      expect(filterByGenre.body.data.items[0].genre).toBe('Finance');
      expect(filterByGenre.body.data.items[0].tags).toHaveLength(2);

      const filterByTag = await request(app)
        .get(`/api/v1/documents?tagId=${tagBId}`)
        .set('Cookie', makeAuthCookie(user1Id));
      expect(filterByTag.status).toBe(200);
      expect(filterByTag.body.data.items).toHaveLength(1);
      expect(filterByTag.body.data.items[0].id).toBe(doc1Id);
    });
  });

  describe('POST /api/v1/documents/:id/reprocess', () => {
    it('returns 202, resets job & document status, enqueues OCR job with options, and emits SSE QUEUED', async () => {
      const uploadRes = await request(app)
        .post('/api/v1/documents/upload')
        .set('Cookie', makeAuthCookie(user1Id))
        .attach('files', validPdfBuffer, {
          filename: 'scanned.pdf',
          contentType: 'application/pdf',
        });

      const docId = uploadRes.body.data.documentId as string;
      const originalJobId = uploadRes.body.data.jobId as string;
      const docRecord = repo.docs.get(docId)!;
      docRecord.status = 'completed';
      docRecord.metadata = { isScanned: true, ocrLanguage: 'eng', ocrTruncated: true };
      repo.docs.set(docId, docRecord);

      // Clear initial upload enqueue
      fakeQueue.enqueued.length = 0;

      const getRes = await request(app)
        .get(`/api/v1/documents/${docId}`)
        .set('Cookie', makeAuthCookie(user1Id));
      expect(getRes.status).toBe(200);
      expect(getRes.body.data.document.metadata).toEqual({
        isScanned: true,
        ocrLanguage: 'eng',
        ocrTruncated: true,
      });

      const events: ProcessingProgressEvent[] = [];
      const unsub = sseService.subscribe(user1Id, (e) => events.push(e));

      const reprocessRes = await request(app)
        .post(`/api/v1/documents/${docId}/reprocess`)
        .set('Cookie', makeAuthCookie(user1Id))
        .send({ ocrLanguage: 'tam', maxPages: 40, forceOcr: false });

      unsub();

      expect(reprocessRes.status).toBe(202);
      expect(reprocessRes.body.success).toBe(true);
      expect(reprocessRes.body.data).toMatchObject({
        jobId: originalJobId,
        documentId: docId,
        status: 'pending',
        originalFilename: 'scanned.pdf',
        fileType: 'pdf',
        fileSize: validPdfBuffer.length,
      });
      expect(repo.jobsByDocId.get(docId)?.attemptCount).toBe(2);
      expect(fakeQueue.enqueued).toHaveLength(1);
      expect(fakeQueue.enqueued[0]).toMatchObject({
        jobId: originalJobId,
        documentId: docId,
        userId: user1Id,
        fileType: 'pdf',
        ocrLanguage: 'tam',
        maxPages: 40,
        forceOcr: false,
      });
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        jobId: originalJobId,
        documentId: docId,
        userId: user1Id,
        status: 'queued',
        stage: 'QUEUED',
        progress: 0,
      });
    });

    it('defaults forceOcr to true and omits unset ocrLanguage/maxPages', async () => {
      const uploadRes = await request(app)
        .post('/api/v1/documents/upload')
        .set('Cookie', makeAuthCookie(user1Id))
        .attach('files', validPdfBuffer, {
          filename: 'default-ocr.pdf',
          contentType: 'application/pdf',
        });

      const docId = uploadRes.body.data.documentId as string;
      fakeQueue.enqueued.length = 0;

      const res = await request(app)
        .post(`/api/v1/documents/${docId}/reprocess`)
        .set('Cookie', makeAuthCookie(user1Id))
        .send({});

      expect(res.status).toBe(202);
      expect(fakeQueue.enqueued).toHaveLength(1);
      expect(fakeQueue.enqueued[0].forceOcr).toBe(true);
      expect(fakeQueue.enqueued[0]).not.toHaveProperty('ocrLanguage');
      expect(fakeQueue.enqueued[0]).not.toHaveProperty('maxPages');
    });

    it('returns 404 for unowned or missing documents', async () => {
      const uploadRes = await request(app)
        .post('/api/v1/documents/upload')
        .set('Cookie', makeAuthCookie(user1Id))
        .attach('files', validPdfBuffer, {
          filename: 'owned-ocr.pdf',
          contentType: 'application/pdf',
        });
      const docId = uploadRes.body.data.documentId as string;

      const otherUserRes = await request(app)
        .post(`/api/v1/documents/${docId}/reprocess`)
        .set('Cookie', makeAuthCookie(user2Id))
        .send({ ocrLanguage: 'eng' });
      expect(otherUserRes.status).toBe(404);

      const missingRes = await request(app)
        .post(`/api/v1/documents/${crypto.randomUUID()}/reprocess`)
        .set('Cookie', makeAuthCookie(user1Id))
        .send({ ocrLanguage: 'eng' });
      expect(missingRes.status).toBe(404);
    });

    it('returns 400 for non-PDF documents', async () => {
      const docId = crypto.randomUUID();
      const now = new Date().toISOString();
      repo.docs.set(docId, {
        id: docId,
        userId: user1Id,
        title: 'Notes',
        originalFilename: 'notes.md',
        fileType: 'md',
        fileSize: 120,
        genre: 'General',
        status: 'completed',
        chunkCount: 2,
        storageUrl: 'https://res.cloudinary.com/demo/raw/upload/notes.md',
        storagePublicId: 'documind/notes',
        sha256Hash: 'a'.repeat(64),
        createdAt: now,
        tags: [],
        metadata: {},
      });

      const res = await request(app)
        .post(`/api/v1/documents/${docId}/reprocess`)
        .set('Cookie', makeAuthCookie(user1Id))
        .send({ ocrLanguage: 'eng' });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.message).toContain('only supported for PDF');
    });

    it('returns 400 for invalid maxPages or ocrLanguage', async () => {
      const uploadRes = await request(app)
        .post('/api/v1/documents/upload')
        .set('Cookie', makeAuthCookie(user1Id))
        .attach('files', validPdfBuffer, {
          filename: 'validate-ocr.pdf',
          contentType: 'application/pdf',
        });
      const docId = uploadRes.body.data.documentId as string;

      const lowPagesRes = await request(app)
        .post(`/api/v1/documents/${docId}/reprocess`)
        .set('Cookie', makeAuthCookie(user1Id))
        .send({ maxPages: 0 });
      expect(lowPagesRes.status).toBe(400);

      const highPagesRes = await request(app)
        .post(`/api/v1/documents/${docId}/reprocess`)
        .set('Cookie', makeAuthCookie(user1Id))
        .send({ maxPages: 101 });
      expect(highPagesRes.status).toBe(400);

      const badLangRes = await request(app)
        .post(`/api/v1/documents/${docId}/reprocess`)
        .set('Cookie', makeAuthCookie(user1Id))
        .send({ ocrLanguage: 'klingon' });
      expect(badLangRes.status).toBe(400);
    });
  });
});
