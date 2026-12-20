import type { CreateTagInput, TagDTO } from '@documind/shared';
import { ConflictError, NotFoundError } from '../../core/errors/AppError.js';
import {
  DrizzleTagRepository,
  type ITagRepository,
  type StoredTagRecord,
  type StoredTagWithCount,
} from './tag.repository.js';

function isPgUniqueViolation(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }
  const directCode = 'code' in error ? (error as { code?: unknown }).code : undefined;
  if (directCode === '23505') {
    return true;
  }
  const cause = 'cause' in error ? (error as { cause?: unknown }).cause : undefined;
  if (typeof cause === 'object' && cause !== null && 'code' in cause) {
    return (cause as { code?: unknown }).code === '23505';
  }
  return false;
}

function toTagDTO(record: StoredTagRecord | StoredTagWithCount, documentCount?: number): TagDTO {
  return {
    id: record.id,
    name: record.name,
    color: record.color,
    createdAt: record.createdAt.toISOString(),
    ...(documentCount !== undefined
      ? { documentCount }
      : 'documentCount' in record
        ? { documentCount: record.documentCount }
        : {}),
  };
}

/**
 * Business logic for user-scoped tag creation, listing, and deletion.
 */
export class TagService {
  constructor(private readonly repository: ITagRepository = new DrizzleTagRepository()) {}

  async listTags(userId: string): Promise<TagDTO[]> {
    const rows = await this.repository.findAllByUserId(userId);
    return rows.map((row) => toTagDTO(row));
  }

  async createTag(userId: string, input: CreateTagInput): Promise<TagDTO> {
    const name = input.name.trim();
    const color = input.color ?? '#6A6A6A';

    const existing = await this.repository.findByNameCaseInsensitive(userId, name);
    if (existing) {
      throw new ConflictError(`A tag named "${name}" already exists.`);
    }

    try {
      const created = await this.repository.create(userId, { name, color });
      return toTagDTO(created, 0);
    } catch (error) {
      if (isPgUniqueViolation(error)) {
        throw new ConflictError(`A tag named "${name}" already exists.`);
      }
      throw error;
    }
  }

  async deleteTag(tagId: string, userId: string): Promise<{ deletedId: string }> {
    const deleted = await this.repository.deleteByIdAndUserId(tagId, userId);
    if (!deleted) {
      throw new NotFoundError('Tag not found.');
    }
    return { deletedId: tagId };
  }
}
