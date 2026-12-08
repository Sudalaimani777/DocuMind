import { Router } from 'express';
import { testConnectionSchema, updateSettingsSchema } from '@documind/shared';
import { asyncErrorWrapper } from '../../core/middleware/asyncErrorWrapper.js';
import { requireAuth } from '../../core/middleware/requireAuth.js';
import { validate } from '../../core/middleware/validate.js';
import type { SettingsController } from './settings.controller.js';

/**
 * Mounts /api/v1/settings routes.
 */
export function createSettingsRouter(controller: SettingsController): Router {
  const router = Router();

  router.get(
    '/',
    requireAuth,
    asyncErrorWrapper((req, res, next) => controller.getSettings(req, res, next))
  );

  router.put(
    '/',
    requireAuth,
    validate({ body: updateSettingsSchema }),
    asyncErrorWrapper((req, res, next) => controller.updateSettings(req, res, next))
  );

  router.post(
    '/test-connection',
    requireAuth,
    validate({ body: testConnectionSchema }),
    asyncErrorWrapper((req, res, next) => controller.testConnection(req, res, next))
  );

  return router;
}
