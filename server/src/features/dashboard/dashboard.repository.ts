import { desc, eq, inArray, sql } from 'drizzle-orm';
import type {
  DashboardFormatDistributionDTO,
  DashboardGenreDistributionDTO,
  DocumentGenre,
  ProcessingJobDTO,
} from '@documind/shared';
import { db } from '../../core/db/index.js';
import { chatSessions, documents, processingJobs } from '../../core/db/schema.js';

export interface DashboardDocumentAggregate {
  totalDocuments: number;
  totalChunks: number;
  totalStorageBytes: number;
  formatDistribution: DashboardFormatDistributionDTO;
  genreDistribution: DashboardGenreDistributionDTO;
}

export interface DashboardJobAggregate {
  queued: number;
  active: number;
  failed: number;
  activeJobs: ProcessingJobDTO[];
}

export interface RecentDocumentActivityRow {
  id: string;
  title: string;
  fileType: string;
  status: string;
  createdAt: Date;
}

export interface RecentChatActivityRow {
  id: string;
  title: string;
  updatedAt: Date;
}

export interface IDashboardRepository {
  getDocumentAggregates(userId: string): Promise<DashboardDocumentAggregate>;
  getJobAggregates(userId: string): Promise<DashboardJobAggregate>;
  getRecentDocuments(userId: string, limit: number): Promise<RecentDocumentActivityRow[]>;
  getRecentChats(userId: string, limit: number): Promise<RecentChatActivityRow[]>;
}

/**
 * Drizzle PostgreSQL repository for dashboard KPIs and recent activity feeds.
 */
export class DrizzleDashboardRepository implements IDashboardRepository {
  async getDocumentAggregates(userId: string): Promise<DashboardDocumentAggregate> {
    const [totals] = await db
      .select({
        totalDocuments: sql<number>`count(*)::int`,
        totalChunks: sql<number>`coalesce(sum(${documents.chunkCount}), 0)::int`,
        totalStorageBytes: sql<number>`coalesce(sum(${documents.fileSize}), 0)::bigint`,
      })
      .from(documents)
      .where(eq(documents.userId, userId));

    const formatRows = await db
      .select({
        fileType: documents.fileType,
        count: sql<number>`count(*)::int`,
      })
      .from(documents)
      .where(eq(documents.userId, userId))
      .groupBy(documents.fileType);

    const formatDistribution: DashboardFormatDistributionDTO = {
      pdf: 0,
      docx: 0,
      xlsx: 0,
      pptx: 0,
      md: 0,
      txt: 0,
      csv: 0,
    };

    for (const row of formatRows) {
      if (row.fileType in formatDistribution) {
        formatDistribution[row.fileType as keyof DashboardFormatDistributionDTO] = Number(row.count);
      }
    }

    const genreRows = await db
      .select({
        genre: documents.genre,
        count: sql<number>`count(*)::int`,
      })
      .from(documents)
      .where(eq(documents.userId, userId))
      .groupBy(documents.genre);

    const genreDistribution: DashboardGenreDistributionDTO = {
      Technology: 0,
      Science: 0,
      Finance: 0,
      Legal: 0,
      Operations: 0,
      General: 0,
    };

    for (const row of genreRows) {
      if (row.genre in genreDistribution) {
        genreDistribution[row.genre as DocumentGenre] = Number(row.count);
      } else {
        genreDistribution.General += Number(row.count);
      }
    }

    return {
      totalDocuments: Number(totals?.totalDocuments ?? 0),
      totalChunks: Number(totals?.totalChunks ?? 0),
      totalStorageBytes: Number(totals?.totalStorageBytes ?? 0),
      formatDistribution,
      genreDistribution,
    };
  }

  async getJobAggregates(userId: string): Promise<DashboardJobAggregate> {
    const statusRows = await db
      .select({
        status: processingJobs.status,
        count: sql<number>`count(*)::int`,
      })
      .from(processingJobs)
      .where(eq(processingJobs.userId, userId))
      .groupBy(processingJobs.status);

    let queued = 0;
    let active = 0;
    let failed = 0;

    for (const row of statusRows) {
      if (row.status === 'queued') queued = Number(row.count);
      else if (row.status === 'active') active = Number(row.count);
      else if (row.status === 'failed') failed = Number(row.count);
    }

    const activeRows = await db
      .select()
      .from(processingJobs)
      .where(eq(processingJobs.userId, userId))
      .orderBy(desc(processingJobs.createdAt))
      .limit(10);

    const activeJobs: ProcessingJobDTO[] = activeRows
      .filter((row) => row.status === 'queued' || row.status === 'active')
      .map((row) => ({
        id: row.id,
        documentId: row.documentId,
        status: row.status,
        stage: row.stage,
        progress: row.progress,
        attemptCount: row.attemptCount,
        ...(row.errorLog ? { errorLog: row.errorLog } : {}),
      }));

    return { queued, active, failed, activeJobs };
  }

  async getRecentDocuments(userId: string, limit: number): Promise<RecentDocumentActivityRow[]> {
    return db
      .select({
        id: documents.id,
        title: documents.title,
        fileType: documents.fileType,
        status: documents.status,
        createdAt: documents.createdAt,
      })
      .from(documents)
      .where(eq(documents.userId, userId))
      .orderBy(desc(documents.createdAt))
      .limit(limit);
  }

  async getRecentChats(userId: string, limit: number): Promise<RecentChatActivityRow[]> {
    return db
      .select({
        id: chatSessions.id,
        title: chatSessions.title,
        updatedAt: chatSessions.updatedAt,
      })
      .from(chatSessions)
      .where(eq(chatSessions.userId, userId))
      .orderBy(desc(chatSessions.updatedAt))
      .limit(limit);
  }
}

void inArray;
