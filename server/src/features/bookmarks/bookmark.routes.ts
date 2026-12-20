import { Router } from 'express';
import { bookmarksQuerySchema, createBookmarkSchema, uuidParamSchema } from '@documind/shared';
import { asyncErrorWrapper } from '../../core/middleware/asyncErrorWrapper.js';
import { generalLimiter } from '../../core/middleware/rateLimiter.js';
import { requireAuth } from '../../core/middleware/requireAuth.js';
import { validate } from '../../core/middleware/validate.js';
import type { BookmarkController } from './bookmark.controller.js';

/**
 * Mounts /api/v1/bookmarks routes with auth, rate limiting, and Zod validation.
 */
export function createBookmarksRouter(controller: BookmarkController): Router {
  const router = Router();

  router.get(
    '/',
    requireAuth,
    generalLimiter,
    validate({ query: bookmarksQuerySchema }),
    asyncErrorWrapper((req, res, next) => controller.list(req, res, next))
  );

  router.post(
    '/',
    requireAuth,
    generalLimiter,
    validate({ body: createBookmarkSchema }),
    asyncErrorWrapper((req, res, next) => controller.create(req, res, next))
  );

  router.delete(
    '/:id',
    requireAuth,
    generalLimiter,
    validate({ params: uuidParamSchema }),
    asyncErrorWrapper((req, res, next) => controller.delete(req, res, next))
  );

  return router;
}
