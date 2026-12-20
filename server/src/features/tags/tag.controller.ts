import type { NextFunction, Request, Response } from 'express';
import type { CreateTagInput } from '@documind/shared';
import { BaseController } from '../../core/controllers/BaseController.js';
import { UnauthorizedError } from '../../core/errors/AppError.js';
import type { TagService } from './tag.service.js';

/**
 * HTTP controller for /api/v1/tags endpoints.
 */
export class TagController extends BaseController {
  constructor(private readonly tagService: TagService) {
    super();
  }

  async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        throw new UnauthorizedError();
      }
      const tags = await this.tagService.listTags(req.user.id);
      this.handleSuccess(res, tags);
    } catch (error) {
      this.handleError(error, next);
    }
  }

  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        throw new UnauthorizedError();
      }
      const input = (res.locals.validated?.body as CreateTagInput | undefined) ??
        (req.body as CreateTagInput);
      const tag = await this.tagService.createTag(req.user.id, input);
      this.handleSuccess(res, tag, 'Tag created', 201);
    } catch (error) {
      this.handleError(error, next);
    }
  }

  async delete(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        throw new UnauthorizedError();
      }
      const params = res.locals.validated?.params as { id: string } | undefined;
      const tagId = params?.id ?? String(req.params.id);
      const result = await this.tagService.deleteTag(tagId, req.user.id);
      this.handleSuccess(res, result, 'Tag deleted');
    } catch (error) {
      this.handleError(error, next);
    }
  }
}
