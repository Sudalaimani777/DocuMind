import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { ACCESS_TOKEN_COOKIE, signAccessToken } from '../src/core/utils/jwt.js';
import type { IDashboardRepository } from '../src/features/dashboard/dashboard.repository.js';
import { DashboardService } from '../src/features/dashboard/dashboard.service.js';

const USER_ID = '11111111-1111-4111-8111-111111111111';

function authCookie(): string {
  const token = signAccessToken({
    id: USER_ID,
    email: 'alice@example.com',
    name: 'Alice',
    organization: 'Acme Corp',
  });
  return `${ACCESS_TOKEN_COOKIE}=${token}`;
}

function makeMockDashboardRepo(): IDashboardRepository {
  return {
    getDocumentAggregates: vi.fn(async () => ({
      totalDocuments: 5,
      totalChunks: 142,
      totalStorageBytes: 2_450_000,
      formatDistribution: { pdf: 3, docx: 1, xlsx: 1, pptx: 0, md: 0, txt: 0, csv: 0 },
      genreDistribution: {
        Technology: 2,
        Science: 1,
        Finance: 1,
        Legal: 1,
        Operations: 0,
        General: 0,
      },
    })),
    getJobAggregates: vi.fn(async () => ({
      queued: 1,
      active: 1,
      failed: 0,
      activeJobs: [
        {
          id: 'job-1',
          documentId: 'doc-1',
          status: 'active',
          stage: 'EXTRACTING',
          progress: 30,
          attemptCount: 1,
        },
      ],
    })),
    getRecentDocuments: vi.fn(async () => [
      {
        id: 'doc-1',
        title: 'Q4 Report',
        fileType: 'pdf',
        status: 'completed',
        createdAt: new Date('2026-11-27T10:00:00.000Z'),
      },
    ]),
    getRecentChats: vi.fn(async () => [
      {
        id: 'chat-1',
        title: 'Revenue Question',
        updatedAt: new Date('2026-11-27T11:00:00.000Z'),
      },
    ]),
  };
}

describe('DashboardService & /api/v1/dashboard', () => {
  it('returns KPI stats and format distribution via GET /api/v1/dashboard/stats', async () => {
    const service = new DashboardService(makeMockDashboardRepo());
    const app = createApp({ dashboardService: service });

    const res = await request(app).get('/api/v1/dashboard/stats').set('Cookie', authCookie());
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      totalDocuments: 5,
      totalChunks: 142,
      totalStorageBytes: 2_450_000,
      formatDistribution: { pdf: 3, docx: 1, xlsx: 1, pptx: 0, md: 0, txt: 0, csv: 0 },
      genreDistribution: {
        Technology: 2,
        Science: 1,
        Finance: 1,
        Legal: 1,
        Operations: 0,
        General: 0,
      },
      queueMetrics: { queued: 1, active: 1, failed: 0 },
    });
  });

  it('merges and sorts recent uploads and chats descending via GET /api/v1/dashboard/activity', async () => {
    const service = new DashboardService(makeMockDashboardRepo());
    const app = createApp({ dashboardService: service });

    const res = await request(app)
      .get('/api/v1/dashboard/activity')
      .set('Cookie', authCookie());
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
    expect(res.body.data[0]).toMatchObject({
      id: 'chat-chat-1',
      type: 'chat',
      title: 'Revenue Question',
    });
    expect(res.body.data[1]).toMatchObject({
      id: 'doc-doc-1',
      type: 'upload',
      title: 'Q4 Report',
    });
  });

  it('requires authentication on /api/v1/dashboard/stats', async () => {
    const service = new DashboardService(makeMockDashboardRepo());
    const app = createApp({ dashboardService: service });

    const res = await request(app).get('/api/v1/dashboard/stats');
    expect(res.status).toBe(401);
  });
});
