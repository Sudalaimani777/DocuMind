import type { NextFunction, Request, Response } from 'express';
import type { BookmarksQueryInput, CreateBookmarkInput } from '@documind/shared';
import { BaseController } from '../../core/controllers/BaseController.js';
import { UnauthorizedError } from '../../core/errors/AppError.js';
import type { BookmarkService } from './bookmark.service.js';

/**
 * HTTP controller for /api/v1/bookmarks endpoints.
 */
export class BookmarkController extends BaseController {
  constructor(private readonly bookmarkService: BookmarkService) {
    super();
  }

  async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        throw new UnauthorizedError();
      }
      const query = (res.locals.validated?.query as BookmarksQueryInput | undefined) ?? {
        page: 1,
        limit: 20,
      };
      const result = await this.bookmarkService.listBookmarks(req.user.id, query);
      this.handleSuccess(res, result);
    } catch (error) {
      this.handleError(error, next);
    }
  }

  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        throw new UnauthorizedError();
      }
      const input =
        (res.locals.validated?.body as CreateBookmarkInput | undefined) ??
        (req.body as CreateBookmarkInput);
      const bookmark = await this.bookmarkService.createBookmark(req.user.id, input);
      this.handleSuccess(res, bookmark, 'Bookmark created', 201);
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
      const bookmarkId = params?.id ?? String(req.params.id);
      const result = await this.bookmarkService.deleteBookmark(bookmarkId, req.user.id);
      this.handleSuccess(res, result, 'Bookmark deleted');
    } catch (error) {
      this.handleError(error, next);
    }
  }
}
