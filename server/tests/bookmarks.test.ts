import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import { ConflictError, NotFoundError } from '../src/core/errors/AppError.js';
import { ACCESS_TOKEN_COOKIE, signAccessToken } from '../src/core/utils/jwt.js';
import { createApp } from '../src/app.js';
import type {
  BookmarkPaginationInput,
  CreateBookmarkRecordInput,
  IBookmarkRepository,
  OwnedChunkRecord,
  StoredBookmarkRecord,
} from '../src/features/bookmarks/bookmark.repository.js';
import { BookmarkService } from '../src/features/bookmarks/bookmark.service.js';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_USER_ID = '22222222-2222-4222-8222-222222222222';
const DOC_ID_1 = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const DOC_ID_2 = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const CHUNK_ID_1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CHUNK_ID_2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const CHUNK_ID_OTHER = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const BOOKMARK_ID_MISSING = '99999999-9999-4999-8999-999999999999';

function authCookie(userId = USER_ID): string {
  const token = signAccessToken({
    id: userId,
    email: 'alice@example.com',
    name: 'Alice',
    organization: 'Acme Corp',
  });
  return `${ACCESS_TOKEN_COOKIE}=${token}`;
}

interface ChunkFixture extends OwnedChunkRecord {
  userId: string;
}

function makeInMemoryBookmarkRepo(
  chunks: ChunkFixture[] = [],
  initial: StoredBookmarkRecord[] = []
): IBookmarkRepository {
  let nextSeq = 1;
  const rows: StoredBookmarkRecord[] = initial.map((r) => ({ ...r }));

  return {
    listByUserId: vi.fn(async (userId: string, pagination: BookmarkPaginationInput) => {
      const owned = rows
        .filter((r) => r.userId === userId)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      const offset = (pagination.page - 1) * pagination.limit;
      return {
        items: owned.slice(offset, offset + pagination.limit),
        totalItems: owned.length,
      };
    }),
    findOwnedChunk: vi.fn(async (chunkId: string, userId: string) => {
      const found = chunks.find((c) => c.chunkId === chunkId && c.userId === userId);
      if (!found) {
        return null;
      }
      return {
        chunkId: found.chunkId,
        documentId: found.documentId,
        documentTitle: found.documentTitle,
        originalFilename: found.originalFilename,
        fileType: found.fileType,
        coordinates: found.coordinates,
        content: found.content,
      };
    }),
    findByUserAndChunk: vi.fn(async (userId: string, chunkId: string) => {
      const found = rows.find((r) => r.userId === userId && r.chunkId === chunkId);
      return found ? { id: found.id } : null;
    }),
    create: vi.fn(async (input: CreateBookmarkRecordInput) => {
      const chunk = chunks.find((c) => c.chunkId === input.chunkId);
      if (!chunk) {
        throw new Error('Chunk missing in test fixture');
      }
      const createdAt = new Date(Date.UTC(2026, 11, 20, 12, 0, nextSeq));
      const id = `00000000-0000-4000-8000-${String(nextSeq++).padStart(12, '0')}`;
      rows.push({
        id,
        userId: input.userId,
        chunkId: input.chunkId,
        documentId: input.documentId,
        documentTitle: chunk.documentTitle,
        originalFilename: chunk.originalFilename,
        fileType: chunk.fileType,
        coordinates: chunk.coordinates,
        content: chunk.content,
        note: input.note,
        createdAt,
      });
      return { id, createdAt };
    }),
    deleteByIdAndUserId: vi.fn(async (bookmarkId: string, userId: string) => {
      const idx = rows.findIndex((r) => r.id === bookmarkId && r.userId === userId);
      if (idx === -1) {
        return false;
      }
      rows.splice(idx, 1);
      return true;
    }),
  };
}

const DEFAULT_CHUNKS: ChunkFixture[] = [
  {
    userId: USER_ID,
    chunkId: CHUNK_ID_1,
    documentId: DOC_ID_1,
    documentTitle: 'Q4 Financial Report',
    originalFilename: 'q4-report.pdf',
    fileType: 'pdf',
    coordinates: { pageNumber: 3 },
    content: 'Revenue grew 22% year-over-year.',
  },
  {
    userId: USER_ID,
    chunkId: CHUNK_ID_2,
    documentId: DOC_ID_1,
    documentTitle: 'Q4 Financial Report',
    originalFilename: 'q4-report.pdf',
    fileType: 'pdf',
    coordinates: { pageNumber: 5 },
    content: 'Operating margin reached 18.4%.',
  },
  {
    userId: OTHER_USER_ID,
    chunkId: CHUNK_ID_OTHER,
    documentId: DOC_ID_2,
    documentTitle: 'Private Strategy',
    originalFilename: 'strategy.docx',
    fileType: 'docx',
    coordinates: { section: 'Overview' },
    content: 'Confidential roadmap notes.',
  },
];

