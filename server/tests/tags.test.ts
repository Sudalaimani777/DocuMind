import { describe, it, expect, vi } from 'vitest';
import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { errorHandler } from '../src/core/middleware/errorHandler.js';
import { ConflictError, NotFoundError } from '../src/core/errors/AppError.js';
import { ACCESS_TOKEN_COOKIE, signAccessToken } from '../src/core/utils/jwt.js';
import type {
  ITagRepository,
  StoredTagRecord,
  StoredTagWithCount,
} from '../src/features/tags/tag.repository.js';
import { TagService } from '../src/features/tags/tag.service.js';
import { TagController } from '../src/features/tags/tag.controller.js';
import { createTagsRouter } from '../src/features/tags/tag.routes.js';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_USER_ID = '22222222-2222-4222-8222-222222222222';
const TAG_ID_1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const TAG_ID_2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function authCookie(userId = USER_ID): string {
  const token = signAccessToken({
    id: userId,
    email: 'alice@example.com',
    name: 'Alice',
    organization: 'Acme Corp',
  });
  return `${ACCESS_TOKEN_COOKIE}=${token}`;
}

function makeInMemoryTagRepo(initial: StoredTagWithCount[] = []): ITagRepository {
  let nextSeq = 1;
  const rows: StoredTagWithCount[] = initial.map((r) => ({ ...r }));

  return {
    findAllByUserId: vi.fn(async (userId: string) =>
      rows
        .filter((r) => r.userId === userId)
        .sort((a, b) => a.name.localeCompare(b.name))
    ),
    findByNameCaseInsensitive: vi.fn(async (userId: string, name: string) => {
      const lower = name.toLowerCase();
      return (
        rows.find((r) => r.userId === userId && r.name.toLowerCase() === lower) ?? null
      );
    }),
    create: vi.fn(async (userId: string, input: { name: string; color: string }) => {
      const record: StoredTagRecord = {
        id: `00000000-0000-4000-8000-${String(nextSeq++).padStart(12, '0')}`,
        userId,
        name: input.name,
        color: input.color,
        createdAt: new Date('2026-12-20T12:00:00.000Z'),
      };
      rows.push({ ...record, documentCount: 0 });
      return record;
    }),
    deleteByIdAndUserId: vi.fn(async (tagId: string, userId: string) => {
      const idx = rows.findIndex((r) => r.id === tagId && r.userId === userId);
      if (idx === -1) {
        return false;
      }
      rows.splice(idx, 1);
      return true;
    }),
  };
}

function createTestApp(tagService: TagService) {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  const controller = new TagController(tagService);
  app.use('/api/v1/tags', createTagsRouter(controller));
  app.use(errorHandler);
  return app;
}

