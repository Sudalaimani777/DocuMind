import { Router } from 'express';
import { createTagSchema, uuidParamSchema } from '@documind/shared';
import { asyncErrorWrapper } from '../../core/middleware/asyncErrorWrapper.js';
import { generalLimiter } from '../../core/middleware/rateLimiter.js';
import { requireAuth } from '../../core/middleware/requireAuth.js';
import { validate } from '../../core/middleware/validate.js';
import type { TagController } from './tag.controller.js';

/**
 * Mounts /api/v1/tags routes with auth, rate limiting, and Zod validation.
 */
export function createTagsRouter(controller: TagController): Router {
  const router = Router();

  router.get(
    '/',
    requireAuth,
    generalLimiter,
    asyncErrorWrapper((req, res, next) => controller.list(req, res, next))
  );

  router.post(
    '/',
    requireAuth,
    generalLimiter,
    validate({ body: createTagSchema }),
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