describe('BookmarkService unit tests', () => {
  it('lists bookmarks scoped to user ordered newest first with pagination', async () => {
    const repo = makeInMemoryBookmarkRepo(DEFAULT_CHUNKS, [
      {
        id: '00000000-0000-4000-8000-000000000001',
        userId: USER_ID,
        chunkId: CHUNK_ID_1,
        documentId: DOC_ID_1,
        documentTitle: 'Q4 Financial Report',
        originalFilename: 'q4-report.pdf',
        fileType: 'pdf',
        coordinates: { pageNumber: 3 },
        content: 'Revenue grew 22% year-over-year.',
        note: 'Key stat',
        createdAt: new Date('2026-12-20T10:00:00.000Z'),
      },
      {
        id: '00000000-0000-4000-8000-000000000002',
        userId: USER_ID,
        chunkId: CHUNK_ID_2,
        documentId: DOC_ID_1,
        documentTitle: 'Q4 Financial Report',
        originalFilename: 'q4-report.pdf',
        fileType: 'pdf',
        coordinates: { pageNumber: 5 },
        content: 'Operating margin reached 18.4%.',
        note: null,
        createdAt: new Date('2026-12-20T11:00:00.000Z'),
      },
      {
        id: '00000000-0000-4000-8000-000000000003',
        userId: OTHER_USER_ID,
        chunkId: CHUNK_ID_OTHER,
        documentId: DOC_ID_2,
        documentTitle: 'Private Strategy',
        originalFilename: 'strategy.docx',
        fileType: 'docx',
        coordinates: { section: 'Overview' },
        content: 'Confidential roadmap notes.',
        note: null,
        createdAt: new Date('2026-12-20T12:00:00.000Z'),
      },
    ]);
    const service = new BookmarkService(repo);

    const page1 = await service.listBookmarks(USER_ID, { page: 1, limit: 1 });
    expect(page1.items).toHaveLength(1);
    expect(page1.items[0].chunkId).toBe(CHUNK_ID_2);
    expect(page1.pagination).toEqual({
      totalItems: 2,
      totalPages: 2,
      currentPage: 1,
      limit: 1,
    });

    const page2 = await service.listBookmarks(USER_ID, { page: 2, limit: 1 });
    expect(page2.items).toHaveLength(1);
    expect(page2.items[0].chunkId).toBe(CHUNK_ID_1);
    expect(page2.items[0].note).toBe('Key stat');
  });

  it('throws NotFoundError when creating bookmark for missing or unowned chunk', async () => {
    const service = new BookmarkService(makeInMemoryBookmarkRepo(DEFAULT_CHUNKS));

    await expect(
      service.createBookmark(USER_ID, { chunkId: CHUNK_ID_OTHER })
    ).rejects.toBeInstanceOf(NotFoundError);

    await expect(
      service.createBookmark(USER_ID, { chunkId: BOOKMARK_ID_MISSING })
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('throws ConflictError on duplicate bookmark for same user and chunk', async () => {
    const service = new BookmarkService(makeInMemoryBookmarkRepo(DEFAULT_CHUNKS));

    const created = await service.createBookmark(USER_ID, {
      chunkId: CHUNK_ID_1,
      note: 'First save',
    });
    expect(created.note).toBe('First save');

    await expect(
      service.createBookmark(USER_ID, { chunkId: CHUNK_ID_1 })
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it('maps PostgreSQL unique violation (23505) to ConflictError', async () => {
    const repo = makeInMemoryBookmarkRepo(DEFAULT_CHUNKS);
    vi.mocked(repo.create).mockRejectedValueOnce(
      Object.assign(new Error('duplicate key value'), { code: '23505' })
    );
    const service = new BookmarkService(repo);

    await expect(
      service.createBookmark(USER_ID, { chunkId: CHUNK_ID_1 })
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it('throws NotFoundError when deleting a missing or unowned bookmark', async () => {
    const repo = makeInMemoryBookmarkRepo(DEFAULT_CHUNKS, [
      {
        id: '00000000-0000-4000-8000-000000000003',
        userId: OTHER_USER_ID,
        chunkId: CHUNK_ID_OTHER,
        documentId: DOC_ID_2,
        documentTitle: 'Private Strategy',
        originalFilename: 'strategy.docx',
        fileType: 'docx',
        coordinates: { section: 'Overview' },
        content: 'Confidential roadmap notes.',
        note: null,
        createdAt: new Date('2026-12-20T12:00:00.000Z'),
      },
    ]);
    const service = new BookmarkService(repo);

    await expect(
      service.deleteBookmark('00000000-0000-4000-8000-000000000003', USER_ID)
    ).rejects.toBeInstanceOf(NotFoundError);

    await expect(
      service.deleteBookmark(BOOKMARK_ID_MISSING, USER_ID)
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('/api/v1/bookmarks HTTP API', () => {
  it('requires authentication on all endpoints', async () => {
    const app = createApp({
      bookmarkService: new BookmarkService(makeInMemoryBookmarkRepo(DEFAULT_CHUNKS)),
    });

    expect((await request(app).get('/api/v1/bookmarks')).status).toBe(401);
    expect(
      (await request(app).post('/api/v1/bookmarks').send({ chunkId: CHUNK_ID_1 })).status
    ).toBe(401);
    expect(
      (await request(app).delete(`/api/v1/bookmarks/${BOOKMARK_ID_MISSING}`)).status
    ).toBe(401);
  });

  it('creates, lists, rejects duplicates (409), rejects unowned chunks (404), and deletes bookmarks', async () => {
    const app = createApp({
      bookmarkService: new BookmarkService(makeInMemoryBookmarkRepo(DEFAULT_CHUNKS)),
    });

    // Unowned chunk -> 404
    const unownedRes = await request(app)
      .post('/api/v1/bookmarks')
      .set('Cookie', authCookie())
      .send({ chunkId: CHUNK_ID_OTHER });
    expect(unownedRes.status).toBe(404);

    // Create -> 201
    const createRes = await request(app)
      .post('/api/v1/bookmarks')
      .set('Cookie', authCookie())
      .send({ chunkId: CHUNK_ID_1, note: 'Important Q4 figure' });
    expect(createRes.status).toBe(201);
    expect(createRes.body.success).toBe(true);
    expect(createRes.body.data).toMatchObject({
      userId: USER_ID,
      chunkId: CHUNK_ID_1,
      documentId: DOC_ID_1,
      documentTitle: 'Q4 Financial Report',
      originalFilename: 'q4-report.pdf',
      fileType: 'pdf',
      coordinates: { pageNumber: 3 },
      content: 'Revenue grew 22% year-over-year.',
      note: 'Important Q4 figure',
    });
    const createdId = createRes.body.data.id as string;

    // Duplicate -> 409
    const dupRes = await request(app)
      .post('/api/v1/bookmarks')
      .set('Cookie', authCookie())
      .send({ chunkId: CHUNK_ID_1 });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error.code).toBe('CONFLICT');

    // List -> paginated items
    const listRes = await request(app)
      .get('/api/v1/bookmarks?page=1&limit=10')
      .set('Cookie', authCookie());
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.items).toHaveLength(1);
    expect(listRes.body.data.items[0].id).toBe(createdId);
    expect(listRes.body.data.pagination).toEqual({
      totalItems: 1,
      totalPages: 1,
      currentPage: 1,
      limit: 10,
    });

    // Delete owned bookmark -> 200
    const delRes = await request(app)
      .delete(`/api/v1/bookmarks/${createdId}`)
      .set('Cookie', authCookie());
    expect(delRes.status).toBe(200);
    expect(delRes.body.data).toEqual({ deletedId: createdId });

    // Deleting again -> 404
    const delAgain = await request(app)
      .delete(`/api/v1/bookmarks/${createdId}`)
      .set('Cookie', authCookie());
    expect(delAgain.status).toBe(404);
  });

  it('rejects invalid payloads, query params, and UUID params with 400', async () => {
    const app = createApp({
      bookmarkService: new BookmarkService(makeInMemoryBookmarkRepo(DEFAULT_CHUNKS)),
    });

    const badChunk = await request(app)
      .post('/api/v1/bookmarks')
      .set('Cookie', authCookie())
      .send({ chunkId: 'not-a-uuid' });
    expect(badChunk.status).toBe(400);

    const badNote = await request(app)
      .post('/api/v1/bookmarks')
      .set('Cookie', authCookie())
      .send({ chunkId: CHUNK_ID_1, note: 'x'.repeat(501) });
    expect(badNote.status).toBe(400);

    const badPage = await request(app)
      .get('/api/v1/bookmarks?page=0')
      .set('Cookie', authCookie());
    expect(badPage.status).toBe(400);

    const badId = await request(app)
      .delete('/api/v1/bookmarks/not-a-uuid')
      .set('Cookie', authCookie());
    expect(badId.status).toBe(400);
  });
});