describe('TagService unit tests', () => {
  it('lists tags for user ordered by name ASC with documentCount', async () => {
    const repo = makeInMemoryTagRepo([
      {
        id: TAG_ID_1,
        userId: USER_ID,
        name: 'Research',
        color: '#2563EB',
        createdAt: new Date('2026-12-20T10:00:00.000Z'),
        documentCount: 4,
      },
      {
        id: TAG_ID_2,
        userId: USER_ID,
        name: 'Finance',
        color: '#16A34A',
        createdAt: new Date('2026-12-20T09:00:00.000Z'),
        documentCount: 2,
      },
      {
        id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
        userId: OTHER_USER_ID,
        name: 'OtherUserTag',
        color: '#6A6A6A',
        createdAt: new Date('2026-12-20T08:00:00.000Z'),
        documentCount: 9,
      },
    ]);
    const service = new TagService(repo);

    const list = await service.listTags(USER_ID);
    expect(list).toHaveLength(2);
    expect(list.map((t) => t.name)).toEqual(['Finance', 'Research']);
    expect(list[0]).toMatchObject({
      id: TAG_ID_2,
      name: 'Finance',
      color: '#16A34A',
      documentCount: 2,
    });
    expect(list[1]).toMatchObject({
      id: TAG_ID_1,
      name: 'Research',
      color: '#2563EB',
      documentCount: 4,
    });
  });

  it('throws ConflictError on case-insensitive duplicate tag name for same user', async () => {
    const repo = makeInMemoryTagRepo([
      {
        id: TAG_ID_1,
        userId: USER_ID,
        name: 'Finance',
        color: '#16A34A',
        createdAt: new Date('2026-12-20T09:00:00.000Z'),
        documentCount: 0,
      },
    ]);
    const service = new TagService(repo);

    await expect(
      service.createTag(USER_ID, { name: 'finance', color: '#6A6A6A' })
    ).rejects.toBeInstanceOf(ConflictError);

    // Another user may create a tag with the same name
    const otherTag = await service.createTag(OTHER_USER_ID, {
      name: 'finance',
      color: '#6A6A6A',
    });
    expect(otherTag.name).toBe('finance');
  });

  it('maps PostgreSQL unique violation (23505) to ConflictError', async () => {
    const repo = makeInMemoryTagRepo();
    vi.mocked(repo.create).mockRejectedValueOnce(
      Object.assign(new Error('duplicate key value'), { code: '23505' })
    );
    const service = new TagService(repo);

    await expect(
      service.createTag(USER_ID, { name: 'RaceCondition', color: '#6A6A6A' })
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it('throws NotFoundError when deleting a missing or unowned tag', async () => {
    const repo = makeInMemoryTagRepo([
      {
        id: TAG_ID_1,
        userId: OTHER_USER_ID,
        name: 'Private',
        color: '#6A6A6A',
        createdAt: new Date('2026-12-20T09:00:00.000Z'),
        documentCount: 0,
      },
    ]);
    const service = new TagService(repo);

    await expect(service.deleteTag(TAG_ID_1, USER_ID)).rejects.toBeInstanceOf(NotFoundError);
    await expect(service.deleteTag(TAG_ID_2, USER_ID)).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('/api/v1/tags HTTP API', () => {
  it('requires authentication on all endpoints', async () => {
    const app = createTestApp(new TagService(makeInMemoryTagRepo()));

    expect((await request(app).get('/api/v1/tags')).status).toBe(401);
    expect((await request(app).post('/api/v1/tags').send({ name: 'Legal' })).status).toBe(401);
    expect((await request(app).delete(`/api/v1/tags/${TAG_ID_1}`)).status).toBe(401);
  });

  it('creates, lists, rejects duplicates (409), and deletes tags', async () => {
    const service = new TagService(makeInMemoryTagRepo());
    const app = createTestApp(service);

    // Create with default color
    const createRes = await request(app)
      .post('/api/v1/tags')
      .set('Cookie', authCookie())
      .send({ name: 'Legal' });

    expect(createRes.status).toBe(201);
    expect(createRes.body.success).toBe(true);
    expect(createRes.body.data).toMatchObject({
      name: 'Legal',
      color: '#6A6A6A',
      documentCount: 0,
    });
    const createdId = createRes.body.data.id as string;

    // Duplicate case-insensitive -> 409
    const dupRes = await request(app)
      .post('/api/v1/tags')
      .set('Cookie', authCookie())
      .send({ name: 'legal', color: '#DC2626' });

    expect(dupRes.status).toBe(409);
    expect(dupRes.body.success).toBe(false);
    expect(dupRes.body.error.code).toBe('CONFLICT');

    // List returns created tag
    const listRes = await request(app)
      .get('/api/v1/tags')
      .set('Cookie', authCookie());

    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(1);
    expect(listRes.body.data[0].id).toBe(createdId);

    // Delete owned tag -> 200
    const delRes = await request(app)
      .delete(`/api/v1/tags/${createdId}`)
      .set('Cookie', authCookie());

    expect(delRes.status).toBe(200);
    expect(delRes.body.data).toEqual({ deletedId: createdId });

    // Deleting again -> 404
    const delAgain = await request(app)
      .delete(`/api/v1/tags/${createdId}`)
      .set('Cookie', authCookie());

    expect(delAgain.status).toBe(404);
  });

  it('rejects invalid payloads and UUID params with 400', async () => {
    const app = createTestApp(new TagService(makeInMemoryTagRepo()));

    const badName = await request(app)
      .post('/api/v1/tags')
      .set('Cookie', authCookie())
      .send({ name: '   ' });
    expect(badName.status).toBe(400);

    const badColor = await request(app)
      .post('/api/v1/tags')
      .set('Cookie', authCookie())
      .send({ name: 'Ops', color: 'not-a-hex' });
    expect(badColor.status).toBe(400);

    const badId = await request(app)
      .delete('/api/v1/tags/not-a-uuid')
      .set('Cookie', authCookie());
    expect(badId.status).toBe(400);
  });
});
