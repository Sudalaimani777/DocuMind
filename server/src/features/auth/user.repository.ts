import { eq, sql } from 'drizzle-orm';
import type { UserDTO } from '@documind/shared';
import { db } from '../../core/db/index.js';
import { users } from '../../core/db/schema.js';

export interface UserRecord extends UserDTO {
  passwordHash: string;
  tokenVersion: number;
  updatedAt: string;
}

export interface CreateUserParams {
  name: string;
  organization: string;
  email: string;
  passwordHash: string;
}

export interface UpdateProfileParams {
  name: string;
  organization: string;
  email: string;
}

export interface UpdateProfileMediaParams {
  avatarUrl?: string;
  coverUrl?: string;
}

export interface IUserRepository {
  findByEmail(email: string): Promise<UserRecord | null>;
  findById(id: string): Promise<UserRecord | null>;
  create(data: CreateUserParams): Promise<UserRecord>;
  incrementTokenVersion(id: string): Promise<number>;
  updateProfile?(id: string, data: UpdateProfileParams): Promise<UserRecord>;
  updateProfileMedia?(id: string, data: UpdateProfileMediaParams): Promise<UserRecord>;
  deleteById?(id: string): Promise<void>;
}

function mapUserRow(row: typeof users.$inferSelect): UserRecord {
  return {
    id: row.id,
    name: row.name,
    organization: row.organization,
    email: row.email,
    avatarUrl: row.avatarUrl,
    coverUrl: row.coverUrl,
    passwordHash: row.passwordHash,
    tokenVersion: row.tokenVersion,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * PostgreSQL Drizzle repository for user persistence.
 */
export class DrizzleUserRepository implements IUserRepository {
  async findByEmail(email: string): Promise<UserRecord | null> {
    const normalizedEmail = email.trim().toLowerCase();
    const rows = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    return rows[0] ? mapUserRow(rows[0]) : null;
  }

  async findById(id: string): Promise<UserRecord | null> {
    const rows = await db
      .select()
      .from(users)
      .where(eq(users.id, id))
      .limit(1);

    return rows[0] ? mapUserRow(rows[0]) : null;
  }

  async create(data: CreateUserParams): Promise<UserRecord> {
    const rows = await db
      .insert(users)
      .values({
        name: data.name,
        organization: data.organization,
        email: data.email.trim().toLowerCase(),
        passwordHash: data.passwordHash,
      })
      .returning();

    return mapUserRow(rows[0]);
  }

  async incrementTokenVersion(id: string): Promise<number> {
    const rows = await db
      .update(users)
      .set({
        tokenVersion: sql`${users.tokenVersion} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(users.id, id))
      .returning({ tokenVersion: users.tokenVersion });

    return rows[0]?.tokenVersion ?? 1;
  }

  async updateProfile(id: string, data: UpdateProfileParams): Promise<UserRecord> {
    const rows = await db
      .update(users)
      .set({
        name: data.name,
        organization: data.organization,
        email: data.email.trim().toLowerCase(),
        updatedAt: new Date(),
      })
      .where(eq(users.id, id))
      .returning();

    return mapUserRow(rows[0]);
  }

  async updateProfileMedia(id: string, data: UpdateProfileMediaParams): Promise<UserRecord> {
    const rows = await db
      .update(users)
      .set({
        ...(data.avatarUrl !== undefined ? { avatarUrl: data.avatarUrl } : {}),
        ...(data.coverUrl !== undefined ? { coverUrl: data.coverUrl } : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.id, id))
      .returning();

    return mapUserRow(rows[0]);
  }

  async deleteById(id: string): Promise<void> {
    await db.delete(users).where(eq(users.id, id));
  }
}
