import { and, asc, eq, sql } from 'drizzle-orm';
import { db } from '../../core/db/index.js';
import { documentTags, tags } from '../../core/db/schema.js';

export interface StoredTagRecord {
  id: string;
  userId: string;
  name: string;
  color: string;
  createdAt: Date;
}

export interface StoredTagWithCount extends StoredTagRecord {
  documentCount: number;
}

export interface ITagRepository {
  findAllByUserId(userId: string): Promise<StoredTagWithCount[]>;
  findByNameCaseInsensitive(userId: string, name: string): Promise<StoredTagRecord | null>;
  create(userId: string, input: { name: string; color: string }): Promise<StoredTagRecord>;
  deleteByIdAndUserId(tagId: string, userId: string): Promise<boolean>;
}

/**
 * Drizzle PostgreSQL repository for user-scoped document tags.
 */
export class DrizzleTagRepository implements ITagRepository {
  async findAllByUserId(userId: string): Promise<StoredTagWithCount[]> {
    const rows = await db
      .select({
        id: tags.id,
        userId: tags.userId,
        name: tags.name,
        color: tags.color,
        createdAt: tags.createdAt,
        documentCount: sql<number>`count(${documentTags.documentId})::int`,
      })
      .from(tags)
      .leftJoin(documentTags, eq(documentTags.tagId, tags.id))
      .where(eq(tags.userId, userId))
      .groupBy(tags.id)
      .orderBy(asc(tags.name));

    return rows.map((row) => ({
      id: row.id,
      userId: row.userId,
      name: row.name,
      color: row.color,
      createdAt: row.createdAt,
      documentCount: Number(row.documentCount ?? 0),
    }));
  }

  async findByNameCaseInsensitive(userId: string, name: string): Promise<StoredTagRecord | null> {
    const [row] = await db
      .select()
      .from(tags)
      .where(and(eq(tags.userId, userId), sql`lower(${tags.name}) = lower(${name})`))
      .limit(1);

    if (!row) {
      return null;
    }

    return {
      id: row.id,
      userId: row.userId,
      name: row.name,
      color: row.color,
      createdAt: row.createdAt,
    };
  }

  async create(userId: string, input: { name: string; color: string }): Promise<StoredTagRecord> {
    const [row] = await db
      .insert(tags)
      .values({
        userId,
        name: input.name,
        color: input.color,
      })
      .returning();

    return {
      id: row.id,
      userId: row.userId,
      name: row.name,
      color: row.color,
      createdAt: row.createdAt,
    };
  }

  async deleteByIdAndUserId(tagId: string, userId: string): Promise<boolean> {
    const [deleted] = await db
      .delete(tags)
      .where(and(eq(tags.id, tagId), eq(tags.userId, userId)))
      .returning({ id: tags.id });

    return deleted !== undefined;
  }
}
