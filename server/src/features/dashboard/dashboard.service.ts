import type {
  DashboardActivityItemDTO,
  DashboardStatsDTO,
  RagAnalyticsDTO,
} from '@documind/shared';
import { DrizzleRagAnalyticsRepository } from '../rag/ragAnalytics.repository.js';
import { RagAnalyticsService } from '../rag/ragAnalytics.service.js';
import {
  DrizzleDashboardRepository,
  type IDashboardRepository,
} from './dashboard.repository.js';

const DEFAULT_ACTIVITY_LIMIT = 12;

/**
 * Aggregates per-user operational KPIs and recent workspace activity.
 */
export class DashboardService {
  constructor(
    private readonly repository: IDashboardRepository = new DrizzleDashboardRepository(),
    private readonly ragAnalyticsService: Pick<
      RagAnalyticsService,
      'getAnalyticsForUser'
    > = new RagAnalyticsService(new DrizzleRagAnalyticsRepository())
  ) {}

  async getRagAnalytics(userId: string): Promise<RagAnalyticsDTO> {
    return this.ragAnalyticsService.getAnalyticsForUser(userId);
  }

  async getStats(userId: string): Promise<DashboardStatsDTO> {
    const [docAgg, jobAgg] = await Promise.all([
      this.repository.getDocumentAggregates(userId),
      this.repository.getJobAggregates(userId),
    ]);

    return {
      totalDocuments: docAgg.totalDocuments,
      totalChunks: docAgg.totalChunks,
      totalStorageBytes: docAgg.totalStorageBytes,
      formatDistribution: docAgg.formatDistribution,
      genreDistribution: docAgg.genreDistribution,
      queueMetrics: jobAgg,
    };
  }

  async getActivity(
    userId: string,
    limit: number = DEFAULT_ACTIVITY_LIMIT
  ): Promise<DashboardActivityItemDTO[]> {
    const [recentDocs, recentChats] = await Promise.all([
      this.repository.getRecentDocuments(userId, limit),
      this.repository.getRecentChats(userId, limit),
    ]);

    const items: DashboardActivityItemDTO[] = [
      ...recentDocs.map((doc) => ({
        id: `doc-${doc.id}`,
        type: 'upload' as const,
        title: doc.title,
        status: doc.status,
        subtitle: doc.fileType.toUpperCase(),
        timestamp: doc.createdAt.toISOString(),
      })),
      ...recentChats.map((chat) => ({
        id: `chat-${chat.id}`,
        type: 'chat' as const,
        title: chat.title,
        status: 'completed',
        subtitle: 'RAG Session',
        timestamp: chat.updatedAt.toISOString(),
      })),
    ];

    return items
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, limit);
  }
}
