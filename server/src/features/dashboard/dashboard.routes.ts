import { Router } from 'express';
import { asyncErrorWrapper } from '../../core/middleware/asyncErrorWrapper.js';
import { requireAuth } from '../../core/middleware/requireAuth.js';
import type { DashboardController } from './dashboard.controller.js';

/**
 * Mounts /api/v1/dashboard routes.
 */
export function createDashboardRouter(controller: DashboardController): Router {
  const router = Router();

  router.get(
    '/stats',
    requireAuth,
    asyncErrorWrapper((req, res, next) => controller.getStats(req, res, next))
  );

  router.get(
    '/activity',
    requireAuth,
    asyncErrorWrapper((req, res, next) => controller.getActivity(req, res, next))
  );

  router.get(
    '/rag-analytics',
    requireAuth,
    asyncErrorWrapper((req, res, next) => controller.getRagAnalytics(req, res, next))
  );

  return router;
}
