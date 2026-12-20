import { and, eq, gte, lte, sql, type SQL } from 'drizzle-orm';
import type { DocumentFormat, DocumentGenre } from '@documind/shared';
import { documents } from '../../core/db/schema.js';

export interface SearchFilters {
  format?: DocumentFormat;
  genre?: DocumentGenre;
  tagIds?: string[];
  startDate?: Date;
  endDate?: Date;
  documentId?: string;
}

/**
 * Builds mandatory user-isolation and optional faceted filter SQL predicates.
 */
export function buildSearchConditions(userId: string, filters: SearchFilters): SQL[] {
  const conditions: SQL[] = [
    eq(documents.userId, userId),
    eq(documents.status, 'completed'),
  ];

  if (filters.format) {
    conditions.push(eq(documents.fileType, filters.format));
  }
  if (filters.genre) {
    conditions.push(eq(documents.genre, filters.genre));
  }
  if (filters.tagIds && filters.tagIds.length > 0) {
    const tagIdList = sql.join(
      filters.tagIds.map((id) => sql`${id}`),
      sql`, `
    );
    conditions.push(
      sql`EXISTS (SELECT 1 FROM document_tags dt WHERE dt.document_id = ${documents.id} AND dt.tag_id IN (${tagIdList}))`
    );
  }
  if (filters.startDate) {
    conditions.push(gte(documents.createdAt, filters.startDate));
  }
  if (filters.endDate) {
    conditions.push(lte(documents.createdAt, filters.endDate));
  }
  if (filters.documentId) {
    conditions.push(eq(documents.id, filters.documentId));
  }

  return conditions;
}

/**
 * Combines mandatory and faceted search predicates into a single Drizzle AND expression.
 */
export function combineSearchConditions(userId: string, filters: SearchFilters): SQL | undefined {
  return and(...buildSearchConditions(userId, filters));
}
